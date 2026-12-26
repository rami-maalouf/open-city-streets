import { expect, setDefaultTimeout, test } from "bun:test";
import { Database } from "bun:sqlite";
import { betterAuth } from "better-auth";
import { authenticate, currentPlayer, publicPlayer } from "./accounts.js";
import { accountOptions } from "./auth-config.js";

// the keys of the provider take their time while other work fills the machine.
setDefaultTimeout(30000);

// stand in for the identity provider only. exercise the real oauth state,
// secure cookies, token exchange, migrations and session lookup over https.
async function provider(client, nonce) {
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const keys = await crypto.subtle.generateKey({
    ...algorithm, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]),
  }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: "RS256", typ: "JWT", kid: "fixture" });
  const profile = encode({
    sub: "test-driver", iss: "https://accounts.google.com", aud: client, nonce, iat: now, exp: now + 300,
    name: "Test Driver", email: "driver@example.invalid", email_verified: true,
  });
  const input = header + "." + profile;
  const signature = await crypto.subtle.sign(algorithm, keys.privateKey, Buffer.from(input));
  const idToken = input + "." + Buffer.from(signature).toString("base64url");
  return async url => {
    if (String(url) === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "test", token_type: "Bearer", expires_in: 300, id_token: idToken });
    }
    if (String(url) === "https://www.googleapis.com/oauth2/v3/certs") {
      return Response.json({ keys: [{ ...jwk, kid: "fixture", use: "sig" }] });
    }
    throw Error("unexpected provider request");
  };
}

async function accountStore(db) {
  for (const name of ["0001_better_auth", "0002_players", "0003_driver_profiles", "0005_world_activity"]) {
    db.exec(await Bun.file(import.meta.dir + "/migrations/" + name + ".sql").text());
  }
  // bun sqlite drives better auth, with the d1 statement interface for player lookup.
  const prepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = prepare(sql);
    statement.bind = (...args) => ({ first: () => statement.get(...args), run: () => statement.run(...args) });
    return statement;
  };
}

test.each([
  ["/play/?start=union", "toronto"],
  ["/worlds/san-francisco/", "san-francisco"],
  ["/cities/", null],
  ["/race/", null],
])("google callback establishes an https session and returns to %s", async (next, world) => {
  const origin = "https://game.example.test";
  using db = new Database(":memory:");
  await accountStore(db);
  const env = {
    ACCOUNT_ORIGIN: origin, PLAYERS: db, DRIVES: {}, BETTER_AUTH_SECRET: crypto.randomUUID(),
    GOOGLE_CLIENT_ID: "test.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "fixture",
  };
  const callbackURL = "/account/?next=" + encodeURIComponent(next);
  const body = JSON.stringify({ provider: "google", callbackURL: callbackURL + "&online=1" });
  const response = await authenticate(new Request(origin + "/api/auth/sign-in/social", {
    method: "POST", body,
    headers: { Origin: origin, "Content-Type": "application/json", "Content-Length": String(body.length) },
  }), env, path => path);
  expect(response.status).toBe(200);
  const { searchParams, hostname } = new URL((await response.json()).url);
  expect(hostname).toBe("accounts.google.com");
  const callback = new URL(searchParams.get("redirect_uri"));
  expect(callback.href).toBe(origin + "/api/auth/callback/google");
  callback.searchParams.set("code", "test-code");
  callback.searchParams.set("state", searchParams.get("state"));
  const cookies = res => res.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  const original = globalThis.fetch;
  let result;
  try {
    globalThis.fetch = await provider(env.GOOGLE_CLIENT_ID, searchParams.get("nonce"));
    result = await authenticate(new Request(callback, { headers: { Cookie: cookies(response) } }), env);
  } finally {
    globalThis.fetch = original;
  }
  expect(result.status).toBe(302);
  expect(new URL(result.headers.get("location"), origin).href).toBe(origin + callbackURL);
  const session = result.headers.getSetCookie().find(c => c.startsWith("__Secure-six-player.session_token="));
  expect(session).toContain("HttpOnly");
  expect(session).toContain("Secure;");
  const auth = betterAuth(accountOptions(env, origin));
  const restored = await auth.api.getSession({ headers: new Headers({ Cookie: cookies(result) }) });
  expect(restored.user.emailVerified).toBe(true);
  expect(restored.user.email).toBe("driver@example.invalid");
  expect(db.query("SELECT signup_world FROM user").get().signup_world).toBe(world);
  const driver = () => currentPlayer(new Request(origin + "/play/", {
    headers: { Cookie: cookies(result) },
  }), env);
  const player = await driver();
  expect(player.sessionId).toBe(restored.session.id);
  expect(await driver()).toEqual(player);
  expect(publicPlayer(player)).toEqual({ username: null, name: player.name, number: 1 });
  const row = db.query("SELECT expiresAt, unixepoch(expiresAt) > unixepoch() AS live FROM session WHERE id = ?").get(player.sessionId);
  expect(row.live).toBe(1);
  expect(row.expiresAt).toBe(restored.session.expiresAt.toISOString());
});

test("only a newly verified account receives an immutable city, independent of actual play", async () => {
  const origin = "https://game.example.test";
  using db = new Database(":memory:");
  await accountStore(db);
  let otp;
  const env = {
    ACCOUNT_ORIGIN: origin, PLAYERS: db, DRIVES: {}, BETTER_AUTH_SECRET: crypto.randomUUID(),
    LOGIN_MAIL: "cloudflare",
    EMAIL: { async send({ text }) { otp = text.match(/Your code is (\d{6})/)[1]; } },
  };
  const auth = betterAuth(accountOptions(env, origin));
  const destination = path => ["/worlds/beirut/", "/worlds/calgary/", "/cities/"].includes(path) ? path : "/play/";
  async function signIn(email, next, wrong = false) {
    await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
    const invalid = otp === "000001" ? "000000" : "000001";
    const body = JSON.stringify({
      email, otp: wrong ? invalid : otp, next, signup_world: "dubai", player_id: "forged",
    });
    return authenticate(new Request(origin + "/api/auth/sign-in/email-otp", {
      method: "POST", body,
      headers: { Origin: origin, "Content-Type": "application/json", "Content-Length": String(body.length) },
    }), env, destination);
  }
  const email = "driver@example.invalid";
  const city = address => db.query("SELECT signup_world FROM user WHERE email = ?").get(address)?.signup_world;
  expect((await signIn(email, "/worlds/calgary/", true)).ok).toBe(false);
  expect(city(email)).toBeUndefined();
  const result = await signIn(email, "/worlds/beirut/");
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ ok: true });
  expect(city(email)).toBe("beirut");
  expect((await signIn(email, "/worlds/calgary/")).ok).toBe(true);
  expect(city(email)).toBe("beirut");
  expect(() => db.run("UPDATE user SET signup_world = 'calgary'")).toThrow();
  const general = "general@example.invalid";
  expect((await signIn(general, "/cities/")).ok).toBe(true);
  expect((await signIn(general, "/worlds/calgary/")).ok).toBe(true);
  expect(city(general)).toBeNull();
  const invalid = "no-city@example.invalid";
  expect((await signIn(invalid, "//outside.example.test/worlds/calgary/")).ok).toBe(true);
  expect(city(invalid)).toBeNull();
  expect(db.query("SELECT count(*) AS n FROM world_plays").get().n).toBe(0);
});

test("founding numbers respect signup order and never get reassigned", async () => {
  using db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrate = async file => db.exec(await Bun.file(import.meta.dir + "/migrations/" + file + ".sql").text());
  await migrate("0001_better_auth");
  await migrate("0002_players");
  function driver(id, time) {
    db.run("INSERT INTO user(id, name, email, emailVerified, createdAt, updatedAt) VALUES (?, ?, ?, 1, ?, ?)",
      id, id, id + "@example.invalid", time, time);
    db.run("INSERT INTO players(id, auth_user_id, name, created_at) VALUES (?, ?, ?, ?)", id, id, id, time);
  }
  driver("later", 2);
  driver("first", 1);
  driver("second", 1);
  await migrate("0003_driver_profiles");
  const profiles = () => db.query("SELECT player_id, number FROM driver_profiles ORDER BY number").values();
  expect(profiles()).toEqual([["first", 1], ["second", 2], ["later", 3]]);
  db.run("DELETE FROM user WHERE id = 'later'");
  driver("new", 3);
  expect(profiles()).toEqual([["first", 1], ["second", 2], ["new", 4]]);
  const claim = db.query("UPDATE OR IGNORE driver_profiles SET username = ? WHERE player_id = ? RETURNING number");
  expect(claim.values("BaySt", "first")).toEqual([[1]]);
  expect(claim.values("King_St", "second")).toEqual([[2]]);
  expect(claim.values("BAYST", "second")).toEqual([]);
  expect(claim.values("King_St", "new")).toEqual([]);
  for (const invalid of ["ok", "King St", "0".repeat(17)]) expect(claim.values(invalid, "new")).toEqual([]);
  expect(claim.values("Queen", "first")).toEqual([[1]]);
  expect(claim.values("bayst", "new")).toEqual([[4]]);
});
