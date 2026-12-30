import { afterAll, afterEach, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { characters } from "../deck/vehicle-options.js";
import { driveKey } from "./drive-routing.js";
import { playersDatabase, playersModule } from "./players-fixture.mjs";

// these talk to a real room over the network, and other work may fill the machine.
setDefaultTimeout(60000);

const sockets = new Set();
const pose = {
  x: 21.745, z: -268.604, heading: -0.47884, carX: 21.745, carZ: -268.604, carHeading: -0.47884,
  walking: false, speed: 18.23, steering: -0.2, slip: 0.13, impact: 0, rpm: 4800, gear: 2,
  throttle: 0.8, brake: 0, roadY: 11.35, roadPitch: -0.056,
};
let dir, worker, base;

// the media relay as far as a host can see it: sessions, lines and who may use them.
const offer = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\n";
const relay = { sessions: new Map(), closed: [] };
relay.server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(req) {
  const [, , , app, , session, ...rest] = new URL(req.url).pathname.split("/");
  if (app !== "app" || req.headers.get("Authorization") !== "Bearer secret") return Response.json({}, { status: 401 });
  if (session === "new") {
    const sessionId = "relay-session-" + crypto.randomUUID();
    relay.sessions.set(sessionId, { hears: new Map(), answered: 0 });
    return Response.json({ sessionId }, { status: 201 });
  }
  const lines = relay.sessions.get(session);
  const { tracks, sessionDescription } = await req.json();
  const action = rest.join("/");
  if (action === "renegotiate") {
    lines.answered++;
    return Response.json({});
  }
  if (action === "tracks/close") {
    for (const { mid } of tracks) {
      relay.closed.push(session + ":" + mid);
      lines.hears.delete(mid);
    }
    return Response.json({ tracks });
  }
  if (sessionDescription) return Response.json({ sessionDescription: { type: "answer", sdp: "answer" }, tracks });
  for (const line of tracks) {
    line.mid = String(1 + (lines.count = (lines.count ?? 0) + 1));
    lines.hears.set(line.mid, line.sessionId);
  }
  return Response.json({
    requiresImmediateRenegotiation: true, sessionDescription: { type: "offer", sdp: "offer" }, tracks,
  });
} });

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "drive-rooms-"));
  const reservation = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const port = String(reservation.port);
  base = "http://127.0.0.1:" + port;
  await reservation.stop(true);
  await mkdir(join(dir, "hosting"));
  await mkdir(join(dir, "deck"));
  for (const path of [
    "hosting/drive-rooms.js", "hosting/drive-budget.js", "hosting/drive-routing.js", "hosting/district.js",
    "hosting/neighborhood.js", "hosting/voice-relay.js", "hosting/voice-reports.js", "deck/vehicle-options.js",
  ]) {
    await copyFile(join(import.meta.dir, "..", path), join(dir, path));
  }
  await Bun.write(join(dir, "players.mjs"), await playersModule());
  // only this loopback fixture accepts identity headers directly and can advance deadlines.
  await Bun.write(join(dir, "fixture.mjs"), `
    import { createPlayers, enroll } from "./players.mjs";
    import { DriveRooms as Relay } from "./hosting/drive-rooms.js";
    import { DriveDistrict as District } from "./hosting/district.js";
    export class DriveDistrict extends District {
      resetUsage() { this.ctx.storage.sql.exec("DELETE FROM drive_usage; DELETE FROM voice_usage"); }
    }
    export class DriveRooms extends Relay {
      async count() {
        if (this.failedReports > 0) {
          this.failedReports--;
          throw Error("simulated reporting outage");
        }
        return super.count();
      }
      async reserve(id) {
        if (this.hold) await new Promise(resolve => { this.resume = resolve; });
        return super.reserve(id);
      }
      async fetch(req) {
        const path = new URL(req.url).pathname;
        if (path === "/lose-report") {
          this.failedReports = 1;
          this.nextCount = 0;
          this.schedule(0);
          return new Response(null, { status: 204 });
        }
        if (path === "/missed") return new Response(null, { status: this.misses ? 204 : 404 });
        if (path === "/empty") return new Response(null, { status: this.clients.size ? 409 : 204 });
        if (path === "/exhaust" || path === "/reset") {
          const presence = this.env.DISTRICTS.getByName("toronto:presence");
          if (path === "/exhaust") {
            await presence.population("fixture", [], { requests: 80000000, hostMs: 0, messages: 0 });
          } else await presence.resetUsage();
          return new Response(null, { status: 204 });
        }
        if (path === "/exhaust-voice") {
          await this.env.DISTRICTS.getByName("toronto:presence").voice(40000 * 3600000);
          this.nextCount = 0;
          this.schedule(0);
          return new Response(null, { status: 204 });
        }
        if (path === "/hold") {
          this.hold = true;
          return new Response(null, { status: 204 });
        }
        if (path === "/pending") return new Response(null, { status: this.resume ? 204 : 404 });
        if (path === "/release") {
          this.hold = false;
          this.resume();
          return new Response(null, { status: 204 });
        }
        if (path === "/idle" || path === "/refresh") {
          for (const { driver } of this.clients.values()) {
            if (driver.account === req.headers.get("X-Player-Id")) driver[path.slice(1)] = Date.now() - 1;
          }
          await this.alarm();
          return new Response(null, { status: 204 });
        }
        if (path === "/restore") {
          this.clients.clear();
          this.accounts.clear();
          for (const socket of this.ctx.getWebSockets()) {
            if (socket.readyState === WebSocket.OPEN) this.attach(socket, socket.deserializeAttachment());
          }
          this.schedule(10);
          return new Response(null, { status: 204 });
        }
        return super.fetch(req);
      }
    }
    export default { async fetch(req, env) {
      const { pathname } = new URL(req.url);
      if (pathname === "/ready") {
        await createPlayers(env.PLAYERS);
        return new Response("ready");
      }
      if (pathname === "/enroll") {
        await enroll(env.PLAYERS, req.headers.get("X-Player-Id"), req.headers.get("X-Driver-Number"));
        return new Response(null, { status: 204 });
      }
      if (pathname === "/reports") {
        return Response.json((await env.PLAYERS.prepare("SELECT player_id, reporter_id FROM voice_reports").all()).results);
      }
      return env.DRIVES.getByName(req.headers.get("X-Test-Shard") || "test").fetch(req);
    }};
  `);
  await Bun.write(join(dir, "wrangler.json"), JSON.stringify({
    name: "drive-rooms-test", main: "fixture.mjs", compatibility_date: "2026-06-01",
    durable_objects: { bindings: [
      { name: "DRIVES", class_name: "DriveRooms" },
      { name: "DISTRICTS", class_name: "DriveDistrict" },
    ] },
    d1_databases: [playersDatabase],
    migrations: [{ tag: "v1", new_sqlite_classes: ["DriveRooms", "DriveDistrict"] }],
    vars: { VOICE_APP_ID: "app", VOICE_APP_SECRET: "secret", VOICE_RELAY: relay.server.url + "v1" },
  }));
  worker = Bun.spawn([
    join(import.meta.dir, "node_modules/.bin/wrangler"), "dev", "--local",
    "--ip", "127.0.0.1", "--port", port, "--inspector-port", "0",
    "--show-interactive-dev-session=false", "--log-level", "error",
  ], {
    cwd: dir, env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdout: "ignore", stderr: "inherit",
  });
  for (let i = 0; i < 450 && worker.exitCode === null; i++) {
    const ready = await fetch(base + "/ready").catch(() => null);
    if (ready && await ready.text() === "ready") return;
    await Bun.sleep(100);
  }
  throw Error("local drives worker did not start");
}, 50000);

afterEach(() => {
  for (const socket of sockets) socket.close();
  sockets.clear();
});

afterAll(async () => {
  if (worker) {
    worker.kill();
    await worker.exited;
  }
  await relay.server.stop(true);
  if (dir) await rm(dir, { recursive: true, force: true });
});

function shard(id = crypto.randomUUID()) {
  async function open(name, account = crypto.randomUUID(), path = "/drive", number) {
    const headers = { "X-Player-Id": account, "X-Driver-Name": name, "X-Test-Shard": id };
    if (number !== undefined) headers["X-Driver-Number"] = String(number);
    const socket = new WebSocket(base.replace("http:", "ws:") + path, { headers });
    sockets.add(socket);
    const messages = new ReadableStream({
      start(controller) {
        socket.onmessage = ({ data }) => controller.enqueue(JSON.parse(data));
        socket.onclose = ({ code }) => {
          controller.enqueue({ type: "close-event", code });
          controller.close();
        };
      },
    }).getReader();
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = () => reject(Error("upgrade denied"));
    });
    let players = [];
    async function next(type, matches = () => true) {
      for (;;) {
        const { value, done } = await messages.read();
        if (done) throw Error("unexpected end of socket");
        players = value.players ?? players;
        if ((!type || value.type === type) && matches(value)) return value;
      }
    }
    const welcome = await next();
    expect(welcome.type).toBe("welcome");
    expect(welcome.nearby).toBe(true);
    expect(JSON.stringify(welcome)).not.toContain(account);
    return {
      account, welcome, next, socket, players: () => players,
      send: (type, data) => socket.send(JSON.stringify({ type, ...data })),
      post: async path => (await fetch(base + path, { method: "POST", headers })).status,
    };
  }
  open.post = async (path, account, name) => {
    const headers = { "X-Test-Shard": id, "X-Player-Id": account };
    if (name !== undefined) headers["X-Driver-Name"] = name;
    return (await fetch(base + path, { method: "POST", headers })).status;
  };
  return open;
}

const at = (x, z = -500) => ({ ...pose, x, z, carX: x, carZ: z });
const has = driver => packet => packet.players.some(p => p.id === driver.welcome.me);
const missing = driver => packet => !has(driver)(packet);
const from = driver => m => m.id === driver.welcome.me;

test("one missed report keeps the drive live, a second switches to solo", async () => {
  const driver = await shard()("West");
  await driver.next("population");
  expect(await driver.post("/lose-report")).toBe(204);
  for (let i = 0; i < 40 && await driver.post("/missed") !== 204; i++) await Bun.sleep(20);
  expect(await driver.post("/missed")).toBe(204);
  driver.send("ping", { echo: 42 });
  expect((await driver.next("pong")).echo).toBe(42);
  expect(await driver.post("/lose-report")).toBe(204);
  expect((await driver.next("closed")).code).toBe(4004);
});

test("exhaustion closes moving and parked drivers on separate hosts and rejects fresh joins", async () => {
  const a = await shard()("Downtown");
  const b = await shard()("Parked");
  a.send("pose", { pose });
  await a.next("population");
  try {
    expect(await a.post("/exhaust")).toBe(204);
    await expect(shard()("Late")).rejects.toThrow("upgrade denied");
    for (const driver of [a, b]) {
      expect((await driver.next("closed")).code).toBe(4004);
      // the client closes on the revocation packet, before the tcp close timeout.
      driver.socket.close();
      expect(await driver.post("/empty")).toBe(204);
    }
  } finally {
    await a.post("/reset");
  }
  expect((await shard()("Fresh")).welcome.type).toBe("welcome");
});

async function pendingJoin() {
  const open = shard();
  const account = crypto.randomUUID();
  await open.post("/hold", account);
  const attempt = open("Union", account).catch(() => null);
  let pending;
  for (let i = 0; i < 50; i++) {
    pending = await open.post("/pending", account);
    if (pending === 204) break;
    await Bun.sleep(20);
  }
  expect(pending).toBe(204);
  return { open, account, attempt };
}

test("sign-out cancels a join still waiting for a starting colour", async () => {
  const { open, account, attempt } = await pendingJoin();
  expect(await open.post("/leave", account)).toBe(204);
  await open.post("/release", account);
  expect(await attempt).toBeNull();
});

test("a rename during a join reaches the welcome roster and a parked socket", async () => {
  const { open, account, attempt } = await pendingJoin();
  expect(await open.post("/rename", account, "Queen_6")).toBe(204);
  await open.post("/release", account);
  const a = await attempt;
  expect(a.welcome.players[0].name).toBe("Queen_6");
  expect(await open.post("/rename", account, "Queen_7")).toBe(204);
  expect((await a.next("state")).players[0].name).toBe("Queen_7");
});

test("a verified rename reaches both parked rosters and survives restoration and a district change", async () => {
  const open = shard();
  const a = await open("Driver 712");
  const b = await shard()("East");
  const car = { ...at(-1570), speed: 0, vehicle: "gt", track: false, paint: "#2852db" };
  a.send("pose", { pose: car });
  b.send("pose", { pose: { ...at(-1540), speed: 0 } });
  await a.next("state", has(b));
  await b.next("state", has(a));
  const initial = await b.next("pose", from(a));
  for (const invalid of [undefined, "xx", "@Pilot", "King St", "Queen-1", "x".repeat(17)]) {
    expect(await open.post("/rename", a.account, invalid)).toBe(403);
  }
  const name = "Sky_6ix";
  const renamed = { name, id: a.welcome.me, color: car.paint };
  expect(await open.post("/rename", a.account, name)).toBe(204);
  for (const client of [a, b]) {
    const state = await client.next("state");
    expect(state.players.find(from(a))).toEqual(renamed);
    expect(has(b)(state)).toBe(true);
  }
  expect(await a.post("/restore")).toBe(204);
  expect((await a.next("state", has(b))).players[0]).toEqual(renamed);
  b.send("pose", { pose: at(-3100) });
  await b.next("state", missing(a));
  b.send("pose", { pose: at(-1600) });
  expect((await b.next("state", has(a))).players.find(from(a))).toEqual(renamed);
  expect(await b.next("pose", from(a))).toEqual(initial);
  const fresh = await open(name, a.account);
  expect(fresh.welcome.players[0]).toEqual(renamed);
});

test("only trusted identity upgrades, no private fields or forged identity in nearby data", async () => {
  const open = shard();
  await expect(open("Pilot", "")).rejects.toThrow("upgrade denied");
  await expect(open("Pilot", "guest")).rejects.toThrow("upgrade denied");
  await expect(open("player@example.com")).rejects.toThrow("upgrade denied");
  await expect(open("Pilot", undefined, "/drive?room=1")).rejects.toThrow("upgrade denied");
  await expect(open("Pilot", undefined, "/drive", -1)).rejects.toThrow("upgrade denied");
  const a = await open("Harbour-42", undefined, "/drive", 425);
  const b = await open("Yonge 73");
  expect(b.welcome.players).toHaveLength(1);
  a.send("pose", { id: b.welcome.me, number: 1, pose: { ...pose, name: "spoof", email: "private", number: 1 } });
  b.send("pose", { pose });
  const roster = await b.next("state", has(a));
  const driver = roster.players.find(from(a));
  expect(Object.keys(driver).sort()).toEqual(["color", "id", "name", "number"]);
  expect(driver.number).toBe(425);
  expect(driver.name).toBe("Harbour-42");
  expect(JSON.stringify(roster)).not.toContain(a.account);
  expect(await b.next("pose", from(a))).toEqual({ type: "pose", id: a.welcome.me, pose, timestamp: expect.any(Number) });
  a.send("ping", { echo: 55.5 });
  expect(await a.next("pong")).toEqual({ type: "pong", echo: 55.5, now: expect.any(Number) });
});

test("different socket hosts meet across a district corner, separate and rediscover stopped peers", async () => {
  const a = await shard()("West");
  const b = await shard()("East");
  a.send("view", { limit: 12 });
  b.send("pose", { pose: at(-1500, -470) });
  a.send("pose", { pose: at(-3100) });
  const initial = await a.next("state");
  expect(has(b)(initial)).toBe(false);
  a.send("pose", { pose: at(-1570, -505) });
  await a.next("state", has(b));
  expect((await a.next("frame")).poses.find(from(b)).pose).toEqual(at(-1500, -470));
  await b.next("state", has(a));
  a.send("pose", { pose: at(-1540, -498) });
  await b.next("pose", m => from(a)(m) && m.pose.x === -1540);
  a.send("pose", { pose: at(-2000) });
  await a.next("state", missing(b));
  await b.next("state", missing(a));
  a.send("pose", { pose: at(-1550) });
  await a.next("state", has(b));
  expect((await a.next("frame")).poses.find(from(b)).pose).toEqual(at(-1500, -470));
  b.send("away");
  await a.next("state", missing(b));
  b.send("pose", { pose: { ...at(-1500), walking: true, x: -100 } });
  await a.next("state", has(b));
  expect((await a.next("frame")).poses.find(from(b)).pose.walking).toBe(true);
});

test("drivers meet at both campuses at the elevation of the street", async () => {
  const a = await shard()("Hamilton");
  const b = await shard()("Waterloo");
  b.send("view", { limit: 12 });
  for (const [x, z, roadY] of [[42028, 42223, 44], [19097, 92382, 260]]) {
    const here = { ...at(x, z), roadY };
    a.send("pose", { pose: here });
    b.send("pose", { pose: { ...at(x + 30, z), roadY } });
    await a.next("state", has(b));
    expect((await b.next("frame", (msg) => msg.poses.some(from(a)))).poses.find(from(a)).pose).toEqual(here);
    b.send("away");
    await a.next("state", missing(b));
  }
});

test("garage and pose survive late joins, socket restoration and refresh without changing identity", async () => {
  const open = shard();
  const a = await open("Harbour");
  const b = await open("York");
  expect(a.welcome.players[0].color).not.toBe(b.welcome.players[0].color);
  const car = { ...at(-2480), vehicle: "gt", track: false, paint: "#dc283a" };
  b.send("pose", { pose: car });
  a.send("pose", { pose: { ...car, owned: true, credits: 5000 } });
  expect((await b.next("pose", from(a))).pose).toEqual(car);
  const track = { ...car, track: true, paint: "#2852db" };
  a.send("pose", { pose: track });
  b.send("pose", { pose: track });
  let roster, changed;
  while (!roster || !changed) {
    const packet = await b.next();
    if (packet.type === "state" && packet.players.find(from(a))?.color === track.paint &&
        packet.players.find(from(b))?.color === track.paint) roster = packet;
    if (packet.type === "pose" && from(a)(packet)) changed = packet;
  }
  expect(roster.players.filter(p => p.color === track.paint)).toHaveLength(2);
  expect(changed.pose).toEqual(track);
  expect(await a.post("/restore")).toBe(204);
  const c = await open("King");
  c.send("pose", { pose: car });
  await c.next("state", has(a));
  expect(await c.next("pose", from(a))).toEqual(changed);
  const fresh = await open("Harbour", a.account);
  expect(fresh.welcome.me).toBe(a.welcome.me);
  expect(fresh.welcome.players[0].color).toBe(track.paint);
  expect((await a.next("close-event")).code).toBe(4002);
  for (const vehicle of ["sedan", "trail"]) {
    const next = { ...track, vehicle, track: false };
    fresh.send("pose", { pose: next });
    expect((await c.next("pose", from(fresh))).pose).toEqual(next);
  }
  for (const { id, vehicle, paint } of characters) {
    const selected = { ...car, vehicle, character: id, paint };
    fresh.send("pose", { pose: selected });
    expect((await c.next("pose", from(fresh))).pose).toEqual(selected);
  }
  expect(await fresh.post("/leave")).toBe(204);
  await c.next("state", missing(fresh));
  expect((await fresh.next("closed")).code).toBe(4001);
  expect(await fresh.post("/leave")).toBe(204);
});

test("the ninth arrival shares the same street, and dense traffic respects the requested budget", async () => {
  const open = shard();
  const observer = await open("Observer");
  observer.send("view", { limit: 9 });
  observer.send("pose", { pose: at(-3100) });
  for (let i = 1; i <= 13; i++) {
    const car = await open("Driver" + i);
    car.send("pose", { pose: at(-3100 + i * 5) });
  }
  // the city counter and nearby roster arrive independently.
  let full, pop;
  while (!full || !pop) {
    const packet = await observer.next();
    if (packet.type === "state") {
      expect(packet.players.length).toBeLessThanOrEqual(10);
      if (packet.players.length === 10) full = packet;
    }
    if (packet.type === "population" && packet.total >= 14) pop = packet;
  }
  expect(new Set(full.players.map(p => p.id)).size).toBe(10);
  expect(full.players.every(p => /^#[0-9a-f]{6}$/i.test(p.color))).toBe(true);
  expect(pop.total).toBeGreaterThan(full.players.length);
});

test("idle, session deadline, voluntary leave and socket close clear visible seats", async () => {
  const open = shard();
  const a = await open("Observer");
  a.send("pose", { pose: at(0) });
  for (const [action, code] of [["/idle", 4000], ["/refresh", 4003], ["leave", 1000], ["close", 1000]]) {
    const b = await open("Friend");
    b.send("pose", { pose: at(0) });
    await a.next("state", has(b));
    if (action === "leave") b.send("leave");
    else if (action === "close") b.socket.close(1000);
    else expect(await b.post(action)).toBe(204);
    await a.next("state", missing(b));
    if (action.startsWith("/")) expect(await b.next("closed")).toEqual({ type: "closed", code });
  }
});
test("rapid reconnections are bounded without evicting the active seat", async () => {
  const open = shard();
  const first = await open("Harbour");
  let active = first;
  for (let i = 0; i < 9; i++) active = await open("Harbour", first.account);
  await expect(open("Harbour", first.account)).rejects.toThrow("upgrade denied");
  active.send("ping", { echo: 4 });
  expect((await active.next("pong")).type).toBe("pong");
  expect(active.welcome.me).toBe(first.welcome.me);
  expect(active.welcome.players).toHaveLength(1);
});

test("invalid, excessive or non-driving data cannot be broadcast", async () => {
  const open = shard();
  const a = await open("Observer");
  const car = { vehicle: "gt", track: false, paint: "#dc283a" };
  const [crew] = characters;
  for (const data of [
    JSON.stringify({ type: "rename", name: "Pilot" }),
    JSON.stringify({ type: "voice", offer: offer.replace("audio", "video"), turn: 1 }),
    JSON.stringify({ type: "voice", offer }), JSON.stringify({ type: "voice", open: true, turn: "1" }),
    JSON.stringify({ type: "voice", mutes: ["1"] }), JSON.stringify({ type: "voice", mutes: Array(201).fill(1) }),
    JSON.stringify({ type: "view", limit: 32 }), "invalid", "x".repeat(769), new Uint8Array([0]), JSON.stringify({ type: "chat", text: "hello" }),
    ...[
      { x: -99000, carX: -99000 }, { x: 24 }, { roadY: 31 }, { ...at(19097, 92382), roadY: 501 }, { heading: null }, { rpm: 1e9 }, { roadPitch: 23 }, { gear: "1" },
      { vehicle: "gt" }, { paint: car.paint }, { ...car, track: 1 }, { ...car, paint: "#123456" },
      { ...car, character: "unlisted" }, { ...car, character: crew.id },
      { ...car, paint: crew.paint }, { ...car, character: crew.id, paint: crew.paint, track: true },
      { ...car, character: crew.id, paint: crew.paint, vehicle: "sedan" },
      { ...car, vehicle: "track" }, { ...car, vehicle: "sedan", track: true }, { ...car, vehicle: "unknown" },
    ]
      .map(fields => JSON.stringify({ type: "pose", pose: { ...pose, ...fields } })),
  ]) {
    const b = await open("Driver");
    b.socket.send(data);
    expect(await b.next("close-event")).toEqual({ type: "close-event", code: 1008 });
  }
  // the network of a driver stood still for 17 seconds. then all poses arrive at once, and the drive goes on.
  const late = await open("Driver");
  for (let i = 0; i < 238; i++) late.send("pose", { pose: { ...pose, ...car } });
  late.send("ping", { echo: 7 });
  expect((await late.next("pong", m => m.echo === 7)).echo).toBe(7);
  const b = await open("Driver");
  for (let i = 0; i < 300; i++) b.send("away");
  expect(await b.next("close-event")).toEqual({ type: "close-event", code: 1008 });
});

// join voice as a speaker or a listener, as a browser does.
async function talk(driver, turn = 1, open = true) {
  driver.send("voice", { offer, turn });
  expect((await driver.next("voice", m => m.answer)).turn).toBe(turn);
  driver.send("voice", { open, turn });
}
// the state may have arrived already, while the test waited for another message.
async function sees(driver, other, level) {
  while (!driver.players().some(p => p.id === other.welcome.me && p.voice === level)) await driver.next("state");
}

test("a voice opens when two people come close, and closes when they part", async () => {
  const open = shard();
  const a = await open("Ana"), b = await open("Bo");
  expect(a.welcome.voice).toBe(true);
  a.send("pose", { pose: at(0) });
  b.send("pose", { pose: at(200) });
  await a.next("state", has(b));
  const before = relay.sessions.size;
  await talk(a);
  await talk(b);
  // everybody near can see an open microphone, long before they can hear it.
  await sees(a, b, 2);
  await sees(b, a, 2);
  await Bun.sleep(500);
  const [first, second] = [...relay.sessions.values()].slice(before);
  expect(first.hears.size + second.hears.size).toBe(0);

  b.send("pose", { pose: at(100) });
  for (const [driver, other] of [[a, b], [b, a]]) {
    const message = await driver.next("voice", m => m.offer);
    expect(Object.values(message.hears)).toEqual([other.welcome.me]);
    // a browser never learns the address of a voice.
    expect(JSON.stringify(message)).not.toContain("relay-session");
    driver.send("voice", { answer: "answer", turn: 1 });
  }
  // the edge is wider for a voice that is open already.
  b.send("pose", { pose: at(125) });
  await a.next("pose", m => m.pose.x === 125);
  expect(first.hears.size).toBe(1);
  b.send("pose", { pose: at(200) });
  expect((await a.next("voice", m => m.gone)).gone).toEqual([b.welcome.me]);
  expect((await b.next("voice", m => m.gone)).gone).toEqual([a.welcome.me]);
  for (let i = 0; i < 40 && first.hears.size + second.hears.size; i++) await Bun.sleep(25);
  expect(first.hears.size + second.hears.size).toBe(0);
  expect([first.answered, second.answered]).toEqual([1, 1]);
});

test("a voice stays with the walker, survives a new socket and ends with the seat", async () => {
  const open = shard();
  const a = await open("Ana"), b = await open("Bo");
  a.send("pose", { pose: at(0) });
  // the car stands next to ana. its driver is far down the street.
  b.send("pose", { pose: { ...at(0), x: 220, carX: 10, walking: true, speed: 1 } });
  const before = relay.sessions.size;
  await talk(a);
  await talk(b);
  await sees(a, b, 2);
  await Bun.sleep(500);
  const [session, lines] = [...relay.sessions].slice(before)[0];
  expect(lines.hears.size).toBe(0);
  b.send("pose", { pose: at(20) });
  await a.next("voice", m => m.offer);
  a.send("voice", { answer: "answer", turn: 1 });

  const renewed = await open("Ana", a.account);
  expect(renewed.welcome.players[0].voice).toBe(2);
  renewed.send("voice", { open: false, turn: 1 });
  await sees(b, a, 1);
  expect(relay.closed.filter(line => line.startsWith(session))).toEqual([]);
  expect(lines.hears.size).toBe(1);

  // somebody without a microphone still shows as a listener, but the relay has nothing to fetch.
  b.send("voice", { open: null, turn: 1 });
  expect((await renewed.next("voice", m => m.gone)).gone).toEqual([b.welcome.me]);
  await sees(renewed, b, 1);
  for (let i = 0; i < 40 && lines.hears.size; i++) await Bun.sleep(25);
  expect(lines.hears.size).toBe(0);

  renewed.send("leave");
  for (let i = 0; i < 40 && !relay.closed.includes(session + ":0"); i++) await Bun.sleep(25);
  expect(relay.closed).toContain(session + ":0");
});

// two people next to each other, on two hosts, with a voice each that the other one hears.
async function pair(number) {
  const accounts = [crypto.randomUUID(), crypto.randomUUID()];
  const drivers = await Promise.all(accounts.map((account, i) => shard(driveKey(account) + i)("Driver", account, "/drive", number + i)));
  for (const [i, driver] of drivers.entries()) {
    driver.send("pose", { pose: at(i * 20) });
    await talk(driver);
  }
  for (const driver of drivers) await hears(driver);
  return drivers;
}
async function hears(driver) {
  const { hears } = await driver.next("voice", m => m.offer);
  driver.send("voice", { answer: "answer", turn: 1 });
  return Object.values(hears);
}

test("a mute reaches the host of the other person and closes both directions until it ends", async () => {
  const [a, b] = await pair(2001);
  a.send("voice", { mutes: [2002] });
  expect((await a.next("voice", m => m.gone)).gone).toEqual([b.welcome.me]);
  expect((await b.next("voice", m => m.gone)).gone).toEqual([a.welcome.me]);
  // the others see an open microphone, but never who muted whom.
  expect(JSON.stringify([a.players(), b.players()])).not.toContain("mutes");
  a.send("voice", { mutes: [] });
  expect(await hears(a)).toEqual([b.welcome.me]);
  expect(await hears(b)).toEqual([a.welcome.me]);
  // the list also counts from the first moment of a new connection.
  await Bun.sleep(500);
  a.send("voice", { offer, mutes: [2002], turn: 2 });
  await a.next("voice", m => m.answer);
  a.send("voice", { open: true, turn: 2 });
  expect((await b.next("voice", m => m.gone)).gone).toEqual([a.welcome.me]);
  await sees(a, b, 2);
  await Bun.sleep(600);
  a.send("ping", { echo: 5 });
  while (true) {
    const message = await a.next();
    expect(message.offer).toBeUndefined();
    if (message.echo === 5) break;
  }
});

test("a voice pauses after three people who heard it reported it, and the drive goes on", async () => {
  const account = crypto.randomUUID(), loud = shard(driveKey(account));
  const reports = async () => (await fetch(base + "/reports")).json();
  const enroll = (account, number) => fetch(base + "/enroll", {
    method: "POST", headers: { "X-Player-Id": account, "X-Driver-Number": String(number) },
  });
  await enroll(account, 3001);
  const b = await loud("Bo", account, "/drive", 3001);
  b.send("pose", { pose: at(0) });
  // without a voice there is nothing to mute and nobody to report, and the seat stays.
  b.send("voice", { mutes: [3002] });
  b.send("voice", { report: crypto.randomUUID() });
  await talk(b);
  const strangers = await Promise.all([3002, 3003, 3004].map(async number => {
    const id = crypto.randomUUID();
    await enroll(id, number);
    const driver = await shard()("Driver", id, "/drive", number);
    driver.send("pose", { pose: at(200) });
    // listen only so the reporters cannot offer each other tracks while waiting
    // for the speaker's roster update. sees() would discard those offers.
    await talk(driver, 1, null);
    await sees(driver, b, 2);
    // nobody can report a voice from afar that they never heard.
    driver.send("voice", { report: b.welcome.me });
    driver.send("pose", { pose: at(20) });
    expect(await hears(driver)).toEqual([b.welcome.me]);
    return driver;
  }));
  // a seat closes after 25 quiet seconds, and a busy machine may need them.
  for (const driver of [b, ...strangers]) driver.send("ping", { echo: 1 });
  expect(await reports()).toEqual([]);
  // the first one switches the voice off and drives away before the report.
  strangers[0].send("voice", { off: true });
  strangers[0].send("pose", { pose: at(-300) });
  await strangers[0].next("state", missing(b));
  for (const [i, driver] of strangers.entries()) {
    for (const other of [b, ...strangers]) other.send("ping", { echo: 2 });
    if (i === 2) expect((await reports()).map(r => r.player_id)).toEqual([account, account]);
    for (let twice = 0; twice < 2; twice++) {
      driver.send("voice", { report: b.welcome.me });
      expect((await driver.next("voice", m => m.reported)).reported).toBe(b.welcome.me);
    }
  }
  expect(await b.next("voice", m => m.off)).toEqual({ type: "voice", off: true, paused: true });
  await sees(strangers[1], b, undefined);
  await Bun.sleep(500);
  b.send("voice", { offer, turn: 2 });
  expect(await b.next("voice", m => m.off)).toEqual({ type: "voice", off: true, paused: true, turn: 2 });
  b.send("ping", { echo: 9 });
  expect((await b.next("pong")).echo).toBe(9);
});

test("a host that slept asks for the voice again, and the free allowance stops voices but not the drive", async () => {
  const open = shard();
  const a = await open("Ana"), b = await open("Bo");
  a.send("pose", { pose: at(0) });
  b.send("pose", { pose: at(20) });
  await talk(a);
  await talk(b);
  await a.next("voice", m => m.offer);
  a.send("voice", { answer: "answer", turn: 1 });
  try {
    expect(await a.post("/exhaust-voice")).toBe(204);
    expect((await a.next("voice", m => m.off)).off).toBe(true);
    b.send("pose", { pose: at(24) });
    await a.next(undefined, m => (m.poses ?? [m]).some(p => p.pose?.x === 24));
  } finally {
    await a.post("/reset");
  }
  await Bun.sleep(550);
  await talk(a, 2);
  expect(await a.post("/restore")).toBe(204);
  expect((await a.next("voice", m => m.lost)).lost).toBe(true);
});
