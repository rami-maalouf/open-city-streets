import { expect, mock, test } from "bun:test";
import { Database } from "bun:sqlite";
import { account, history, link } from "./drivers.js";

mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {} }));
const { DriverSaves } = await import("./saves.js");
const { connect, RaceQueue } = await import("./join.js");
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
    QUEUES: { getByName(key) { expect(key).toBe("spa/gt"); return queue; } },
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
