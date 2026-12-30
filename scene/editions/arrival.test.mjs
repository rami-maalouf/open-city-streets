import { expect, test } from "bun:test";
import { linkedStart, pinArrival } from "./world/arrival.js";

// use a fixed nearest segment to exercise lane selection independently of the index.
function locate(roads, point, r = 0, k = 0, blocks = []) {
  const p = roads[r][4];
  const dx = p[k + 2] - p[k],
    dz = p[k + 3] - p[k + 1];
  const t = Math.max(
    0,
    Math.min(1, ((point.x - p[k]) * dx + (point.z - p[k + 1]) * dz) / (dx * dx + dz * dz)),
  );
  const x = p[k] + t * dx,
    z = p[k + 1] + t * dz;
  const road = { r, k, x, z, t, distance: Math.hypot(point.x - x, point.z - z) };
  return pinArrival(
    { roads },
    {
      nearest: () => road,
      chunks: new Map([[0, { blocks, refs: [r, k] }]]),
      rise: (r, k, t) => roads[r][2] * t * 10,
    },
    point,
  );
}

test("a pin on a short bend stays on that segment instead of a nearby boulevard", () => {
  const roads = [
    ["Boulevard", 12, 0, false, [0, 8, 200, 8]],
    ["Bend", 5, 0, true, [0, 0, 10, 0, 10, 4, 14, 4]],
  ];
  const car = locate(roads, { x: 10, z: 2 }, 1, 2);
  expect(car).toMatchObject({ name: "Bend", r: 1, k: 2, x: 10, z: 2, distance: 0, t: 0.5 });
  expect(Math.cos(car.heading)).toBeCloseTo(-1);
});

test("a one-way arrival respects direction and backs up near the end of a bridge", () => {
  const roads = [["Flyover", 8, 1, true, [100, 0, 0, 0]]];
  const car = locate(roads, { x: 1, z: -1 });
  expect(car.x).toBeGreaterThanOrEqual(5);
  expect(car.x).toBeLessThan(12);
  expect(car.heading).toBeCloseTo(-Math.PI / 2);
  expect(car.z).toBeLessThan(0);
  expect(car.t).toBeCloseTo(1 - car.x / 100);
  expect(car.rise).toBeCloseTo(car.t * 10);
});

test("a wide one-way street preserves the clicked lane without reversing direction", () => {
  const roads = [["Avenue", 8, 0, true, [0, 0, 100, 0]]];
  for (const z of [-2, 2]) {
    const car = locate(roads, { x: 50, z });
    expect(car.heading).toBeCloseTo(Math.PI / 2);
    expect(car.z).toBe(z);
  }
});

test("two-way pins favor the clicked side and face away from a dead end", () => {
  const roads = [["Waterfront", 8, 0, false, [0, 0, 100, 0]]];
  for (const sign of [1, -1]) {
    const car = locate(roads, { x: 50, z: sign * 2 });
    expect(car.heading).toBeCloseTo((sign * Math.PI) / 2);
    expect(car.distance).toBeCloseTo(0);
  }
  expect(locate(roads, { x: 100, z: 0 }).heading).toBeCloseTo(-Math.PI / 2);
});

test("nearby buildings can move a pin to the centre or prevent an unsafe spawn", () => {
  const roads = [["Side street", 8, 0, true, [0, 0, 100, 0]]];
  const point = { x: 50, z: 2 };
  const offset = locate(roads, point, 0, 0, [
    [50, 3.2, 40, 2, 6, 0],
    [50, -3.2, 40, 2, 6, 0],
  ]);
  expect(offset.z).toBe(0);
  expect(locate(roads, point, 0, 0, [[50, 0, 40, 10, 6, 0]])).toBeNull();
});

test("distant and invalid pins never teleport to a fallback", () => {
  const roads = [["Road", 8, 0, false, [0, 0, 100, 0]]];
  expect(locate(roads, { x: 50, z: 120 })).not.toBeNull();
  expect(locate(roads, { x: 50, z: 120.1 })).toBeNull();
  expect(pinArrival({}, { nearest: () => ({ distance: Infinity }) }, { x: 2, z: 1 })).toBeNull();
  expect(pinArrival({}, {}, { x: NaN, z: 1 })).toBeNull();
});

test("a link finds a place by its name in small letters, and an unknown one leads nowhere", () => {
  const starts = { "Kassir Sweets": [1, 2, 3], "Our Lady of Zahlé": [4, 5, 6] };
  expect(linkedStart(starts, "kassir-sweets")).toEqual([1, 2, 3]);
  expect(linkedStart(starts, "our-lady-of-zahle")).toEqual([4, 5, 6]);
  for (const link of ["", "constructor", "Kassir Sweets", null]) expect(linkedStart(starts, link)).toBeUndefined();
  expect(linkedStart(undefined, "kassir-sweets")).toBeUndefined();
});
