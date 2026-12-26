import { expect, test } from "bun:test";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { open, reliefOf, row } from "./land-pack.mjs";
import { createShelves, crest, far, flaws, floorOver, landGrid, merges, pack, planar, posts, quarter, relief, samples, side, spare, survey } from "./world/land-grid.js";
import { shadowEdge } from "./world/land-shade.js";
import { createHorizon } from "./world/land-horizon.js";

const scene = join(import.meta.dir, "..");

// after a jump many tiles arrive between two looks at the land.
test("a tile that has arrived keeps its place on the card until the next look", () => {
  const tiles = new Map(), place = createShelves(4, tiles);
  const add = (id, look, now) => {
    const tile = { id, level: 0, layer: -1, used: 0 };
    tiles.set(id, tile);
    return place(tile, look, now) && tile;
  };
  const old = [1, 2, 3, 4].map((id) => add(id, 0, id));
  expect(old.map(({ layer }) => layer)).toEqual([0, 1, 2, 3]);
  // the last look at frame 9 has shown one of them.
  old[1].used = 9;
  const fresh = [5, 6, 7].map((id) => add(id, 9, 10));
  expect(fresh.map(({ layer }) => layer)).toEqual([0, 2, 3]);
  expect([...tiles.keys()]).toEqual([2, 5, 6, 7]);
  // everything on the card is in the picture or has just come, so there is no room for another one.
  expect(add(8, 9, 10)).toBe(false);
  // the look at frame 11 has shown only one of them.
  fresh[0].used = 11;
  expect([9, 10, 11].map((id) => add(id, 11, 12).layer).sort()).toEqual([1, 2, 3]);
});

const cities = {
  beirut: { bounds: [-184320, -230400, 184320, 138240], cells: [2048, 2048], raw: "lebanon/lebanon-height.bin", hills: [-39637, -46940] },
  calgary: { bounds: [-22000, -24000, 27152, 25152], cells: [1024, 1024], raw: "calgary/region/world.bin", hills: [-4500, 19000] },
  dubai: { bounds: [-17300, -26000, 38300, 27400], cells: [512, 512], raw: "dubai/region/world.bin", hills: [27893, -22366] },
  nyc: { bounds: [-22300, -26400, 30948, 26848], cells: [512, 512], raw: "nyc/region/world.bin", hills: [17543, 10513] },
  sf: { bounds: [-18000, -23000, 22960, 17960], cells: [1024, 1024], raw: "sf/region/world.bin", hills: [11877, 3259] },
};

for (const [city, { raw, hills, ...heights }] of Object.entries(cities)) {
  const folder = join(scene, city, "land");
  const bytes = await Bun.file(join(folder, "far.bin")).arrayBuffer();
  const index = survey(new Uint8Array(bytes));
  const grid = landGrid(heights, index);
  // the first physics cell of a tile.
  const cell = (level, i, j) => {
    const [x, z] = grid.corner(level, i, j);
    return [(x - heights.bounds[0]) / grid.step, (heights.bounds[3] - z) / grid.column];
  };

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
  }, 60000);

  test(`${city}: the relief stands where the simulation has its mountains`, async () => {
    const stride = heights.cells[1] + 1,
      known = new Int16Array(await Bun.file(join(scene, raw)).arrayBuffer());
    const [i, j] = grid.place(0, ...hills).map(Math.floor);
    expect(index.has(0, i, j)).toBe(true);
    const h = await reliefOf(folder, 0, i, j),
      [r, c] = cell(0, i, j),
      each = relief / index.span;
    const misses = [];
    for (let a = 0; a <= index.span; a++)
      for (let b = 0; b <= index.span; b++)
        misses.push(Math.abs(known[(r + a) * stride + c + b] - h[(spare + a * each) * samples + spare + b * each]));
    misses.sort((a, b) => a - b);
    // the simulation keeps the mean of 180 metres. a shift by one cell would miss by far more.
    expect(misses[misses.length >> 1]).toBeLessThan(25);
  }, 60000);

  test(`${city}: a tile begins at the corner of a physics cell and ends where the next one begins`, () => {
    for (const [level, i, j] of [[0, 10, 20], [3, 5, 6], [-3, 517, 300]]) {
      const [x, z] = grid.corner(level, i, j),
        [south, east] = grid.size(level);
      expect(grid.corner(level, i + 1, j + 1)).toEqual([x + south, z - east]);
      const [u, v] = grid.place(level, x + south / 2, z - east / 2);
      expect([u, v].map((n) => +n.toFixed(6))).toEqual([i + 0.5, j + 0.5]);
      if (level < 0) continue;
      for (const n of cell(level, i, j)) expect(n).toBeCloseTo(Math.round(n), 6);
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
  const [north, east, south, west] = cities.beirut.bounds,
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
      horizon = createHorizon(height, cities.beirut.bounds);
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
}, 60000);

test("a peak between two posts of a far tile stands in its outline, and flat land stays where it is", () => {
  const step = relief / (posts - 1),
    land = (height) => Float32Array.from({ length: samples * samples }, (_, k) => height(Math.floor(k / samples) - spare, (k % samples) - spare));
  // a sharp ridge that passes between the posts.
  const ridge = land((r) => Math.max(0, 900 - 300 * Math.abs(r - 41))),
    outline = Array.from({ length: posts }, (_, k) => crest(ridge, k * step, 64, ridge[(spare + k * step) * samples + spare + 64]));
  expect(Math.max(...outline)).toBe(885);
  expect(Math.max(...Array.from({ length: posts }, (_, k) => ridge[(spare + k * step) * samples + spare + 64]))).toBe(600);
  expect(outline[0]).toBe(0);
  const meadow = land((r, c) => 40 + 6 * Math.sin(r) * Math.cos(c));
  for (let r = 0; r <= relief; r += step) for (let c = 0; c <= relief; c += step) expect(crest(meadow, r, c, meadow[(spare + r) * samples + spare + c])).toBe(meadow[(spare + r) * samples + spare + c]);
});

test("the flaw of merged cells is the greatest gap between the two meshes, for each quarter alone", () => {
  const land = (height, felt = height) => Float32Array.from({ length: posts * posts * 2 }, (_, k) => (k & 1 ? felt : height)((k >> 1) % posts, Math.floor((k >> 1) / posts)));
  // the drawn ground comes first and the one of the wheels second, for each merge.
  const row = (ground, q) => [...flaws(ground).slice(2 * q * merges.length, 2 * (q + 1) * merges.length)];
  // a sea and an even slope lose nothing.
  for (const even of [land(() => 3), land((c, r) => 0.5 * r - 2 * c)]) expect(Math.max(...flaws(even))).toBeLessThan(1e-4);
  // a single peak between the posts of a merged mesh is lost, and only its own quarter knows it.
  const peak = land((c, r) => (r === 5 && c === quarter + 7 ? 40 : 0));
  expect(row(peak, 1)).toEqual(merges.flatMap(() => [40, 40]));
  for (const q of [0, 2, 3]) expect(row(peak, q)).toEqual(merges.flatMap(() => [0, 0]));
  expect(row(land(() => 0, (c, r) => (r === 1 && c === 1 ? 2 : 0)), 0)).toEqual(merges.flatMap(() => [0, 2]));
  // no point of the merged mesh lies farther away than the flaw says.
  const hills = (c, r) => 30 * Math.sin(r / 3) * Math.cos(c / 4), found = flaws(land(hills));
  merges.forEach((wide, m) => {
    for (let r = 0; r < quarter; r++)
      for (let c = 0; c < quarter; c++) {
        const a = r - (r % wide), b = c - (c % wide), at = (i, j) => hills(b + j * wide, a + i * wide);
        expect(Math.abs(hills(c, r) - planar((r - a) / wide, (c - b) / wide, at(0, 0), at(1, 0), at(0, 1), at(1, 1)))).toBeLessThan(found[2 * m] + 1e-4);
      }
  });
});

test("ground that has not arrived yet hides nothing", () => {
  const bounds = [-20000, -20000, 20000, 20000],
    wall = (x, z) => (z > 5000 ? 900 : 0),
    mountain = [-2000, 14000, [4000, 4000], 400];
  const known = createHorizon(wall, bounds),
    unknown = createHorizon((x, z) => (z > 5000 ? -Infinity : 0), bounds);
  for (const horizon of [known, unknown]) horizon.follow({ x: 0, y: 3, z: 0 });
  expect(known.hides(...mountain)).toBe(true);
  expect(unknown.hides(...mountain)).toBe(false);
});

test("the floor of a city hides the land below it, but not where its water lies", () => {
  // a harbour in the west, and a pond in the middle with an island.
  const hidden = floorOver([-1000, -1000, 1000, 1000], [
    [[-1000, 1000], [-1000, 600], [200, 700], [1000, 1000]],
    [[-50, -50], [50, -50], [50, 50], [-50, 50]],
  ]);
  expect(hidden(-900, 300, [200, 200])).toBe(true);
  // a corner in the north-west, and so the box reaches to the south and to the east.
  expect(hidden(850, 0, [200, 200])).toBe(false);
  expect(hidden(0, -850, [200, 200])).toBe(false);
  expect(hidden(-1000, -800, [200, 200])).toBe(true);
  // the shore goes through the box, the box lies in the water, and the pond lies in the box.
  expect(hidden(-100, 750, [200, 200])).toBe(false);
  expect(hidden(-900, 950, [100, 100])).toBe(false);
  expect(hidden(-200, 200, [400, 400])).toBe(false);
  expect(hidden(-20, 20, [40, 40])).toBe(false);
  expect(hidden(60, 0, [100, 100])).toBe(true);
});
