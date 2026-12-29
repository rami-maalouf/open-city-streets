// only fixed categories reach d1. never store urls, headers or identifiers.
function source(referrer, site) {
  // our pages can hide their address from each other. the browser still says that they belong together.
  if (site === "same-origin" || site === "same-site") return "internal";
  if (!referrer) return "direct";
  const host = referrer.hostname;
  const from = domain => host === domain || host.endsWith("." + domain);
  // google sends a player back from its sign-in page, which is not a search.
  if (from("playthe6ix.com") || from("opencitystreets.com") || host === "accounts.google.com") return "internal";
  if (from("t.co") || from("twitter.com") || from("x.com")) return "x";
  if (from("linkedin.com") || from("lnkd.in") || host === "com.linkedin.android") return "linkedin";
  if (from("google.com") || from("google.ca")) return "google";
  if (from("instagram.com")) return "instagram";
  if (from("github.com")) return "github";
  return "other";
}

export function country(request) {
  const code = request.cf?.country;
  return /^[A-Z]{2}$/.test(code) ? code : "XX";
}

export function skip(request) {
  return request.headers.get("Sec-GPC") === "1" || request.headers.get("DNT") === "1" ||
    request.cf?.botManagement?.verifiedBot;
}

// each counter adds one to its row of this hour.
function counter(table, ...columns) {
  const names = columns.join(", ");
  return `INSERT INTO ${table} (hour, ${names})
    VALUES (unixepoch() / 3600 * 3600${", ?".repeat(columns.length)})
    ON CONFLICT (hour, ${names}) DO UPDATE SET total = total + 1`;
}
const counters = {
  site: counter("site_activity", "site", "country", "source"),
  city: counter("city_activity", "event", "world", "country"),
  play: counter("play_activity", "game", "player", "minutes", "country"),
  visit: counter("game_visits", "game", "country", "source"),
  race: counter("race_activity", "event", "mode", "circuit", "player"),
};

// keep analytics off the critical path, even if a binding is unavailable.
export async function increment(db, name, ...keys) {
  try {
    await db.prepare(counters[name]).bind(...keys).run();
  } catch {
    console.warn("aggregate traffic counter unavailable");
  }
}

// what the load of a page tells, or null when no person opened it. our own checks run in headless chrome.
export function arrival(request) {
  const h = request.headers;
  if (request.method !== "GET" || skip(request) || h.get("Sec-Fetch-Mode") !== "navigate" ||
      h.get("Sec-Fetch-Dest") !== "document" || /headless/i.test(h.get("User-Agent")) ||
      /prefetch|prerender/i.test([h.get("Purpose"), h.get("Sec-Purpose")].join(" "))) return null;
  const raw = h.get("Referer");
  const referrer = raw && URL.canParse(raw) ? new URL(raw) : null;
  return { referrer, country: country(request), source: source(referrer, h.get("Sec-Fetch-Site")) };
}

export function navigation(request, env, ctx, site, world) {
  const visit = ctx && arrival(request);
  if (!visit) return;
  if (!world) {
    ctx.waitUntil(increment(env.PLAYERS, "site", site, visit.country, visit.source));
    return;
  }
  // only count play links on this homepage, never auth returns or mode changes.
  const { referrer } = visit;
  if (referrer?.origin !== new URL(request.url).origin || !["/", "/index.html"].includes(referrer.pathname)) return;
  ctx.waitUntil(increment(env.PLAYERS, "city", site + "_select", world, visit.country));
}

// a city that somebody opened from outside. the homepages count their own links above. the hub and a sign-in also
// lead to a city, from another site and without a referrer. `handoff` says that this can be such a case.
export function visit(request, env, ctx, city, handoff) {
  const load = ctx && arrival(request);
  if (!load || load.source === "internal") return;
  if (handoff && !load.referrer && request.headers.get("Sec-Fetch-Site") === "cross-site") return;
  ctx.waitUntil(increment(env.PLAYERS, "visit", city, load.country, load.source));
}

export function launch(request, env, ctx, world) {
  if (ctx && !skip(request)) ctx.waitUntil(increment(env.PLAYERS, "city", "launch", world, country(request)));
}

// a visit counts once when its game has loaded, and again after each of these minutes on screen.
export const steps = ["0", "1", "2", "5", "10", "20", "30", "60"];

export function stay(request, env, ctx, game, player, minutes) {
  if (ctx && !skip(request)) ctx.waitUntil(increment(env.PLAYERS, "play", game, player, Number(minutes), country(request)));
}
