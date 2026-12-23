import { expect, test } from "bun:test";
import { byCell, cellSize, marks, roadRows, streetMap } from "../deck/street-map.js";
import { cities, ground, surfaceAt, touch } from "../deck/street-surface.js";

const { roads } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
const road = (name, width, ...points) => ({ name, width, points, one: false });
const city = cities["midtown-drive"];

function lay(roads) {
  const map = streetMap(touch(city));
  for (const [name, rows] of byCell(roadRows(roads))) map.add(...name.split(",").map(Number), rows);
  return map;
}

test("lines stop before a crossing and leave room for the people who cross", () => {
  const [first, second] = roadRows([road("a", 12, [10, 10], [60, 10], [110, 10]), road("b", 8, [60, 10], [60, 90])]);
  // half of the other street, the kerb, and the crosswalk.
  expect(first.slice(8, 10)).toEqual([0, 50 - 4 - 3.4 - 4.2]);
  expect(second.slice(8, 10)).toEqual([50 + 4 + 3.4 + 4.2, 100]);
  expect(first[7] & marks.crossingAhead).toBeTruthy();
  expect(second[7] & marks.crossingBehind).toBeTruthy();
  expect(second[7] & marks.crossingAhead).toBeFalsy();
});

test("a street of one name goes straight on, and crosses itself at a corner", () => {
  const [straight] = roadRows([road("a", 8, [0, 0], [50, 0]), road("a", 8, [50, 0], [90, 3])]);
  expect(straight[9]).toBe(50);
  const [turned] = roadRows([road("a", 8, [0, 0], [50, 0]), road("a", 8, [50, 0], [50, 40])]);
  expect(turned[9]).toBeLessThan(50);
});

test("the wider road owns a junction, and the kerb turns its corner", () => {
  const map = lay([road("wide", 14, [100, 20], [100, 100], [100, 180]), road("side", 8, [100, 100], [180, 100])]);
  const middle = map.at(104, 100);
  expect(map.rows[middle.row + 5]).toBe(7);
  expect(middle.kerb).toBeGreaterThan(3);
  expect(map.at(150, 100).aside).toBeCloseTo(0);
  // right of the way is positive: this road runs south, along x, and west lies on its right.
  expect(map.at(150, 102).aside).toBeCloseTo(2);
  expect(map.at(150, 102).kerb).toBeCloseTo(2);
  expect(map.at(150, 106).kerb).toBeCloseTo(-2);
  // the two kerbs would meet in a point at (107, 104). a wheel cuts across there.
  expect(map.at(107.3, 104.3).kerb).toBeGreaterThan(0);
  expect(map.at(108.5, 105.5).kerb).toBeLessThan(0);
});

test("every place in a dense cell finds the widest road that holds it", () => {
  const cells = byCell(roadRows(roads)), map = streetMap(touch(city)), [i, j] = [-2, -2];
  const rows = cells.get(i + "," + j);
  map.add(i, j, rows);
  const spot = {};
  let held = 0, wrong = 0;
  for (let n = 0; n < 20000; n++) {
    const x = (i + (n * 0.6180339887) % 1) * cellSize, z = (j + (n * 0.7548776662) % 1) * cellSize;
    let widest = 0;
    for (const [ax, az, bx, bz, , half] of rows) {
      const length = Math.hypot(bx - ax, bz - az), along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length;
      const aside = ((z - az) * (bx - ax) - (x - ax) * (bz - az)) / length;
      if (along >= 0 && along <= length && Math.abs(aside) < half) widest = Math.max(widest, half);
    }
    if (!widest) continue;
    held++;
    map.at(x, z, spot);
    if (spot.row < 0 || Math.abs(map.rows[spot.row + 5] - widest) > 1e-4) wrong++;
  }
  expect(held).toBeGreaterThan(3000);
  // a square of four metres keeps four pieces. where more meet, a corner may name the next one.
  expect(wrong / held).toBeLessThan(0.002);
});

test("a cell gives its place to the next one, and the table never grows", () => {
  const map = streetMap(touch(city)), list = roadRows([road("a", 8, [10, 10], [400, 10])]);
  const size = map.index.length + map.rows.length;
  const layer = map.add(0, 0, list);
  expect(map.at(200, 10).kerb).toBeCloseTo(4);
  expect(map.at(200, 10 + 4 * cellSize).row).toBe(-1);
  expect(map.add(0, 4, roadRows([road("b", 6, [10, 4 * cellSize + 10], [400, 4 * cellSize + 10])]))).toBe(layer);
  expect(map.at(200, 10).row).toBe(-1);
  expect(map.at(200, 10 + 4 * cellSize).kerb).toBeCloseTo(3);
  expect(map.remove(0, 0)).toBe(-1);
  expect(map.remove(0, 4)).toBe(layer);
  expect(map.at(200, 10 + 4 * cellSize).row).toBe(-1);
  expect(map.index.length + map.rows.length).toBe(size);
});

test("a square says which works touch it, and forgets none", () => {
  const map = lay([road("a", 14, [20, 30], [480, 470])]), spot = {}, seen = new Set();
  const marked = {}, asked = {};
  for (let along = 0; along < 630; along += 0.21)
    for (let aside = -6.9; aside < 7; aside += 0.3) {
      const x = 20 + along * 0.7226 - aside * 0.6912, z = 30 + along * 0.6912 + aside * 0.7226;
      map.at(x, z, spot);
      if (spot.row < 0) continue;
      surfaceAt(city, map.rows, spot, marked);
      surfaceAt(city, map.rows, { ...spot, works: 0xfff }, asked);
      expect(marked.piece).toBe(asked.piece);
      seen.add(marked.ground);
    }
  for (const name of ["asphalt", "patch", "seal", "iron"]) expect(seen.has(ground[name])).toBe(true);
});
