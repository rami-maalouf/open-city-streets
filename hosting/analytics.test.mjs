import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { increment, launch, navigation, stay, steps, visit } from "./analytics.js";

const migration = name => Bun.file(new URL("./migrations/" + name + ".sql", import.meta.url)).text();
const origin = "https://opencitystreets.com";
function request(headers = {}, country = "CA") {
  const r = new Request(origin + "/?private=do-not-store", { headers: {
    "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", ...headers,
  } });
  r.cf = { country };
  return r;
}

const binding = db => ({ prepare: sql => ({ bind: (...keys) => ({ run: async () => db.run(sql, ...keys) }) }) });

test("group hourly loads and city activity without passing identifiers to storage", async () => {
  using db = new Database(":memory:");
  db.exec(await migration("0007_city_analytics"));
  let now = 3600;
  db.function("unixepoch", () => now);
  const pending = [];
  const ctx = { waitUntil(task) { pending.push(task); } };
  const env = { PLAYERS: binding(db) };
  const social = request({ Referer: "https://t.co/private?email=test", Cookie: "sensitive" });
  navigation(social, env, ctx, "hub");
  now += 3400;
  navigation(social, env, ctx, "hub");
  navigation(request({ Referer: "https://notx.com/" }, "invalid"), env, ctx, "toronto");
  const selection = request({ Referer: origin + "/index.html?query=test" });
  navigation(selection, env, ctx, "hub", "dubai");
  launch(selection, env, ctx, "dubai");
  now += 200;
  launch(selection, env, ctx, "dubai");
  await Promise.all(pending);
  expect(db.query("SELECT * FROM site_activity ORDER BY site").values()).toEqual([
    [3600, "hub", "CA", "x", 2], [3600, "toronto", "XX", "other", 1],
  ]);
  expect(db.query("SELECT * FROM city_activity ORDER BY hour, event").values()).toEqual([
    [3600, "hub_select", "dubai", "CA", 1], [3600, "launch", "dubai", "CA", 1],
    [7200, "launch", "dubai", "CA", 1],
  ]);
});

test("add up starts, minutes on screen and races by the hour, and refuse anything that could name a visitor", async () => {
  using db = new Database(":memory:");
  db.exec(await migration("0012_play_activity"));
  let now = 3600;
  db.function("unixepoch", () => now);
  const pending = [];
  const ctx = { waitUntil(task) { pending.push(task); } };
  const env = { PLAYERS: binding(db) };
  for (const minutes of steps) stay(request({ Cookie: "sensitive" }), env, ctx, "new-york", "guest", minutes);
  stay(request(), env, ctx, "new-york", "guest", "0");
  stay(request({}, "US"), env, ctx, "toronto", "member", "0");
  now += 3600;
  stay(request(), env, ctx, "new-york", "guest", "0");
  await Promise.all(pending);
  expect(db.query("SELECT * FROM play_activity ORDER BY hour, game, minutes").values()).toEqual([
    [3600, "new-york", "guest", 0, "CA", 2],
    ...[1, 2, 5, 10, 20, 30, 60].map(minutes => [3600, "new-york", "guest", minutes, "CA", 1]),
    [3600, "toronto", "member", 0, "US", 1], [7200, "new-york", "guest", 0, "CA", 1],
  ]);

  for (const words of [["first", "solo", "spa", "guest"], ["start", "solo", "spa", "guest"], ["start", "solo", "spa", "guest"],
    ["finish", "public", "monaco", "member"]]) await increment(env.PLAYERS, "race", ...words);
  await increment(env.PLAYERS, "visit", "racing", "CA", "x");
  // a failed count is only a warning, so a wrong word costs nothing but itself.
  const { warn } = console;
  console.warn = () => {};
  try {
    for (const [counter, ...words] of [
      ["race", "start", "solo", crypto.randomUUID(), "guest"], ["race", "start", "solo", "", "guest"],
      ["race", "start", "solo", "driver@example.invalid", "guest"], ["race", "crash", "solo", "spa", "guest"],
      ["race", "start", "solo", "spa", "driver:7"], ["race", "start", "solo", "a".repeat(25), "guest"],
      ["play", "toronto", "guest", -1, "CA"], ["play", "toronto", "guest", 1767000000, "CA"],
      ["play", "192.0.2.1", "guest", 0, "CA"], ["play", "toronto", "guest", 0, "Canada"],
      ["visit", "racing", "CA", "https://t.co/private"], ["visit", "driver:7", "CA", "x"], ["unknown", "CA"],
    ]) await increment(env.PLAYERS, counter, ...words);
  } finally {
    console.warn = warn;
  }
  expect(db.query("SELECT * FROM race_activity ORDER BY event").values()).toEqual([
    [7200, "finish", "public", "monaco", "member", 1], [7200, "first", "solo", "spa", "guest", 1],
    [7200, "start", "solo", "spa", "guest", 2],
  ]);
  expect(db.query("SELECT * FROM game_visits").values()).toEqual([[7200, "racing", "CA", "x", 1]]);
  expect(db.query("SELECT SUM(total) AS n FROM play_activity").get().n).toBe(11);
});

test("a city counts who came from outside, once and by the place that led there", async () => {
  const rows = [], pending = [];
  const ctx = { waitUntil(task) { pending.push(task); } };
  const env = { PLAYERS: { prepare: () => ({ bind: (...keys) => ({ run: async () => rows.push(keys.join(" ")) }) }) } };
  const open = (site, Referer, handoff) =>
    visit(request({ "Sec-Fetch-Site": site, ...Referer && { Referer } }), env, ctx, "dubai", handoff);
  for (const handoff of [false, true]) {
    open("none", null, handoff);
    open("cross-site", "https://www.linkedin.com/", handoff);
    open("cross-site", "https://www.google.com/", handoff);
    open("cross-site", "https://chat.example/", handoff);
  }
  // a link that hides its address counts, unless the hub or a sign-in can have led here.
  open("cross-site", null, false);
  open("cross-site", null, true);
  // our own pages, and the way back from google after a sign-in.
  open("same-origin", "https://playthe6ix.com/play/");
  open("same-origin");
  open("same-site");
  open("cross-site", "https://opencitystreets.com/");
  open("cross-site", "https://accounts.google.com/", true);
  await Promise.all(pending);
  const four = ["dubai CA direct", "dubai CA linkedin", "dubai CA google", "dubai CA other"];
  expect(rows).toEqual([...four, ...four, "dubai CA direct"]);
});

test("exclude speculative fetches, non-documents, opt-outs and known bots", () => {
  const ctx = { waitUntil() { throw Error("unexpected measurement"); } };
  for (const headers of [{ "Sec-Purpose": "prefetch;prerender" }, { Purpose: "prefetch" },
    { "Sec-Fetch-Mode": "cors" }, { "Sec-Fetch-Dest": "iframe" }, { "User-Agent": "Mozilla/5.0 HeadlessChrome/150.0.0.0 Safari/537.36" }]) {
    navigation(request(headers), {}, ctx, "hub");
    visit(request(headers), {}, ctx, "dubai");
  }
  const bot = request();
  bot.cf.botManagement = { verifiedBot: true };
  for (const r of [bot, request({ DNT: "1" }), request({ "Sec-GPC": "1" })]) {
    navigation(r, {}, ctx, "hub");
    launch(r, {}, ctx, "dubai");
    stay(r, {}, ctx, "dubai", "guest", "0");
    visit(r, {}, ctx, "dubai");
  }
  for (const Referer of ["", "malformed", origin + "/account/", origin + ".other.example/"]) {
    navigation(request({ Referer }), {}, ctx, "hub", "dubai");
  }
});
