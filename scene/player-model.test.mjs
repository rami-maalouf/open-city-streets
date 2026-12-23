import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { pose } from "../deck/pedestrians.js";
import { moves } from "../deck/people/cast.js";
import { alight, behave } from "../deck/player-model.js";
import { bone, bones, jointAt, readPoses, write } from "../deck/pose.js";
import { cast, hero, seasonOf } from "../deck/wardrobe.js";

readPoses(new Uint8Array(gunzipSync(readFileSync(new URL("../deck/people/moves.gz", import.meta.url)))));
const dt = 1 / 60, out = new Float32Array(8 * bones);
const person = () => ({ style: 4, scale: 1, walk: "brisk", gait: 0, look: 0, around: 0, distance2: 4, seen: 0, clothes: hero() });
// a frame of somebody who walks along z, and where one of their joints is in the street.
function frame(p, z, { speed = 0, turn = 0, hello = false, y = 0 } = {}) {
  behave(p, { x: 0, y, z, yaw: 0, speed, turn, hello }, dt);
  pose(p);
  write("men", out, 0);
}
const joint = (p, name) => jointAt(bone[name]).map((n, k) => n + [p.x, p.y, p.z][k]);

test("the player is the same person in any weather, in thicker clothes when it is cold", () => {
  const [sun, rain, snow] = [{ sky: "clear" }, { sky: "rain" }, { sky: "snow", cold: true }].map((weather) => seasonOf(weather) && hero());
  expect(cast[sun.who]).toBeDefined();
  expect([rain.who, snow.who]).toEqual([sun.who, sun.who]);
  expect(sun.coat).toBe(0);
  expect(snow.coat).toBeGreaterThan(rain.coat);
  seasonOf({ sky: "clear" });
});

for (const speed of [1.8, -2, 5.6]) {
  test(`a foot that carries the player stays where it is at ${speed} m/s`, () => {
    const p = person();
    let z = 0, slid = 0, carried = 0, flown = 0, low = 0, last;
    for (let i = 0; i < 240; i++) {
      frame(p, (z += speed * dt), { speed });
      const toes = ["leftToes", "rightToes"].map((name) => joint(p, name));
      if (i > 60) {
        low = Math.min(low, toes[0][1], toes[1][1]);
        if (toes.every(([, y]) => y > 0.05)) flown++;
        toes.forEach((toe, k) => {
          if (toe[1] > 0.03 || last[k][1] > 0.03) return;
          carried++;
          slid += Math.abs(toe[2] - last[k][2]);
        });
      }
      last = toes;
    }
    expect(low).toBeGreaterThan(-0.03);
    expect(carried).toBeGreaterThan(20);
    expect(slid / carried / (Math.abs(speed) * dt)).toBeLessThan(0.42);
    if (speed > 5) expect(flown).toBeGreaterThan(20);
    else expect(flown).toBe(0);
  });
}

test("a greeting raises the right hand, waves and settles, and nobody else waves along", () => {
  const p = person(), other = person(), across = [];
  let highest = 0;
  for (let i = 0; i < 200; i++) {
    frame(p, 0, { hello: i < 60 });
    const [x, y] = joint(p, "rightHand");
    highest = Math.max(highest, y);
    if (i > 40 && i < 120) across.push(x);
    expect(joint(p, "leftHand")[1]).toBeLessThan(1.2);
    frame(other, 0);
    expect(joint(other, "rightHand")[1]).toBeLessThan(1.2);
  }
  expect(highest).toBeGreaterThan(1.3);
  expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(0.05);
  expect(p.reply).toBeNull();
  frame(p, 0);
  expect(joint(p, "rightHand")[1]).toBeLessThan(1.2);
});

test("the player gets up from the seat beside the car, and stands there", () => {
  const p = person(), heights = [];
  alight(p, { carX: -1.6, carZ: 0 }, { x: 0, z: 0 });
  for (let i = 0; i < 70; i++) {
    frame(p, 0);
    heights.push(joint(p, "head")[1]);
  }
  expect(heights[0]).toBeLessThan(1.35);
  expect(heights.at(-1)).toBeGreaterThan(1.5);
  heights.forEach((h, i) => i && expect(h - heights[i - 1]).toBeGreaterThan(-0.01));
  expect(p.x).toBe(0);
  // a visit from the map starts far from the car, and on two feet.
  const visitor = person();
  alight(visitor, { carX: -60, carZ: 0 }, { x: 0, z: 0 });
  expect(visitor.move).toBeUndefined();
});

test("the player steps around on the spot, and takes a moment for a kerb", () => {
  const p = person(), feet = [];
  for (let i = 0; i < 90; i++) {
    frame(p, 0, { turn: 2.4 });
    feet.push(joint(p, "leftToes")[2]);
  }
  expect(Math.max(...feet) - Math.min(...feet)).toBeGreaterThan(0.12);
  frame(p, 0, { y: 0.147 });
  expect(p.y).toBeGreaterThan(0.01);
  expect(p.y).toBeLessThan(0.08);
  for (let i = 0; i < 30; i++) frame(p, 0, { y: 0.147 });
  expect(p.y).toBeCloseTo(0.147, 3);
});
