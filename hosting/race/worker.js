import { activity, visit } from "./activity.js";
import { account, empty, history, link, local } from "./drivers.js";
import { connect } from "./join.js";
import { controller } from "./wheel.js";
export { RaceWheel } from "./wheel.js";
export { RaceQueue } from "./join.js";
export { RaceRoom } from "./room.js";
import * as codec from "./.build/assets/deck/archive.js";
import hashes from "./.build/hashes.json";
export { DriverSaves } from "./saves.js";

async function serve(request, env, ctx, url) {
  if (!local(url) && url.origin !== "https://race.opencitystreets.com") {
    if (url.origin === "http://race.opencitystreets.com" && request.method === "GET") {
      url.protocol = "https:";
      return Response.redirect(url, 308);
    }
    return empty(403);
  }
  const path = url.pathname;
  if (path.startsWith("/api/controller/")) return controller(request, env, url);
  if (path === "/account/link") return link(request, env, url);
  if (path.startsWith("/api/")) {
    const origin = request.headers.get("Origin");
    if (url.search || ((request.method !== "GET" || origin) && origin !== url.origin)) return empty(403);
    if (path.startsWith("/api/room/")) return connect(request, env, url);
    if (path === "/api/activity") return activity(request, env, ctx, url);
    if (path === "/api/runs" || path.startsWith("/api/runs/")) return history(request, env, url, codec);
    return account(request, env, url);
  }
  if (!["GET", "HEAD"].includes(request.method)) return empty(405);
  if (path === "/") url.pathname = "/index.html";
  if (path === "/controller" || path === "/controller/") url.pathname = "/deck/phone.html";
  url.search = "";
  const headers = new Headers();
  for (const key of ["If-None-Match", "If-Modified-Since", "Range", "If-Range"]) {
    if (request.headers.has(key)) headers.set(key, request.headers.get(key));
  }
  const asset = await env.ASSETS.fetch(url, { method: request.method, headers });
  const response = new Response(asset.body, asset);
  const h = response.headers;
  h.set("Cache-Control", "no-cache");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  h.set("X-Frame-Options", "DENY");
  if (url.pathname === "/deck/phone.html") {
    h.set("Cache-Control", "no-cache, no-transform");
    h.set("Content-Security-Policy", [
      "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
      "script-src 'self'", "style-src 'self'", "font-src 'self'",
      "connect-src 'self' " + url.origin.replace(/^http/, "ws"),
    ].join("; "));
  }
  if (url.pathname === "/index.html") {
    const socket = url.origin.replace(/^http/, "ws");
    // preserve the document covered by the script hashes during edge delivery.
    h.set("Cache-Control", "no-cache, no-transform");
    h.set("Content-Security-Policy", [
      "default-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'",
      "script-src 'self' 'wasm-unsafe-eval' " + hashes.join(" "), "style-src 'self' 'unsafe-inline'",
      "connect-src 'self' blob: data: " + socket, "worker-src 'self' blob:",
      "img-src 'self' data: blob:", "font-src 'self'", "media-src 'self' blob:",
    ].join("; "));
    if (request.method === "GET" && response.ok) {
      visit(request, env, ctx);
      h.delete("ETag");
      return new HTMLRewriter().on("meta[charset]", {
        element(tag) {
          tag.after('<meta name="race-services" content="1">', { html: true });
        },
      }).transform(response);
    }
  }
  return response;
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await serve(request, env, ctx, new URL(request.url));
    } catch (error) {
      console.error({ event: "racing request failed", type: error?.name });
      return empty(503);
    }
  },
};
