import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import QRCode from "qrcode";

let dir, worker, base;
const sockets = new Set();

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "phone-rooms-"));
  const reservation = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const port = String(reservation.port);
  base = "http://127.0.0.1:" + port;
  await reservation.stop(true);

  // snapshot the relay so wrangler won't restart open sockets on unrelated project edits.
  const build = await Bun.build({
    entrypoints: [join(import.meta.dir, "rooms.js")],
    external: ["cloudflare:workers"],
    outdir: dir,
  });
  if (!build.success) throw new AggregateError(build.logs, "could not bundle phone relay");

  // use a disposable worker with real sqlite storage and websocket upgrades.
  // only this test fixture can inspect a pending qr or advance a deadline.
  await Bun.write(join(dir, "fixture.mjs"), `
    import { PhoneRooms as Relay } from "./rooms.js";
    export class PhoneRooms extends Relay {
      async fetch(req) {
        const path = new URL(req.url).pathname;
        if (path === "/token" || path === "/expire") {
          const code = await req.text();
          const host = this.pending(null, code);
          const invite = this.clients.get(host);
          if (path === "/token") return new Response(invite.token);
          this.save(host, { ...invite, expires: Date.now() - 1 });
          await this.ctx.storage.setAlarm(Date.now());
          return new Response();
        }
        return super.fetch(req);
      }
    }
    export default { fetch(req, env) {
      if (new URL(req.url).pathname === "/ready") return new Response("ready");
      return env.ROOMS.get(env.ROOMS.idFromName("beta")).fetch(req);
    }};
  `);
  await Bun.write(join(dir, "wrangler.json"), JSON.stringify({
    name: "phone-rooms-test", main: "fixture.mjs", compatibility_date: "2026-06-01",
    durable_objects: { bindings: [{ name: "ROOMS", class_name: "PhoneRooms" }] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["PhoneRooms"] }],
  }));
  worker = Bun.spawn([
    join(import.meta.dir, "node_modules/.bin/wrangler"), "dev", "--local",
    "--ip", "127.0.0.1", "--port", port, "--inspector-port", "0",
    "--show-interactive-dev-session=false", "--log-level", "error",
  ], {
    cwd: dir, env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdout: "ignore", stderr: "inherit",
  });
  // the first start of a fresh copy of the packages took longer than 45 seconds on a busy machine.
  for (let i = 0; i < 1150 && worker.exitCode === null; i++) {
    const ready = await fetch(base + "/ready").catch(() => null);
    if (ready && await ready.text() === "ready") return;
    await Bun.sleep(100);
  }
  throw Error("local rooms worker did not start");
}, 120000);

afterEach(() => {
  for (const socket of sockets) socket.close();
  sockets.clear();
});

afterAll(async () => {
  if (worker) {
    worker.kill();
    await worker.exited;
  }
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function open(path, grant) {
  const headers = grant ? { "x-qr-token": grant } : {};
  const socket = new WebSocket(base.replace("http:", "ws:") + path, { headers });
  sockets.add(socket);
  const messages = new ReadableStream({
    start(controller) {
      socket.onmessage = ({ data }) => controller.enqueue(JSON.parse(data));
      socket.onclose = () => controller.close();
    },
  }).getReader();
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(Error("upgrade denied"));
  });
  return {
    send: (type, data) => socket.send(JSON.stringify({ type, ...data })),
    next: async () => (await messages.read()).value,
    close: () => socket.close(),
  };
}

function post(path, body) {
  return fetch(base + path, { method: "POST", body });
}

async function invite() {
  const host = await open("/host");
  host.send("invite");
  const { type, url, qr, code, expires } = await host.next();
  expect(type).toBe("invite");
  expect(url).toBe(base + "/controller/");
  expect(/^\d{6}$/.test(code)).toBe(true);
  expect(expires - Date.now()).toBeWithin(110000, 120001);
  const token = await (await post("/token", code)).text();
  expect(/^[\w-]{32}$/.test(token)).toBe(true);
  const svg = await QRCode.toString(url + "#token=" + token, { type: "svg", width: 480, margin: 4 });
  expect(qr === "data:image/svg+xml;base64," + btoa(svg)).toBe(true);
  return { host, code, token };
}

async function claim(token) {
  return (await post("/claim", JSON.stringify({ token }))).status;
}

test("independent rooms accept qr or manual pairing and route validated controls and map data", async () => {
  const a = await invite();
  const b = await invite();
  expect(a.code !== b.code && a.token !== b.token).toBe(true);
  expect(await claim(undefined)).toBe(403);
  expect(await claim(a.token)).toBe(204);
  const first = await open("/phone", a.token);
  const second = await open("/phone");
  first.send("pair", { token: a.token });
  second.send("pair", { code: b.code });
  for (const ws of [first, second, a.host, b.host]) expect(await ws.next()).toEqual({ type: "connected" });
  expect(await claim(a.token)).toBe(403);
  expect(await claim(b.token)).toBe(403);
  await expect(open("/phone", a.token)).rejects.toThrow("upgrade denied");
  const frame = { x: 0.25, y: 1, brake: false, rear: false, pitch: 0, lookX: 0, lookY: -0.5 };
  first.send("input", { frame: { ...frame, x: 2 } });
  first.send("input", { frame: { ...frame, unknown: "field" } });
  first.send("input", { frame });
  expect(await a.host.next()).toEqual({ type: "input", frame });
  first.send("input", { frame: { ...frame, action: "rate99" } });
  for (const action of ["faster", "slower", "normal"]) {
    first.send("input", { frame: { ...frame, action } });
    expect(await a.host.next()).toEqual({ type: "input", frame: { ...frame, action } });
  }
  const state = { mode: "drive", speed: 48, map: "data:image/webp;base64," + "a".repeat(110000) };
  b.host.send("state", { state });
  expect((await second.next()).state.map === state.map).toBe(true);
  first.send("heartbeat");
  expect(await first.next()).toEqual({ type: "heartbeat" });
  first.close();
  expect(await a.host.next()).toEqual({ type: "disconnected" });
  second.send("heartbeat");
  expect(await second.next()).toEqual({ type: "heartbeat" });
  b.host.send("disconnect");
  expect(await second.next()).toBeUndefined();
});

test("a controller-only grant cannot use a manual code or a different invitation", async () => {
  const a = await invite();
  const b = await invite();
  for (const data of [{ code: a.code }, { token: b.token }, { token: a.token, code: b.code }]) {
    const phone = await open("/phone", a.token);
    phone.send("pair", data);
    expect((await phone.next()).type).toBe("expired");
    expect(await phone.next()).toBeUndefined();
  }
  expect(await claim(a.token)).toBe(204);
  expect(await claim(b.token)).toBe(204);
});

test("expiry invalidates outstanding grants and shuts the host invitation", async () => {
  const { host, code, token } = await invite();
  const phone = await open("/phone", token);
  await post("/expire", code);
  expect(await host.next()).toEqual({ type: "expired" });
  expect(await claim(token)).toBe(403);
  phone.send("pair", { token });
  expect((await phone.next()).type).toBe("expired");
});

test("manual attempts are bounded across reconnects and never disable qr pairing", async () => {
  const { code, token } = await invite();
  const wrong = code === "000000" ? "000001" : "000000";
  for (let i = 0; i < 6; i++) {
    const phone = await open("/phone");
    phone.send("pair", { code: i === 5 ? code : wrong });
    expect((await phone.next()).type).toBe(i < 4 ? "pair" : "expired");
  }
  const scan = await open("/phone", token);
  scan.send("pair", { token });
  expect(await scan.next()).toEqual({ type: "connected" });
  // fewer than 1024 characters, but more than 1024 utf-8 bytes.
  scan.send("input", { frame: "é".repeat(512) });
  expect(await scan.next()).toBeUndefined();
});

test("only one of two scans connects and an idle controller releases the game", async () => {
  const { host, token } = await invite();
  const phones = await Promise.all([open("/phone", token), open("/phone", token)]);
  for (const phone of phones) phone.send("pair", { token });
  const results = await Promise.all(phones.map(phone => phone.next()));
  expect(results.map(msg => msg.type).sort()).toEqual(["connected", "expired"]);
  expect(await host.next()).toEqual({ type: "connected" });
  expect(await host.next()).toEqual({ type: "disconnected" });
  for (const phone of phones) expect(await phone.next()).toBeUndefined();
}, 20000);
