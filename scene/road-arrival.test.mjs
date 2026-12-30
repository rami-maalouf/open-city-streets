import { expect, test } from "bun:test";
import { join } from "node:path";
import { carriageways } from "../deck/carriageways.js";
import { approaches } from "../deck/gardiner.js";
import { arrivalBox, roadArrival } from "../deck/road-arrival.js";
import { openLife } from "./pack/life.mjs";
import planted from "../deck/city/planted.json";
import toronto from "../deck/district.json";

const main = {
  name: "Main",
  width: 8,
  points: [
    [0, 150],
    [0, -150],
  ],
};
const district = { bounds: [-200, -200, 200, 200], roads: [main] };
// the clear lanes of a map, as the game finds them in its cells.
function arrivals(district, { lanes, parking } = {}) {
  const life = openLife({ district, planted: { parking } });
  return (point) => roadArrival(point, life, district.bounds, lanes);
}

test("the click keeps its exact along-street coordinate and picks the right side of each direction", () => {
  const pick = arrivals(district);
  for (const side of [-1, 1]) {
    const p = pick({ x: side * 3.14, z: 14.271 });
    expect(p.x).toBe(side * 2);
    expect(p.z).toBeCloseTo(14.271, 8);
    expect(p.distance).toBeCloseTo(1.14, 8);
    expect(Math.cos(p.heading)).toBe(side);
    expect(p.highway).toBeUndefined();
  }
  const one = arrivals({ ...district, roads: [{ ...main, one: true }] });
  expect(one({ x: -2, z: 30 }).heading).toBe(0);
});

test("a direct hit on a crossroads moves just outside the junction", () => {
  const cross = {
    name: "Cross",
    width: 10,
    points: [
      [-140, 0],
      [140, 0],
    ],
  };
  const p = arrivals({ ...district, roads: [main, cross] })({ x: 0, z: 0 });
  expect(p.distance).toBeLessThan(12);
  expect(Math.abs(p.x) > 6 || Math.abs(p.z) > 7).toBe(true);
});

test("blocked and off-map pins never silently send the car to spawn", () => {
  const pick = arrivals({ ...district, roads: [{ ...main, width: 4, one: true }] });
  expect(pick({ x: 100, z: 1 }).distance).toBe(100);
  for (const x of [100.01, 1e100, NaN, Infinity]) expect(pick({ x, z: 1 })).toBeNull();
  const covered = [
    [-20, -150],
    [20, -150],
    [20, 150],
    [-20, 150],
  ];
  for (const block of [{ buildings: [covered] }, { water: [covered] }, { roads: [] }])
    expect(arrivals({ ...district, ...block })({ x: 0, z: 0 })).toBeNull();
});

test("the full body clears parked cars, poles and a wall across the front bumper", () => {
  const road = { ...main, width: 4, one: true };
  for (const block of [
    {
      obstacles: [
        [0, 1.27, 0.99],
        [0, 0, 0.99],
        [0, -1.27, 0.99],
      ],
    },
    { props: [{ x: 0, z: -0.25, kind: "signal" }] },
    {
      buildings: [
        [
          [-1, -1.9],
          [1, -1.9],
          [1, -4],
          [-1, -4],
        ],
      ],
    },
  ]) {
    const p = arrivals({ ...district, roads: [road], ...block })({ x: 0, z: 0 });
    expect(p.heading).toBe(0);
    expect(p.distance).toBeGreaterThan(2);
    expect(p.distance).toBeLessThanOrEqual(16);
  }
});

test("direct gardiner hits follow each deck, including at the entrance and exit", () => {
  const pick = arrivals(toronto, { lanes: carriageways });
  for (const [i, lane] of carriageways.entries()) {
    for (const k of [0, Math.floor(lane.length / 2), lane.length - 2]) {
      const [x, z] = lane[k],
        [u, v] = lane[k + 1];
      const t = k === 0 ? 0 : k === lane.length - 2 ? 1 : 0.5;
      const p = pick({ x: x + t * (u - x), z: z + t * (v - z) });
      expect(p.highway).toBe(i + 1);
      expect(p.heading).toBeCloseTo(Math.atan2(u - x, z - v), 7);
      for (const [a, b] of [lane[0], lane.at(-1)]) expect(Math.hypot(p.x - a, p.z - b)).toBeGreaterThan(3);
      if (t === 0.5) expect(p.distance).toBeCloseTo(0, 5);
    }
  }
  for (const { x, z } of approaches) {
    const p = pick({ x, z });
    expect(p.highway).toBeUndefined();
    expect(p.name).toStartWith("Lake Shore");
  }
});

// audit the result independently using the simulator's three disc positions.
function legalLane({ roads }, p) {
  const fx = Math.sin(p.heading),
    fz = -Math.cos(p.heading);
  return roads.some(({ name, width, one, points }) => {
    if (name !== p.name) return false;
    return points.slice(1).some(([u, v], i) => {
      const [x, z] = points[i],
        dx = u - x,
        dz = v - z,
        length = Math.hypot(dx, dz);
      const travel = dx * fx + dz * fz;
      // the cells keep every corner of a street to the centimetre, so a short piece turns a little.
      if (!length || Math.abs(travel) < length - 1e-3 || (one && travel < 0)) return false;
      const along = (p.x - x) * fx + (p.z - z) * fz;
      const side = (p.z - z) * fx - (p.x - x) * fz;
      return (
        along >= Math.min(0, travel) - 1e-6 &&
        along <= Math.max(0, travel) + 1e-6 &&
        Math.abs(side) + 0.98 < width / 2 &&
        (one || side >= 0)
      );
    });
  });
}

function blocked(poly, x, z) {
  let inside = false;
  for (let i = 0; i < poly.length; i++) {
    const [u, v] = poly[i],
      [a, b] = poly[(i + 1) % poly.length];
    const dx = a - u,
      dz = b - v,
      length = Math.hypot(dx, dz);
    if (!length) continue;
    const along = Math.max(0, Math.min(length, ((x - u) * dx + (z - v) * dz) / length));
    if (Math.hypot(u + (dx * along) / length - x, v + (dz * along) / length - z) < 0.98) return true;
    if (u > x !== a > x && z < v + (dz * (x - u)) / dx) inside = !inside;
  }
  return inside;
}

function audit(data, { parking = [] }) {
  const [n, e, s, w] = data.bounds;
  const polygons = [...data.buildings, ...data.water].map((poly) => {
    const xs = poly.map(([x]) => x),
      zs = poly.map(([, z]) => z);
    return {
      poly,
      minX: Math.min(...xs) - 1,
      minZ: Math.min(...zs) - 1,
      maxX: Math.max(...xs) + 1,
      maxZ: Math.max(...zs) + 1,
    };
  });
  // the cars at the kerb have three discs each.
  const cars = parking.flatMap(([x, z, angle]) => [-1.27, 0, 1.27].map((t) => [x - Math.sin(angle) * t, z - Math.cos(angle) * t, 0.99]));
  const marks = [...data.obstacles, ...cars, ...data.props.map(({ x, z }) => [x, z, 0.2])];
  const arrive = arrivals(data, { parking });
  for (let i = 0; i < 32; i++) {
    const road = data.roads[Math.floor((i * data.roads.length) / 32)];
    const [x, z] = road.points[Math.floor(road.points.length / 2)];
    const p = arrive({ x, z });
    expect(p).not.toBeNull();
    expect(p.distance).toBeCloseTo(Math.hypot(p.x - x, p.z - z), 6);
    expect(p.distance).toBeLessThanOrEqual(100);
    expect(legalLane(data, p)).toBe(true);
    for (const axle of [-1.26, 0, 1.26, 2.52, 3.78]) {
      const u = p.x + Math.sin(p.heading) * axle,
        v = p.z - Math.cos(p.heading) * axle;
      expect(Math.min(u - n, v - e, s - u, w - v)).toBeGreaterThan(0.98);
      expect(marks.some(([a, b, r]) => (a - u) ** 2 + (b - v) ** 2 < (r + 0.98) ** 2)).toBe(false);
      expect(
        polygons.some((b) => u > b.minX && v > b.minZ && u < b.maxX && v < b.maxZ && blocked(b.poly, u, v)),
      ).toBe(false);
    }
  }
}

// it looks at every street of the city, and a busy computer needs longer for that than a test usually may take.
test("toronto district arrivals match the exported lane and collision geometry", () => audit(toronto, planted), 30000);

const builds =
  process.env.DRIVE_BUILDS ||
  join(process.env.EXACT_ROOT || join(import.meta.dir, "../target"), "cache/build");
for (const [name, output] of [
  ["midtown", process.env.MIDTOWN_OUTPUT],
  ["beirut", process.env.BEIRUT_OUTPUT],
  ["dubai", process.env.DUBAI_OUTPUT],
]) {
  const [file, cars] = ["district.json", "city/planted.json"].map((path) => Bun.file(join(output || join(builds, name + "-drive"), "deck", path)));
  test.skipIf(!output && !(await file.exists() && await cars.exists()))(
    name + " district arrivals clear the staged geometry",
    async () => audit(await file.json(), await cars.json()),
  );
}
