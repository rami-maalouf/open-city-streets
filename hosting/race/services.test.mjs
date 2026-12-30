import { expect, mock, test } from "bun:test";
import { Database } from "bun:sqlite";
import { account, history, link } from "./drivers.js";

class Host {
  constructor(ctx, env) { Object.assign(this, { ctx, env }); }
}
mock.module("cloudflare:workers", () => ({ DurableObject: Host, WorkerEntrypoint: class {} }));
// the rooms take the race, its roads and the list of circuits from the build of the game, which is not here when the tests run.
const restored = [];
mock.module("./.build/assets/deck/grid.wasm", () => ({ default: {} }));
mock.module("./.build/assets/deck/roads.js", () => ({ unpack: async road => road }));
mock.module("./.build/assets/deck/lineup.js", () => ({ most: 20 }));
mock.module("./.build/assets/deck/levels.js", () => ({
  levels: ["rookie", "club", "pro", "elite"].map(id => ({ id, label: id })),
}));
mock.module("./.build/assets/deck/models.js", () => ({
  vehicles: ["vector", "formula", "gt3", "touring", "m3", "g63", "mcqueen", "tow-mater", "guido"].map(id => ({ id })),
}));
mock.module("./.build/assets/deck/grid.js", () => ({
  courses: ["aurelia", "spa", "spielberg", "suzuka"], hz: 60, ranking: () => [], acknowledged: () => 0,
  grid: () => ({ restore(frame) {
    if (frame.length !== 8) throw Error("Wrong grid size");
    restored.push(frame);
  } }),
}));
const { DriverSaves } = await import("./saves.js");
const { connect, RaceQueue } = await import("./join.js");
const { controller, validInput, RaceWheel } = await import("./wheel.js");
const { activity, visit } = await import("./activity.js");
const base = "https://race.opencitystreets.com";
const driver = new URL("/api/driver", base);
const session = "__Host-race-session=" + "e".repeat(64);

test("guest labels survive a reload without claiming any account name", async () => {
  const first = await account(new Request(driver), {}, driver);
  const guest = (await first.json()).guest;
  const cookie = first.headers.get("set-cookie");
  expect(guest).toMatch(/^Guest [A-F0-9]{6}$/);
  expect(cookie).toMatch(/^__Host-race-guest=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=31536000; Secure$/);
  expect(cookie).not.toContain("Domain=");
  const next = await account(new Request(driver, { headers: { cookie } }), {}, driver);
  expect(await next.json()).toEqual({
    guest, player: null, signIn: "https://playthe6ix.com/account/?next=%2Frace%2F",
  });
  expect(next.headers.get("set-cookie")).toBeNull();
});

test("only a verified handoff from the shared sign-in origin sets the host cookie", async () => {
  const url = new URL("/account/link", base);
  const code = "d".repeat(64);
  const request = origin => new Request(url, { method: "POST", headers: {
    origin, "Content-Type": "application/x-www-form-urlencoded", "Content-Length": "69",
  }, body: "code=" + code });
  let used = false;
  const env = { ACCOUNTS: { redeem: async value => {
    expect(value).toBe(code);
    if (used) return null;
    used = true;
    return "e".repeat(64);
  } } };
  for (const origin of ["https://evil.test", "https://opencitystreets.com", "null", base]) {
    expect((await link(request(origin), env, url)).status).toBe(403);
  }
  expect(used).toBeFalse();
  const result = await link(request("https://playthe6ix.com"), env, url);
  expect(result.status).toBe(303);
  expect(result.headers.get("Location")).toBe(base + "/#account");
  expect(result.headers.get("Set-Cookie")).toBe(session + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure");
  expect((await link(request("https://playthe6ix.com"), env, url)).headers.get("Set-Cookie")).toBeNull();
});

test("racing sends only fixed words to the counters and plays on when nobody counts them", async () => {
  const url = new URL("/api/activity", base);
  const guest = "__Host-race-guest=" + "a".repeat(64);
  const rows = [], pending = [];
  const ctx = { waitUntil: task => pending.push(task) };
  const env = {
    ACTIVITY: { limit: async ({ key }) => ({ success: key !== "192.0.2.1" }) },
    ACCOUNTS: { countRace: async (...words) => rows.push(words) },
  };
  const request = (body, headers = {}) => {
    const r = new Request(url, { method: "POST", body, headers: {
      cookie: guest, "Content-Type": "text/plain", "Content-Length": String(body.length), ...headers,
    } });
    r.cf = { country: "CA" };
    return r;
  };
  const post = async (body, headers, bindings = env) => (await activity(request(body, headers), bindings, ctx, url)).status;
  for (const [body, cookie] of [["0", guest], ["10", guest + "; " + session], ["first solo spa", guest],
    ["start trial spielberg", session], ["retire private aurelia", guest]]) expect(await post(body, { cookie })).toBe(204);
  for (const body of ["3", "0 0", "start", "start solo", "start solo monza", "crash solo spa", "start demo spa",
    "start solo spa Guest", " 0", "0\n"]) expect(await post(body)).toBe(400);
  expect(await post("0", { cookie: "" })).toBe(401);
  expect(await post("0", { "Content-Type": "application/json" })).toBe(400);
  expect(await post("0", { "Content-Length": "100" })).toBe(400);
  expect(await post("0", { "CF-Connecting-IP": "192.0.2.1" })).toBe(429);
  expect((await activity(new Request(url), env, ctx, url)).status).toBe(405);
  for (const header of ["Sec-GPC", "DNT"]) expect(await post("0", { [header]: "1" })).toBe(204);

  const page = headers => {
    const r = new Request(base + "/?track=spa", { headers });
    r.cf = { country: "FR" };
    return r;
  };
  const opened = { "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document" };
  visit(page({ ...opened, Referer: "https://t.co/private" }), env, ctx);
  visit(page(opened), env, ctx);
  // the hub hides its address, but it is one of our sites.
  visit(page({ ...opened, "Sec-Fetch-Site": "same-site" }), env, ctx);
  for (const headers of [{}, { ...opened, DNT: "1" }, { ...opened, "Sec-Purpose": "prefetch" }]) visit(page(headers), env, ctx);
  await Promise.all(pending);
  expect(rows).toEqual([
    ["play", "racing", "guest", 0, "CA"], ["play", "racing", "member", 10, "CA"], ["race", "first", "solo", "spa", "guest"],
    ["race", "start", "trial", "spielberg", "member"], ["race", "retire", "private", "aurelia", "guest"],
    ["visit", "racing", "FR", "x"], ["visit", "racing", "FR", "direct"], ["visit", "racing", "FR", "internal"],
  ]);
  // the account worker can still be the version before the counters.
  const { warn } = console;
  console.warn = () => {};
  try {
    expect(await post("0", {}, { ...env, ACCOUNTS: {} })).toBe(204);
    await Promise.all(pending);
  } finally {
    console.warn = warn;
  }
});

function storage() {
  const db = new Database(":memory:");
  const sql = { exec(query, ...values) {
    if (query.startsWith("CREATE")) return db.exec(query);
    const rows = db.query(query).all(...values);
    return Object.assign(rows, { one: () => rows[0], toArray: () => rows });
  } };
  return { sql, transactionSync: operation => db.transaction(operation)() };
}

test("large recordings are private per driver, immutable and split into bounded rows", async () => {
  const two = new DriverSaves({ storage: storage() });
  const state = { storage: storage() };
  const first = new DriverSaves(state);
  first.ctx = state;
  const bytes = new Uint8Array(2300123);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 17) % 233;
  const run = { id: "r1", time: 33.42 };
  expect(first.save(run, bytes.buffer)).toBe(201);
  expect(first.save(run, bytes.buffer)).toBe(204);
  expect(first.save({ ...run, time: 3 }, bytes.buffer)).toBe(409);
  expect(first.list()).toEqual([run]);
  expect(first.sql.exec("SELECT COUNT(*) AS n FROM recordings").one().n).toBe(5);
  expect(two.list()).toEqual([]);
  expect(two.read(run.id)).toBeNull();
  const url = new URL("/api/runs/r1", base);
  const get = (cookie, number) => history(new Request(url, { headers: { cookie, "X-Driver-Number": number } }), {
    ACCOUNTS: { profile: async () => ({ number: 82 }) },
    SAVES: { getByName: key => key === "driver:82" ? first : two },
  }, url);
  expect((await get("", 82)).status).toBe(401);
  expect((await get(session, 1)).status).toBe(409);
  const response = await get(session, 82);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
});

test("room upgrades use the verified profile and reject anonymous or off-site requests", async () => {
  const url = new URL("/api/room/quick/spa/gt", base);
  const queue = new RaceQueue();
  const kv = new Map();
  kv.put = kv.set;
  queue.ctx = { storage: { kv } };
  const env = {
    CONNECTIONS: { limit: async () => ({ success: true }) },
    ACCOUNTS: { profile: async () => ({ name: "Cedar", number: 7 }) },
    QUEUES: { getByName(key) { expect(key).toBe("public"); return queue; } },
    ROOMS: { getByName(id) { return { fetch(_, { headers }) {
      const data = JSON.parse(headers.get("X-Grid"));
      expect(data.id).toBe(id);
      expect(data.driver.id).toBe("driver:7");
      expect(data.driver.name).toBe("Cedar");
      expect(data.driver.session).not.toBe("e".repeat(64));
      expect(data.match).toEqual({ circuit: "spa", formula: false, quick: true });
      return new Response(id);
    } }; } },
  };
  const join = (origin, cookie) => connect(new Request(url, { headers: {
    origin, cookie, Upgrade: "websocket", "X-Grid": "forged",
  } }), env, url);
  expect((await join("https://another.test", session)).status).toBe(403);
  expect((await join(base, "")).status).toBe(401);
  const id = await (await join(base, session)).text();
  expect(id).toMatch(/^[A-HJ-NP-Z2-9]{7}$/);
  expect(await (await join(base, session)).text()).toBe(id);
  queue.release("another");
  expect(queue.next()).toBe(id);
  queue.release(id);
  expect(queue.ctx.storage.kv.size).toBe(0);
});

test("all road models share one public queue and private hosts bypass it", async () => {
  for (const model of ["gt3", "touring", "m3", "g63", "mcqueen", "tow-mater", "guido"]) {
    for (const quick of [false, true]) {
      const url = new URL("/api/room/" + (quick ? "quick" : "host") + "/spielberg/" + model, base);
      let visited = false;
      const env = {
        CONNECTIONS: { limit: async () => ({ success: true }) },
        ACCOUNTS: { profile: async () => ({ name: "Cedar", number: 7 }) },
        QUEUES: { getByName(id) {
          expect(id).toBe("public");
          visited = true;
          return { next: () => "ABCD567" };
        } },
        ROOMS: { getByName() { return { fetch(_, { headers }) {
          const { match } = JSON.parse(headers.get("X-Grid"));
          expect(match).toEqual({ circuit: "spielberg", formula: false, model, quick });
          return new Response("joined");
        } }; } },
      };
      const request = new Request(url, { headers: { origin: base, cookie: session, Upgrade: "websocket" } });
      expect(await (await connect(request, env, url)).text()).toBe("joined");
      expect(visited).toBe(quick);
    }
  }
});

test("a room opens on every circuit of the game and on no other", async () => {
  const ask = async circuit => {
    const url = new URL("/api/room/host/" + circuit + "/gt3", base);
    const env = {
      CONNECTIONS: { limit: async () => ({ success: true }) },
      ACCOUNTS: { profile: async () => ({ name: "Cedar", number: 7 }) },
      ROOMS: { getByName: () => ({ fetch: (_, { headers }) => new Response(JSON.parse(headers.get("X-Grid")).match.circuit) }) },
    };
    const answer = await connect(new Request(url, { headers: { origin: base, cookie: session, Upgrade: "websocket" } }), env, url);
    return answer.ok ? answer.text() : answer.status;
  };
  expect(await ask("suzuka")).toBe("suzuka");
  expect(await ask("monza")).toBe(404);
});

test("a race saved by an earlier car model closes its room instead of failing on every wake", async () => {
  const { RaceRoom } = await import("./room.js");
  const roads = [];
  const wake = async length => {
    const room = { id: "ABCD567", circuit: "spa", formula: false, model: "gt3", quick: true, phase: "results", players: [] };
    const kv = new Map([["race", { room, frame: new Float32Array(length) }]]);
    const closed = [], released = [];
    const ws = { readyState: WebSocket.OPEN, close: code => closed.push(code), deserializeAttachment: () => ({ id: "guest" }) };
    let awake;
    const ctx = { storage: { kv, deleteAlarm: async () => {} }, getWebSockets: () => [ws], waitUntil() {},
      blockConcurrencyWhile: task => (awake = task()) };
    const env = { QUEUES: { getByName: id => ({ release: async () => released.push(id) }) },
      ASSETS: { fetch: async file => roads.push(new URL(file).pathname) } };
    const result = { room: new RaceRoom(ctx, env), kv, closed, released };
    await awake;
    return result;
  };
  const same = await wake(8);
  expect(restored).toHaveLength(1);
  expect(same.room.room.id).toBe("ABCD567");
  expect(same.closed).toEqual([]);
  const older = await wake(4);
  expect(older.closed).toEqual([4000]);
  expect(older.released).toEqual(["public"]);
  expect(older.kv.size).toBe(0);
  const late = await older.room.fetch(new Request(base, { headers: { "X-Grid": JSON.stringify({ driver: { id: "guest" } }) } }));
  expect(late.status).toBe(404);
  expect(roads).toEqual(["/deck/roads/spa.road", "/deck/roads/spa.road"]);
});

test("a failed track change keeps the previous road playable and the private grid survives sleep", async () => {
  const { RaceRoom } = await import("./room.js");
  const room = { id: "ABCD567", circuit: "spa", formula: true, quick: false, phase: "lobby",
    players: [{ id: "guest", name: "Guest", number: null, ready: true, away: 0 }] };
  const sent = [];
  const ws = { readyState: WebSocket.OPEN, send: data => sent.push(JSON.parse(data)), deserializeAttachment: () => ({ id: "guest" }) };
  let saved = { room }, awake;
  const kv = { get: () => structuredClone(saved), put: (_, value) => { saved = structuredClone(value); } };
  const ctx = { storage: { kv }, getWebSockets: () => [ws], blockConcurrencyWhile: task => (awake = task()) };
  const env = { ASSETS: { async fetch(file) {
    if (file.pathname === "/deck/roads/suzuka.road") throw Error("offline");
    return file.pathname;
  } } };
  const race = new RaceRoom(ctx, env);
  await awake;
  await race.webSocketMessage(ws, JSON.stringify(["circuit", "suzuka"]));
  expect(sent.at(-2).type).toBe("road-error");
  expect(sent.at(-1).circuit).toBe("spa");
  expect(sent.at(-1).roster[0].ready).toBeFalse();
  expect(race.road).toBe("/deck/roads/spa.road");
  await race.webSocketMessage(ws, JSON.stringify(["circuit", "spielberg"]));
  race.webSocketMessage(ws, JSON.stringify(["ai", "club", 1]));
  race.webSocketMessage(ws, JSON.stringify(["move", 1, 0, 3]));
  const resumed = new RaceRoom(ctx, env);
  await awake;
  expect(resumed.road).toBe("/deck/roads/spielberg.road");
  expect(resumed.room.ai).toEqual(["club"]);
  expect(resumed.room.revision).toBe(4);
  expect(resumed.room.order).toEqual([1, 0]);
  resumed.webSocketMessage(ws, JSON.stringify(["ai", "club", "fill"]));
  expect(resumed.room.order.length).toBe(20);
  resumed.webSocketMessage(ws, JSON.stringify(["clear-ai"]));
  expect(resumed.room.order).toEqual([0]);
  expect(resumed.room.ai).toEqual([]);
});

test("private rooms keep connected drivers, then save just the setup after the reconnect window", async () => {
  const { RaceRoom } = await import("./room.js");
  const kv = new Map();
  kv.put = kv.set;
  const ctx = { storage: { kv, setAlarm: async () => {}, deleteAlarm: async () => {} }, waitUntil() {} };
  const race = new RaceRoom(ctx, {});
  const driver = { id: "guest", away: 0 };
  const old = Date.now() - 660000;
  race.room = { id: "ABCD567", phase: "lobby", since: old, quick: false, circuit: "spa",
    model: "gt3", ai: ["pro", "club"], players: [driver], order: [2, 0, 1] };
  race.links.set(driver.id, {});
  await race.alarm();
  expect(race.room.phase).toBe("lobby");
  race.room.phase = "results";
  await race.alarm();
  expect(race.room.phase).toBe("results");
  race.links.clear();
  race.room.phase = "race";
  race.room.raceId = "active";
  race.frame = new Float32Array(8);
  driver.away = Date.now() - 60000;
  await race.alarm();
  expect(race.room.raceId).toBe("active");
  driver.away = Date.now() - 121000;
  await race.alarm();
  expect(race.room).toMatchObject({ id: "ABCD567", phase: "lobby", players: [], circuit: "spa", model: "gt3", ai: ["club", "pro"] });
  expect(race.room.order).toBeUndefined();
  expect(kv.get("race").frame).toBeNull();
  expect(race.room.raceId).toBeUndefined();
  race.room.since = old;
  await race.alarm();
  expect(kv.size).toBe(0);
});

test("late controls that arrive together keep a driver in the race, and a flood does not", async () => {
  const { RaceRoom } = await import("./room.js");
  const drive = messages => {
    const driver = { id: "guest", name: "Guest", number: null, ready: false, away: 0 };
    const room = { id: "ABCD567", circuit: "spa", formula: false, quick: false, phase: "race", players: [driver], since: Date.now() };
    const closed = [];
    const ws = { readyState: WebSocket.OPEN, send() {}, close: code => closed.push(code), deserializeAttachment: () => ({ id: "guest" }) };
    const ctx = { storage: { kv: new Map([["race", { room }]]), deleteAlarm: async () => {} }, getWebSockets: () => [ws],
      waitUntil() {}, blockConcurrencyWhile() {} };
    const race = new RaceRoom(ctx, {});
    race.kv.put = race.kv.set;
    race.ctx = ctx;
    race.frame = new Float32Array(8);
    race.sim = { control() {}, retire() {}, snapshot: () => race.frame };
    for (let i = 1; i <= messages; i++) race.webSocketMessage(ws, JSON.stringify(["drive", i, 0, 1, false]));
    return closed;
  };
  expect(drive(120)).toEqual([]);
  expect(drive(400)).toEqual([1008]);
});

test("a controller has its own origin, connection budget and temporary room without driver credentials", async () => {
  let id, budget = true;
  const env = {
    PAIRINGS: { limit: async () => ({ success: budget }) },
    WHEELS: { getByName(code) { return { fetch(url, { headers }) {
      id = code;
      expect(code).toMatch(/^\d{6}$/);
      expect(new URL(url).origin).toBe(base);
      expect(url.endsWith("/" + code)).toBeTrue();
      expect([...headers.keys()]).toEqual(["upgrade"]);
      return new Response();
    } }; } },
  };
  async function start(path, origin = base, upgrade = "websocket") {
    const url = new URL("/api/controller/" + path, base);
    return (await controller(new Request(url, { headers: {
      origin, upgrade, Cookie: session, Authorization: "none", "X-Grid": "ignored",
    } }), env, url)).status;
  }
  const launcher = "http://127.0.0.1:8794";
  expect(await start("host", "https://another.test")).toBe(403);
  expect(await start("host", "null")).toBe(403);
  expect(await start("host?x=1")).toBe(403);
  expect(await start("host", base, "http")).toBe(403);
  expect(await start("phone/1234567")).toBe(403);
  expect(await start("phone/123456", launcher)).toBe(403);
  expect(await start("host", launcher)).toBe(200);
  expect(await start("host")).toBe(200);
  const code = id;
  expect(await start("phone/" + code)).toBe(200);
  expect(id).toEqual(code);
  budget = false;
  expect(await start("host")).toBe(429);
});

test("only finite driving axes and context-appropriate commands are valid", () => {
  const input = { type: "input", mode: "drive", stamp: 321, x: -0.2, y: 1, lookX: 0, lookY: 0, rear: false };
  expect(validInput(input)).toBeTrue();
  expect(validInput({ ...input, action: "camera" })).toBeTrue();
  expect(validInput({ ...input, mode: "menu", action: "select" })).toBeTrue();
  for (const patch of [{ x: NaN }, { y: null }, { y: 1.001 }, { lookX: Infinity }, { rear: 1 },
    { mode: "flight" }, { stamp: -1 }, { action: "account" }, { action: "select" },
    { mode: "menu", action: "pause" }, { mode: "off", action: "select" }])
    expect(validInput({ ...input, ...patch })).toBeFalsy();
});

test("phone confirmation, hibernation and timeout release both sockets and discard the invitation", () => {
  let alarm;
  const socket = state => ({
    state, sent: [], readyState: WebSocket.OPEN,
    serializeAttachment(data) { this.state = structuredClone(data); },
    deserializeAttachment() { return structuredClone(this.state); },
    send(data) { this.sent.push(JSON.parse(data)); },
    close() { this.readyState = WebSocket.CLOSED; },
  });
  const expires = Date.now() + 6000;
  const host = socket({ host: true, expires, token: crypto.randomUUID() });
  const phone = socket({ host: false, expires });
  const ctx = {
    getWebSockets: () => [host, phone],
    storage: { setAlarm(time) { alarm = time; }, deleteAlarm() { alarm = null; } },
    waitUntil() {},
  };
  function resume() {
    const wheel = new RaceWheel(ctx);
    wheel.ctx = ctx;
    return wheel;
  }
  let wheel = resume();
  wheel.webSocketMessage(phone, JSON.stringify({ type: "pair" }));
  expect(host.sent[0].type).toBe("confirm");
  expect(host.sent[0].pin).toBe(phone.sent[0].pin);
  wheel.webSocketMessage(host, JSON.stringify({ type: "accept", pin: "wrong" }));
  expect(host.state.linked).toBeUndefined();
  wheel = resume();
  wheel.webSocketMessage(host, JSON.stringify({ type: "accept", pin: phone.sent[0].pin }));
  expect(host.state.token).toBeUndefined();
  expect(phone.state.pin).toBeUndefined();
  expect(phone.sent.at(-1)).toEqual({ type: "connected" });
  expect(alarm).toBeGreaterThan(Date.now());
  wheel = resume();
  wheel.webSocketMessage(phone, JSON.stringify({
    type: "input", mode: "drive", stamp: 1, x: 0, y: 1, lookX: 0, lookY: 0, rear: false, untrusted: "drop",
  }));
  expect(host.sent.at(-1).y).toBe(1);
  expect(host.sent.at(-1).untrusted).toBeUndefined();
  phone.state.expires = Date.now() - 1;
  resume().alarm();
  expect(host.sent.at(-1).type).toBe("disconnected");
  expect(phone.readyState).toBe(WebSocket.CLOSED);
  expect(alarm).toBeNull();
});
