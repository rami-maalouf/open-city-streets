import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { publicPlayer } from "./accounts.js";
import { acceptProfile, digest, gameLink, gameOrigin, hubOrigin, hubPlayer, linkProfile, placeLink } from "./hub-profile.js";
import { worldPages } from "./worlds.js";

mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {} }));
const { linkRacing, RacingAccounts, raceOrigin } = await import("./racing-account.js");

const game = "https://playthe6ix.com";
const hub = "https://opencitystreets.com";
const migrations = [];
for (const file of ["0001_better_auth", "0002_players", "0003_driver_profiles", "0005_world_activity", "0006_hub_profiles", "0009_racing_sessions"]) {
  migrations.push(await Bun.file(import.meta.dir + "/migrations/" + file + ".sql").text());
}

function fixture(db) {
  db.exec("PRAGMA foreign_keys = ON");
  for (const migration of migrations) db.exec(migration);
  db.exec(`
    INSERT INTO user(id, name, email, emailVerified, createdAt, updatedAt)
      VALUES ('private-user', 'Alice', 'alice@example.invalid', 1, 1, 1);
    INSERT INTO players(id, auth_user_id, name) VALUES ('private-player', 'private-user', 'Driver 101');
    INSERT INTO session(id, expiresAt, token, createdAt, updatedAt, userId)
      VALUES ('private-session', strftime('%Y-%m-%dT%H:%M:%fZ','now','+1 day'), 'private-token', 1, 1, 'private-user');
  `);
  const PLAYERS = {
    batch: db.transaction(statements => statements.map(statement => statement.run())),
    prepare(sql) {
      const query = db.prepare(sql);
      return {
        run: () => query.run(),
        bind: (...args) => ({ run: () => query.run(...args), first: () => query.get(...args) }),
      };
    },
  };

  async function issue(next = "/worlds/beirut/") {
    const response = await linkProfile(PLAYERS, hub, "private-session", next);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("referrer-policy")).toBe("origin");
    const html = await response.text();
    const policy = response.headers.get("content-security-policy");
    // the form crosses origins and its redirect must be allowed back to the game.
    expect(policy).toContain("form-action 'self' " + hub + ";");
    expect(policy).toContain("script-src 'nonce-" + html.match(/nonce="([^"]+)"/)[1] + "'");
    expect(html).toContain('<form action="' + hub + '/account/link" method="post">');
    expect(html).not.toMatch(/private-|alice@example/);
    return html.match(/name="code" value="([a-f0-9]{64})"/)[1];
  }

  function accept(code, { url = hub + "/account/link", headers, method = "POST" } = {}) {
    const body = "code=" + code;
    return acceptProfile(new Request(url, {
      method, body: method === "POST" ? body : null, headers: {
        Origin: game, "Content-Type": "application/x-www-form-urlencoded", "Content-Length": String(body.length),
        ...headers,
      },
    }), { PLAYERS });
  }
  async function read(cookie) {
    const result = await hubPlayer(new Request(hub + "/api/player", { headers: { Cookie: cookie } }), { PLAYERS });
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(result.headers.has("access-control-allow-origin")).toBe(false);
    expect(result.headers.has("set-cookie")).toBe(false);
    return result.json();
  }
  const env = {
    PLAYERS, ACCOUNT_ORIGIN: game, RACE_ORIGIN: "http://localhost:9090",
    NAME_CLAIMS: { limit: async () => ({ success: true }) },
    DRIVES: { getByName: () => ({ fetch: async () => new Response() }) },
  };
  const service = Object.assign(Object.create(RacingAccounts.prototype), { env, ctx: { waitUntil() {} } });
  async function ticket() {
    const response = await linkRacing(env, new URL(game), "private-session");
    const html = await response.text();
    expect(html).toContain('action="https://race.opencitystreets.com/account/link"');
    expect(html).not.toMatch(/private-|alice@example/);
    return html.match(/name="code" value="([a-f0-9]{64})"/)[1];
  }
  return { issue, accept, read, ticket, service };
}

test("racing grants are single use, separate from the hub and use the same username index", async () => {
  using db = new Database(":memory:");
  const { issue, accept, read, ticket, service } = fixture(db);
  expect(raceOrigin(service.env, new URL("http://localhost:9180"))).toBe("http://localhost:9090");
  expect(raceOrigin(service.env, new URL("https://other.example"))).toBeNull();
  const code = await ticket();
  expect((await accept(code)).headers.has("set-cookie")).toBe(false);
  const profileCode = await issue();
  expect(await service.redeem(profileCode)).toBeNull();
  const profile = (await accept(profileCode)).headers.get("set-cookie").split(";")[0];
  expect(await service.profile(profile.split("=")[1])).toBeNull();
  expect(await service.profile(code)).toBeNull();
  const results = await Promise.all([service.redeem(code), service.redeem(code)]);
  const keys = results.filter(Boolean);
  expect(keys).toHaveLength(1);
  const [key] = keys;
  expect(key).not.toBe(code);
  expect(await service.profile(key)).toEqual({ name: "Driver 101", number: 1, username: null });
  expect(await service.connected(key)).toBeNull();
  expect(await service.connected(await digest(key))).toEqual(await service.profile(key));
  expect(await service.redeem(key)).toBeNull();
  expect((await service.claim(key, "admin", 1)).status).toBe(409);
  expect((await service.claim(key, "Guest 123", 1)).status).toBe(400);
  expect((await service.claim(key, "FastOne", 2)).status).toBe(409);
  expect((await service.claim(key, "FastOne", 1)).status).toBe(200);
  expect((await read(profile)).player.username).toBe("FastOne");
  db.exec(`INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt) VALUES ('b','b','b@test.invalid',1,1,1);
    INSERT INTO players(id,auth_user_id,name) VALUES ('other','b','Driver 102');
    UPDATE driver_profiles SET username='Reserved' WHERE player_id='other';`);
  expect((await service.claim(key, "rEserved", 1)).status).toBe(409);
  expect((await service.profile(key)).username).toBe("FastOne");
  await service.revoke(key);
  expect(await service.connected(await digest(key))).toBeNull();
  expect((await service.claim(key, "Changed")).status).toBe(401);
  expect(await service.profile(key)).toBeNull();
  expect((await read(profile)).player.username).toBe("FastOne");
});

test("production handoff origins and game destinations are fixed, local overrides stay on loopback", () => {
  const env = { ACCOUNT_ORIGIN: game, HUB_ORIGIN: "http://localhost:9182", GAME_ORIGIN: "http://localhost:9180" };
  expect(hubOrigin(new URL(game), env)).toBe(hub);
  expect(gameOrigin(new URL(hub), env)).toBe(game);
  expect(hubOrigin(new URL("https://elsewhere.example"), env)).toBeNull();
  expect(hubOrigin(new URL(env.GAME_ORIGIN), env)).toBe(env.HUB_ORIGIN);
  expect(gameOrigin(new URL(env.HUB_ORIGIN), env)).toBe(env.GAME_ORIGIN);
  for (const [next, slug] of worldPages) expect(gameLink("/" + slug)).toBe(next);
  expect(gameLink("/account")).toBe("/cities/");
  expect(gameLink("/toronto")).toBe("/play/");
  for (const path of ["/unknown", "//elsewhere.example", "/dubai?next=/play/", "/../play"]) expect(gameLink(path)).toBeNull();
  expect(placeLink("/beirut/kassir-sweets")).toBe("/worlds/beirut/?online=0&start=kassir-sweets");
  for (const path of ["/beirut", "/toronto/union", "/account/link", "/beirut/a/b", "/beirut/A&online=1", "//elsewhere.example/beirut/x", "/beirut/..", "/beirut/" + "a".repeat(61)])
    expect(placeLink(path)).toBeNull();
});

test("a profile code works once, rotates into a private cookie and reveals only the live public driver", async () => {
  using db = new Database(":memory:");
  const { issue, accept, read } = fixture(db);
  const code = await issue();
  const digest = () => db.query("SELECT digest FROM hub_profiles").get().digest;
  const pending = digest();
  expect(pending).not.toBe(code);
  expect(await read("__Host-ocs-profile=" + code)).toEqual({ player: null });
  const responses = await Promise.all([accept(code), accept(code)]);
  const created = responses.filter(r => r.headers.has("set-cookie"));
  expect(created.length).toBe(1);
  const response = created[0];
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(game + "/worlds/beirut/");
  expect(response.headers.get("cache-control")).toContain("no-store");
  const header = response.headers.get("set-cookie");
  expect(header).toMatch(/^__Host-ocs-profile=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure$/);
  expect(header).not.toContain(code);
  expect(header).not.toContain("private-");
  const cookie = header.split(";")[0];
  expect(digest()).not.toBe(cookie.split("=")[1]);
  expect(digest()).not.toBe(pending);
  expect(await read("__Host-ocs-profile=" + digest())).toEqual({ player: null });
  expect(await read(cookie)).toEqual({ player: publicPlayer({ name: "Driver 101", username: null, number: 1 }) });
  db.exec("UPDATE driver_profiles SET username = 'Corniche'");
  expect(await read("other=value; " + cookie)).toEqual({ player: { name: "Corniche", username: "Corniche", number: 1 } });
  expect((await accept(cookie.split("=")[1])).headers.has("set-cookie")).toBe(false);
});

test("foreign, malformed and redirected submissions cannot consume a valid profile ticket", async () => {
  using db = new Database(":memory:");
  const { issue, accept } = fixture(db);
  const code = await issue("//elsewhere.example/steer");
  for (const options of [
    { headers: { Origin: "https://elsewhere.example" } }, { headers: { Origin: "null" } },
    { url: "https://elsewhere.example/account/link" }, { url: hub + "/account/link?next=/play/" }, { method: "GET" },
  ]) expect((await accept(code, options)).status).toBe(403);
  for (const headers of [{ "Content-Length": "129" }, { "Content-Type": "application/json" }]) {
    expect((await accept(code, { headers })).status).toBe(400);
  }
  expect((await accept("malformed")).status).toBe(400);
  const response = await accept(code);
  expect(response.headers.has("set-cookie")).toBe(true);
  expect(response.headers.get("location")).toBe(game + "/account/");
});

test.each([
  ["sign-out", "DELETE FROM session"],
  ["ban", "UPDATE user SET banned = 1"],
  ["loss of verification", "UPDATE user SET emailVerified = 0"],
  ["session expiry", "UPDATE session SET expiresAt = '2001-01-01T00:00:00.000Z'"],
  ["ticket and cookie expiry", "UPDATE hub_profiles SET expires_at = unixepoch()"],
])("%s revokes pending codes and existing profile access", async (reason, invalidate) => {
  using db = new Database(":memory:");
  const { issue, accept, read, ticket, service } = fixture(db);
  const key = await service.redeem(await ticket());
  const raceCode = await ticket();
  const cookie = (await accept(await issue("/play/"))).headers.get("set-cookie").split(";")[0];
  const pending = await issue();
  expect((await read(cookie)).player.number).toBe(1);
  db.exec(invalidate);
  if (invalidate.includes("hub_profiles")) db.exec(invalidate.replace("hub_profiles", "racing_sessions"));
  expect(await service.profile(key)).toBeNull();
  expect(await service.redeem(raceCode)).toBeNull();
  expect((await service.claim(key, "Expired")).status).toBe(401);
  if (reason === "sign-out") expect(db.query("SELECT count(*) FROM hub_profiles").values()).toEqual([[0]]);
  expect(await read(cookie)).toEqual({ player: null });
  const response = await accept(pending);
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(hub + "/account");
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(response.headers.get("cache-control")).toContain("no-store");
});
