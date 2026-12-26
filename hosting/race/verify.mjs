// run against the paired local workers. these public queue tests must never
// match a real player, and no production login is needed.
import assert from "node:assert/strict";
import { ranking, acknowledged } from "./.build/assets/deck/grid.js";

const base = "http://127.0.0.1:" + (process.env.RACE_PORT || 8795);
const open = new Set();
const waitFor = async (test, message) => {
  const end = performance.now() + 10000;
  while (!test()) {
    if (performance.now() > end) throw Error(message);
    await Bun.sleep(25);
  }
};

async function join(path, options = {}) {
  const { origin = base, reject = false } = options;
  const cookie = options.cookie ?? (await fetch(base + "/api/driver")).headers.getSetCookie()[0].split(";")[0];
  const ws = new WebSocket(base.replace("http", "ws") + "/api/room/" + path, {
    headers: { Origin: origin, Cookie: cookie, "X-Grid": "unknown" },
  });
  open.add(ws);
  ws.binaryType = "arraybuffer";
  const peer = { ws, cookie, frames: new Map(), send: (...message) => ws.send(JSON.stringify(message)) };
  ws.onmessage = event => {
    if (typeof event.data === "string") {
      const message = JSON.parse(event.data);
      if (message.type === "room") peer.room = message;
    } else {
      peer.frame = new Float32Array(event.data);
      peer.frames.set(peer.frame[0], peer.frame);
    }
  };
  ws.onerror = () => { peer.error = true; };
  ws.onclose = () => { peer.closed = true; open.delete(ws); };
  await waitFor(() => peer.room || peer.closed || peer.error, "no answer to " + path);
  if (reject) return assert(!peer.room, "unexpected admission to " + path);
  assert(peer.room, "could not join " + path);
  return peer;
}

try {
  const path = "quick/aurelia/formula";
  await join(path, { reject: true, cookie: "" });
  await join(path, { reject: true, origin: "https://other.test" });
  await join("AAAAAAA", { reject: true });
  const a = await join(path);
  const code = a.room.code;
  await join(code, { reject: true, cookie: a.cookie });
  const b = await join(path);
  const c = await join(code);
  const d = await join(code);
  await join(code, { reject: true });
  const other = await join(path);
  assert.notEqual(other.room.code, code);
  const gt = await join("quick/aurelia/gt");
  assert.notEqual(gt.room.code, other.room.code);
  other.send("leave");
  gt.send("leave");
  const peers = [a, b, c, d];
  await waitFor(() => peers.every(p => p.room.roster.length === 4), "incomplete roster");
  assert.deepEqual(peers.map(p => p.room.slot), [0, 1, 2, 3]);
  for (const p of peers) {
    assert.equal(p.room.code, code);
    assert.deepEqual(p.room.roster, a.room.roster);
    assert(!JSON.stringify(p.room).includes(p.cookie.split("=")[1]));
    assert(p.room.roster.every(driver => !driver.number && driver.name.startsWith("Guest ")));
  }
  for (const p of [a, b, c]) p.send("ready", true);
  await waitFor(() => d.room.roster.filter(p => p.ready).length === 3, "missing ready state");
  assert.equal(a.room.phase, "lobby");
  d.send("ready", true);
  await waitFor(() => peers.every(p => p.frame), "no countdown");
  for (const peer of peers) assert.equal(peer.frames.keys().next().value, -180);
  a.send("pose", 999999, 0, 0, true);
  a.send("drive", 300, 0, 1.1, false);
  a.send("drive", 301, 0, 0, 1);
  a.send("drive", 302, 0, 1, false, 10);
  b.send("drive", 10, 0, 0, false);
  b.send("drive", 9, 0, 1, false);
  for (let i = 1; i <= 54; i++) {
    c.send("drive", i, 0, 1, false);
    await Bun.sleep(100);
  }
  // two seconds of driving arrive at once, as after a break in the network. the driver stays in the race.
  for (let i = 101; i <= 220; i++) c.send("drive", i, 0, 1, false);
  await waitFor(() => acknowledged(c.frame, 2) === 220, "a burst of late controls was lost");
  assert(!c.closed);
  const tick = Math.min(...peers.map(p => p.frame[0]));
  const frame = a.frames.get(tick);
  assert(tick > 100);
  for (const p of peers) assert.deepEqual(p.frames.get(tick), frame);
  assert.equal(acknowledged(frame, 0), 0);
  assert.equal(acknowledged(frame, 1), 10);
  assert(acknowledged(frame, 2) >= 50);
  // every car has the same number of values, and hits is the fourteenth.
  const width = (frame.length - 2) / frame[1];
  const hits = slot => frame[2 + slot * width + 13];
  assert(hits(0) > 0 && hits(2) > 0 && frame[2] > 1);
  b.ws.close();
  await waitFor(() => !a.room.roster[1].connected, "missing disconnect");
  const back = await join(code, { cookie: b.cookie });
  assert.equal(back.room.slot, 1);
  assert(a.room.raceId && a.room.raceId === back.room.raceId);
  await waitFor(() => back.frame?.[0] > tick, "room did not resume");
  d.send("leave");
  await waitFor(() => ranking(a.frame).at(-1).finish === -1, "driver did not retire");
  await join(code, { cookie: d.cookie, reject: true });
  for (const p of [a, c, back]) p.ws.close();
  await waitFor(() => [a, c, back].every(p => p.closed), "could not disconnect");
  await Bun.sleep(300);
  const again = await join(code, { cookie: a.cookie });
  assert.equal(again.room.raceId, a.room.raceId);
  await waitFor(() => again.frame?.[0] >= tick + 30, "clock stopped during a disconnect");
  again.send("leave");
  console.log("Admission, matchmaking, four drivers, invalid controls, shared impact, rejoin and retirement passed");
} finally {
  for (const ws of open) ws.close();
}
