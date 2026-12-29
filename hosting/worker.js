import gate from "./gate.html";
import landing from "./.build/landing.json";
import media from "./.build/media.json";
import shared from "./.build/shared.json";
import { serveMedia } from "./media.js";
import { serveShared } from "./shared-store.js";
import { session } from "./session.js";
import { accountOrigin, authenticate, currentPlayer, joinDrive, publicPlayer, usernameRequest } from "./accounts.js";
import { cityWaitlist } from "./city-waitlist.js";
import { providers } from "./auth-config.js";
import { multiplayerAvailable } from "./drive-budget.js";
import { isSubscribed, multiplayerNotifications } from "./multiplayer-notifications.js";
import { hubOrigin, linkProfile } from "./hub-profile.js";
import { linkRacing, raceOrigin, racePath } from "./racing-account.js";
export { RacingAccounts } from "./racing-account.js";
import { regions, worldPages } from "./worlds.js";
import { recordPlay } from "./world-activity.js";
import { launch, navigation, stay, steps, visit } from "./analytics.js";
import { place } from "../deck/location.js";
import { driverReward } from "../deck/driver-rewards.js";
import { flightFeed } from "../scene/air-feed.mjs";
export { PhoneRooms } from "./rooms.js";
export { Signups } from "./signups.js";
export { DriveRooms } from "./drive-rooms.js";
export { DriveDistrict } from "./district.js";

const flights = flightFeed();
const pages = new Set(["/play/", "/controller/", ...worldPages.keys()]);
const flightRoutes = new Map([["/flights", "toronto"]]);
for (const [path, slug] of worldPages) flightRoutes.set(path + "flights", regions[slug].id);
const startPath = id => id ? "/play/?start=" + encodeURIComponent(id) : "/play/";
const starts = new Map(place.starts.map(start => [startPath(start.id), start]));
const publicAssets = new Set(landing);
const controller = new Set(["/controller/controller.css", "/controller/controller.js", "/controller/link.js"]);
const memberFiles = new Set([...controller, "/online.js", "/online.css", "/voice.js", "/world-ready.js"]);
// a file of the city is named after what it holds, so a browser never has to ask for it again.
// everything else is checked on each visit.
const named = /\/deck\/city\/[-\w.]+\.[0-9a-f]{12}\.(?:bin|webp)$/;
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "same-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
};
const deny = (status = 403) => new Response(null, { status, headers: privateHeaders });
const rooms = env => env.ROOMS.get(env.ROOMS.idFromName("beta"));

// only known pages can be sign-in destinations.
function destination(path) {
  return path === racePath || path === "/cities/" || pages.has(path) || starts.has(path) ? path : "/play/";
}

async function entry(env, next, player, url, guest = false) {
  const state = { ...providers(env), next, player: player && publicPlayer(player) };
  if (guest) state.guest = true;
  if (next === racePath) state.race = raceOrigin(env, url);
  const city = worldPages.get(next);
  const region = regions[city];
  if (region) {
    state.city = region.name;
    if (player) {
      // a notification outage must not block the solo game.
      state.subscribed = await isSubscribed(env.PLAYERS, player.id, city).catch(() => null);
    }
  } else if (player || guest) {
    state.soloOnly = !(await multiplayerAvailable(env));
    state.spawns = place.spawns.map(spot => ({ ...spot, path: startPath(spot.id) }));
    // keep a shared walk, metro ride or flight selected until the driver changes it.
    const linked = starts.get(next);
    if (linked && !state.spawns.some(spot => spot.path === next)) {
      state.spawns.unshift({
        path: next,
        title: linked.site?.title ?? (linked.station ? "Union Station" : "Billy Bishop Airport"),
        street: linked.site?.walk ? "On foot" : linked.station ? "Subway" : linked.departure ? "Flight" : "Drive",
      });
    }
    if (player) {
      state.edition = driverReward(player.number);
      state.memberSince = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Toronto", year: "numeric", month: "long",
      }).format(player.joined * 1000);
    }
  }
  const json = JSON.stringify(state).replaceAll("<", "\\u003c");
  const page = gate.replace("__DRIVER__", player ? "river" : "ace")
    .replace("__WORLD__", region ? `data-world="${worldPages.get(next)}"` : "")
    .replace("__ACCOUNT_STATE__", () => json);
  return new Response(page, {
    headers: {
      ...privateHeaders,
      // prevent the edge from inserting analytics scripts into account forms.
      "Cache-Control": "private, no-store, no-transform",
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; " +
        "connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; img-src 'self'; font-src 'self'",
    },
  });
}

async function claim(request, env, auth) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return deny();
  const length = Number(request.headers.get("Content-Length"));
  if (!length || length > 1024) return deny(413);
  const token = (await request.json().catch(() => null))?.token;
  if (typeof token !== "string" || !/^[\w-]{32}$/.test(token)) return deny();
  const result = await rooms(env).fetch(request.url, { method: "POST", body: JSON.stringify({ token }) });
  if (result.status !== 204) return deny();
  return new Response(null, {
    status: 204,
    headers: { ...privateHeaders, "Set-Cookie": await auth.issue("qr", token, 120) },
  });
}

// a game names its own page in a few bytes of plain text.
const note = request => request.headers.get("Content-Type") === "text/plain" &&
  /^[1-9]\d?$/.test(request.headers.get("Content-Length") || "");
const cityOf = page => page === "/play/" ? "toronto" : worldPages.get(page);

// one more visit that began, or that stayed for so many minutes. only the totals are kept, see analytics.js.
async function activity(request, env, ctx, auth, player) {
  const [page, minutes, ...rest] = (await request.text()).split(" ");
  const city = cityOf(page);
  if (!city || !steps.includes(minutes) || rest.length) return deny(400);
  const key = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await env.ACTIVITY.limit({ key })).success) return deny(429);
  // a browser can hold the grant of an earlier guest drive beside a login. then the login counts.
  const member = await auth.read("play") === "verified" || await player();
  if (!member && await auth.read("solo") !== "assets") return deny(401);
  stay(request, env, ctx, city, member ? "member" : "guest", minutes);
  return new Response(null, { status: 204, headers: privateHeaders });
}

async function assets(request, env, url, isPublic = false) {
  if (!isPublic) {
    const result = await serveShared(request, env, url, shared, media);
    if (result) return result;
  }
  if (Object.hasOwn(media, url.pathname)) return serveMedia(request, env.ASSETS, media[url.pathname]);
  if (url.pathname.startsWith("/_parts/") || /%2f|%5c|%25/i.test(url.pathname)) return deny(404);
  if (pages.has(url.pathname)) url.pathname += "index.html";
  url.search = "";
  const headers = new Headers();
  for (const name of ["Range", "If-Range", "If-None-Match", "If-Modified-Since"]) {
    if (!url.pathname.endsWith("/index.html") && request.headers.has(name)) headers.set(name, request.headers.get(name));
  }
  const asset = await env.ASSETS.fetch(url, { method: request.method, headers });
  const response = new Response(asset.body, asset);
  for (const [name, value] of Object.entries(privateHeaders)) response.headers.set(name, value);
  if (isPublic) response.headers.delete("X-Robots-Tag");
  if (!url.pathname.endsWith(".html")) {
    const lasting = response.ok && named.test(url.pathname);
    response.headers.set("Cache-Control", lasting ? "private, max-age=31536000, immutable" : "private, no-cache");
  }
  return response;
}

async function grantAssets(request, env, url, auth, { number, guest = false } = {}) {
  let response = await assets(request, env, url);
  if (!response.ok) return response;
  if (request.method === "GET" && (guest || (Number.isSafeInteger(number) && number > 0))) {
    const identity = guest
      ? '<meta name="six-guest" content="1">'
      : '<meta name="six-driver-number" content="' + number + '"><script src="/world-ready.js" defer></script>';
    response.headers.delete("ETag");
    response = new HTMLRewriter().on("meta[charset]", {
      element(meta) { meta.after(identity + '<script src="/play-time.js" defer></script>', { html: true }); },
    }).transform(response);
  }
  // a drive streams scenery for hours. the separate solo grant covers game files only.
  const grant = guest ? await auth.issue("solo", "assets", 12 * 3600) : await auth.issue("play", "verified", 600);
  response.headers.append("Set-Cookie", grant);
  return response;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      url.protocol = "https:";
      return request.method === "GET" ? Response.redirect(url, 308) : deny();
    }
    if (request.method === "GET" || request.method === "HEAD") {
      if (path === "/enter") return Response.redirect(url.origin + "/#home", 302);
      if (path === "/") url.pathname = "/index.html";
      if (path === "/privacy") url.pathname = "/privacy.html";
      if (publicAssets.has(url.pathname)) {
        const response = await assets(request, env, url, true);
        if (url.pathname === "/index.html" && response.ok) navigation(request, env, ctx, "toronto");
        return response;
      }
    }
    if (path === "/api/cities") {
      try {
        return await cityWaitlist(request, env, privateHeaders);
      } catch {
        return deny(503);
      }
    }
    if (!env.SESSION_KEY || env.SESSION_KEY.length < 32) return deny(503);
    if (path === "/api/multiplayer-notifications") return multiplayerNotifications(request, env);
    if (path === "/api/username/check" || path === "/api/username/claim") {
      try {
        return await usernameRequest(request, env, ctx);
      } catch {
        return deny(503);
      }
    }
    if (path.startsWith("/api/auth/") || path === "/drive") {
      try {
        if (path === "/drive") return await joinDrive(request, env);
        const response = await authenticate(request, env, destination);
        if (path === "/api/auth/sign-out" && response.ok) {
          const auth = await session(request, env);
          response.headers.append("Set-Cookie", auth.clear("play"));
          response.headers.append("Set-Cookie", auth.clear("solo"));
        }
        return response;
      } catch {
        return deny(503);
      }
    }

    const local = request.headers.get("Origin") === url.origin;
    const player = () => currentPlayer(request, env).catch(() => null);
    if (path === "/api/driver") {
      if (request.method !== "GET") return deny(405);
      if (url.search || (request.headers.has("Origin") && !local)) return deny();
      const driver = await player();
      return driver ? Response.json({ number: driver.number }, { headers: privateHeaders }) : deny(401);
    }
    const auth = await session(request, env);
    if (request.method === "POST") {
      if (path === "/api/activity") return local && !url.search && note(request) ? activity(request, env, ctx, auth, player) : deny();
      if (path === "/api/world-ready") {
        if (!local || url.search || !note(request)) return deny();
        const slug = cityOf(await request.text());
        if (!slug) return deny(400);
        if (await auth.read("play") !== "verified") return deny(401);
        const driver = await player();
        if (!driver) return deny(401);
        try {
          const result = await recordPlay(env, driver, slug);
          if (result.meta.changes === 1) launch(request, env, ctx, slug);
          return new Response(null, { status: 204, headers: privateHeaders });
        } catch {
          return deny(503);
        }
      }
      return local && path === "/claim" ? claim(request, env, auth) : deny();
    }
    if (request.method !== "GET" && request.method !== "HEAD") return deny(405);
    if (pages.has(path + "/")) {
      return Response.redirect(url.origin + path + "/" + url.search, 308);
    }
    if (path.endsWith("/index.html") && pages.has(path.slice(0, path.lastIndexOf("/") + 1))) return deny(404);
    if (path.startsWith("/worlds/") && !Object.hasOwn(regions, path.split("/")[2])) return deny(404);

    const phonePage = path === "/controller/" && url.searchParams.get("claimed") === "1";
    if ((phonePage || controller.has(path)) && await auth.read("qr")) return assets(request, env, url);

    // always verify a page launch, even in browsers with a prior solo cookie.
    const account = path === "/account/" || path === "/account";
    if (account || pages.has(path)) {
      const origin = accountOrigin(env, url);
      if (origin && origin !== url.origin) return Response.redirect(origin + path + url.search, 302);
      const start = url.searchParams.get("start");
      const mode = url.searchParams.get("online");
      const requested = url.searchParams.get("next");
      const next = account ? destination(requested)
        : destination(path === "/play/" && start ? "/play/?start=" + start : path);
      if (path === "/play/" && mode === null) navigation(request, env, ctx, "toronto", "toronto");
      const driver = await player();
      const city = next.startsWith("/play/") ? "toronto" : worldPages.get(next);
      const chosen = !account || requested === next;
      if (city && chosen) visit(request, env, ctx, city, account || driver);
      if (mode === "0" && (path === "/play/" || worldPages.has(path))) {
        return grantAssets(request, env, url, auth, driver ?? { guest: true });
      }
      if (!driver) {
        const guest = city && mode === null && chosen && url.searchParams.get("signin") !== "1";
        return entry(env, next, null, url, guest);
      }
      if (account && next === "/controller/") return Response.redirect(url.origin + next, 302);
      if (account && requested === next) {
        if (next === racePath) {
          if (request.method !== "GET") return deny(405);
          try {
            return await linkRacing(env, url, driver.sessionId);
          } catch {
            return deny(503);
          }
        }
        const hub = hubOrigin(url, env);
        if (hub && request.method === "GET") {
          try {
            return await linkProfile(env.PLAYERS, hub, driver.sessionId, next);
          } catch {
            // game access does not depend on the optional hub profile.
            console.warn("hub profile link unavailable");
          }
        }
        return Response.redirect(url.origin + (next === "/cities/" ? "/account/" : next), 302);
      }
      if (account || worldPages.has(path) || (path === "/play/" && mode !== "1")) return entry(env, next, driver);
      if (path === "/play/" && mode === "1" && !(await multiplayerAvailable(env))) {
        url.searchParams.set("online", "0");
        return new Response(null, { status: 302, headers: { ...privateHeaders, Location: url.href } });
      }
      return grantAssets(request, env, url, auth, path === "/play/" ? driver : undefined);
    }

    if (path === "/host" || path === "/phone") {
      if (!local || url.search || request.method !== "GET" ||
          request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return deny();
      const member = await player();
      const grant = path === "/phone" && !member && await auth.read("qr");
      if (!member && !grant) return deny();
      const headers = new Headers();
      for (const name of ["Upgrade", "Connection", "Origin", "Sec-WebSocket-Key", "Sec-WebSocket-Version", "CF-Connecting-IP"]) {
        if (request.headers.has(name)) headers.set(name, request.headers.get(name));
      }
      if (grant) headers.set("x-qr-token", grant);
      return rooms(env).fetch(request.url, { headers });
    }
    // avoid a database query per model or texture. recheck the login on a late load.
    const cached = await auth.read("play") === "verified" ||
      (!memberFiles.has(path) && !path.startsWith("/api/") && await auth.read("solo") === "assets");
    if (!cached && !(await player())) return deny();
    if (flightRoutes.has(path)) return request.method === "GET" && !url.search ? flights(flightRoutes.get(path)) : deny(404);
    return cached ? assets(request, env, url) : grantAssets(request, env, url, auth);
  },
};
