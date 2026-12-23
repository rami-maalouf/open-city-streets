import { expect, test } from "bun:test";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { far, heights, landGrid, pack, planar, relief, samples, side, spare, survey } from "./world/land-grid.js";
import { shadowEdge } from "./world/land-shade.js";
import { createHorizon } from "./world/land-horizon.js";

const scene = join(import.meta.dir, "..");
const cities = {
  beirut: { imageBounds: [-184320, -230400, 184320, 138240], cells: 2048, raw: "lebanon/lebanon-height.bin", hills: [-39637, -46940] },
};
const row = 24;
// the rows of numbers at the front of a pack: four lengths, a height and a unit.
const open = (buffer, start, count) =>
  Array.from({ length: count * count }, (_, k) => {
    const view = new DataView(buffer, start + row * k, row);
    return { parts: [0, 1, 2, 3].map((n) => view.getUint32(4 * n, true)), base: view.getFloat32(16, true), unit: view.getFloat32(20, true) };
  });

for (const [city, { raw, hills, ...profile }] of Object.entries(cities)) {
  const folder = join(scene, city, "land");
  const bytes = await Bun.file(join(folder, "far.bin")).arrayBuffer();
  const index = survey(new Uint8Array(bytes));
  const grid = landGrid(profile, index);

  test(`${city}: every tile that the survey promises lies in its pack, and nothing else does`, async () => {
    const seen = new Set();
    for (const name of readdirSync(folder)) {
      if (name === "far.bin") continue;
      const [level, i, j] = name.match(/\d+/g).map(Number),
        path = join(folder, name);
      seen.add(name);
      const tiles = open(await Bun.file(path).arrayBuffer(), 0, pack);
      tiles.forEach(({ parts }, k) => {
        expect(parts[0] > 0).toBe(index.has(level, i * pack + Math.floor(k / pack), j * pack + (k % pack)));
      });
      const total = tiles.reduce((sum, { parts }) => sum + parts.reduce((a, b) => a + b), 0);
      expect(total + row * tiles.length).toBe(statSync(path).size);
    }
    for (let level = 0; level < far; level++)
      for (let i = 0; i < 128 >> level; i++)
        for (let j = 0; j < 128 >> level; j++)
          if (index.has(level, i, j)) expect(seen.has(`${level}-${i >> 2}-${j >> 2}.bin`)).toBe(true);
  });

  test(`${city}: the relief stands where the simulation has its mountains`, async () => {
    const stride = profile.cells + 1,
      known = new Int16Array(await Bun.file(join(scene, raw)).arrayBuffer());
    const [i, j] = grid.place(0, ...hills).map(Math.floor);
    expect(index.has(0, i, j)).toBe(true);
    const buffer = await Bun.file(join(folder, `0-${i >> 2}-${j >> 2}.bin`)).arrayBuffer(),
      tiles = open(buffer, 0, pack),
      k = (i % pack) * pack + (j % pack);
    let at = row * tiles.length;
    for (let n = 0; n < k; n++) at += tiles[n].parts.reduce((a, b) => a + b);
    const { data, info } = await sharp(Buffer.from(buffer, at, tiles[k].parts[0])).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([samples, samples]);
    const h = heights(data, tiles[k].base, tiles[k].unit),
      [r, c] = grid.cell(0, i, j),
      each = relief / index.span;
    const misses = [];
    for (let a = 0; a <= index.span; a++)
      for (let b = 0; b <= index.span; b++)
        misses.push(Math.abs(known[(r + a) * stride + c + b] - h[(spare + a * each) * samples + spare + b * each]));
    misses.sort((a, b) => a - b);
    // the simulation keeps the mean of 180 metres. a shift by one cell would miss by far more.
    expect(misses[misses.length >> 1]).toBeLessThan(25);
  });

  test(`${city}: a tile begins at the corner of a physics cell and ends where the next one begins`, () => {
    for (const [level, i, j] of [[0, 10, 20], [3, 5, 6], [-3, 517, 300]]) {
      const [x, z] = grid.corner(level, i, j),
        [south, east] = grid.size(level);
      expect(grid.corner(level, i + 1, j + 1)).toEqual([x + south, z - east]);
      const [u, v] = grid.place(level, x + south / 2, z - east / 2);
      expect([u, v].map((n) => +n.toFixed(6))).toEqual([i + 0.5, j + 0.5]);
      const [r, c] = grid.cell(level, i, j);
      expect(x).toBeCloseTo(profile.imageBounds[0] + r * grid.step, 4);
      expect(z).toBeCloseTo(profile.imageBounds[3] - c * grid.column, 4);
    }
  });
}

test("the drawn facets are the ones that the wheels touch", () => {
  // the rule of scene/editions/regional.rs: the seam runs from the south-west to the north-east.
  const [h, s, e, d] = [10, 14, 3, 40];
  expect(planar(0, 0, h, s, e, d)).toBe(h);
  expect(planar(1, 0, h, s, e, d)).toBe(s);
  expect(planar(0, 1, h, s, e, d)).toBe(e);
  expect(planar(1, 1, h, s, e, d)).toBe(d);
  expect(planar(0.5, 0.5, h, s, e, d)).toBe((s + e) / 2);
  expect(planar(0.25, 0.25, h, s, e, d)).toBe((2 * h + s + e) / 4);
  expect(planar(0.75, 0.75, h, s, e, d)).toBe((2 * d + s + e) / 4);
  expect(side % relief).toBe(0);
});

test("a hill throws its shadow away from the sun, as far as the sun is low", () => {
  const size = 200,
    middle = 100,
    pitch = [30, 40];
  for (const [turn, rise] of [[0.3, 0.2], [1.4, 0.5], [2.9, 0.35], [4.4, 0.2], [5.6, 0.8]]) {
    const sun = [Math.cos(turn) * Math.cos(rise), Math.sin(rise), Math.sin(turn) * Math.cos(rise)],
      heights = new Float32Array(size * size);
    for (let k = 0; k < heights.length; k++)
      if (Math.hypot((Math.floor(k / size) - middle) * pitch[0], ((k % size) - middle) * pitch[1]) < 300) heights[k] = 400;
    const edge = shadowEdge(heights, size, pitch, sun);
    // go away from the sun: south is a row down, west is a column to the left.
    const at = (metres) => {
      const r = Math.round(middle - (Math.cos(turn) * metres) / pitch[0]),
        c = Math.round(middle + (Math.sin(turn) * metres) / pitch[1]);
      return edge[r * size + c];
    };
    const long = 400 / Math.tan(rise);
    expect(at(300 + 0.8 * long)).toBeGreaterThan(0);
    expect(at(300 + 1.2 * long)).toBeLessThan(0);
    expect(at(-300 - 0.2 * long)).toBeLessThan(0);
  }
});

test("what the ground hides cannot be seen, and it hides much of the country", async () => {
  const [north, east, south, west] = cities.beirut.imageBounds,
    cells = 2048,
    heights = new Int16Array(await Bun.file(join(scene, cities.beirut.raw)).arrayBuffer());
  const height = (x, z) => {
    const u = ((x - north) / (south - north)) * cells,
      v = ((west - z) / (west - east)) * cells,
      r = Math.min(cells - 1, Math.floor(u)),
      c = Math.min(cells - 1, Math.floor(v)),
      at = (a, b) => heights[(r + a) * (cells + 1) + c + b];
    return planar(u - r, v - c, at(0, 0), at(1, 0), at(0, 1), at(1, 1));
  };
  // the road to zahle, the pass above beirut, the plain and a plane over the mountains.
  const eyes = [[4900, -37500, 2], [-2000, -26000, 2], [9000, -42000, 2], [5138, -30500, 600]];
  let hidden = 0,
    boxes = 0,
    seed = 5;
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [x, z, above] of eyes) {
    const eye = { x, y: height(x, z) + above, z },
      horizon = createHorizon(height, cities.beirut.imageBounds);
    horizon.follow(eye);
    for (let n = 0; n < 1500; n++) {
      const size = 360 * 2 ** Math.floor(4 * luck()),
        turn = 2 * Math.PI * luck(),
        away = 200 + 30000 * luck() ** 2,
        a = x + Math.cos(turn) * away,
        b = z + Math.sin(turn) * away;
      const spots = Array.from({ length: 81 }, (_, k) => [a + (((k / 9) | 0) / 8) * size, b - ((k % 9) / 8) * size]),
        high = Math.max(...spots.map(([u, v]) => height(u, v)));
      boxes++;
      if (!horizon.hides(a, b, [size, size], high)) continue;
      hidden++;
      for (const [u, v] of spots) {
        const far = Math.hypot(u - x, v - z),
          top = height(u, v) + 2;
        let behind = false;
        for (let s = 20; s < far && !behind; s += 20) behind = height(x + ((u - x) * s) / far, z + ((v - z) * s) / far) > eye.y + ((top - eye.y) * s) / far;
        expect(behind).toBe(true);
      }
    }
  }
  expect(hidden / boxes).toBeGreaterThan(0.3);
});
