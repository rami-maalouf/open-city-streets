// a browser holds one connection to the media relay and never learns the key.
// the socket host chooses the speakers, by distance in the city and by room in a race.
import { withDeadline } from "./drive-budget.js";
import { voicePaused } from "./voice-reports.js";

const track = "voice";
const nearest = 8;
// people hear each other within 90 metres. open a voice earlier, so that it is there in time, and
// close it later, so that two cars at the edge do not switch it on and off.
const openRadius = 110;
const closeRadius = 135;
// a voice leaves its line in the description of the connection after it closed. take a fresh
// connection in a quiet moment, and at the latest before the list becomes slow.
const manyLines = 24;
const mostLines = 64;
const answerMs = 10_000;
const retryMs = 3000;
const mostMet = 200;

export const hasVoice = env => Boolean(env.VOICE_APP_ID && env.VOICE_APP_SECRET);

// only the worker holding the relay credentials makes these requests.
export async function relayCall(env, method, path, body) {
  const { VOICE_RELAY = "https://rtc.live.cloudflare.com/v1", VOICE_APP_ID, VOICE_APP_SECRET } = env;
  const response = await fetch(VOICE_RELAY + "/apps/" + VOICE_APP_ID + "/sessions/" + path, {
    method,
    headers: { Authorization: "Bearer " + VOICE_APP_SECRET, ...(body && { "Content-Type": "application/json" }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.errorCode) throw Error("voice relay " + (result?.errorCode ?? response.status));
  return result;
}

// a browser brings one microphone. a changed page could offer a film instead, and the relay bills by size.
export const oneVoice = sdp => sdp.match(/^m=/gm)?.length === 1 && /^m=audio /m.test(sdp) && /^a=mid:\S/m.test(sdp);

// the voice of one seat. it survives the renewal of the socket, which only changes who gets told.
export class Voice {
  hears = new Map();
  // the plate numbers that this person muted.
  mutes = [];
  #wanted = new Map();
  #refused = new Map();
  #lines = 0;
  #reply;

  // everybody who was heard goes into met. it belongs to the seat, so a report also works after the voice.
  static city(env, account, met, tell) {
    return new Voice({
      paused: () => voicePaused(env.PLAYERS, account),
      call: (method, path, body) => relayCall(env, method, path, body),
    }, met, tell);
  }

  constructor({ paused, call }, met, tell) {
    this.paused = paused;
    this.call = call;
    this.met = met;
    this.tell = tell;
  }

  // a browser offers its microphone, for the first time or after it lost the connection. it counts
  // its connections, so that a late message never reaches a newer one.
  start(offer, turn, mutes) {
    this.offer = { sdp: offer, turn };
    this.#reply?.();
    return this.mute(mutes);
  }

  // a mute counts at once. the next look at the neighbours brings somebody back.
  mute(numbers = []) {
    this.mutes = numbers;
    for (const [id, { number }] of this.#wanted) if (numbers.includes(number)) this.#wanted.delete(id);
    return this.settle();
  }

  // the relay needs the first packets of a voice before it can hand them on.
  connected(turn) {
    if (turn !== this.turn || !this.session) return;
    if (this.live) return this.session;
    this.live = true;
    if (this.#wanted.size) this.settle();
    return this.session;
  }

  answer(sdp, turn) {
    if (turn === this.turn) this.#reply?.(sdp);
  }

  end() {
    this.over = true;
    this.#reply?.();
    return this.settle();
  }

  // the parked car of a walker is visible to others, but the voice stays with the person. a mute closes
  // both directions, so nobody can listen to somebody who does not want to hear them.
  near({ pose: self, number: own }, peers) {
    const found = [];
    for (const { id, number, voice, pose } of peers) {
      if (!voice?.session || this.mutes.includes(number) || voice.mutes.includes(own)) continue;
      const known = this.hears.has(id);
      const metres = Math.hypot(pose.x - self.x, pose.z - self.z);
      if (metres > (known ? closeRadius : openRadius)) continue;
      // in a crowd, a small lead keeps two people at the same distance from taking turns.
      found.push({ id, number, session: voice.session, rank: metres - (known ? 12 : 0) });
    }
    found.sort((a, b) => a.rank - b.rank);
    this.#wanted = new Map(found.slice(0, nearest).map(person => [person.id, person]));
    return this.settle();
  }

  // a race is one conversation. only the room supplies these identities and sessions.
  room(own, drivers) {
    this.#wanted.clear();
    for (const { id, session, mutes } of drivers) {
      if (id === own || !session || this.mutes.includes(id) || mutes.includes(own)) continue;
      this.#wanted.set(id, { id, number: id, session });
    }
    return this.settle();
  }

  // the relay takes one change of a connection at a time, together with the reply of the browser.
  async settle() {
    // a change may arrive after the last step returned false but before its await resumes.
    if (this.busy) {
      this.changed = true;
      return;
    }
    this.busy = true;
    for (let more = true; more || this.changed;) {
      this.changed = false;
      try {
        more = await this.#step();
      } catch {
        // nobody can trust a connection after a change with an unknown end. a new one is quick.
        if (!this.offer && !this.over) await this.#lose();
      }
    }
    this.busy = false;
  }

  async #step() {
    if (this.over) return this.#release();
    if (this.offer) return this.#open();
    if (!this.live) return false;
    const gone = [...this.hears.keys()].filter(id => this.#wanted.get(id)?.session !== this.hears.get(id).session);
    if (gone.length) return this.#drop(gone);
    if (this.#lines > mostLines || (this.#lines > manyLines && !this.#wanted.size)) return this.#lose();
    const now = Date.now();
    const fresh = [...this.#wanted.values()].filter(({ id }) => !this.hears.has(id) && !(this.#refused.get(id) > now));
    return fresh.length > 0 && this.#add(fresh);
  }

  async #open() {
    await this.#release();
    const { sdp, turn } = this.offer;
    this.offer = null;
    this.turn = turn;
    this.#refused.clear();
    if (await withDeadline(this.paused())) {
      this.#say({ off: true, paused: true });
      return true;
    }
    const mid = /^a=mid:(\S+)/m.exec(sdp)?.[1];
    if (this.over || this.offer) return true;
    const { sessionId } = await this.call("POST", "new");
    const { sessionDescription } = await this.call("POST", sessionId + "/tracks/new", {
      sessionDescription: { type: "offer", sdp },
      tracks: [{ location: "local", mid, trackName: track }],
    });
    this.session = sessionId;
    this.mid = mid;
    this.#lines = 1;
    this.#say({ answer: sessionDescription.sdp });
    return true;
  }

  async #add(fresh) {
    const { tracks = [], sessionDescription } = await this.call("POST", this.session + "/tracks/new", {
      tracks: fresh.map(({ session }) => ({ location: "remote", sessionId: session, trackName: track })),
    });
    const hears = {};
    for (const { id, number, session } of fresh) {
      const line = tracks.find(t => t.sessionId === session && t.mid && !t.errorCode);
      // the other microphone may have closed a moment ago. ask again a little later.
      if (!line) {
        this.#refused.set(id, Date.now() + retryMs);
        continue;
      }
      this.#lines++;
      this.hears.set(id, { session, mid: line.mid });
      hears[line.mid] = id;
      if (!this.met.has(id)) this.met.set(id, { number });
      if (this.met.size > mostMet) this.met.delete(this.met.keys().next().value);
    }
    // a reconnect or stop can arrive during the pull. release the new mids too, but the old browser
    // connection is gone and cannot answer another offer.
    if (this.offer || this.over || sessionDescription?.type !== "offer") return true;
    const answer = await this.#ask({ offer: sessionDescription.sdp, hears });
    await this.call("PUT", this.session + "/renegotiate", { sessionDescription: { type: "answer", sdp: answer } });
    return true;
  }

  async #drop(gone) {
    const mids = gone.map(id => this.hears.get(id).mid);
    for (const id of gone) this.hears.delete(id);
    this.#say({ gone });
    await this.#close(mids);
    return true;
  }

  // a page could keep its old connection open and listen on. so the relay stops every voice in it.
  async #release() {
    if (!this.session) return false;
    await this.#close([this.mid, ...Array.from(this.hears.values(), voice => voice.mid)]).catch(() => {});
    this.hears.clear();
    this.session = null;
    this.live = false;
    return false;
  }

  async #lose() {
    await this.#release();
    this.#say({ lost: true });
    return false;
  }

  #close(mids) {
    return this.call("PUT", this.session + "/tracks/close", { tracks: mids.map(mid => ({ mid })), force: true });
  }

  #say(message) {
    this.tell({ ...message, turn: this.turn });
  }

  #ask(message) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.#reply?.(), answerMs);
      this.#reply = sdp => {
        clearTimeout(timer);
        this.#reply = null;
        if (sdp) resolve(sdp);
        else reject(Error("no answer from the browser"));
      };
      this.#say(message);
    });
  }
}
