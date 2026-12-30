import { DurableObject } from "cloudflare:workers";
import { digest } from "../hub-profile.js";
import { empty, identity } from "./drivers.js";
import { courses } from "./.build/assets/deck/grid.js";
import { vehicles } from "./.build/assets/deck/models.js";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(7)), n => alphabet[n % 32]).join("");
const valid = /^[A-HJ-NP-Z2-9]{7}$/;
const cars = ["gt", ...vehicles.filter(({ id }) => id !== "vector").map(({ id }) => id)];
const renewal = /^\/renew\/([A-HJ-NP-Z2-9]{7})(\/[^/]+\/[^/]+)$/;
const event = new RegExp(`^/(host|quick)/(${courses.join("|")})/(${cars.join("|")})$`);

// only matchmaking shares this queue. each race still runs in its own room.
export const publicQueue = env => env.QUEUES.getByName("public");

export class RaceQueue extends DurableObject {
  next(skip) {
    let waiting = this.ctx.storage.kv.get("waiting");
    if (!waiting || waiting.until < Date.now() || waiting.code === skip) {
      waiting = { code: code(), until: Date.now() + 10 * 60_000 };
      this.ctx.storage.kv.put("waiting", waiting);
    }
    return waiting.code;
  }

  release(id) {
    if (this.ctx.storage.kv.get("waiting")?.code === id) this.ctx.storage.kv.delete("waiting");
  }
}

export async function connect(request, env, url) {
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket" ||
      request.headers.get("Origin") !== url.origin) return empty(403);
  const path = url.pathname.slice("/api/room".length);
  const renew = path.match(renewal);
  const choice = (renew ? "/host" + renew[2] : path).match(event);
  if (!choice && !valid.test(path.slice(1))) return empty(404);
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await env.CONNECTIONS.limit({ key: ip })).success) return empty(429);
  const { player, key, guest, name } = await identity(request, env, url);
  if (!player && !guest) return empty(401);
  const driver = player
    ? { id: "driver:" + player.number, number: player.number, name, session: await digest(key) }
    : { id: "guest:" + await digest(guest), number: null, name };
  const headers = new Headers();
  for (const k of ["Upgrade", "Connection", "Sec-WebSocket-Key", "Sec-WebSocket-Version"]) {
    if (request.headers.has(k)) headers.set(k, request.headers.get(k));
  }
  const quick = choice?.[1] === "quick";
  const queue = quick && publicQueue(env);
  let id;
  for (let attempt = 0; attempt < 3; attempt++) {
    id = renew ? renew[1] : quick ? await queue.next(id) : choice ? code() : path.slice(1);
    const match = choice && { circuit: choice[2], formula: choice[3] === "formula", quick };
    if (match && !match.formula && choice[3] !== "gt") match.model = choice[3];
    headers.set("X-Grid", JSON.stringify({ id, driver, match }));
    const response = await env.ROOMS.getByName(id).fetch("https://room.internal/join", { headers });
    if (!choice && response.status === 404) {
      // browsers hide failed upgrade status codes. only offer renewal for a missing room.
      const [client, server] = Object.values(new WebSocketPair());
      server.accept();
      server.close(4004, "Room not found");
      return new Response(null, { status: 101, webSocket: client });
    }
    if (renew || response.status !== 409 || !choice) return response;
  }
  return empty(503);
}
