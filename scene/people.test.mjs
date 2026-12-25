import { plugin } from "bun";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { footTraffic } from "../deck/foot-traffic.js";
import { act, leap, pose } from "../deck/pedestrians.js";
import { bodies, moves } from "../deck/people/cast.js";
import { begin, bone, bones, jointAt, mix, readPoses, write } from "../deck/pose.js";
import * as T from "../deck/three.js";
import { umbrella } from "../deck/umbrella.js";
import { gravity, rejoin, tumble } from "../deck/walker-impacts.js";
import { cast, dress, seasonOf } from "../deck/wardrobe.js";
import { openLife } from "./pack/life.mjs";

readPoses(new Uint8Array(gunzipSync(readFileSync(new URL("../deck/people/moves.gz", import.meta.url)))));
// the server of the rooms gives the page both folders under one address.
plugin({ name: "deck", setup(build) {
  build.onResolve({ filter: /^\/deck\// }, ({ path }) => ({ path: new URL(".." + path, import.meta.url).pathname }));
  build.onResolve({ filter: /^\/voice\.js$/ }, ({ path }) => ({ path: new URL("../hosting" + path, import.meta.url).pathname }));
} });
const { Motion, place } = await import("../hosting/online.js");
const out = new Float32Array(8 * bones);
const steps = Object.entries(moves).filter(([name, { men }]) => men[3] && !/jog|run/.test(name));

function person(style, more) {
  return { style, clothes: dress(style), x: 0, y: 0, z: 0, yaw: 0, scale: 1, speed: 1.3, walking: 1, gait: 0, look: 0, distance2: 4, seen: 0, ...more };
}
const kindOf = (p) => bodies[cast[p.clothes.who]].kind;

test("a foot that carries the body stays where it is", () => {
  for (const [name, move] of steps) for (const [kind, [first, count, long, reach]] of Object.entries(move)) {
    let slid = 0, carried = 0, last;
    for (let i = 0; i < count; i++) {
      begin();
      mix(first + i, 1);
      write(kind, out, 0);
      const toes = [bone.leftToes, bone.rightToes].map((b) => jointAt(b)), along = (reach * i) / (count - 1);
      if (last) toes.forEach((toe, k) => {
        if (toe[1] > 0.035 || last[k][1] > 0.035) return;
        carried++;
        slid += Math.abs(toe[2] + along - last[k][2]);
      });
      last = toes.map(([x, y, z]) => [x, y, z + along]);
    }
    expect(carried, name + " " + kind).toBeGreaterThan(count / 3);
    // metres for each frame of the clip, against what a body moves in the same time.
    expect(slid / carried / (reach / (count - 1)), name + " " + kind).toBeLessThan(0.42);
  }
});

test("everybody stands on the ground", () => {
  for (const [name, move] of Object.entries(moves)) for (const [kind, [first, count]] of Object.entries(move)) {
    let low = 1, high = 0;
    for (let i = first; i < first + count; i++) {
      begin();
      mix(i, 1);
      write(kind, out, 0);
      const toe = Math.min(jointAt(bone.leftToes)[1], jointAt(bone.rightToes)[1]);
      low = Math.min(low, toe);
      high = Math.max(high, toe);
    }
    expect(low, name + " " + kind).toBeGreaterThan(-0.03);
    if (name !== "lean") expect(low, name + " " + kind).toBeLessThan(0.03);
    if (!name.match(/jog|run|hurry|lean|sit/)) expect(high, name + " " + kind).toBeLessThan(0.05);
  }
});

test("a step covers the ground that a walker covers, at any frame rate", () => {
  for (const fps of [30, 144]) {
    const p = person(12);
    act(p, 1 / fps);
    const [, , , reach] = moves[p.walk][kindOf(p)], start = p.gait;
    p.lastX = p.lastZ = 0;
    for (let i = 0; i < fps; i++) {
      p.z += (reach * bodies[cast[p.clothes.who]].size) / fps;
      act(p, 1 / fps);
    }
    expect(Math.abs(Math.sin((p.gait - start) / 2))).toBeLessThan(0.01);
    // somebody who comes back somewhere else has not run there.
    const { gait } = p;
    p.x += 40;
    act(p, 1 / fps);
    expect(p.gait).toBe(gait);
  }
});

// some seconds of a walk: how far somebody got, and how far their steps reach.
function walked(p, go) {
  const full = 2 * Math.PI;
  let got = 0, stepped = 0;
  act(p, 0);
  for (let i = 0; i < 300; i++) {
    const { gait, x, z } = p;
    go(1 / 60, i);
    act(p, 1 / 60);
    got += Math.hypot(p.x - x, p.z - z);
    const reach = moves[p.move][kindOf(p)][3] * bodies[cast[p.clothes.who]].size * p.scale * (p.move === "run" ? leap : 1);
    stepped += (((p.gait - gait + full) % full) / full) * reach;
  }
  return [got, stepped];
}

test("nobody takes a step too many: on a route, on the way back to it, or as another player", () => {
  const lost = person(12, { returnTo: { x: 0, z: 6, yaw: 0, via: [] } });
  const life = openLife({ footways: { walks: [[[0, 0], [80, 0]]], crossings: [] }, crowd: () => 1.65 });
  const route = footTraffic(life), beside = { x: 40, z: 12, carX: 120, carZ: 120, carHeading: 0, speed: 0 };
  life.work();
  const onRoute = [...route(beside, 0)].sort((a, b) => Math.abs(a.x - 40) - Math.abs(b.x - 40))[0];
  onRoute.clothes = dress(onRoute.style);
  // a pose arrives twelve times in a second, and the frames between them are worked out.
  const player = (speed) => {
    const motion = new Motion(), p = person(12, { yaw: Math.PI / 2 });
    return [p, (dt, i) => {
      const now = i * dt * 1000;
      if (i % 5 === 0) motion.push({ pose: { x: (speed * now) / 1000, z: 0, carX: 0, carZ: 0, heading: Math.PI / 2, carHeading: 0, speed, walking: true }, timestamp: now }, now);
      place(p, motion.sample(now), 0);
    }];
  };
  for (const [p, go] of [
    player(1.8), player(5.6),
    [lost, (dt) => lost.returnTo && rejoin(lost, null, dt, () => 0)],
    [onRoute, (dt) => route(beside, dt)],
  ]) {
    const [got, stepped] = walked(p, go);
    expect(got).toBeGreaterThan(4);
    expect(Math.abs(stepped - got)).toBeLessThan(0.2);
  }
});

test("an umbrella stands upright over the head, in the hand, in any move", () => {
  const unit = 1 / 10000, lies = new T.Vector3(), turn = new T.Quaternion();
  for (const kind of ["men", "women"]) {
    const { points, index, spot, uv } = umbrella(kind, unit), style = Array.from({ length: 99 }, (_, i) => Math.imul(i, 0x9e3779b1) >>> 0).find((n) => kindOf(person(n)) === kind);
    expect(index.length % 3).toBe(0);
    expect(Math.max(...index)).toBe(points - 1);
    expect(uv.length).toBe(2 * points);
    for (const [walking, more] of [[1, {}], [1.5, {}], [3, {}], [0, { talk: { size: 3, seed: 1 }, place: 0 }], [0, {}], [1, { distance2: 900 }], [0, { distance2: 900 }]]) {
      const p = person(style, { ...more, walking, umbrella: 1 });
      for (let i = 0; i < 90; i++) {
        p.z += walking * 1.3 / 60;
        p.seen += 1 / 60;
        act(p, 1 / 60);
        pose(p);
        write(kind, out, 0);
        const from = 8 * bone.leftHand, moved = { x: out[from + 4], y: out[from + 5], z: out[from + 6] };
        turn.fromArray(out, from);
        const at = Array.from({ length: points }, (_, k) => lies.fromArray(spot, 4 * k).multiplyScalar(unit).applyQuaternion(turn).add(moved).toArray());
        const head = jointAt(bone.head), top = at.reduce((a, b) => (b[1] > a[1] ? b : a)), low = at.reduce((a, b) => (b[1] < a[1] ? b : a));
        expect(top[1] - head[1]).toBeGreaterThan(0.3);
        expect(top[1] - head[1]).toBeLessThan(0.75);
        expect(Math.hypot(top[0] - head[0], top[2] - head[2])).toBeLessThan(0.42);
        expect(Math.hypot(...jointAt(bone.leftHand).map((n, k) => n - low[k]))).toBeLessThan(0.3);
      }
    }
  }
});

test("everybody dresses for the weather, and nobody comes along unworn", () => {
  const worn = new Set(), street = (sky, cold = false) => {
    seasonOf({ sky, cold });
    const clothes = Array.from({ length: 1500 }, (_, i) => dress(Math.imul(i + 1, 2654435761) >>> 0, 14));
    for (const { who } of clothes) worn.add(who);
    return clothes;
  };
  const names = (clothes) => new Set(clothes.map(({ who }) => cast[who]));
  const summer = street("clear"), rain = street("rain"), snow = street("snow", true);
  expect(summer.every(({ coat }) => coat === 0)).toBe(true);
  expect(snow.every(({ coat }) => coat > 0.01)).toBe(true);
  // no bare arms in the snow, and no jackets in the sun.
  for (const name of ["w03", "w17", "w42", "m01", "m09"]) {
    expect(names(summer).has(name)).toBe(true);
    expect(names(snow).has(name) || names(rain).has(name)).toBe(false);
  }
  for (const name of ["w04", "m04", "m12"]) expect(names(summer).has(name)).toBe(false);
  expect(worn.size).toBe(cast.length);
  seasonOf({ sky: "clear" });
});

test("neighbours have walks of their own", () => {
  const people = Array.from({ length: 200 }, (_, i) => person(Math.imul(i + 1, 2654435761) >>> 0, { speed: 1.15 + (i % 10) * 0.045 }));
  for (const p of people) act(p, 0);
  expect(new Set(people.map((p) => p.walk)).size).toBeGreaterThan(2);
  expect(new Set(people.map((p) => p.clothes.who)).size).toBeGreaterThan(12);
  for (const p of people) {
    const [, , long, reach] = moves[p.walk][kindOf(p)];
    const pace = p.speed / bodies[cast[p.clothes.who]].size / (reach / long);
    expect(pace).toBeGreaterThan(0.75);
    expect(pace).toBeLessThan(1.35);
  }
});

test("a greeting raises a hand to the head, waves it and lets it rest", () => {
  for (const style of [1, 2, 3, 4, 5, 6]) {
    const p = person(style, { walking: 0, reply: { age: 0, weight: 1 } }), hands = [];
    for (let i = 0; i < 180; i++) {
      p.reply.age = i / 60;
      act(p, 1 / 60);
      pose(p);
      write(kindOf(p), out, 0);
      hands.push(jointAt(bone.rightHand));
    }
    const raised = hands.filter(([, y]) => y > 1.45);
    expect(raised.length).toBeGreaterThan(25);
    const across = raised.map(([x]) => x);
    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(0.08);
    expect(hands.at(-1)[1]).toBeLessThan(1.1);
  }
});

test("a fall never goes through the ground, and everybody gets up again", () => {
  for (const [style, force] of [[1, 0.1], [2, 0.5], [3, 1], [4, 0.8]]) {
    const vy = 1.15 + force * 5.2, p = person(style, { returnTo: { x: 3, z: 0, yaw: 0, via: [] } });
    act(p, 0);
    p.fall = {
      vx: 6 * force, vz: 2, vy, height: 0.9, pitch: 0, roll: 0, yaw: 0, turn: 1, side: 1, force, age: 0, rise: 0, still: 0,
      grounded: false, remainder: 0, normal: { x: 0, z: 0 }, airtime: (vy + Math.sqrt(vy * vy + 2 * gravity * 0.73)) / gravity,
    };
    let lowest = 1, before;
    for (let i = 0; i < 60 * 12 && p.fall; i++) {
      tumble(p, 1 / 60, () => 0);
      if (!p.fall) break;
      act(p, 1 / 60);
      pose(p);
      write(kindOf(p), out, 0);
      const spots = Array.from({ length: bones }, (_, b) => jointAt(b));
      for (const [, y] of spots) expect(y).toBeGreaterThan(-0.001);
      lowest = Math.min(lowest, spots[bone.hips][1]);
      // no joint jumps, however hard the hit.
      if (before) spots.forEach((s, b) => expect(Math.hypot(...s.map((v, k) => v - before[b][k]))).toBeLessThan(0.5));
      before = spots;
    }
    expect(p.fall).toBeNull();
    expect(lowest).toBeLessThan(0.3);
    act(p, 1 / 60);
    pose(p);
    write(kindOf(p), out, 0);
    expect(jointAt(bone.hips)[1]).toBeGreaterThan(0.8);
  }
});

test("people under the ground wear what the street above asks for", () => {
  seasonOf({ sky: "snow", cold: true });
  expect(seasonOf(null)).toBe("cold");
  expect(seasonOf({})).toBe("cold");
  seasonOf({ sky: "clear" });
  expect(seasonOf(null)).toBe("warm");
});
