import { DurableObject } from "cloudflare:workers";
import { publicQueue } from "./join.js";
import { RaceVoice } from "./voice.js";
import physics from "./.build/assets/deck/grid.wasm";
import { courses, grid, hz, ranking, acknowledged } from "./.build/assets/deck/grid.js";
import { levels } from "./.build/assets/deck/levels.js";
import { most } from "./.build/assets/deck/lineup.js";
import { unpack } from "./.build/assets/deck/roads.js";

const disconnectGrace = room => room.quick ? 15000 : 120000;
const lobbyLimit = 10 * 60_000;
const capacity = room => room.quick ? 4 : most;
const raceLimit = 20 * 60_000;
// a gamepad sends up to 60 messages in a second, and after a short break in the network they arrive all at once.
const burst = 256;
const send = (ws, data) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(data);
};
const reject = status => new Response(null, { status });

// controls always go to the same slot. a custom grid lists those slots from front to back.
function removeSlot(room, slot) {
  if (room.order) room.order = room.order.filter(i => i !== slot).map(i => i > slot ? i - 1 : i);
}

export class RaceRoom extends DurableObject {
  links = new Map();
  peers = new Map();
  timer = null;
  lastSave = 0;

  constructor(ctx, env) {
    super(ctx, env);
    if (env.ACCOUNTS) this.chat = new RaceVoice(ctx, env.ACCOUNTS);
    this.kv = ctx.storage.kv;
    const saved = this.kv.get("race");
    if (!saved) return;
    this.room = saved.room;
    this.room.ai ??= [];
    this.room.revision ??= 0;
    for (const ws of ctx.getWebSockets()) {
      const { id, session } = ws.deserializeAttachment();
      this.attach(ws, id, session);
    }
    ctx.blockConcurrencyWhile(() => this.resume(saved.frame));
  }

  async resume(frame) {
    this.road = await this.loadRoad(this.room.circuit);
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

  async loadRoad(circuit) {
    const file = new URL("/deck/roads/" + circuit + ".road", "https://race.internal");
    return unpack(await this.env.ASSETS.fetch(file));
  }

  changed() {
    this.room.revision++;
    for (const player of this.room.players) player.ready = false;
    this.notify();
  }

  async changeCircuit(ws, circuit) {
    const room = this.room;
    if (this.loading || !courses.includes(circuit) || circuit === room.circuit) return;
    this.loading = circuit;
    this.changed();
    const road = await this.loadRoad(circuit).catch(() => null);
    if (this.room !== room) return;
    this.loading = null;
    if (road) {
      this.road = road;
      room.circuit = circuit;
    } else send(ws, JSON.stringify({ type: "road-error" }));
    this.notify();
  }

  changeDriver(id, delta) {
    const { players, ai } = this.room;
    if (!levels.some(level => level.id === id)) return;
    const free = capacity(this.room) - players.length - ai.length;
    if ((delta === 1 || delta === "fill") && free > 0) {
      const count = delta === "fill" ? free : 1;
      for (let i = 0; i < count; i++) {
        this.room.order?.push(players.length + ai.length);
        ai.push(id);
      }
    } else if (delta === -1 && ai.includes(id)) {
      const index = ai.lastIndexOf(id);
      removeSlot(this.room, players.length + index);
      ai.splice(index, 1);
    } else return;
    this.changed();
  }

  moveDriver(from, to, revision) {
    const room = this.room;
    const length = room.players.length + room.ai.length;
    const valid = i => Number.isInteger(i) && i >= 0 && i < length;
    if (revision !== room.revision || !valid(from) || !valid(to) || from === to) return;
    const order = room.order ??= Array.from({ length }, (_, i) => i);
    const [slot] = order.splice(from, 1);
    order.splice(to, 0, slot);
    this.changed();
  }

  attach(ws, id, session) {
    this.links.set(id, ws);
    this.peers.set(ws, { id, session, budget: burst, last: Date.now(), input: 0 });
    const player = this.room.players.find(p => p.id === id);
    if (this.chat && player) this.ctx.waitUntil(this.chat.attach(ws, player));
  }

  makeGrid() {
    const { players, formula, model, ai, order } = this.room;
    return grid(physics, this.road, formula, players.length + ai.length, model, ai, order);
  }

  persist() {
    this.lastSave = Date.now();
    this.kv.put("race", { room: this.room, frame: this.frame });
  }

  notify() {
    this.persist();
    const { id, circuit, formula, model, round, phase, players, quick, raceId, ai, revision } = this.room;
    const roster = players.map(({ name, number, ready, away }) => ({ name, number, ready, connected: !away }));
    for (const [i, difficulty] of ai.entries()) {
      const level = levels.find(l => l.id === difficulty);
      roster.push({ name: `AI ${i + 1} · ${level.label}`, connected: true, ai: true });
    }
    for (const [key, ws] of this.links) {
      const slot = players.findIndex(p => p.id === key);
      send(ws, JSON.stringify({ type: "room", code: id, phase, round, raceId, circuit, formula, model, quick,
        slot, roster, ai, revision, order: this.room.order, capacity: capacity(this.room), loading: this.loading }));
    }
  }

  unlist() {
    const { id, quick } = this.room;
    if (quick) this.ctx.waitUntil(publicQueue(this.env).release(id).catch(() => {}));
  }

  async fetch(request) {
    const { id, driver, match } = JSON.parse(request.headers.get("X-Grid"));
    if (this.abandoned(Date.now())) this.resetLobby();
    // only the first public driver's car and circuit matter. later arrivals load the existing grid.
    if (!this.room) {
      if (!match) return reject(404);
      this.room = { id, ...match, round: 0, phase: "lobby", players: [], ai: [], revision: 0, since: Date.now() };
      await this.ctx.blockConcurrencyWhile(async () => { this.road = await this.loadRoad(match.circuit); });
      this.ctx.waitUntil(this.ctx.storage.setAlarm(Date.now() + 30000));
    } else if (match && (!match.quick || !this.room.quick || this.room.phase !== "lobby")) {
      return reject(409);
    }
    const { players, phase } = this.room;
    if (this.links.has(driver.id)) return reject(403);
    let player = players.find(p => p.id === driver.id);
    if (!player) {
      // keep a full lobby eligible if a seat opens up. a fifth driver rolls the queue forward on 409.
      if (phase !== "lobby" || players.length + this.room.ai.length >= capacity(this.room)) return reject(409);
      if (players.some(p => p.name === driver.name)) return reject(403);
      player = { id: driver.id, name: driver.name, number: driver.number, ready: false, away: 0 };
      if (!this.room.quick && players.length) this.room.revision++;
      if (this.room.order) {
        // a late guest goes to the back without displacing anyone the host has arranged.
        this.room.order = this.room.order.map(i => i >= players.length ? i + 1 : i);
        this.room.order.push(players.length);
      }
      players.push(player);
    } else {
      if (!player.away || Date.now() - player.away > disconnectGrace(this.room)) return reject(409);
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
      if (player.away && now - player.away > disconnectGrace(this.room)) this.sim.retire(slot);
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
    const voice = typeof data === "string" && data.startsWith('{"type":"voice"');
    if (peer.budget < 0 || typeof data !== "string" || data.length > (voice ? 98304 : 128)) {
      this.drop(ws, true, 1008);
      return;
    }
    if (voice) return this.chat?.message(ws, data, now);
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!Array.isArray(msg)) return;
    const [type] = msg;
    const { phase, players } = this.room;
    const slot = players.findIndex(p => p.id === peer.id);
    if (slot < 0) return;
    if (type === "leave") return this.drop(ws, true);
    if (type === "ping" && Number.isFinite(msg[1])) {
      send(ws, JSON.stringify({ type: "pong", sent: msg[1] }));
      return;
    }
    if (phase === "lobby" && !this.room.quick && slot === 0) {
      if (type === "circuit" && msg.length === 2) return this.changeCircuit(ws, msg[1]);
      if (type === "ai" && msg.length === 3) return this.changeDriver(msg[1], msg[2]);
      if (type === "move" && msg.length === 4) return this.moveDriver(msg[1], msg[2], msg[3]);
      if (type === "clear-ai" && msg.length === 1 && this.room.ai.length) {
        this.room.ai = [];
        if (this.room.order) this.room.order = this.room.order.filter(i => i < players.length);
        return this.changed();
      }
    }
    if (type === "ready" && phase !== "race" && typeof msg[1] === "boolean") {
      const [, ready, revision = 0] = msg;
      if (this.loading || revision !== this.room.revision || players[slot].ready === ready) return;
      players[slot].ready = ready;
      const present = players.filter(p => !p.away);
      if (present.length + this.room.ai.length >= 2 && present.every(p => p.ready)) {
        for (let i = players.length - 1; i >= 0; i--) if (players[i].away) removeSlot(this.room, i);
        this.room.players = present;
        this.start();
      } else this.notify();
      return;
    }
    const [, seq, steer, pedal, reverse] = msg;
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
    this.chat?.detach(ws);
    if (ws.readyState < WebSocket.CLOSING) ws.close(code, leave ? "Left race" : "Disconnected");
    const { phase, players } = this.room;
    const slot = players.findIndex(p => p.id === peer.id);
    const player = players[slot];
    if (!player) return;
    player.ready = false;
    if (phase === "lobby") {
      if (!this.room.quick) this.room.revision++;
      removeSlot(this.room, slot);
      players.splice(slot, 1);
    } else {
      player.away = leave ? 1 : Date.now();
      if (leave && phase === "race") {
        this.sim.retire(slot);
        this.frame = this.sim.snapshot();
        this.broadcast();
      }
    }
    if (this.abandoned(Date.now()) || (!this.links.size && phase === "lobby")) this.resetLobby();
    else if (!this.links.size && this.room.quick && (leave || phase !== "race")) this.clear();
    else if (phase === "lobby" && players.length + this.room.ai.length >= 2 && players.every(p => p.ready)) this.start();
    else this.notify();
  }

  webSocketClose(ws, code) {
    // a hibernating socket can still be half-open after receiving a close.
    if (code !== 1006 && this.peers.has(ws) && ws.readyState === WebSocket.CLOSING) ws.close(1000);
    this.drop(ws);
  }
  webSocketError(ws) { this.drop(ws); }

  abandoned(now) {
    const room = this.room;
    return room && !room.quick && !this.links.size && room.phase !== "lobby" &&
      room.players.every(p => now - p.away > disconnectGrace(room));
  }

  resetLobby() {
    const room = this.room;
    if (room.quick) return this.clear();
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = this.sim = this.frame = this.loading = null;
    // retain only the private setup. the next driver with the invite hosts a fresh grid.
    const { id, circuit, formula, model, order, players } = room;
    const ai = order ? order.filter(i => i >= players.length).map(i => room.ai[i - players.length]) : room.ai;
    this.room = { id, circuit, formula, model, ai, quick: false, round: 0, phase: "lobby",
      players: [], revision: 0, since: Date.now() };
    this.persist();
  }

  clear() {
    if (!this.room) return;
    this.unlist();
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    for (const ws of this.links.values()) {
      this.chat?.detach(ws);
      if (ws.readyState === WebSocket.OPEN) ws.close(4000, "Room expired");
    }
    this.links.clear();
    this.peers.clear();
    this.room = this.sim = this.frame = this.loading = null;
    this.kv.delete("race");
    this.ctx.waitUntil(this.ctx.storage.deleteAlarm());
  }

  async alarm() {
    const room = this.room;
    if (!room) return;
    const now = Date.now();
    if (this.abandoned(now)) this.resetLobby();
    else if ((room.quick && !this.links.size && room.players.every(p => now - p.away > disconnectGrace(room))) ||
        (room.phase !== "race" && (room.quick || !this.links.size) && now - room.since > lobbyLimit) ||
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
          this.chat?.refresh();
          this.notify();
        }
      }
    }
    if (this.room?.phase === "race") this.schedule();
  }
}
