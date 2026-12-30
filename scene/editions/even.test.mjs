import { expect, test } from "bun:test";
import { join } from "node:path";
import { evenGround, limits } from "./even.mjs";
import { groundOf } from "./ground.mjs";

const steepest = (ground, roads, from) => {
  let most = 0;
  for (const [, width, , , p] of roads) {
    if (width < from) continue;
    for (let k = 0; k < p.length - 2; k += 2) {
      const [x, z, u, v] = [p[k], p[k + 1], p[k + 2], p[k + 3]], long = Math.hypot(u - x, v - z), cuts = [0, ...ground.edges(x, z, u, v), 1];
      const high = cuts.map((t) => ground.height(x + t * (u - x), z + t * (v - z)));
      for (let i = 1; i < cuts.length; i++) if ((cuts[i] - cuts[i - 1]) * long > 1) most = Math.max(most, Math.abs(high[i] - high[i - 1]) / (cuts[i] - cuts[i - 1]) / long);
    }
  }
  return most;
};
// the corners are whole metres, so a slope may miss its limit by so much.
const whole = 0.012;

test("the wall of a gorge moves away from a highway, and nothing else moves", () => {
  const grid = { bounds: [0, -3600, 3600, 0], cells: [20, 20], metre: 1 }, wide = 21;
  // a gorge from north to south, 150 m deep, and a highway that cuts across its wall.
  const land = Int16Array.from({ length: wide * wide }, (_, k) => 50 + Math.min(150, 75 * Math.abs((k % wide) - 10)));
  const roads = [["highway", 13.6, 0, 1, [900, -1500, 1500, -2100, 2700, -2100]], ["lane", 5.6, 0, 0, [3300, -200, 3300, -3400]]];
  const heights = land.slice(), all = { outside: () => 1, free: () => true };
  expect(steepest(groundOf(grid, land), roads, 10)).toBeGreaterThan(0.25);
  expect(evenGround(grid, heights, roads, all)).toBeGreaterThan(0);
  expect(steepest(groundOf(grid, heights), roads, 10)).toBeLessThan(0.1 + whole);
  // the lane goes up and down as before, and the land far from the highway stays.
  for (let row = 17; row < wide; row++) for (let col = 0; col < wide; col++) expect(heights[row * wide + col]).toBe(land[row * wide + col]);
  // a second time there is nothing more to do, but for the whole metres.
  const again = heights.slice();
  evenGround(grid, again, roads, all);
  expect(Math.max(...again.map((h, k) => Math.abs(h - heights[k])))).toBeLessThan(2);
});

test("a corner that is not free stays, and so does the sea", () => {
  const grid = { bounds: [0, -720, 720, 0], cells: [4, 4], metre: 1 };
  const land = Int16Array.from({ length: 25 }, (_, k) => (k % 5 < 2 ? 0 : 90 * ((k % 5) - 1))), heights = land.slice();
  evenGround(grid, heights, [["road", 12, 0, 0, [300, -60, 300, -700]]], { outside: () => 1, free: (k) => heights[k] > 0 && k % 5 !== 4 });
  heights.forEach((h, k) => {
    if (k % 5 < 2 || k % 5 === 4) expect(h).toBe(land[k]);
    else expect(h).toBeGreaterThan(0);
  });
});

test("no main road of lebanon is steeper than its limit", async () => {
  const scene = join(import.meta.dir, ".."), heights = new Int16Array(await Bun.file(join(scene, "lebanon/lebanon-height.bin")).arrayBuffer()), was = heights.slice();
  const { roads } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(join(scene, "beirut/region/world.json.gz")).bytes())));
  const grid = { bounds: [-184320, -230400, 184320, 138240], cells: [2048, 2048], metre: 1 };
  // the streets of the city itself are level, and the build has its ground there.
  const outside = (x, z) => Math.max(-6000 - x, -7500 - z, x - 7000, z - 7000);
  const country = roads.filter(([, , , , p]) => { for (let k = 0; k < p.length; k += 2) if (outside(p[k], p[k + 1]) < 0) return false; return true; });
  expect(steepest(groundOf(grid, was), country, 10)).toBeGreaterThan(0.4);
  const moved = evenGround(grid, heights, roads, { outside, free: (k) => was[k] > 0 });
  expect(moved).toBeLessThan(4000);
  for (const [from, limit] of limits) expect(steepest(groundOf(grid, heights), country, from)).toBeLessThan(limit + 2 * whole);
}, 60000);
