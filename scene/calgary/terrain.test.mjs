import { expect, test } from "bun:test";
import { join } from "node:path";
import { reliefOf } from "../editions/land-pack.mjs";
import { landGrid, relief, samples, spare, survey } from "../editions/world/land-grid.js";

const bytes = (file) => Bun.file(join(import.meta.dir, file)).bytes();
const world = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await bytes("region/world.json.gz"))));
const grid = new Int16Array((await bytes("region/world.bin")).buffer);
// the land in steps of 192 metres, west of the city as far as the front ranges.
const level = 3;
const land = landGrid({ imageBounds: world.bounds, cells: 1024 }, survey(await bytes("land/far.bin")));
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
  const [n, e, s, w] = world.bounds;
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
