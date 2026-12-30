import { expect, test } from "bun:test";
import { RaceVoice } from "./voice.js";

const offer = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\n";
function room(enabled = true) {
  const pending = [], reports = [], calls = [];
  const ctx = { waitUntil: task => pending.push(task) };
  const accounts = {
    raceVoiceAvailable: async () => enabled,
    raceVoicePaused: async () => false,
    raceVoiceUsage: async () => true,
    reportRaceVoice: async (by, who) => { reports.push([by, who]); return { paused: true }; },
    async raceRelay(method, path, body) {
      calls.push({ method, path, body });
      if (path === "new") return { sessionId: "session-" + calls.length };
      if (method === "PUT") return {};
      if (body.sessionDescription) return { sessionDescription: { type: "answer", sdp: "answer" } };
      return { tracks: body.tracks.map((t, i) => ({ ...t, mid: String(i + 1) })),
        sessionDescription: { type: "offer", sdp: "pull" } };
    },
  };
  const chat = new RaceVoice(ctx, accounts);
  async function settle() {
    while (pending.length) await Promise.all(pending.splice(0));
  }
  async function connect(name) {
    const packets = [];
    const socket = { readyState: WebSocket.OPEN, send(text) {
      const data = JSON.parse(text);
      packets.push(data);
      if (data.offer) queueMicrotask(() => send({ answer: "answer", turn: data.turn }));
    } };
    const send = msg => chat.message(socket, JSON.stringify({ type: "voice", ...msg }), Date.now());
    await chat.attach(socket, { id: "guest:private-" + name, name });
    return {
      packets, send, id: packets[0]?.welcome,
      leave: () => chat.detach(socket),
      async join(open = true) {
        send({ offer, turn: 1, mutes: [] });
        await settle();
        send({ open, turn: 1 });
        await settle();
      },
    };
  }
  return { chat, accounts, calls, connect, settle, reports };
}

test("no relay, invalid media and invented reports cannot start voice", async () => {
  const offline = room(false);
  const guest = await offline.connect("Ana");
  await guest.join();
  expect(guest.packets).toEqual([]);
  expect(offline.calls).toEqual([]);
  const r = room();
  const a = await r.connect("Ana");
  a.send({ offer: offer.replace("audio", "video"), turn: 1 });
  a.send({ offer, turn: 1, mutes: ["invalid"] });
  a.send({ report: a.id });
  await r.settle();
  expect(r.calls).toEqual([]);
  expect(r.reports).toEqual([]);
});

test("only a received track can be reported, and a pause closes the reported voice alone", async () => {
  const r = room();
  const a = await r.connect("Ana"), b = await r.connect("Bo");
  try {
    await a.join();
    b.send({ report: a.id });
    await r.settle();
    expect(r.reports).toEqual([]);
    await b.join(null);
    expect(r.chat.members()).toEqual([{ id: a.id, name: "Ana", open: true }, { id: b.id, name: "Bo", open: null }]);
    expect(JSON.stringify(b.packets)).not.toMatch(/guest:private|session-/);
    expect(b.packets.some(m => m.hears?.["1"] === a.id)).toBeTrue();
    expect(a.packets.some(m => m.hears)).toBeFalse();
    b.send({ mutes: [a.id] });
    await r.settle();
    b.send({ report: a.id });
    await r.settle();
    expect(r.reports).toEqual([[b.id, a.id]]);
    expect(a.packets.some(m => m.off && m.paused)).toBeTrue();
    expect(r.chat.members().map(m => m.id)).toEqual([b.id]);
  } finally {
    a.leave();
    b.leave();
    await r.settle();
  }
  expect(r.chat.timer).toBeNull();
});

test("the same guest keeps a mute across sockets and exhausted usage ends all tracks", async () => {
  const r = room();
  const a = await r.connect("Ana"), b = await r.connect("Bo");
  await a.join();
  await b.join();
  a.send({ mutes: [b.id] });
  await r.settle();
  b.leave();
  const back = await r.connect("Bo");
  try {
    expect(back.id).toBe(b.id);
    await back.join();
    expect(back.packets.some(m => m.hears)).toBeFalse();
    a.send({ mutes: [] });
    await r.settle();
    expect(back.packets.some(m => m.hears)).toBeTrue();
    r.accounts.raceVoiceUsage = async () => false;
    await Bun.sleep(5);
    r.chat.meter();
    await r.settle();
    expect(r.chat.members()).toEqual([]);
    expect(r.chat.timer).toBeNull();
  } finally {
    a.leave();
    back.leave();
    await r.settle();
  }
});
