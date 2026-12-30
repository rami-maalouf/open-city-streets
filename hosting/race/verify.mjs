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
  ws.onclose = event => { peer.closeCode = event.code; peer.closed = true; open.delete(ws); };
  await waitFor(() => peer.room || peer.closed || peer.error, "no answer to " + path);
  if (reject) {
    assert(!peer.room, "unexpected admission to " + path);
    return peer.closeCode;
  }
  assert(peer.room, "could not join " + path);
  return peer;
}

try {
  const expired = crypto.randomUUID().slice(0, 7).toUpperCase().replace(/[01]/g, "Z");
  assert.equal(await join(expired, { reject: true }), 4004);
  const revived = await join("renew/" + expired + "/spa/gt3");
  assert.equal(revived.room.code, expired);
  assert.equal(revived.room.quick, false);
  await join("renew/" + expired + "/suzuka/formula", { reject: true });
  const invited = await join(expired);
  assert.equal(invited.room.circuit, "spa");
  assert.equal(invited.room.model, "gt3");
  assert.equal(invited.room.slot, 1);
  invited.send("leave");
  revived.send("leave");
  await waitFor(() => revived.closed && invited.closed, "room did not empty");
  const reopened = await join(expired);
  assert.equal(reopened.room.slot, 0);
  assert.equal(reopened.room.model, "gt3");
  reopened.send("leave");
  console.log("Expired invite, same-code renewal, collision protection and empty lobby recovery passed");

  const host = await join("host/spa/formula");
  const friend = await join(host.room.code);
  friend.send("ai", "elite", 1);
  friend.send("circuit", "suzuka");
  friend.send("ready", true, friend.room.revision);
  await waitFor(() => host.room.roster[1]?.ready, "missing guest");
  assert.equal(host.room.circuit, "spa");
  assert.deepEqual(host.room.ai, []);
  host.send("ai", "impossible", 1);
  host.send("ai", "rookie", 2);
  host.send("circuit", "unknown");
  host.send("ai", "pro", 1);
  host.send("ai", "pro", 1);
  await waitFor(() => friend.room.roster.length === 4, "missing opponents");
  assert.equal(friend.room.revision, 3);
  assert.deepEqual(friend.room.ai, ["pro", "pro"]);
  assert(!friend.room.roster.some(p => p.ready));
  friend.send("move", 0, 2, friend.room.revision);
  host.send("move", 1, 4, friend.room.revision);
  host.send("move", 1, 3, friend.room.revision - 1);
  host.send("move", 2, 0, friend.room.revision);
  await waitFor(() => friend.room.order, "missing starting grid");
  assert.deepEqual(friend.room.order, [2, 0, 1, 3]);
  const late = await join(host.room.code);
  assert.deepEqual(late.room.order, [3, 0, 1, 4, 2]);
  late.send("leave");
  await waitFor(() => friend.room.order.length === 4, "late guest did not leave");
  host.send("leave");
  await waitFor(() => friend.room.slot === 0, "host did not transfer");
  assert.deepEqual(friend.room.order, [1, 0, 2]);
  friend.send("move", 1, 0, friend.room.revision);
  friend.send("ai", "pro", -1);
  friend.send("circuit", "spielberg");
  await waitFor(() => friend.room.circuit === "spielberg", "missing new circuit");
  assert.deepEqual(friend.room.ai, ["pro"]);
  friend.send("ready", true, 2);
  friend.send("ai", "elite", 1);
  await waitFor(() => friend.room.ai.length === 2, "stale ready started a race");
  friend.send("ready", true, friend.room.revision);
  await waitFor(() => friend.frame, "one human and two opponents did not start");
  for (let i = 1; i <= 50; i++) {
    friend.send("drive", i, 0, 1, false);
    await Bun.sleep(100);
  }
  assert.equal(friend.frame[1], 3);
  const stride = (friend.frame.length - 2) / 3;
  for (const slot of [1, 2]) assert(friend.frame[4 + stride * slot] > 5);
  friend.send("leave");
  console.log("Host transfer, setup validation, capacity, stale readiness and AI driving passed");

  const leader = await join("host/spa/formula");
  const field = [leader, ...await Promise.all(Array.from({ length: 19 }, () => join(leader.room.code)))];
  await waitFor(() => field.every(p => p.room.roster.length === 20), "missing private drivers");
  await join(leader.room.code, { reject: true });
  leader.send("move", 0, 19, leader.room.revision);
  await waitFor(() => field.every(p => p.room.order?.[19] === 0), "starting order did not reach every peer");
  for (const p of field) p.send("ready", true, p.room.revision);
  await waitFor(() => field.every(p => p.frame), "twenty drivers did not start");
  for (const p of field) {
    assert.equal(p.frame[1], 20);
    assert.equal(ranking(p.frame).at(-1).slot, 0);
    p.send("leave");
  }
  console.log("Twenty human connections, full room rejection and reordered start passed");

  const path = "quick/aurelia/formula";
  await join(path, { reject: true, cookie: "" });
  await join(path, { reject: true, origin: "https://other.test" });
  await join("AAAAAAA", { reject: true });
  const privateHost = await join("host/aurelia/formula");
  const a = await join(path);
  assert.notEqual(a.room.code, privateHost.room.code);
  assert.equal(privateHost.room.roster.length, 1);
  privateHost.send("leave");
  a.send("ai", "elite", 1);
  a.send("circuit", "suzuka");
  const code = a.room.code;
  await join(code, { reject: true, cookie: a.cookie });
  const b = await join("quick/spa/gt3");
  assert.equal(b.room.code, code);
  assert.equal(b.room.circuit, "aurelia");
  assert.equal(b.room.formula, true);
  const c = await join(code);
  const departing = await join(path);
  departing.send("leave");
  await waitFor(() => departing.closed && a.room.roster.length === 3, "seat did not reopen");
  const d = await join("quick/spielberg/gt");
  assert.equal(d.room.code, code);
  await join(code, { reject: true });
  const other = await join("quick/spielberg/gt3");
  assert.notEqual(other.room.code, code);
  const gt = await join("quick/aurelia/gt");
  assert.equal(gt.room.code, other.room.code);
  assert.equal(gt.room.circuit, "spielberg");
  assert.equal(gt.room.model, "gt3");
  other.send("leave");
  gt.send("leave");
  const peers = [a, b, c, d];
  assert.equal(a.room.circuit, "aurelia");
  assert.deepEqual(a.room.ai, []);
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
