const ttl = 7 * 86400;
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};
export const empty = status => new Response(null, { status, headers });
export const json = body => Response.json(body, { headers });
export const local = url => ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
const source = (url, env) => local(url) && env.GAME_ORIGIN || "https://playthe6ix.com";
const name = (url, key) => (url.protocol === "https:" ? "__Host-" : "") + "race-" + key;
function cookie(url, key, value, age) {
  return name(url, key) + "=" + value + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + age +
    (url.protocol === "https:" ? "; Secure" : "");
}

function read(request, url, key) {
  const prefix = name(url, key) + "=";
  const raw = request.headers.get("Cookie")?.split(/;\s*/).find(c => c.startsWith(prefix))?.slice(prefix.length);
  return /^[a-f0-9]{64}$/.test(raw) ? raw : null;
}

// enough to put a count into a group. whoever joins a room or opens a save is checked for real.
export const role = (request, url) => read(request, url, "session") ? "member" : read(request, url, "guest") ? "guest" : null;

// guest identity is local to this browser. a space keeps the label outside the
// registered namespace even if a driver chooses a similar looking username.
const guestName = key => "Guest " + key.slice(0, 6).toUpperCase();
const guestKey = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");

export async function link(request, env, url) {
  const h = request.headers;
  if (request.method !== "POST" || h.get("Origin") !== source(url, env) || url.search) return empty(403);
  if (h.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded" ||
      !/^[1-9]\d?$/.test(h.get("Content-Length"))) return empty(400);
  const code = new URLSearchParams(await request.text()).get("code");
  if (!/^[a-f0-9]{64}$/.test(code)) return empty(400);
  const key = await env.ACCOUNTS.redeem(code);
  const result = new Headers(headers);
  if (key) result.set("Set-Cookie", cookie(url, "session", key, ttl));
  result.set("Location", url.origin + (key ? "/#account" : "/#sign-in-expired"));
  return new Response(null, { status: 303, headers: result });
}

export async function identity(request, env, url) {
  const key = read(request, url, "session");
  const guest = read(request, url, "guest");
  const player = key ? await env.ACCOUNTS.profile(key) : null;
  return { player, key, guest, name: player ? player.name : guest && guestName(guest) };
}

export async function account(request, env, url) {
  const path = url.pathname;
  const key = read(request, url, "session");
  if (request.method === "GET" && path === "/api/driver") {
    const { guest, player } = await identity(request, env, url);
    const id = guest || guestKey();
    const response = json({
      guest: guestName(id), player, signIn: source(url, env) + "/account/?next=%2Frace%2F",
    });
    if (!guest) response.headers.append("Set-Cookie", cookie(url, "guest", id, 365 * 86400));
    if (key && !player) response.headers.append("Set-Cookie", cookie(url, "session", "", 0));
    return response;
  }
  if (request.method !== "POST") return empty(405);
  if (path === "/api/sign-out") {
    if (key) await env.ACCOUNTS.revoke(key);
    return new Response(null, { status: 204, headers: { ...headers, "Set-Cookie": cookie(url, "session", "", 0) } });
  }
  if (path !== "/api/username") return empty(404);
  if (!key) return empty(401);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json" ||
      !/^[1-9]\d?$/.test(request.headers.get("Content-Length"))) return empty(400);
  const data = await request.json().catch(() => null);
  if (typeof data?.username !== "string" || !Number.isSafeInteger(data.number)) return empty(400);
  return env.ACCOUNTS.claim(key, data.username, data.number);
}

export async function history(request, env, url, codec) {
  const { player } = await identity(request, env, url);
  if (!player) return empty(401);
  // a tab left open across a change of account must never upload to the new one.
  if (request.headers.get("X-Driver-Number") !== String(player.number)) return empty(409);
  const saves = env.SAVES.getByName("driver:" + player.number);
  if (url.pathname === "/api/runs" && request.method === "GET") return json(await saves.list());
  const id = url.pathname.match(/^\/api\/runs\/([a-zA-Z0-9:_.-]{1,96})$/)?.[1];
  if (!id) return empty(404);
  if (request.method === "GET") {
    const buffer = await saves.read(id);
    return buffer ? new Response(buffer, { headers: { ...headers, "Content-Type": "application/octet-stream" } }) : empty(404);
  }
  if (request.method !== "PUT") return empty(405);
  const size = Number(request.headers.get("Content-Length"));
  if (!Number.isSafeInteger(size) || size < 8 || size > codec.maxRunBytes) return empty(413);
  if (request.headers.get("Content-Type") !== "application/octet-stream") return empty(415);
  if (!(await env.UPLOADS.limit({ key: String(player.number) })).success) return empty(429);
  const buffer = await request.arrayBuffer();
  let run;
  try {
    run = codec.unpack(buffer).run;
    if (run.id !== id || buffer.byteLength !== size) return empty(400);
  } catch {
    return empty(400);
  }
  return empty(await saves.save(run, buffer));
}
