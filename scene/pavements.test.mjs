import { expect, test } from "bun:test";
import { depth, pavements, startOf } from "../deck/pavements.js";
import { byCell, corner, roadRows, streetMap } from "../deck/street-map.js";

const armsOf = (streets) => (x, z) => streets.flatMap(([a, b, c, d, half], r) => [[a, b, c, d], [c, d, a, b]]
  .filter(([u, v]) => u === x && v === z).map(([u, v, p, q]) => ({ r, k: 0, half, angle: Math.atan2(q - v, p - u), paved: true })));

test("a pavement gives way to a corner, goes on across from a side street and meets itself in a bend", () => {
  const arm = { r: 0, angle: 0, half: 5 }, side = { r: 1, angle: Math.PI / 2, half: 3 }, on = { r: 0, angle: Math.PI, half: 5 };
  const start = startOf([arm, side, on], arm, 1);
  expect(start.kerb).toBeCloseTo(3 + corner);
  expect(start.back).toBeCloseTo(3 + depth);
  expect(startOf([arm, side, on], arm, -1).kerb).toBeCloseTo(0);
  expect(startOf([arm], arm, 1)).toEqual({ kerb: 0, back: 0 });
  // the inner side of a bend is shorter than the outer side by the same length.
  const bend = [arm, { r: 0, angle: Math.PI - 0.3, half: 5 }], [inner, outer] = [1, -1].map((turn) => startOf(bend, arm, turn));
  expect(inner.kerb).toBeGreaterThan(0.5);
  expect(inner.kerb).toBeCloseTo(-outer.kerb);
  expect(inner.back / inner.kerb).toBeCloseTo((5 + depth) / 5);
});

test("the kerbs of the mesh stand where the shader draws them, also around a corner", () => {
  // a street with two parts, one that ends there, one that leaves at an angle, and ground
  // that climbs both ways.
  const streets = [[0, 0, 80, 0, 5], [0, 0, -80, 0, 5], [0, 0, 0, 90, 3.6], [0, 0, 60, -60, 4]];
  const height = (x, z) => 0.17 * x + 0.05 * z, map = streetMap(), kerbs = [], tops = [];
  const rows = byCell(roadRows(streets.map(([a, b, c, d, half], i) => ({ name: "street " + (i < 2 ? 0 : i), width: 2 * half, points: [[a, b], [c, d]] }))));
  for (const [name, list] of rows) map.add(...name.split(",").map(Number), list);
  const pave = pavements(height, armsOf(streets));
  streets.forEach(([a, b, c, d, half], r) => pave([r, 0], [a, b, c, d], half, (...face) => {
    // a kerb has its foot below its top, and a top lies on one level.
    const [low, high] = [Math.min(...face.map((p) => p[3])), Math.max(...face.map((p) => p[3]))];
    (low < 0 ? kerbs : tops).push(face);
    for (const [x, y, z, up] of face) expect(y - height(x, z) - 0.12).toBeCloseTo(up, 4);
    expect(high).toBeLessThan(0.17);
  }));
  expect(kerbs.length).toBeGreaterThan(40);
  for (const [x, , z] of kerbs.flat()) expect(Math.abs(map.at(x, z).kerb)).toBeLessThan(0.06);
  for (const face of tops) {
    const [x, z] = [0, 2].map((i) => face.reduce((sum, p) => sum + p[i] / 4, 0)), { kerb } = map.at(x, z);
    expect(kerb).toBeLessThan(0.1);
    expect(kerb).toBeGreaterThan(-depth - 1.9);
  }
});
