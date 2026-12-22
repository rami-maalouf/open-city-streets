import { DurableObject } from "cloudflare:workers";
import { create } from "qrcode/lib/core/qrcode.js";
import { render } from "qrcode/lib/renderer/svg-tag.js";
import { empty } from "./drivers.js";

const inviteMs = 120_000, staleMs = 12_000;
const digits = n => String(crypto.getRandomValues(new Uint32Array(1))[0] % (10 ** n)).padStart(n, "0");
const send = (ws, message) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
};
const text = new TextEncoder();
const modes = new Set(["menu", "drive", "off"]);
const driving = new Set(["pause", "camera", "line", "reverse", "auto"]);
const menu = new Set(["select", "back", "up", "down", "left", "right"]);
const axis = n => Number.isFinite(n) && Math.abs(n) <= 1;

export function validInput(msg) {
  const actions = msg?.mode === "drive" ? driving : msg?.mode === "menu" ? menu : null;
  return msg?.type === "input" && modes.has(msg.mode) && Number.isSafeInteger(msg.stamp) && msg.stamp >= 0 &&
    [msg.x, msg.y, msg.lookX, msg.lookY].every(axis) && typeof msg.rear === "boolean" &&
    (msg.action == null || !!actions?.has(msg.action));
}

// the six digits locate an invitation. a single-use qr grant or explicit
// approval at the wheel's host is still required. never forward its cookies.
export async function controller(request, env, url) {
  const host = url.pathname === "/api/controller/host";
  const phone = url.pathname.match(/^\/api\/controller\/phone\/(\d{6})$/);
  const origin = request.headers.get("Origin");
  const launcher = host && ["http://127.0.0.1:8794", "http://localhost:8794"].includes(origin);
  if (url.search || (!host && !phone) || request.method !== "GET" ||
      request.headers.get("Upgrade")?.toLowerCase() !== "websocket" ||
      (origin !== url.origin && !launcher)) return empty(403);
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await env.PAIRINGS.limit({ key: ip })).success) return empty(429);
  const headers = new Headers();
  for (const key of ["Upgrade", "Connection", "Sec-WebSocket-Key", "Sec-WebSocket-Version"]) {
    if (request.headers.has(key)) headers.set(key, request.headers.get(key));
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = host ? digits(6) : phone[1];
    const target = url.origin + (host ? "/host/" : "/phone/") + code;
    const response = await env.WHEELS.getByName(code).fetch(target, { headers });
    if (!host || response.status !== 409) return response;
  }
  return empty(503);
}

// one ephemeral relay per invitation, following the city game's phone
// protocol. no driver profile, private room code or replay is needed here.
export class RaceWheel extends DurableObject {
  clients = new Map();
  constructor(ctx, env) {
    super(ctx, env);
    for (const ws of ctx.getWebSockets()) {
      const client = ws.deserializeAttachment();
      this.clients.set(ws, client);
      if (client.host) this.host = ws;
      else this.phone = ws;
    }
  }

  attach(ws, client) {
    ws.serializeAttachment(client);
    this.clients.set(ws, client);
  }

  fetch(request) {
    const url = new URL(request.url);
    const host = url.pathname.startsWith("/host/");
    const now = Date.now();
    const invite = this.clients.get(this.host);
    if (host && this.clients.size) return empty(409);
    if (!host && (!invite?.token || invite.expires <= now || this.phone)) return empty(404);
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    if (host) {
      this.host = ws;
      const code = url.pathname.slice(6);
      const token = crypto.randomUUID();
      const link = url.origin + "/controller/";
      const svg = render(create(link + "#code=" + code + "&token=" + token), { margin: 4, width: 480 });
      this.attach(ws, { host, token, expires: now + inviteMs });
      send(ws, { type: "invite", code, url: link, qr: "data:image/svg+xml;base64," + btoa(svg) });
    } else {
      this.phone = ws;
      this.attach(ws, { host, expires: now + 6000 });
    }
    this.schedule();
    return new Response(null, { status: 101, webSocket: client });
  }

  schedule() {
    const deadlines = Array.from(this.clients.values(), c => c.expires);
    this.ctx.waitUntil(deadlines.length ? this.ctx.storage.setAlarm(Math.min(...deadlines)) : this.ctx.storage.deleteAlarm());
  }

  pair(ws, client, msg) {
    const host = this.clients.get(this.host), phone = this.clients.get(this.phone);
    const now = Date.now();
    if (!host?.token || !phone || host.expires <= now || phone.expires <= now) return this.end(ws);
    if (client.host) {
      if (msg.type !== "accept" || !phone.pin || phone.pin !== msg.pin) return;
    } else {
      if (msg.type !== "pair" || phone.pin) return this.end(ws);
      if (msg.token === undefined) {
        const pin = digits(3);
        this.attach(ws, { host: false, pin, expires: Math.min(host.expires, now + 45_000) });
        send(ws, { type: "pending", pin });
        send(this.host, { type: "confirm", pin });
        this.schedule();
        return;
      }
      if (typeof msg.token !== "string" || !/^[a-f0-9-]{36}$/.test(msg.token) ||
          !crypto.subtle.timingSafeEqual(text.encode(host.token), text.encode(msg.token))) return this.end(ws);
    }
    // replace the two attachments together and discard the one-time grant.
    for (const socket of [this.host, this.phone]) {
      this.attach(socket, { host: socket === this.host, linked: true, expires: now + staleMs });
      send(socket, { type: "connected" });
    }
    this.schedule();
  }

  webSocketMessage(ws, raw) {
    const client = this.clients.get(ws);
    if (!client) return;
    const now = Date.now();
    if (client.expires <= now || typeof raw !== "string" || raw.length > (client.host ? 1024 : 384))
      return this.end(ws);
    if (!client.start || now - client.start >= 1000) {
      client.start = now;
      client.count = 0;
    }
    if (++client.count > (client.host ? 40 : 100)) return this.end(ws);
    let msg;
    try { msg = JSON.parse(raw); } catch { return this.end(ws); }
    if (!msg || typeof msg !== "object") return this.end(ws);
    if (!client.linked) return this.pair(ws, client, msg);
    if (client.host) {
      if (msg.type !== "state" || !modes.has(msg.mode) || !Number.isSafeInteger(msg.stamp)) return this.end(ws);
      send(this.phone, msg);
    } else {
      if (!validInput(msg)) return this.end(ws);
      const { type, mode, stamp, x, y, lookX, lookY, rear, action } = msg;
      send(this.host, { type, mode, stamp, x, y, lookX, lookY, rear, action });
    }
    if (client.expires - now < staleMs - 1000) this.attach(ws, { ...client, expires: now + staleMs });
  }

  end(ws) {
    const client = this.clients.get(ws);
    if (!client) return;
    const both = client.host || client.linked || !!client.pin;
    for (const socket of both ? [this.phone, this.host] : [ws]) {
      const c = this.clients.get(socket);
      if (!c) continue;
      this.clients.delete(socket);
      if (c.host) this.host = null;
      else this.phone = null;
      if (socket.readyState === WebSocket.OPEN) {
        send(socket, { type: c.linked ? "disconnected" : "expired" });
        socket.close(1000);
      }
    }
    this.schedule();
  }

  webSocketClose(ws) { this.end(ws); }
  webSocketError(ws) { this.end(ws); }

  alarm() {
    const now = Date.now();
    for (const [ws, c] of this.clients) if (c.expires <= now) return this.end(ws);
    this.schedule();
  }
}
