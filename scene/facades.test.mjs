import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cityFiles, rehouse, rooflinesOf, wallsOf } from "../deck/cell-file.js";
import { rowPage } from "../deck/cells.js";
import { bays, dice, partStarts, readBuilding, shopsOf, wallParts } from "../deck/facade-parts.js";
import toronto from "../deck/facades.json";
import { facadeDetail } from "../deck/facades.js";
import { Vector3 } from "../deck/three.js";
import packed from "../deck/city/index.json";
import { shape, writeModel } from "./pack/model.mjs";
import { openCell } from "./pack/read.mjs";
import { packScenery } from "./pack/scenery.mjs";

// a row as scene/architecture.py packs it: a style, a seed, colours and the heights.
const row = (style, seed, top, foot, floors, tall, low = 0) => [
  style | seed << 7 | 0xabcd << 16, 0x1234 | Math.round(top * 10) << 16, 0x4321 | floors << 16 | low << 24 | Math.round(foot * 5) << 26,
  0x7777 | Math.round((tall - 2) / 0.02) << 20,
].map((n) => n >>> 0);
const rows = [[0, 0, 0, 0], row(0, 300, 14.4, 4.2, 3, 3), row(1, 7, 9, 3.6, 1, 4)];
const [front, side, rear, plain] = [0, 1, 2, 3];
const number = (kind, count) => kind | 1 << 2 | count << 6 | 9 << 12;

let folder, index;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "houses-"));
  const wall = shape("wall", { buildings: JSON.stringify(rows.flat()) }), roof = shape("roofing");
  wall.houses = [];
  roof.houses = [];
  const raise = (house, kind, count, x, z, u, v, bottom, top) => {
    const far = count || 4, long = Math.hypot(u, v);
    wall.face([[x, bottom, z], [x + u, bottom, z + v], [x + u, top, z + v], [x, top, z]], [-v / long, 0, u / long],
      [[0, bottom], [far, bottom], [far, top], [0, top]]);
    wall.houses.push(...Array(4).fill([house, number(kind, count)]));
  };
  raise(1, front, 5, 10, 20, 15, 0, 0, 14.4);
  raise(1, side, 3, 25, 20, 0, 9, 0, 14.4);
  raise(1, rear, 5, 25, 29, -15, 0, 3, 14.4);
  raise(1, plain, 0, 10, 29, 0, -9, 0, 14.4);
  // the second house stands in the next cell, where it is the first one.
  raise(2, front, 2, 600, 20, 8, 0, 0, 9);
  for (const [house, x] of [[1, 10], [2, 600]]) {
    roof.face([[x, 9, 20], [x, 9, 29], [x + 8, 9, 29], [x + 8, 9, 20]], [0, 1, 0], [[1, 1], [1, 10], [9, 10], [9, 1]]);
    roof.houses.push(...Array(4).fill([house, 0]));
  }
  await Bun.write(join(folder, "model.glb"), writeModel([wall, roof]));
  index = await packScenery([join(folder, "model.glb")], join(folder, "city"));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

test("a cell brings the rows of its own buildings, and every corner finds its row", async () => {
  const files = cityFiles(index);
  expect(files.map(({ x, buildings }) => [x, buildings])).toEqual([[0, 1], [1, 1]]);
  for (const [i, file] of files.entries()) {
    const { cell, metres } = await openCell(join(folder, "city"), file);
    expect([...cell.rows]).toEqual(rows[i + 1]);
    for (const { houses: [first, end] } of cell.parts) for (let v = first; v < end; v++) {
      expect(cell.codes[v * 2 + 1] & 65535).toBe(0);
      // the place on the wall comes back to a sixty-fourth, and its height is the real one.
      if (first === 0) expect((cell.codes[v * 2] >>> 16) / 64).toBeCloseTo(metres[v * 3 + 1], 1);
    }
    rehouse(cell, [3]);
    expect(cell.codes[1] & 65535).toBe(3 * rowPage);
    expect(cell.codes[1] >>> 16).toBe(number(front, i ? 2 : 5));
  }
  expect(await Bun.file(join(folder, "city/planted.json")).json()).toEqual({});
});

test("the walls with bays come back from their triangles, and every wall throws a skyline", async () => {
  const { cell, metres } = await openCell(join(folder, "city"), cityFiles(index)[0]);
  const walls = wallsOf(cell, metres), numbers = new Uint32Array(walls.buffer);
  const found = Array.from({ length: walls.length / 7 }, (_, i) => [...walls.subarray(i * 7, i * 7 + 6)].map((n) => +n.toFixed(2)));
  expect(found.sort((a, b) => a[4] - b[4])).toEqual([[10, 20, 15, 0, 0, 14.41], [25, 29, -15, 0, 3, 14.41]]);
  expect([numbers[6], numbers[13]].map((n) => n >>> 22 & 63)).toEqual([5, 5]);
  expect(rooflinesOf(cell, metres, 0, 0).edges.length / 6).toBe(4);
});

// a small book: a window with a balcony, a crown, a shop with an awning over it, and a door.
const book = {
  modules: [
    { height: 3, width: 3, parts: [[0.1, 0.9, 0, 0.1, 0, 1.2, 0, 0]], rail: [0.1, 0.9, 0.1, 0.4, 1.2, 0.1] },
    { height: 1, width: 3, parts: [[0, 1, 0.5, 1, 0, 0.4, 1, 0]] },
    { height: 4, width: 6, spot: [0, 0.8, 1, 0.2] },
    { height: 4, width: 3 },
    { height: 0.8, width: 6, parts: [[0, 1, 0, 1, 0, 1.4, 2, 0.5]] },
  ],
  styles: [{ front: [0, 0, 0], middle: -1, side: 0, base: -1, cap: -1, top: 1, edge: 1, hang: [-1, 0], loose: 0 }],
  streets: [{}, { wide: [2, 2, 2, 2], narrow: [3, 3, 3, 3], door: 3, single: 0, hang: [4, 1], names: [4, 9] }],
};

test("every bay of a wall gets its parts, inside the wall and on the floors of the building", () => {
  const list = Uint32Array.from(rows.flat()), wall = [10, 20, 15, 0, 0, 14.4], code = (number(front, 5) << 16 | 1) >>> 0;
  const { foot, tall, floors, top } = readBuilding(list, 1);
  expect([foot, tall, floors, top].map((n) => +n.toFixed(2))).toEqual([4.2, 3, 3, 14.4]);
  const { parts: [spots, codes], rails } = wallParts(wall, code, list, book, partStarts(book));
  // three floors of five balconies, a crown over each bay, and an awning on both sides of the door.
  expect(codes.length / 2).toBe(15 + 5 + 2);
  expect(rails[1].length / 2).toBe(15);
  for (let i = 0; i < spots.length; i += 5) {
    const [x, y, z, u, v] = spots.subarray(i, i + 5);
    expect(x).toBeGreaterThanOrEqual(10);
    expect(x + u).toBeLessThanOrEqual(25.001);
    expect([z, v]).toEqual([20, 0]);
    expect(y).toBeLessThan(14.4);
  }
  // a wall that a neighbour covers up to its second floor starts above him.
  const covered = wallParts([10, 20, 15, 0, 7.2, 14.4], code, list, book, partStarts(book));
  expect(covered.rails[1].length / 2).toBe(10);
});

test("beside towers the search for balconies ends, and the player sees those in reach", () => {
  // one wall of this tower has more than twice as many railings as there is room for.
  const tower = Uint32Array.from([0, 0, 0, 0, ...row(0, 300, 780, 4.2, 255, 3)]), meshes = [];
  let arrive;
  const detail = facadeDetail({
    buildings: { image: { data: tower } }, lamps: { shine() {} },
    join: (...both) => meshes.push(...both), watch: (see) => (arrive = see),
  }, { facades: { list: { ...book, boards: [], trades: [], notes: 0 } } });
  const wall = new Float32Array([0, 10, 120, 0, 0, 780, 0]);
  new Uint32Array(wall.buffer)[6] = (number(front, 40) << 16 | 1) >>> 0;
  const heights = (eye) => {
    detail.update(new Vector3(...eye));
    const { instanceCount, attributes: { spot } } = meshes[1].geometry;
    return Array.from({ length: instanceCount }, (_, i) => spot.getY(i));
  };
  const file = { x: 0, z: 0, walls: wall };
  arrive(file, true);
  const street = heights([60, 1.6, 20]);
  expect(street.length % 40).toBe(0);
  expect(Math.min(...street)).toBeCloseTo(4.2, 1);
  expect(Math.max(...street)).toBeGreaterThan(1.6 + 92);
  expect(Math.max(...street)).toBeLessThan(1.6 + 92 + 10);
  // from the air the floors at the height of the eye have theirs, and the street has none.
  const air = heights([60, 400, 20]);
  expect(Math.min(...air)).toBeLessThan(400 - 92);
  expect(Math.min(...air)).toBeGreaterThan(400 - 92 - 10);
  // so many towers at one place fill the room, and the lowest floors come first.
  arrive({ ...file, walls: Float32Array.from(Array(30).fill([...wall]).flat()) }, true);
  expect(heights([60, 1.6, 20]).length).toBe(4000);
});

test("shops take two bays each and leave the middle one to the door", () => {
  const seen = [], wall = { ...readBuilding(Uint32Array.from(rows.flat()), 1), count: 7, kind: front, street: 1 };
  bays(book, wall, -1, (module, first, many) => seen.push([module, first, many]));
  expect(seen).toEqual([[2, 0, 2], [3, 2, 1], [2, 4, 2], [3, 6, 1], [3, 3, 1]]);
});

test("a shop knows its place, its name and its lamps", () => {
  const list = Uint32Array.from(rows.flat()), wall = [10, 20, 15, 0, 0, 14.4], code = (number(front, 5) << 16 | 1) >>> 0;
  const shops = shopsOf(wall, code, list, { ...book, modules: book.modules.map((m, i) => ({ ...m, room: i === 2 ? "shop" : undefined })) });
  expect(shops.map(({ x, z, u, v }) => [x, z, u, v])).toEqual([[10, 20, 6, 0], [19, 20, 6, 0]]);
  for (const { name, power, cool } of shops) {
    expect(name >= 4 && name < 13).toBe(true);
    expect(power === 0 || (power >= 0.5 && power <= 1.1)).toBe(true);
    expect([0, 1]).toContain(cool);
  }
  // the yard has no shops, and neither has a wall that begins above the street.
  expect(shopsOf(wall, (number(rear, 5) << 16 | 1) >>> 0, list, toronto)).toEqual([]);
  expect(shopsOf([10, 20, 15, 0, 7.2, 14.4], code, list, toronto)).toEqual([]);
});

test("no two neighbours downtown have the same name", async () => {
  const shops = [];
  for (const file of cityFiles(packed)) {
    if (file.kind !== "base" || Math.hypot(file.x + 0.5, file.z + 0.5) > 2.2) continue;
    const { cell, metres } = await openCell(new URL("../deck/city", import.meta.url).pathname, file);
    const walls = wallsOf(cell, metres), numbers = new Uint32Array(walls.buffer);
    for (let i = 0; i < walls.length; i += 7) shops.push(...shopsOf(walls.subarray(i, i + 6), numbers[i + 6], cell.rows, toronto));
  }
  expect(shops.length).toBeGreaterThan(400);
  let alike = 0;
  shops.forEach((a, i) => shops.slice(i + 1).forEach((b) => {
    if (a.name === b.name && Math.hypot(a.x + a.u / 2 - b.x - b.u / 2, a.z + a.v / 2 - b.z - b.v / 2) < 30) alike++;
  }));
  // only a market hall with more than twenty shops of its own cannot keep all of them apart.
  expect(alike / shops.length).toBeLessThan(0.03);
});

test("the dice are fair and the same on every machine", () => {
  // deck/facades.js throws them again in the shader. a change here must be made there too.
  expect([dice(0, 0, 0), dice(3, -1, 217), dice(62, 41, 511)]).toEqual([1393518560, 2811406598, 3284930793]);
  const count = Array(8).fill(0);
  for (let bay = 0; bay < 60; bay++) for (let storey = 0; storey < 40; storey++) count[dice(bay, storey, 99) >>> 5 & 7]++;
  for (const n of count) expect(Math.abs(n - 300)).toBeLessThan(60);
});
