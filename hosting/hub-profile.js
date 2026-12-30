import { worldPages } from "./worlds.js";

const day = 86400;
const noStore = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };
const deny = status => new Response(null, { status, headers: noStore });
export const value = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
export const digest = async text => {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
};
const local = url => ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
export const gameOrigin = (url, env) => local(url) && env.GAME_ORIGIN || "https://playthe6ix.com";
const cookieName = url => url.protocol === "https:" ? "__Host-ocs-profile" : "ocs-profile";

// use only a configured origin. never take a redirect host from a request.
export function hubOrigin(url, env) {
  if (local(url)) return env.HUB_ORIGIN || null;
  return url.origin === env.ACCOUNT_ORIGIN ? "https://opencitystreets.com" : null;
}

export function gameLink(path) {
  if (path === "/toronto") return "/play/";
  if (path === "/account") return "/cities/";
  const next = "/worlds" + path + "/";
  return worldPages.has(next) ? next : null;
}

// "/beirut/kassir-sweets" opens the game of that city at that place, without a login on the way.
export function placeLink(path) {
  const [, city, spot] = path.match(/^\/([a-z-]+)\/([a-z0-9-]{1,60})$/) ?? [], page = "/worlds/" + city + "/";
  return worldPages.has(page) ? page + "?online=0&start=" + spot : null;
}

// a top-level form post works without third-party cookies. keep codes out of urls,
// browser history, access logs and referrers. only the account origin can post.
export async function linkProfile(db, hub, sessionId, next) {
  const code = value();
  await db.batch([
    db.prepare("DELETE FROM hub_profiles WHERE expires_at <= unixepoch()"),
    db.prepare(`INSERT INTO hub_profiles(digest, session_id, pending, expires_at, destination)
      VALUES (?, ?, 1, unixepoch()+60, ?)`).bind(await digest(code), sessionId, next),
  ]);
  return linkForm(hub, code, "Open City Streets");
}

export function linkForm(hub, code, title) {
  const nonce = crypto.randomUUID();
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="color-scheme" content="dark">
    <title>Opening ${title}</title>
    <form action="${hub}/account/link" method="post">
      <input type="hidden" name="code" value="${code}">
      <noscript><button>Continue to ${title}</button></noscript>
    </form><script nonce="${nonce}">document.forms[0].submit()</script></html>`;
  return new Response(html, { headers: {
    ...noStore, "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store, no-transform", "Referrer-Policy": "origin",
    "Content-Security-Policy": `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' ${hub}; script-src 'nonce-${nonce}'`,
  } });
}

export async function acceptProfile(request, env) {
  const url = new URL(request.url);
  const game = gameOrigin(url, env);
  if (request.method !== "POST" || url.search || request.headers.get("Origin") !== game ||
      (!local(url) && url.origin !== "https://opencitystreets.com")) return deny(403);
  const size = Number(request.headers.get("Content-Length"));
  if (!Number.isSafeInteger(size) || size < 1 || size > 128 ||
      request.headers.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded") return deny(400);
  const code = new URLSearchParams(await request.text()).get("code");
  if (!/^[a-f0-9]{64}$/.test(code)) return deny(400);
  const profile = value();
  const row = await env.PLAYERS.prepare(`
    UPDATE hub_profiles SET digest = ?, pending = 0, expires_at = unixepoch() + ?
      WHERE digest = ? AND pending = 1 AND expires_at > unixepoch()
      AND EXISTS (SELECT 1 FROM session s JOIN user u ON u.id = s.userId
                  WHERE s.id = hub_profiles.session_id AND unixepoch(s.expiresAt) > unixepoch()
                  AND u.emailVerified = 1 AND COALESCE(u.banned,0) = 0)
      RETURNING destination
  `).bind(await digest(profile), 7 * day, await digest(code)).first();
  if (!row) return new Response(null, { status: 303, headers: { ...noStore, Location: url.origin + "/account" } });
  const next = row.destination;
  // toronto's mode chooser also restores any username drafted before sign-in.
  const target = worldPages.has(next) || /^\/play\/\?start=[a-z0-9-]+$/.test(next) ? next : "/account/";
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return new Response(null, { status: 303, headers: {
    ...noStore, Location: game + target,
    "Set-Cookie": `${cookieName(url)}=${profile}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * day}${secure}`,
  } });
}

export async function hubPlayer(request, env) {
  const url = new URL(request.url);
  if (request.method !== "GET" || url.search) return deny(405);
  const prefix = cookieName(url) + "=";
  const token = request.headers.get("Cookie")?.split(/;\s*/).find(c => c.startsWith(prefix))?.slice(prefix.length);
  let player = null;
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    player = await env.PLAYERS.prepare(`
      SELECT COALESCE(d.username,p.name) AS name, d.username, d.number
      FROM hub_profiles h JOIN session s ON s.id = h.session_id
      JOIN user u ON u.id = s.userId JOIN players p ON p.auth_user_id = u.id
      JOIN driver_profiles d ON d.player_id = p.id
      WHERE h.digest = ? AND h.pending = 0 AND h.expires_at > unixepoch()
        AND unixepoch(s.expiresAt) > unixepoch() AND u.emailVerified = 1 AND COALESCE(u.banned,0) = 0
    `).bind(await digest(token)).first();
  }
  return Response.json({ player }, { headers: noStore });
}
