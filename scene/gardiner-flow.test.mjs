import { expect, test } from "bun:test";
import { carriageways } from "../deck/carriageways.js";
import { gardinerFlow } from "../deck/gardiner-flow.js";
import { route } from "../deck/route.js";
import { deckLamps } from "./pack/lamps.mjs";

test("walks and crossings leave headroom under all four ramps", async () => {
  const { walks, crossings } = await Bun.file(new URL("../deck/footways.json", import.meta.url)).json();
  const paths = [...walks, ...crossings.map(([a, b]) => [a, b])];
  const low = carriageways.flat().filter(([, , y]) => y < 3);
  for (const line of paths) {
    const walk = route(line.map(point => ({ point, name: "footway" })));
    for (const [x, z, , half] of low) {
      if (Math.hypot(line[0][0] - x, line[0][1] - z) > walk.length + half + 1) continue;
      expect(walk.closest([x, z]).d).toBeGreaterThan(half + 1);
    }
  }
});

test("elevated lamps follow the pole arms up the ramps and onto the deck", () => {
  const lamps = deckLamps(carriageways);
  let next = 0;
  for (const road of carriageways) {
    for (let i = 8; i < road.length - 5; i += 8) {
      const [x, z, y, halfWidth] = road[i];
      const lamp = lamps[next++];
      expect(lamp.y - y).toBeCloseTo(8.26);
      expect(Math.hypot(x - lamp.x, z - lamp.z)).toBeCloseTo(halfWidth - 3);
      expect(Math.sign(lamp.x - x)).toBe(Math.sign(z - road[i + 1][1]));
    }
  }
  expect(lamps).toHaveLength(next);
});

test("both directions use road elevation, retain motion and respect the rendering budget", () => {
  const flow = gardinerFlow(16);
  const here = { x: 139, z: -316 };
  const cars = flow(here, 0);
  expect(cars).toHaveLength(16);
  expect(new Set(cars.map((car) => Math.sign(car.dz))).size).toBe(2);
  expect(cars.every((car) => car.roadY === 11.35 && car.speed > 0)).toBe(true);
  const nearest = cars[0], s = nearest.s;
  flow(here, 0.05);
  expect(nearest.s).toBeGreaterThan(s);
  expect(flow({ x: -2300, z: -3000 }, 0.05)).toHaveLength(0);
  expect(flow(here, 0.05).length).toBeGreaterThan(0);
  const ramp = flow({ x: 282, z: 150 }, 0.05);
  expect(ramp.some((car) => car.roadPitch > 0 && car.roadY > 0 && car.roadY < 11)).toBe(true);
});

test("passing traffic yields to a faster driver and stays inside both parapets", () => {
  for (const [id, path] of carriageways.entries()) {
    const flow = gardinerFlow(32);
    let passed = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const [x, z, , width] = path[i], [a, b] = path[i + 1];
      const length = Math.hypot(a - x, b - z);
      const dx = (a - x) / length, dz = (b - z) / length;
      for (let t = 0; t < length; t += 1) {
        const carX = x + t * dx - dz * (width - 1.45);
        const carZ = z + t * dz + dx * (width - 1.45);
        const cars = flow({
          x: carX, z: carZ, carX, carZ, carHeading: Math.atan2(dx, -dz),
          speed: 50, carriageway: id + 1,
        }, 1 / 50);
        for (const car of cars) {
          if (Math.abs(car.side) + 1.15 > car.width) throw Error("crossed a parapet");
          if (car.dz * dz < 0) continue;
          const u = car.x - carX, v = car.z - carZ;
          if (Math.abs(u * dx + v * dz) < 4.4) {
            if (Math.abs(v * dx - u * dz) < 1.9) throw Error("blocked an overtake");
            passed++;
          }
        }
      }
    }
    expect(passed).toBeGreaterThan(0);
  }
});
