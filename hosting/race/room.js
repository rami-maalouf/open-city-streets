import { DurableObject } from "cloudflare:workers";
import physics from "./.build/assets/deck/grid.wasm";
import { grid, hz, ranking, acknowledged } from "./.build/assets/deck/grid.js";
import { unpack } from "./.build/assets/deck/roads.js";

const disconnectGrace = 15000;
const lobbyLimit = 10 * 60_000;
const raceLimit = 20 * 60_000;
// a gamepad sends up to 60 messages in a second, and after a short break in the network they arrive all at once.
const burst = 256;
const send = (ws, data) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(data);
};
const reject = status => new Response(null, { status });

export class RaceRoom extends DurableObject {
  links = new Map();
  peers = new Map();
  timer = null;
  lastSave = 0;

  constructor(ctx, env) {
    super(ctx, env);
    this.kv = ctx.storage.kv;
    const saved = this.kv.get("race");
    if (!saved) return;
    this.room = saved.room;
    for (const ws of ctx.getWebSockets()) {
      const { id, session } = ws.deserializeAttachment();
      this.attach(ws, id, session);
    }
    ctx.blockConcurrencyWhile(() => this.resume(saved.frame));
  }

  async resume(frame) {
    await this.loadRoad();
    if (frame) {
      this.sim = this.makeGrid();
      this.frame = frame;
      try {
        this.sim.restore(this.frame);
      } catch {
        // a release changed the cars during this race. close the room, or it
        // would fail again every time it wakes.
        this.clear();
        return;
      }
    }
    if (this.room.phase === "race") this.schedule();
  }

  // the road of a circuit is a file of the game. a room reads it once, before the first driver gets in.
  async loadRoad() {
    const file = new URL("/deck/roads/" + this.room.circuit + ".road", "https://race.internal");
    this.road = await unpack(await this.env.ASSETS.fetch(file));
  }

  attach(ws, id, session) {
    this.links.set(id, ws);
    this.peers.set(ws, { id, session, budget: burst, last: Date.now(), input: 0 });
  }

  makeGrid() {
    return grid(physics, this.road, this.room.formula, this.room.players.length, this.room.model);
  }

  persist() {
    this.lastSave = Date.now();
    this.kv.put("race", { room: this.room, frame: this.frame });
  }

  notify() {
    this.persist();
    const { id, circuit, formula, model, round, phase, players, quick, raceId } = this.room;
    const roster = players.map(({ name, number, ready, away }) => ({ name, number, ready, connected: !away }));
    for (const [key, ws] of this.links) {
      const slot = players.findIndex(p => p.id === key);
      send(ws, JSON.stringify({ type: "room", code: id, phase, round, raceId, circuit, formula, model, quick, slot, roster }));
    }
  }

  unlist() {
    const { circuit, formula, model, id, quick } = this.room;
    if (!quick) return;
    const queue = this.env.QUEUES.getByName(circuit + "/" + (model ?? (formula ? "formula" : "gt")));
    this.ctx.waitUntil(queue.release(id).catch(() => {}));
  }

  async fetch(request) {
    const { id, driver, match } = JSON.parse(request.headers.get("X-Grid"));
    if (!this.room) {
      if (!match) return reject(404);
      this.room = { id, ...match, round: 0, phase: "lobby", players: [], since: Date.now() };
      await this.ctx.blockConcurrencyWhile(() => this.loadRoad());
      this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now() + 30000));
    } else if (match && (!match.quick || !this.room.quick || this.room.phase !== "lobby" ||
        match.circuit !== this.room.circuit || match.formula !== this.room.formula || match.model !== this.room.model)) {
      return reject(409);
    }
    const { players, phase } = this.room;
    if (this.links.has(driver.id)) return reject(403);
    let player = players.find(p => p.id === driver.id);
    if (!player) {
      if (phase !== "lobby" || players.length >= 4) return reject(409);
      if (players.some(p => p.name === driver.name)) return reject(403);
      player = { id: driver.id, name: driver.name, number: driver.number, ready: false, away: 0 };
      players.push(player);
    } else {
      if (!player.away || Date.now() - player.away > disconnectGrace) return reject(409);
      player.away = 0;
      player.name = driver.name;
    }
    const [client, ws] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({ id: driver.id, session: driver.session });
    this.attach(ws, driver.id, driver.session);
    this.notify();
    if (this.frame) send(ws, this.frame);
    if (phase === "race") this.schedule();
    if (players.length === 4) this.unlist();
    return new Response(null, { status: 101, webSocket: client });
  }

  start() {
    const r = this.room;
    this.unlist();
    r.phase = "race";
    r.since = Date.now();
    r.deadline = r.since + raceLimit;
    r.round++;
    r.raceId = crypto.randomUUID();
    this.sim = this.makeGrid();
    for (const p of r.players) p.ready = false;
    for (const peer of this.peers.values()) {
      peer.input = 0;
      peer.seq = 0;
    }
    this.frame = this.sim.snapshot();
    this.notify();
    this.broadcast();
    this.schedule();
  }

  broadcast() {
    for (const ws of this.links.values()) send(ws, this.frame);
  }

  schedule() {
    if (this.timer !== null || !this.links.size) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.pulse();
    }, 50);
  }

  // advance against one monotonic race clock. timer jitter changes packet
  // spacing but never changes the integration step or a driver's lap time.
  advance(now) {
    const target = Math.floor((now - this.room.since) * hz / 1000) - hz * 3;
    const ticks = Math.min(120, target - this.frame[0]);
    if (ticks <= 0) return;
    this.room.players.forEach((player, slot) => {
      const peer = this.peers.get(this.links.get(player.id));
      if (player.away && now - player.away > disconnectGrace) this.sim.retire(slot);
      else if (!peer || now - peer.input > 650) {
        this.sim.control(slot, acknowledged(this.frame, slot), 0, -0.7, false);
      }
    });
    this.frame = this.sim.snapshot(ticks);
  }

  pulse() {
    const room = this.room;
    if (room?.phase !== "race" || !this.links.size) return;
    const now = Date.now();
    this.advance(now);
    let places = ranking(this.frame);
    if (places[0].finish > 0) room.deadline = Math.min(room.deadline, now + 90000);
    if (now >= room.deadline) {
      for (const { slot, finish } of places) if (!finish) this.sim.retire(slot);
      this.frame = this.sim.snapshot();
      places = ranking(this.frame);
    }
    this.broadcast();
    if (places.every(row => row.finish !== 0)) {
      room.phase = "results";
      room.since = now;
      this.notify();
    } else {
      if (now - this.lastSave >= 1000) this.persist();
      this.schedule();
    }
  }

  webSocketMessage(ws, data) {
    const peer = this.peers.get(ws);
    if (!peer) return;
    const now = Date.now();
    peer.budget = Math.min(burst, peer.budget + (now - peer.last) * 0.09) - 1;
    peer.last = now;
    if (peer.budget < 0 || typeof data !== "string" || data.length > 128) {
      this.drop(ws, true, 1008);
      return;
    }
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!Array.isArray(msg)) return;
    const [type, seq, steer, pedal, reverse] = msg;
    const { phase, players } = this.room;
    const slot = players.findIndex(p => p.id === peer.id);
    if (slot < 0) return;
    if (type === "leave") return this.drop(ws, true);
    if (type === "ping" && Number.isFinite(seq)) {
      send(ws, JSON.stringify({ type: "pong", sent: seq }));
      return;
    }
    if (type === "ready" && phase !== "race" && typeof seq === "boolean") {
      if (players[slot].ready === seq) return;
      players[slot].ready = seq;
      const present = players.filter(p => !p.away);
      if (present.length >= 2 && present.every(p => p.ready)) {
        this.room.players = present;
        this.start();
      } else this.notify();
      return;
    }
    if (phase !== "race" || type !== "drive" || msg.length !== 5 ||
        !Number.isInteger(seq) || seq <= (peer.seq ?? 0) || seq >= 16777216 ||
        !Number.isFinite(steer) || Math.abs(steer) > 1 ||
        !Number.isFinite(pedal) || Math.abs(pedal) > 1 || typeof reverse !== "boolean") return;
    this.advance(now);
    peer.input = now;
    peer.seq = seq;
    this.sim.control(slot, seq, steer, pedal, reverse);
  }

  drop(ws, leave = false, code = 1000) {
    const peer = this.peers.get(ws);
    if (!peer) return;
    this.peers.delete(ws);
    this.links.delete(peer.id);
    if (ws.readyState < WebSocket.CLOSING) ws.close(code, leave ? "Left race" : "Disconnected");
    const { phase, players } = this.room;
    const slot = players.findIndex(p => p.id === peer.id);
    const player = players[slot];
    if (!player) return;
    player.ready = false;
    if (phase === "lobby") players.splice(slot, 1);
    else {
      player.away = leave ? 1 : Date.now();
      if (leave && phase === "race") {
        this.sim.retire(slot);
        this.frame = this.sim.snapshot();
        this.broadcast();
      }
    }
    if (!this.links.size && (leave || phase !== "race")) this.clear();
    else if (phase === "lobby" && players.length >= 2 && players.every(p => p.ready)) this.start();
    else this.notify();
  }

  webSocketClose(ws, code) {
    // a hibernating socket can still be half-open after receiving a close.
    if (code !== 1006 && this.peers.has(ws) && ws.readyState === WebSocket.CLOSING) ws.close(1000);
    this.drop(ws);
  }
  webSocketError(ws) { this.drop(ws); }

  clear() {
    if (!this.room) return;
    this.unlist();
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    for (const ws of this.links.values()) if (ws.readyState === WebSocket.OPEN) ws.close(4000, "Room expired");
    this.links.clear();
    this.peers.clear();
    this.room = this.sim = this.frame = null;
    this.kv.delete("race");
    this.ctx.waitUntil(this.ctx.storage.deleteAlarm());
  }

  async alarm() {
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    if ((!this.links.size && room.players.every(p => now - p.away > disconnectGrace)) ||
        (room.phase !== "race" && now - room.since > lobbyLimit) ||
        (room.phase === "race" && now - room.since > raceLimit + 60000)) return this.clear();
    await this.ctx.storage.setAlarm(now + 30000);
    for (const [ws, peer] of this.peers) {
      if (!peer.session) continue;
      const driver = await this.env.ACCOUNTS.connected(peer.session).catch(() => undefined);
      if (driver === undefined) continue;
      if (!this.peers.has(ws)) continue;
      if (!driver || peer.id !== "driver:" + driver.number) this.drop(ws, true, 4001);
      else {
        const player = room.players.find(p => p.id === peer.id);
        if (player && player.name !== driver.name) {
          player.name = driver.name;
          this.notify();
        }
      }
    }
    if (this.room?.phase === "race") this.schedule();
  }
}
