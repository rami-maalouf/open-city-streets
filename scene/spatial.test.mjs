import { test, expect, setDefaultTimeout } from "bun:test";
import { pavementOf } from "../deck/cell-file.js";
import { cityPavement } from "../deck/pavement.js";
import { openGround, plan, spatialGrid, streetClearance, surfaceHeight } from "../deck/spatial.js";
import * as T from "../deck/three.js";
import { openLife } from "./pack/life.mjs";
import { packModel, shape } from "./pack/model.mjs";
// some of these pack a whole small city, and other work may fill the machine.
setDefaultTimeout(60000);

test("a camera arm sees candidates across cell boundaries in all quadrants", () => {
  const grid = spatialGrid(32);
  grid.add(-33, -1, -32, 0, "wall");
  grid.add(28, 16, 37, 45, "tree");
  expect(grid.at(-32, 0)).toContain("wall");
  expect(grid.at(-33, -1)).toContain("wall");
  expect(grid.at(500, -900)).toEqual([]);
  expect([...new Set(grid.overlap(-37, -4, 44, 47))]).toEqual(["wall", "tree"]);
});
const wall = [[32, 0], [32, 6], [45, 6], [45, 0]];
test.each([["a street", openLife({ district: { buildings: [wall] } })], ["a room", plan({ buildings: [wall] })]])(
  "a sweep in %s returns the outward wall or corner normal and permits sliding away", (_, place) => {
  const sweep = streetClearance(place, { radius: 0.5 });
  const normal = {};
  expect(sweep(30, 2, 1, 0, 5, normal)).toBeCloseTo(1.5);
  expect(normal.x).toBeCloseTo(-1);
  expect(normal.z).toBeCloseTo(0);
  expect(sweep(31.5, 2, -1, 0, 2)).toBe(2);
  expect(sweep(31.5, 2, 0, 1, 2)).toBe(2);
  expect(sweep(30, -0.3, 1, 0, 5, normal)).toBeCloseTo(1.6);
  expect(normal.x).toBeCloseTo(-0.8);
  expect(normal.z).toBeCloseTo(-0.6);
});
test("camera and pedestrians meet the parked cars where they are now, and debris does not", () => {
  const life = openLife({ district: { obstacles: [[-4, 0, 0.25]] } }), car = [-2, 0, 1], parking = { circles: [car] };
  const camera = streetClearance(life, { parking });
  const walker = streetClearance(life, { parking, radius: 0.28 });
  const prop = streetClearance(life, { parking, radius: 0.16, staticOnly: true });
  const normal = {};
  expect(camera(0, 0, -1, 0, 5)).toBeCloseTo(0.66);
  expect(walker(0, 0, -1, 0, 5, normal)).toBeCloseTo(0.72);
  expect(normal.x).toBeCloseTo(1);
  expect(prop(0, 0, -1, 0, 5)).toBeCloseTo(3.59);
  car[1] = 10;
  expect(camera(0, 0, -1, 0, 5)).toBeCloseTo(3.41);
});
test("the streetcar camera clears projecting shopfronts without zooming in at every pole", () => {
  const life = openLife({ district: { buildings: [wall], obstacles: [[28, 2, 0.25]] } });
  const camera = streetClearance(life, { wallsOnly: true, radius: 1.25 });
  expect(camera(20, 2, 1, 0, 16)).toBeCloseTo(10.75);
});
test("a car can stand beside everything on the street, but not in it, also at the edge of a cell", () => {
  const lake = [[400, 400], [400, 900], [900, 900], [900, 400]];
  const life = openLife({ district: { buildings: [wall], water: [lake], obstacles: [[-4, 0, 0.25]], props: [{ kind: "lamp", x: 0, z: 100 }] } });
  const clear = openGround(life, [-1000, -1000, 1000, 1000]);
  // inside the house, beside its wall, and one car width further.
  expect([clear(38, 3), clear(31, 3), clear(30.7, 3)]).toEqual([false, false, true]);
  expect([clear(-4, 1.4), clear(-4, 1.5), clear(0, 101.3), clear(0, 101.5)]).toEqual([false, true, false, true]);
  // the lake covers four cells.
  for (const [x, z] of [[401, 401], [511.9, 512.1], [512, 700], [899, 899]]) expect(clear(x, z)).toBe(false);
  for (const [x, z] of [[398, 512], [512, 398], [902, 512], [999.5, 0]]) expect(clear(x, z)).toBe(x < 999);
});
// the pavement of a small model, once its city has been packed and read back.
async function pavement(...parts) {
  const city = cityPavement(), files = await packModel(parts);
  for (const { kind, x, z, cell, metres } of files) if (kind === "base") city.add(x, z, pavementOf(cell, metres, x, z));
  return { city, files, sample: surfaceHeight(new T.Scene().add(Object.assign(new T.Group(), { name: "city", userData: { pavement: city } }))) };
}
// the first face of the original shapes that a ray straight down meets, by hand.
function under({ positions: p, indices }, x, z, top) {
  let floor = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map((v) => p.slice(v * 3, v * 3 + 3));
    const det = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
    const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / det;
    const v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / det;
    // a point this close to an edge may fall on either side of it once the corners are rounded.
    if (Math.min(u, v, 1 - u - v) < 0 && Math.min(u, v, 1 - u - v) > -0.001) return NaN;
    if (Math.min(u, v, 1 - u - v) < 0) continue;
    if (Math.min(u, v, 1 - u - v) < 0.001) return NaN;
    const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
    if (y > floor && y <= top) floor = y;
  }
  return floor;
}

test("curb heights match the model on overlapping and sloped paths, across the edges of cells", async () => {
  const path = shape("path"), up = [0, 1, 0];
  path.face([[-18, 0.02, 20], [21, 0.1, 4], [-5, 0.15, -22]], up);
  path.face([[-8, 0.15, -12], [16, 0.23, 6], [1, 0.24, 16]], up);
  const { sample, files } = await pavement(path);
  expect(files).toHaveLength(4);
  let raised = 0;
  for (const top of [0.2, 0.25]) for (let x = -20.21; x < 25; x += 1.2) for (let z = -23.11; z < 23; z += 1.8) {
    const expected = under(path, x, z, top);
    if (Number.isNaN(expected) || Math.abs(expected - top) < 0.003) continue;
    expect(Math.abs(sample(x, z, top) - expected)).toBeLessThan(0.003);
    raised += expected > 0;
  }
  expect(raised).toBeGreaterThan(400);
});

test("feet stand on the original pavement, not on a coarser copy for the distance", async () => {
  // a square of small slabs that lean by a centimetre or two.
  const path = shape("path"), side = 41;
  for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) {
    path.positions.push(10 + i * 2, 0.1 + 0.015 * Math.sin(i * 1.7 + j) * Math.cos(j * 2.3), 10 + j * 2);
    path.normals.push(0, 1, 0);
    path.uv.push(i / 2, j / 2);
    const v = i * side + j;
    if (i && j) path.indices.push(v - side - 1, v - side, v, v - side - 1, v, v - 1);
  }
  const { sample, files } = await pavement(path);
  expect(files[0].cell.parts[0].counts[1].some((count) => count > 0)).toBe(true);
  for (let x = 10.31; x < 90; x += 3.7) for (let z = 10.23; z < 90; z += 2.9) {
    const expected = under(path, x, z, 0.3);
    if (!Number.isNaN(expected)) expect(Math.abs(sample(x, z, 0.3) - expected)).toBeLessThan(0.003);
  }
});

test("each cell brings and takes its own pavement, wherever it lies", async () => {
  const path = shape("path"), up = [0, 1, 0];
  for (const [centre, height] of [[-128, 0.15], [16256, 0.22]]) {
    path.face([[centre - 65, height, -128], [centre + 64, height, -128], [centre, height, -64]], up);
    path.face([[centre - 65, -1, -128], [centre + 64, -1, -128], [centre, -1, -64]], up);
  }
  const { city, sample } = await pavement(path);
  for (const dx of [-16, -0.01, 0, 0.01, 16]) {
    expect(sample(-128 + dx, -127.9)).toBeCloseTo(0.15);
    expect(sample(16256 + dx, -127.9)).toBe(0);
    expect(sample(16256 + dx, -127.9, 0.25)).toBeCloseTo(0.22);
    expect(sample(-128 + dx, -128.01)).toBe(0);
  }
  const { version } = sample;
  city.remove(-1, -1);
  expect([sample(-128, -127.9), sample(16256, -127.9, 0.25)].map((n) => n.toFixed(2))).toEqual(["0.00", "0.22"]);
  expect(sample.version).toBeGreaterThan(version);
  // a scene without a city is flat.
  const flat = surfaceHeight(new T.Scene());
  expect([flat(0, 0), flat.version]).toEqual([0, 0]);
});
