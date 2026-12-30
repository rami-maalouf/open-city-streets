import { afterEach, beforeEach, expect, test } from "bun:test";
import { hasVoice, oneVoice, Voice } from "./voice-relay.js";

let people;
const env = { VOICE_APP_ID: "app", VOICE_APP_SECRET: "secret",
  PLAYERS: { prepare: () => ({ bind() {} }), batch: async () => [{}, { results: [{ people }] }] } };
const audio = "m=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\n";
const offer = "v=0\r\n" + audio;
const original = globalThis.fetch;
let calls, said, refuse, broken, voice, line, met;

// the relay answers at once here, and the browser too.
beforeEach(() => {
  [calls, said, refuse, broken, line, people] = [[], [], new Set(), false, 0, 0];
  globalThis.fetch = async (url, { method, headers, body }) => {
    expect(headers.Authorization).toBe("Bearer secret");
    const path = String(url).replace("https://rtc.live.cloudflare.com/v1/apps/app/sessions/", "");
    const { tracks, sessionDescription } = body ? JSON.parse(body) : {};
    calls.push({ path, tracks });
    if (broken) return Response.json({ errorCode: "internal_error" }, { status: 500 });
    if (path === "new") return Response.json({ sessionId: "s" + calls.length });
    if (method === "PUT") return Response.json({ tracks });
    if (sessionDescription) return Response.json({ sessionDescription: { type: "answer", sdp: "answer" }, tracks });
    const results = tracks.map(t => refuse.has(t.sessionId) ? { ...t, errorCode: "not_found_track_error" } : { ...t, mid: String(++line) });
    return Response.json({ tracks: results, sessionDescription: { type: "offer", sdp: "offer" } });
  };
  met = new Map();
  voice = Voice.city(env, "account", met, message => {
    said.push(message);
    if (message.offer) queueMicrotask(() => voice.answer("answer", message.turn));
  });
});
afterEach(() => { globalThis.fetch = original; });

const settled = async () => { do await Bun.sleep(1); while (voice.busy); };
const at = (x, z = 0) => ({ x, z });
const ana = { number: 7, pose: at(0) };
let plates = 100;
const person = (id, x, session = "of-" + id) =>
  ({ id, number: plates++, pose: at(x), voice: { session, open: true, mutes: [] } });
const heard = () => [...voice.hears.keys()].sort();
async function connect() {
  await voice.start(offer, 1);
  voice.connected(1);
  await settled();
}

test("a site without a relay has no voice", () => {
  expect(hasVoice({})).toBe(false);
  expect(hasVoice({ VOICE_APP_ID: "app" })).toBe(false);
  expect(hasVoice(env)).toBe(true);
});

test("a browser may offer one microphone and nothing else", () => {
  expect(oneVoice(offer)).toBe(true);
  for (const sdp of ["", "v=0\r\n", offer.replace("audio", "video"), offer.replace("a=mid:0", ""), offer + audio,
    offer + "m=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=mid:1\r\n"]) expect(oneVoice(sdp)).toBe(false);
});

test("nobody is heard before the own connection stands, and people without a voice never are", async () => {
  await voice.start(offer, 1);
  await voice.near(ana, [person("a", 5)]);
  expect(voice.hears.size).toBe(0);
  voice.connected(1);
  await settled();
  expect(heard()).toEqual(["a"]);
  const listener = { ...person("listener", 4), voice: { session: null, open: false, mutes: [] } };
  await voice.near(ana, [person("a", 5), { id: "silent", pose: at(3) }, listener]);
  expect(heard()).toEqual(["a"]);
});

test("a crowd is limited to the eight nearest, and equal distances do not take turns", async () => {
  await connect();
  const crowd = Array.from({ length: 12 }, (_, i) => person("p" + String(i).padStart(2, "0"), 10 + i * 5));
  await voice.near(ana, crowd);
  expect(heard()).toEqual(crowd.slice(0, 8).map(p => p.id));
  // the ninth passes the eighth by a few metres, then by many.
  crowd[8].pose.x = 41;
  await voice.near(ana, crowd);
  expect(heard()).not.toContain("p08");
  crowd[8].pose.x = 12;
  await voice.near(ana, crowd);
  expect(heard()).toContain("p08");
  expect(voice.hears.size).toBe(8);
});

test("all 19 other race drivers can be heard at once, with no positions or nearest limit", async () => {
  await connect();
  const drivers = Array.from({ length: 20 }, (_, i) => ({ id: "d" + i, session: "s" + i, mutes: [] }));
  await voice.room("d0", drivers);
  expect(voice.hears.size).toBe(19);
  expect(voice.hears.has("d0")).toBeFalse();
  drivers[19].mutes.push("d0");
  await voice.mute(["d18"]);
  drivers[17].session = null;
  await voice.room("d0", drivers);
  expect([...voice.hears.keys()]).toEqual(drivers.slice(1, 17).map(d => d.id));
  await voice.room("d0", []);
  expect(heard()).toEqual([]);
});

test("a mute closes both directions, whoever made it", async () => {
  await connect();
  const [bo, cy] = [person("bo", 5), person("cy", 6)];
  await voice.near(ana, [bo, cy]);
  expect(heard()).toEqual(["bo", "cy"]);
  await voice.mute([bo.number]);
  expect(heard()).toEqual(["cy"]);
  await voice.near(ana, [bo, cy]);
  expect(heard()).toEqual(["cy"]);
  // cy does not want to hear ana, so ana cannot listen to cy either.
  cy.voice.mutes = [3, ana.number];
  await voice.near(ana, [bo, cy]);
  expect(heard()).toEqual([]);
  await voice.mute([]);
  cy.voice.mutes = [3];
  await voice.near(ana, [bo, cy]);
  expect(heard()).toEqual(["bo", "cy"]);
  // a new connection brings its own list, before anybody opens on it.
  await voice.start(offer, 2, [bo.number]);
  voice.connected(2);
  await settled();
  expect(heard()).toEqual(["cy"]);
});

test("a voice that several people reported stays off, and nothing reaches the relay", async () => {
  people = 3;
  await voice.start(offer, 1);
  expect(said).toEqual([{ off: true, paused: true, turn: 1 }]);
  expect(calls).toEqual([]);
  expect(voice.connected(1)).toBeUndefined();
});

test("a person with a new connection is opened again, and a closed microphone gets a second try", async () => {
  await connect();
  await voice.near(ana, [person("a", 5)]);
  await voice.near(ana, [person("a", 5, "again")]);
  expect(voice.hears.get("a").session).toBe("again");
  expect(said.filter(m => m.gone).map(m => m.gone)).toEqual([["a"]]);
  refuse.add("of-b");
  await voice.near(ana, [person("b", 5)]);
  const asked = calls.length;
  await voice.near(ana, [person("b", 5)]);
  expect(calls.length).toBe(asked);
  expect(voice.hears.size).toBe(0);
  // only a voice that really opened can be reported, and also later.
  await voice.end();
  expect([...met.keys()]).toEqual(["a"]);
});

test("a reconnect during a track request never asks the discarded browser connection to answer", async () => {
  await connect();
  const pending = voice.near(ana, [person("a", 5)]);
  expect(calls.at(-1).tracks[0].location).toBe("remote");
  await voice.start(offer, 2);
  await pending;
  expect(said).toEqual([{ answer: "answer", turn: 1 }, { answer: "answer", turn: 2 }]);
  expect(calls.find(c => c.path.endsWith("tracks/close")).tracks).toEqual([{ mid: "0" }, { mid: "1" }]);
});

test("a late answer of an older connection is ignored, and the new one takes over", async () => {
  await connect();
  voice.tell = message => said.push(message);
  const pending = voice.near(ana, [person("a", 5)]);
  await Bun.sleep(5);
  expect(said.at(-1).offer).toBe("offer");
  voice.answer("late", 0);
  expect(calls.at(-1).path).not.toContain("renegotiate");
  await voice.start(offer, 2);
  await pending;
  expect(said.at(-1)).toEqual({ answer: "answer", turn: 2 });
  expect(said.some(m => m.lost)).toBe(false);
  // the relay stopped both lines of the first connection, so an old page cannot listen on.
  expect(calls.find(c => c.path.endsWith("tracks/close")).tracks).toEqual([{ mid: "0" }, { mid: "1" }]);
  expect(voice.connected(1)).toBeUndefined();
});

test("a failed change gives the connection up once, and the end closes every line", async () => {
  await connect();
  await voice.near(ana, [person("a", 5)]);
  broken = true;
  await voice.near(ana, [person("a", 5), person("b", 6)]);
  expect(said.filter(m => m.lost)).toHaveLength(1);
  expect(voice.hears.size).toBe(0);
  broken = false;
  await connect();
  await voice.near(ana, [person("a", 5)]);
  await voice.end();
  expect(calls.at(-1).tracks).toHaveLength(2);
  const last = calls.length;
  await voice.near(ana, [person("a", 5)]);
  expect(calls.length).toBe(last);
});

test("a long drive past many people takes a fresh connection in a quiet moment", async () => {
  await connect();
  for (let i = 0; i < 30; i++) {
    await voice.near(ana, [person("p" + i, 5)]);
    expect(said.some(m => m.lost)).toBe(false);
  }
  await voice.near(ana, []);
  expect(said.at(-1)).toEqual({ lost: true, turn: 1 });
});
