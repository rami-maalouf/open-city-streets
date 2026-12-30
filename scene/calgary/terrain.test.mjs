import { expect, test } from "bun:test";
import { join } from "node:path";
import { reliefOf } from "../editions/land-pack.mjs";
import { landGrid, planar, relief, samples, spare, survey } from "../editions/world/land-grid.js";

const bytes = (file) => Bun.file(join(import.meta.dir, file)).bytes();
const world = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await bytes("region/world.json.gz"))));
const grid = new Int16Array((await bytes("region/world.bin")).buffer);
// the heights of the valley begin where those of the city end. they are decimetres.
const valley = new Int16Array((await bytes("region/valley.bin")).buffer);
const [n, e, s] = world.bounds,
  w = world.valley.bounds[1],
  far = world.valley.bounds[3],
  [rows, cols] = world.valley.cells;
// the land in steps of 192 metres, west of the city as far as the front ranges.
const level = 3;
const land = landGrid({ bounds: [n, e, s, w], cells: [1024, 1024] }, survey(await bytes("land/far.bin")));
const ground = [];
for (let i = Math.floor(land.place(level, -24000, 0)[0]); i <= land.place(level, 24000, 0)[0]; i++)
  for (let j = Math.floor(land.place(level, 0, 100000)[1]); j <= land.place(level, 0, 26000)[1]; j++) {
    const h = await reliefOf(join(import.meta.dir, "land"), level, i, j),
      [x, z] = land.corner(level, i, j),
      [south, east] = land.size(level).map((v) => v / relief);
    for (let r = 0; r < relief; r++)
      for (let c = 0; c < relief; c++) ground.push([x + r * south, z - c * east, h[(r + spare) * samples + c + spare]]);
  }

test("the high westbound starts look across the foothills toward the front ranges", () => {
  expect(grid.length).toBe(1025 * 1025);
  expect(s - n).toBe(49152);
  expect(w - e).toBe(49152);
  const height = (x, z) => grid[Math.round((x - n) / 48) * 1025 + Math.round((w - z) / 48)];
  expect(Math.abs(height(0, 0))).toBeLessThan(45);
  const drives = Object.entries(world.driveStarts).filter(([name]) => /^(Rockies|Foothills) · /.test(name));
  expect(drives).toHaveLength(2);
  for (const [name, [x, z, heading]] of drives) {
    expect(height(x, z)).toBeGreaterThan(140);
    expect(Math.cos(heading)).toBeLessThan(-0.9);
    expect(Math.cos(world.flyoverHeadings[name])).toBeLessThan(-0.99);
    // the skyline at its true height, in a narrow cone to the west.
    let horizon = 0;
    for (const [u, v, h] of ground)
      if (Math.abs(u - x) < 0.25 * (v - z)) horizon = Math.max(horizon, (h - height(x, z)) / (v - z));
    expect(horizon).toBeGreaterThan(0.017);
  }
});

test("the land rises from the prairie over the foothills to the summits", () => {
  const highest = (from, to) => ground.reduce((top, [, z, h]) => (z > from && z < to ? Math.max(top, h) : top), -Infinity);
  expect(highest(26000, 30000)).toBeLessThan(700);
  expect(highest(40000, 100000)).toBeGreaterThan(1900);
});

test("the valley begins with the edge of the city, at every place along it", () => {
  expect(valley.length).toBe((rows + 1) * (cols + 1));
  for (let r = 0; r <= rows; r++) {
    expect(valley[(r + 1) * (cols + 1) - 1]).toBe(10 * grid[2 * r * 1025]);
    // a cell of the valley is as long as two of the city, so the post between them lies halfway.
    if (r < rows) expect(2 * grid[(2 * r + 1) * 1025]).toBe(grid[2 * r * 1025] + grid[(2 * r + 2) * 1025]);
  }
});

test("the highway climbs over the crest and goes down to canmore as a car can follow it", () => {
  const height = (x, z) => {
    const west = z > w,
      [step, wide, unit, values, left] = west ? [96, cols + 1, 0.1, valley, far] : [48, 1025, 1, grid, w];
    const u = (x - n) / step,
      v = (left - z) / step,
      r = Math.floor(u),
      c = Math.floor(v),
      at = (a, b) => values[(r + a) * wide + c + b] * unit;
    return planar(u - r, v - c, at(0, 0), at(1, 0), at(0, 1), at(1, 1));
  };
  const [, crest] = world.driveStarts["Scott Lake Hill"];
  let highest = -Infinity,
    length = 0;
  for (const [name, , , , path] of world.roads) {
    if (name !== "Trans-Canada Highway") continue;
    for (let k = 0; k + 3 < path.length; k += 2) {
      const [x, z, u, v] = path.slice(k, k + 4),
        long = Math.hypot(u - x, v - z);
      if (Math.min(z, v) < 20000) continue;
      length += long;
      for (let d = 0; d + 24 <= long; d += 24) {
        const [a, b] = [d, d + 24].map((t) => [x + ((u - x) * t) / long, z + ((v - z) * t) / long]);
        expect(Math.abs(height(...b) - height(...a)) / 24).toBeLessThan(0.075);
        highest = Math.max(highest, height(...a));
      }
    }
  }
  // both directions, from the edge of the city to the end of the valley.
  expect(length).toBeGreaterThan(140000);
  expect(crest).toBeGreaterThan(w);
  expect(highest).toBeGreaterThan(350);
});
