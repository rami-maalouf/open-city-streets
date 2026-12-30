import { expect, test } from "bun:test";
import { depth, pavementPlan, pavements, startOf } from "../deck/pavements.js";
import { byCell, corner, extraWidth, roadRows, streetMap } from "../deck/street-map.js";

const armsOf = (streets) => (x, z) => streets.flatMap(([a, b, c, d, half], r) => [[a, b, c, d], [c, d, a, b]]
  .filter(([u, v]) => u === x && v === z).map(([u, v, p, q]) => ({ r, k: 0, half, angle: Math.atan2(q - v, p - u), paved: true })));

test("queen street east gains a lane without a kerb across it, in either direction", () => {
  for (const sign of [-1, 1]) {
    const streets = [[-110 * sign, 0, 0, 0, 4.65], [0, 0, 33 * sign, 0, 7.9]];
    const pave = pavements(() => 0, armsOf(streets));
    const edges = streets.map(([a, b, c, d, half], r) => {
      const points = [];
      pave([r, 0], [a, b, c, d], half, (a, b) => {
        if (a[3] < 0) points.push(a, b);
      });
      return points;
    });
    for (const side of [-1, 1]) {
      const widths = edges.map((points) => points.filter(([x, , z]) => Math.abs(x) < 0.01 && side * z > 0).map((p) => p[2]));
      expect(widths[0]).toEqual([side * 7.9]);
      expect(widths[1]).toEqual(widths[0]);
      expect(edges[0].some(([x, , z]) => Math.abs(x) < 20 && side * z > 4.65 && side * z < 7.9)).toBe(true);
      expect(edges[0].some(([x, , z]) => Math.abs(x) > 50 && side * z === 4.65)).toBe(true);
    }
  }
});

test("a side street interrupts only one kerb and the taper stops before the next corner", () => {
  const streets = [[0, 0, 14, 0, 4.65], [0, 0, -40, 0, 7.9], [0, 0, 0, 30, 3], [14, 0, 14, -30, 3]];
  const arms = armsOf(streets);
  const rows = roadRows(streets.map(([a, b, c, d, half], r) => ({
    name: "road " + r, width: 2 * half, points: [[a, b], [c, d]],
    widen: () => pavementPlan(arms, [r, 0], streets[r]).extra,
  })));
  const map = streetMap();
  for (const [cell, list] of byCell(rows)) map.add(...cell.split(",").map(Number), list);
  expect(map.at(5, -5.4).kerb).toBeGreaterThan(0.3);
  expect(map.at(5, 5.4).kerb).toBeLessThan(-0.5);
  expect(Math.abs(map.at(14 - 3 - corner, -4.65).kerb)).toBeLessThan(0.05);
  // the circular end of the wider arm cannot colour the pavement on the narrow side.
  expect(map.at(4, -6.7).kerb).toBeLessThan(0);
});

test("both ends of a short link meet their own neighbour without doubling the width", () => {
  const streets = [[0, 0, 6, 0, 4.65], [-40, 0, 0, 0, 7.9], [6, 0, 40, 0, 6.15]];
  const { extra } = pavementPlan(armsOf(streets), [0, 0], streets[0]);
  for (const code of extra) {
    expect(extraWidth(code, 0, 6)).toBeCloseTo(3.25);
    expect(extraWidth(code, 3, 6)).toBeCloseTo(2.375);
    expect(extraWidth(code, 6, 6)).toBeCloseTo(1.5);
  }
});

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
