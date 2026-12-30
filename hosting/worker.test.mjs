import { expect, mock, setSystemTime, test } from "bun:test";
import { Database } from "bun:sqlite";
import { betterAuth } from "better-auth";
import { accountOptions } from "./auth-config.js";
import { session } from "./session.js";

// exercise the sign-in page and worker without requiring a staged game.
const gate = await Bun.file(new URL("./gate.html", import.meta.url)).text();
mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {} }));
mock.module("./gate.html", () => ({ default: gate }));
mock.module("./.build/landing.json", () => ({ default: ["/index.html"] }));
mock.module("./.build/media.json", () => ({ default: {} }));
const canonical = "/_shared/" + "a".repeat(64) + ".glb";
mock.module("./.build/shared.json", () => ({ default: {
  aliases: { "/deck/car.glb": canonical },
  objects: { [canonical]: { type: "model/gltf-binary", size: 32, etag: '"' + "a".repeat(64) + '"' } },
} }));
const { default: worker } = await import("./worker.js");

const origin = "https://example.test";
const env = {
  SESSION_KEY: "test".repeat(12),
  ACTIVITY: { limit: async () => ({ success: true }) },
  ASSETS: { async fetch({ pathname }) {
    const game = /^\/(play|worlds\/[a-z-]+)\/index\.html$/.test(pathname);
    return new Response(game ? '<meta charset="utf-8">' + pathname : pathname);
  } },
};

function visit(path, cookie = "") {
  return worker.fetch(new Request(origin + path, { headers: { Cookie: cookie } }), env);
}

const entry = async response => JSON.parse((await response.text()).match(/id="account-state">([^<]+)</)[1]);

test("count play links on both homepages without counting account redirects or mode choices", async () => {
  const hub = (await import("./ocs/worker.js")).default;
  const keys = [];
  const state = { ...env, PLAYERS: { prepare: () => ({ bind: (...args) => ({ run: () => keys.push(args) }) }) } };
  const pending = [];
  const ctx = { waitUntil(promise) { pending.push(promise); } };
  const headers = { "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", "Sec-Fetch-Site": "same-origin", Referer: origin + "/" };
  for (const [site, paths] of [[hub, ["/", "/beirut", "/toronto", "/account", "/unknown"]],
    [worker, ["/", "/play/?start=union", "/play/?online=1", "/account/?next=%2Fplay%2F", "/controller/"]]]) {
    for (const path of paths) await site.fetch(new Request(origin + path, { headers }), state, ctx);
  }
  await Promise.all(pending);
  expect(keys).toEqual([
    ["hub", "XX", "internal"], ["hub_select", "beirut", "XX"], ["hub_select", "toronto", "XX"],
    ["toronto", "XX", "internal"], ["toronto_select", "toronto", "XX"],
  ]);
});

test("a link of the hub to a place opens a solo drive there, for guests too", async () => {
  const hub = (await import("./ocs/worker.js")).default, ctx = { waitUntil() {} };
  const open = async (path) => (await hub.fetch(new Request("https://opencitystreets.com" + path), { ...env, ASSETS: { fetch: async () => new Response(null, { status: 404 }) } }, ctx));
  for (const path of ["/beirut/kassir-sweets", "/beirut/kassir-sweets/", "/beirut/kassir-sweets?utm_source=x"]) {
    const response = await open(path);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://playthe6ix.com/worlds/beirut/?online=0&start=kassir-sweets");
  }
  expect((await open("/london/kassir-sweets")).status).toBe(404);
  const game = await visit("/worlds/beirut/?online=0&start=kassir-sweets");
  expect(game.status).toBe(200);
  expect(await game.text()).toContain('name="six-guest"');
});

test("every city counts the people who open it from outside, by its own address or a link of the hub", async () => {
  const rows = [], pending = [];
  const state = { ...env, PLAYERS: { prepare: () => ({ bind: (...keys) => ({ run: async () => rows.push(keys.join(" ")) }) }) } };
  const ctx = { waitUntil: task => pending.push(task) };
  const open = (path, site, Referer) => worker.fetch(new Request(origin + path, { headers: {
    "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", "Sec-Fetch-Site": site, ...Referer && { Referer },
  } }), state, ctx);
  const cities = [["/play/", "toronto"], ...["new-york", "san-francisco", "dubai", "beirut", "calgary"].map(slug => ["/worlds/" + slug + "/", slug])];
  for (const [path] of cities) {
    await open(path, "cross-site", "https://t.co/private");
    await open("/account/?next=" + encodeURIComponent(path), "none");
    await open(path + "?online=0", "cross-site");
    // the hub counts a click on its own homepage. the rest are steps inside the site.
    await open("/account/?next=" + encodeURIComponent(path), "cross-site");
    await open(path + "?online=0", "same-origin", origin + path);
    await open("/account/?next=" + encodeURIComponent(path) + "&signin=1", "same-origin", origin + path);
  }
  await open("/play/?start=union", "cross-site", "https://www.linkedin.com/");
  for (const path of ["/account/", "/account/?next=%2Frace%2F", "/account/?next=%2Fcities%2F", "/account/?next=%2Funknown%2F", "/controller/"])
    await open(path, "none");
  await Promise.all(pending);
  expect(rows).toEqual([
    ...cities.flatMap(([, city]) => [city + " XX x", city + " XX direct", city + " XX direct"]), "toronto XX linkedin",
  ]);
});

test("only the fixed racing destination survives the sign-in callback", async () => {
  expect((await entry(await visit("/account/?next=%2Frace%2F"))).next).toBe("/race/");
  for (const path of ["/race/?next=elsewhere", "//race.opencitystreets.com", "/race/other"]) {
    expect((await entry(await visit("/account/?next=" + encodeURIComponent(path)))).next).toBe("/play/");
  }
});

test("account screens stay private and use only first-party scripts", async () => {
  for (const path of ["/play/", "/account/", "/controller/"]) {
    const response = await visit(path);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store, no-transform");
    expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self';");
  }
});

test("guests can choose a mode at each map start and sign in for multiplayer", async () => {
  for (const scene of [
    "flight", "yonge", "union", "drift", "bitondos", "sumaq", "uoft", "tmu", "lake-devo",
    "allan-gardens", "queens-park", "berczy", "harbourfront", "hto", "front", "st-george", "city-hall", "kensington",
  ]) {
    const next = "/play/?start=" + scene;
    const redirect = await visit("/play?start=" + scene);
    expect(redirect.status).toBe(308);
    expect(redirect.headers.get("Location")).toBe(origin + next);
    for (const path of [next, "/account/?next=" + encodeURIComponent(next)]) {
      const response = await visit(path);
      expect(response.headers.has("Set-Cookie")).toBe(false);
      const choice = await entry(response);
      expect(choice).toMatchObject({ guest: true, next, player: null, soloOnly: true });
      expect(choice.spawns.some(spot => spot.path === next)).toBe(true);
      expect(choice.edition).toBeUndefined();
      expect(choice.memberSince).toBeUndefined();
    }
    expect(await entry(await visit(next + "&online=1"))).toEqual({ next, player: null, email: false, google: false });
  }
});

test("only city choices offer guest play, including the hub's fixed city destinations", async () => {
  for (const path of ["/play/", "/account/?next=%2Fplay%2F"]) {
    const response = await worker.fetch(new Request(origin + path), {
      ...env, DISTRICTS: { getByName: () => ({ available: async () => true }) },
    });
    expect(await entry(response)).toMatchObject({ guest: true, next: "/play/", player: null, soloOnly: false });
  }
  for (const path of [
    "/account/", "/account", "/account/?next=%2Fcities%2F", "/account/?next=%2Frace%2F",
    "/account/?next=%2Fcontroller%2F", "/controller/", "/play/?online=1", "/account/?next=%2Fbad%2F",
    "/account/?next=%2Fplay%2F&signin=1", "/account/?next=%2Fworlds%2Fdubai%2F&signin=1",
  ]) {
    const login = await entry(await visit(path));
    expect(login.player).toBeNull();
    expect(login.guest).toBeUndefined();
    expect(login.spawns).toBeUndefined();
  }
});

test("unknown redirects cannot become sign-in return destinations", async () => {
  for (const next of ["/play/", "/controller/", "/play/?start=drift"]) {
    expect((await entry(await visit("/account/?next=" + encodeURIComponent(next)))).next).toBe(next);
  }
  for (const next of [
    "/play/?start=unknown", "/play/?start=drift&other=1", "/play/?start=union#x",
    "/controller/?claimed=1", "/app.wasm", "//example.invalid/", "https://example.invalid/",
  ]) {
    expect((await entry(await visit("/account/?next=" + encodeURIComponent(next)))).next).toBe("/play/");
  }
  expect((await entry(await visit("/play/?start=invalid"))).next).toBe("/play/");
});

test("regional games offer guest play and never expose their source or another city as a redirect", async () => {
  for (const city of ["new-york", "san-francisco", "beirut", "dubai", "calgary"]) {
    const next = "/worlds/" + city + "/";
    expect((await visit(next.slice(0, -1))).headers.get("Location")).toBe(origin + next);
    for (const path of [next, "/account/?next=" + encodeURIComponent(next)]) {
      const choice = await entry(await visit(path));
      expect(choice).toMatchObject({ guest: true, player: null, next });
      expect(choice.city).toBeTruthy();
      expect(choice.subscribed).toBeUndefined();
    }
    expect((await entry(await visit(next + "?online=1"))).guest).toBeUndefined();
    expect((await visit(next + "index.html")).status).toBe(404);
    for (const file of ["app.wasm", "deck/city/index.json", "deck/city/0_0.base.0123456789ab.bin", "flights"]) {
      expect((await visit(next + file)).status).toBe(403);
    }
  }
  expect((await visit("/worlds/london/")).status).toBe(404);
  for (const next of ["/worlds/london/", "/worlds/dubai/?online=1", "/worlds/new-york/app.wasm"]) {
    expect((await entry(await visit("/account/?next=" + encodeURIComponent(next)))).next).toBe("/play/");
  }
});

test("a solo launch grants just the game files, even when streaming scenery later in the drive", async () => {
  const games = ["/play/?start=union&online=0", ...["dubai", "new-york", "beirut", "san-francisco", "calgary"]
    .map(city => "/worlds/" + city + "/?online=0")];
  for (const path of games) {
    const response = await visit(path);
    const html = await response.text();
    expect(html).toContain('<meta name="six-guest" content="1">');
    expect(html).toContain('<script src="/play-time.js" defer></script>');
    expect(html).not.toMatch(/six-driver-number|world-ready\.js/);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const grant = response.headers.get("set-cookie");
    expect(grant).toStartWith("__Host-6ix-solo=");
    const cookie = grant.split(";")[0];
    const base = path.startsWith("/play/") ? "/" : path.split("?")[0];
    expect((await visit(base + "app.wasm", cookie)).status).toBe(200);
    const later = Date.now() + 11 * 60_000;
    try {
      setSystemTime(later);
      expect((await visit(base + "deck/city/index.json", cookie)).status).toBe(200);
      expect((await visit("/deck/car.glb", cookie)).headers.get("Location")).toBe(canonical);
      const shared = await worker.fetch(new Request(origin + canonical, { method: "HEAD", headers: { Cookie: cookie } }), env);
      expect(shared.status).toBe(200);
      setSystemTime(later + 24 * 3600_000);
      expect((await visit(base + "app.wasm", cookie)).status).toBe(403);
    } finally {
      setSystemTime();
    }
  }
});

test("a solo grant cannot authorize account actions, multiplayer, phone pairing or driver activity", async () => {
  const cookie = (await visit("/play/?online=0")).headers.get("set-cookie").split(";")[0];
  const request = (path, headers, body) => worker.fetch(new Request(origin + path, {
    headers: { Cookie: cookie, Origin: origin, ...headers }, method: body ? "POST" : "GET", body,
  }), env);
  for (const path of ["/online.js", "/online.css", "/voice.js", "/controller/controller.js", "/world-ready.js"]) {
    expect((await visit(path, cookie)).status).toBe(403);
  }
  const identity = await visit("/api/driver", cookie);
  expect(identity.status).toBe(401);
  expect(identity.headers.get("cache-control")).toContain("no-store");
  expect((await entry(await visit("/play/?online=1", cookie))).guest).toBeUndefined();
  expect((await request("/drive", { Upgrade: "websocket" })).status).toBe(401);
  for (const path of ["/host", "/phone"]) expect((await request(path, { Upgrade: "websocket" })).status).toBe(403);
  expect((await request("/api/world-ready", { "Content-Type": "text/plain", "Content-Length": "6" }, "/play/")).status).toBe(401);
  // the script that counts the minutes belongs to every game, and only a game has it.
  expect((await visit("/play-time.js", cookie)).status).toBe(200);
  expect((await visit("/play-time.js")).status).toBe(403);
  for (const [path, data] of [["/api/username/claim", { username: "Bay" }],
    ["/api/multiplayer-notifications", { city: "dubai", subscribed: true }]]) {
    const body = JSON.stringify(data);
    expect((await request(path, { "Content-Type": "application/json", "Content-Length": String(body.length) }, body)).status).toBe(401);
  }
});

test("the driver check and game launches reflect the verified login even after guest play", async () => {
  using db = new Database(":memory:");
  for (const name of ["0001_better_auth", "0002_players", "0003_driver_profiles"]) {
    db.exec(await Bun.file(import.meta.dir + "/migrations/" + name + ".sql").text());
  }
  const prepare = db.prepare.bind(db);
  db.prepare = sql => {
    const statement = prepare(sql);
    statement.bind = (...args) => ({ first: () => statement.get(...args), run: () => statement.run(...args) });
    return statement;
  };
  let otp;
  const bindings = {
    ...env, ACCOUNT_ORIGIN: origin, PLAYERS: db, DRIVES: {}, BETTER_AUTH_SECRET: crypto.randomUUID(),
    DISTRICTS: { getByName: () => ({ available: async () => true }) },
    LOGIN_MAIL: "cloudflare", EMAIL: { async send({ text }) { otp = text.match(/Your code is (\d{6})/)[1]; } },
  };
  const auth = betterAuth(accountOptions(bindings, origin));
  const email = "driver@example.invalid";
  await auth.api.sendVerificationOTP({ body: { email, type: "sign-in" } });
  const login = await auth.api.signInEmailOTP({ body: { email, otp }, asResponse: true });
  const guest = await visit("/play/?online=0");
  const cookies = [guest, login].flatMap(r => r.headers.getSetCookie().map(c => c.split(";")[0]));
  const get = path => worker.fetch(new Request(origin + path, { headers: { Cookie: cookies.join("; ") } }), bindings);
  db.exec(await Bun.file(import.meta.dir + "/migrations/0012_play_activity.sql").text());
  async function played(text) {
    const pending = [];
    const response = await worker.fetch(new Request(origin + "/api/activity", { method: "POST", body: text, headers: {
      Cookie: cookies.join("; "), Origin: origin, "Content-Type": "text/plain", "Content-Length": String(text.length),
    } }), bindings, { waitUntil: task => pending.push(task) });
    expect(response.status).toBe(204);
    await Promise.all(pending);
    return db.query("SELECT player, SUM(total) AS n FROM play_activity WHERE game || minutes = ? GROUP BY player")
      .all(text.replace("/play/ ", "toronto").replace(/^\/worlds\/([a-z-]+)\/ /, "$1"));
  }
  // before the first game page there is no play grant, only the login and an older guest grant.
  expect(await played("/worlds/dubai/ 0")).toEqual([{ player: "member", n: 1 }]);
  const driver = await get("/api/driver");
  expect(driver.headers.get("cache-control")).toContain("no-store");
  expect(await driver.json()).toEqual({ number: 1 });
  expect((await get("/api/driver?number=1")).status).toBe(403);
  const foreign = new Request(origin + "/api/driver", { headers: { Cookie: cookies.join("; "), Origin: "https://other.example" } });
  expect((await worker.fetch(foreign, bindings)).status).toBe(403);
  for (const path of ["/play/?online=0", "/play/?online=1", "/worlds/beirut/?online=0"]) {
    const response = await get(path);
    const html = await response.text();
    expect(html).toContain('<meta name="six-driver-number" content="1">');
    expect(html).toContain("/world-ready.js");
    expect(html).toContain("/play-time.js");
    expect(html).not.toContain("six-guest");
    expect(response.headers.get("set-cookie")).toStartWith("__Host-6ix-play=verified.");
    if (path === "/play/?online=0") cookies.push(response.headers.get("set-cookie").split(";")[0]);
  }
  expect(await played("/play/ 10")).toEqual([{ player: "member", n: 1 }]);
  db.run("DELETE FROM session");
  expect((await get("/api/driver")).status).toBe(401);
  expect(await (await get("/play/?online=0")).text()).toContain("six-guest");
  expect((await entry(await get("/play/?online=1"))).player).toBeNull();
});

test("protect shared redirects, canonical keys and scenery with the same play grant", async () => {
  const login = "__Secure-six-player.session_token=fixture";
  const auth = await session(new Request(origin, { headers: { Cookie: login } }), env);
  const qr = (await auth.issue("qr", "q".repeat(32), 120)).split(";")[0];
  const play = login + "; " + (await auth.issue("play", "verified", 120)).split(";")[0];
  for (const path of ["/deck/car.glb", canonical, "/deck/city/index.json", "/worlds/beirut/deck/city/0_0.base.0123456789ab.bin"]) {
    expect((await visit(path)).status).toBe(403);
    expect((await visit(path, qr)).status).toBe(403);
  }
  expect((await visit("/deck/car.glb", play)).headers.get("Location")).toBe(canonical);
  expect((await visit("/deck/city/index.json", play)).status).toBe(200);
  expect((await visit("/_shared/unknown.glb", play)).status).toBe(404);
});

test("a browser keeps the files of the city and asks again for everything that may change", async () => {
  const login = "__Secure-six-player.session_token=fixture";
  const auth = await session(new Request(origin, { headers: { Cookie: login } }), env);
  const play = login + "; " + (await auth.issue("play", "verified", 120)).split(";")[0];
  const rule = async (path, from = env) => (await worker.fetch(new Request(origin + path, { headers: { Cookie: play } }), from))
    .headers.get("Cache-Control");
  for (const deck of ["/deck/", "/worlds/beirut/deck/"]) {
    for (const name of ["-7_3.base.0123456789ab.bin", "0_12.life.0123456789ab.bin", "streets.0123456789ab.bin", "1_-3_0.map.0123456789ab.webp"]) {
      expect(await rule(deck + "city/" + name)).toBe("private, max-age=31536000, immutable");
    }
    for (const name of ["city/index.json", "city/planted.json", "city/0_0.base.bin", "city/streets.bin", "city.js", "world.bin"]) {
      expect(await rule(deck + name)).toBe("private, no-cache");
    }
  }
  // a file that is missing for a moment during a release must not stay missing.
  const missing = { ...env, ASSETS: { fetch: async () => new Response(null, { status: 404 }) } };
  expect(await rule("/deck/city/0_0.base.0123456789ab.bin", missing)).toBe("private, no-cache");
});

test("only a signed-in game launch can record a city start", async () => {
  const post = (body, source = origin) => worker.fetch(new Request(origin + "/api/world-ready", {
    method: "POST", body, headers: { Origin: source, "Content-Type": "text/plain", "Content-Length": String(body.length) },
  }), env);
  expect((await post("/worlds/new-york/", "https://other.example")).status).toBe(403);
  expect((await post("/unknown/")).status).toBe(400);
  expect((await post("/worlds/dubai/")).status).toBe(401);
  expect((await post("/play/")).status).toBe(401);
});

test("a game reports its start and fixed steps on screen, and a counter never stands in the way", async () => {
  const cookie = (await visit("/play/?online=0")).headers.get("set-cookie").split(";")[0];
  const rows = [], pending = [];
  const counted = { ...env, PLAYERS: { prepare: () => ({ bind: (...keys) => ({ run: async () => rows.push(keys) }) }) } };
  const post = (body, { headers, path = "/api/activity", bindings = counted } = {}) =>
    worker.fetch(new Request(origin + path, { method: "POST", body, headers: {
      Origin: origin, Cookie: cookie, "Content-Type": "text/plain", "Content-Length": String(body.length), ...headers,
    } }), bindings, { waitUntil: task => pending.push(task) });
  for (const body of ["/play/ 0", "/worlds/new-york/ 5"]) {
    const response = await post(body);
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toContain("no-store");
  }
  for (const body of ["/play/", "/play/ ", "/play/ 3", "/play/ 0 7", "/play/ 1e0", "/unknown/ 0", "/controller/ 0"])
    expect((await post(body)).status).toBe(400);
  expect((await post("/play/ 0", { headers: { Origin: "https://other.example" } })).status).toBe(403);
  expect((await post("/play/ 0", { headers: { "Content-Type": "application/json" } })).status).toBe(403);
  expect((await post("/play/ 0", { path: "/api/activity?a=1" })).status).toBe(403);
  expect((await post("/play/ " + "0".repeat(100))).status).toBe(403);
  expect((await post("/play/ 0", { headers: { Cookie: "" } })).status).toBe(401);
  for (const header of ["Sec-GPC", "DNT"]) expect((await post("/play/ 0", { headers: { [header]: "1" } })).status).toBe(204);
  const busy = { ...counted, ACTIVITY: { limit: async ({ key }) => ({ success: key !== "192.0.2.1" }) } };
  expect((await post("/play/ 0", { bindings: busy, headers: { "CF-Connecting-IP": "192.0.2.1" } })).status).toBe(429);
  await Promise.all(pending);
  expect(rows).toEqual([["toronto", "guest", 0, "XX"], ["new-york", "guest", 5, "XX"]]);
  // a page that is open while the site changes still gets its answer when the new table is not there.
  const { warn } = console;
  console.warn = () => {};
  try {
    const broken = { ...env, PLAYERS: { prepare() { throw Error("no such table"); } } };
    expect((await post("/play/ 0", { bindings: broken })).status).toBe(204);
    await Promise.all(pending);
  } finally {
    console.warn = warn;
  }
});

test("the old signup and guest cookie cannot grant asset access or join multiplayer", async () => {
  const form = new URLSearchParams({ email: "test@example.invalid", next: "/play/" });
  const result = await worker.fetch(new Request(origin + "/signup", {
    method: "POST", body: form, headers: { Origin: origin, "Content-Length": String(form.toString().length) },
  }), env);
  expect(result.status).toBe(403);
  expect(result.headers.has("set-cookie")).toBe(false);
  const auth = await session(new Request(origin), env);
  const cookie = (await auth.issue("play", "guest", 600)).split(";")[0];
  for (const path of ["/play/", "/play/?online=1", "/account/?online=1"]) {
    expect((await entry(await visit(path, cookie))).player).toBeNull();
  }
  for (const path of ["/app.wasm", "/online.js", "/voice.js", "/flights"]) expect((await visit(path, cookie)).status).toBe(403);
  expect((await visit("/play/index.html", cookie)).status).toBe(404);
  const request = new Request(origin + "/drive", {
    headers: { Origin: origin, Cookie: cookie, Upgrade: "websocket", "X-Player-Id": crypto.randomUUID() },
  });
  expect((await worker.fetch(request, env)).status).toBe(401);
  expect((await visit("/drive", cookie)).status).toBe(403);
});

test("a phone claim grants only the controller, never driver privileges or a host socket", async () => {
  const auth = await session(new Request(origin), env);
  const qr = (await auth.issue("qr", "q".repeat(32), 120)).split(";")[0];
  expect(await (await visit("/controller/?claimed=1", qr)).text()).toBe("/controller/index.html");
  expect((await visit("/controller/controller.js", qr)).status).toBe(200);
  expect((await entry(await visit("/play/?online=1", qr))).player).toBeNull();
  expect((await visit("/app.wasm", qr)).status).toBe(403);
  const host = new Request(origin + "/host", { headers: { Origin: origin, Cookie: qr, Upgrade: "websocket" } });
  expect((await worker.fetch(host, env)).status).toBe(403);
});

test("username checks disclose only availability and require a same-origin, rate-limited request", async () => {
  let allow = true;
  const profiles = {
    ...env, ACCOUNT_ORIGIN: origin,
    NAME_LOOKUPS: { limit: async ({ key }) => ({ success: allow && key === "192.0.2.1" }) },
    PLAYERS: { prepare: () => ({ bind: name => ({ first: () => name === "Bay" ? { id: "hidden" } : null }) }) },
  };
  const post = (name, path = "check", extra = {}) => {
    const body = JSON.stringify({ username: name, player_id: "ignored" });
    return worker.fetch(new Request(origin + "/api/username/" + path, {
      method: "POST", body, headers: {
        Origin: origin, "Content-Type": "application/json", "Content-Length": String(body.length),
        "CF-Connecting-IP": "192.0.2.1", ...extra,
      },
    }), profiles);
  };
  expect((await visit("/api/username/check")).status).toBe(403);
  for (const path of ["check", "claim"]) {
    expect((await post("Bay", path, { Origin: "https://other.example.test" })).status).toBe(403);
    expect((await post("Bay", path, { "Content-Type": "text/plain" })).status).toBe(415);
    expect((await post("X".repeat(512), path)).status).toBe(413);
    for (const bad of [null, 123, "ab", "a".repeat(17), "Bay St", "@@Queen", "école"]) {
      expect((await post(bad, path)).status).toBe(400);
    }
  }
  const available = await post(" @King_St ");
  expect(available.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await available.json()).toEqual({ username: "King_St", available: true });
  for (const name of ["Bay", "AdMin", "the_6ix", "Support"]) {
    expect(await (await post(name)).json()).toEqual({ username: name, available: false });
  }
  allow = false;
  expect((await post("Yonge")).status).toBe(429);
  expect((await post("Yonge", "claim")).status).toBe(401);
  const auth = await session(new Request(origin), env);
  const qr = (await auth.issue("qr", "q".repeat(32), 120)).split(";")[0];
  expect((await post("Yonge", "claim", { Cookie: qr })).status).toBe(401);
});

test("provider switches, canonical origin and account paths do not expose private config", async () => {
  const prod = {
    ...env, PLAYERS: {}, DRIVES: {}, EMAIL: {}, ACCOUNT_ORIGIN: origin,
    BETTER_AUTH_SECRET: crypto.randomUUID(), GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret",
  };
  const path = "/account/?online=1&next=" + encodeURIComponent("/play/?start=union");
  const page = () => worker.fetch(new Request(origin + path), prod);
  expect(await entry(await page())).toEqual({ next: "/play/?start=union", player: null, email: false, google: true });
  prod.LOGIN_MAIL = "cloudflare";
  expect((await entry(await page())).email).toBe(true);
  const alias = await worker.fetch(new Request("https://beta.example.test" + path), prod);
  expect(alias.headers.get("location")).toBe(origin + path);
});

test("account handlers reject foreign origins and omit internal auth endpoints", async () => {
  const root = { ...env, ACCOUNT_ORIGIN: origin };
  function post(path, source, input) {
    const body = JSON.stringify(input);
    return worker.fetch(new Request(origin + "/api/auth/" + path, {
      method: "POST", body, headers: { Origin: source, "Content-Type": "application/json", "Content-Length": String(body.length) },
    }), root);
  }
  expect((await post("sign-out", "https://example.invalid", {})).status).toBe(403);
  expect((await post("admin/list-users", origin, {})).status).toBe(404);
  expect((await post("email-otp/send-verification-otp", origin, { email: "a@example.invalid", type: "sign-in" })).status).toBe(404);
});

const signup = { email: "River+NY@EXAMPLE.invalid", city: "New York", consent: true, website: "" };

function requestCity(bindings, input = signup, extra = {}, query = "") {
  const body = typeof input === "string" ? input : JSON.stringify(input);
  return worker.fetch(new Request(origin + "/api/cities" + query, {
    method: "POST", body, headers: {
      Origin: origin, "Content-Type": "application/json; charset=utf-8",
      "Content-Length": String(Buffer.byteLength(body)), "CF-Connecting-IP": "192.0.2.1", ...extra,
    },
  }), bindings);
}

const allowCities = { limit: async ({ key }) => ({ success: key === "192.0.2.1" }) };

test("city consent is private, independent of sign-in and unique per normalized email and city", async () => {
  using db = new Database(":memory:");
  db.exec(await Bun.file(import.meta.dir + "/migrations/0004_city_waitlist.sql").text());
  const bindings = {
    CITY_REQUESTS: allowCities,
    PLAYERS: { prepare: sql => ({ bind: (...args) => ({ run() {
      db.run(sql, ...args);
      return { success: true };
    } }) }) },
  };
  const first = await requestCity(bindings);
  expect(first.status).toBe(204);
  expect(first.headers.get("Cache-Control")).toContain("no-store");
  expect(first.headers.has("Set-Cookie")).toBe(false);
  expect(await first.text()).toBe("");
  const rows = db.query("SELECT * FROM city_waitlist ORDER BY rowid");
  const [record] = rows.all();
  expect(record).toEqual({
    email: "river+ny@example.invalid", city: "New York", city_key: "new york",
    consent_version: 1, consented_at: expect.any(Number),
  });
  expect(record.consented_at).toBeWithin(Date.now() / 1000 - 10, Date.now() / 1000 + 1);
  db.run("UPDATE city_waitlist SET consented_at = 1");
  const duplicates = await Promise.all([" new  YORK ", "NYC", "New York City"].map(city =>
    requestCity(bindings, { ...signup, city, email: " river+ny@example.invalid ", consent_version: 10 })));
  for (const response of duplicates) {
    expect(response.status).toBe(first.status);
    expect([...response.headers]).toEqual([...first.headers]);
    expect(await response.text()).toBe("");
  }
  expect(rows.all()).toEqual([{ ...record, consented_at: 1 }]);
  for (const city of ["SF", "San Francisco", "dubai", "BEIRUT", "Sa\u0303o Paulo", "SÃO PAULO", "St. John’s", "St. John's", "دبي", "東京"]) {
    expect((await requestCity(bindings, { ...signup, city })).status).toBe(204);
  }
  expect(rows.all().map(row => row.city)).toEqual([
    "New York", "San Francisco", "Dubai", "Beirut", "São Paulo", "St. John's", "دبي", "東京",
  ]);
  expect((await requestCity(bindings, { ...signup, email: "another@example.invalid" })).status).toBe(204);
  expect(rows.all()).toHaveLength(9);
});

test("city submissions reject missing consent, bad fields, honeypots and malformed bodies before storage", async () => {
  const bindings = { CITY_REQUESTS: allowCities };
  for (const [field, values] of Object.entries({
    city: [undefined, null, true, "", "  ", "x".repeat(81), "123", "..", "A\nB", "A\u0000B", "<b>City</b>"],
    email: [undefined, null, 3, "not-an-email", "a@@b.test", "a..b@example.test", "a@-bad.domain", "a@b.test\r\n"],
    consent: [undefined, 1, false, "true", null],
    website: [undefined, true, "https://example.invalid"],
  })) {
    for (const value of values) {
      const response = await requestCity(bindings, { ...signup, [field]: value });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ field: field === "website" ? "form" : field });
    }
  }
  for (const body of ["{", null, [], 1]) expect((await requestCity(bindings, body)).status).toBe(400);
});

test("city waitlist rejects reads and cross-origin requests and fails closed on limiter or write errors", async () => {
  expect((await visit("/api/cities")).status).toBe(405);
  expect((await requestCity({}, signup, { Origin: "https://another.example.test" })).status).toBe(403);
  expect((await requestCity({}, signup, {}, "?city=Dubai")).status).toBe(403);
  expect((await requestCity({}, signup, { "Content-Type": "text/plain" })).status).toBe(415);
  expect((await requestCity({}, "x".repeat(1025))).status).toBe(413);
  const bindings = { CITY_REQUESTS: allowCities };
  const limited = await requestCity(bindings, signup, { "CF-Connecting-IP": "192.0.2.2" });
  expect(limited.status).toBe(429);
  expect(limited.headers.get("Retry-After")).toBe("60");
  for (const env of [{}, bindings, { ...bindings, PLAYERS: { prepare() { throw Error(signup.email); } } }]) {
    const failed = await requestCity(env);
    expect(failed.status).toBe(503);
    expect(failed.headers.get("Cache-Control")).toContain("no-store");
    expect(await failed.text()).toBe("");
  }
});
