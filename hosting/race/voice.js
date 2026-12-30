// the race socket is the source of membership. only media travels through the relay.
import { withDeadline } from "../drive-budget.js";
import { digest } from "../hub-profile.js";
import { oneVoice, Voice } from "../voice-relay.js";

const key = /^[a-f0-9]{32}$/;
const tell = (ws, data) => {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "voice", ...data }));
};

export class RaceVoice {
  seats = new Map();

  constructor(ctx, accounts) {
    this.ctx = ctx;
    this.accounts = accounts;
  }

  async attach(ws, player) {
    const seat = { ws, player, met: new Map(), last: 0, budget: 40 };
    this.seats.set(ws, seat);
    // a separate, stable id lets a mute follow even a guest without sharing a cookie or a session.
    const id = (await digest("race-voice:" + player.id)).slice(0, 32);
    const available = await withDeadline(this.accounts.raceVoiceAvailable()).catch(() => false);
    if (!available || !this.seats.has(ws)) return;
    seat.id = id;
    tell(ws, { welcome: id, members: this.members() });
  }

  members() {
    return [...this.seats.values()].filter(s => s.live).map(({ id, player, live }) =>
      ({ id, name: player.name, open: live.open }));
  }

  refresh() {
    const members = this.members();
    for (const { ws, id } of this.seats.values()) if (id) tell(ws, { members });
    this.route();
  }

  route() {
    const drivers = [];
    for (const { id, live, voice } of this.seats.values()) {
      if (live && live.open !== null) drivers.push({ id, session: voice.session, mutes: voice.mutes });
    }
    for (const { id, live, voice } of this.seats.values()) {
      if (live) this.ctx.waitUntil(voice.room(id, drivers));
    }
  }

  // keep active negotiations awake in lobbies and at results. retry refused tracks and
  // bill time per received track, including the last partial interval on disconnect.
  meter() {
    const now = Date.now();
    let ms = 0;
    for (const seat of this.seats.values()) {
      if (!seat.voice) continue;
      ms += seat.voice.hears.size * (now - seat.metered);
      seat.metered = now;
    }
    if (ms) this.ctx.waitUntil(withDeadline(this.accounts.raceVoiceUsage(ms)).catch(() => false).then(ok => {
      if (ok) return;
      for (const seat of this.seats.values()) {
        if (seat.voice) tell(seat.ws, { off: true });
        this.stop(seat);
      }
    }));
  }

  stop(seat) {
    if (!seat?.voice) return;
    const { voice, live } = seat;
    seat.live = seat.voice = null;
    this.ctx.waitUntil(voice.end());
    if (live) this.refresh();
    if (![...this.seats.values()].some(s => s.voice)) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  detach(ws) {
    const seat = this.seats.get(ws);
    if (seat?.voice) this.meter();
    this.seats.delete(ws);
    this.stop(seat);
  }

  async report(seat, id) {
    const person = seat.met.get(id);
    if (!person || person.pending) return;
    person.pending = true;
    const result = await withDeadline(this.accounts.reportRaceVoice(seat.id, id)).catch(() => null);
    if (!result) {
      person.pending = false;
      return;
    }
    tell(seat.ws, { reported: id });
    if (!result.paused) return;
    for (const target of this.seats.values()) if (target.id === id) {
      tell(target.ws, { off: true, paused: true });
      this.stop(target);
    }
  }

  message(ws, raw, now) {
    const seat = this.seats.get(ws);
    if (!seat?.id) return;
    seat.budget = Math.min(40, seat.budget + (now - seat.last) / 200);
    seat.last = now;
    if (seat.budget < 1) return;
    seat.budget--;
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    const { offer, answer, open, off, mutes, report, turn } = message;
    if (message.type !== "voice") return;
    if (off === true) {
      this.meter();
      return this.stop(seat);
    }
    if (typeof report === "string") return this.ctx.waitUntil(this.report(seat, report));
    if (mutes !== undefined && (!Array.isArray(mutes) || mutes.length > 200 ||
        !mutes.every(id => typeof id === "string" && key.test(id)))) return;
    if (mutes && !offer && seat.voice) {
      this.ctx.waitUntil(seat.voice.mute(mutes));
      return this.route();
    }
    if (!Number.isSafeInteger(turn)) return;
    if (typeof offer === "string" && oneVoice(offer)) {
      if (now - seat.asked < 500) return tell(ws, { turn, lost: true });
      seat.asked = now;
      // a replacement starts with the current room and mute lists, never old subscriptions.
      if (seat.voice) {
        this.meter();
        this.stop(seat);
      }
      const voice = seat.voice = new Voice({
        paused: () => this.accounts.raceVoicePaused(seat.id),
        call: (method, path, body) => this.accounts.raceRelay(method, path, body),
      }, seat.met, data => {
        if (seat.voice !== voice) return;
        tell(ws, data);
        if (data.lost || data.off) this.stop(seat);
      });
      seat.metered = now;
      this.timer ??= setInterval(() => { this.meter(); this.route(); }, 4000);
      this.ctx.waitUntil(voice.start(offer, turn, mutes));
    } else if (typeof answer === "string") {
      seat.voice?.answer(answer, turn);
    } else if ((typeof open === "boolean" || open === null) && seat.voice?.connected(turn)) {
      if (seat.live?.open === open) return;
      seat.live = { open };
      this.refresh();
    }
  }
}
