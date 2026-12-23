import { expect, test } from "bun:test";
import { sunlight } from "../deck/time.js";
import { lampLocations } from "./pack/lamps.mjs";

test("the midsummer sun crosses the Toronto skyline from northeast to northwest", () => {
  // the apparent upper limb reaches the horizon at about -0.83 degrees.
  const rise = sunlight(5 + 36 / 60);
  const noon = sunlight(13 + 19 / 60);
  const set = sunlight(21 + 2 / 60);
  expect(rise.y).toBeCloseTo(-0.0145, 2);
  expect(rise.x).toBeLessThan(0);
  expect(rise.z).toBeLessThan(0);
  expect(noon.y).toBeCloseTo(Math.sin((69.8 * Math.PI) / 180), 3);
  expect(noon.x).toBeGreaterThan(0);
  expect(noon.z).toBeCloseTo(0, 3);
  expect(set.y).toBeCloseTo(-0.0145, 2);
  expect(set.x).toBeLessThan(0);
  expect(set.z).toBeGreaterThan(0);
});

test("the sky and street lighting blend across twilight and midnight", () => {
  expect(sunlight(15)).toMatchObject({ day: 1, twilight: 0, lights: 0 });
  expect(sunlight(23)).toMatchObject({ day: 0, twilight: 0, lights: 1 });
  for (const hour of [5.75, 20.75]) {
    const { day, twilight, lights } = sunlight(hour);
    expect(twilight).toBeGreaterThan(0.9);
    expect(lights).toBeGreaterThan(0.25);
    expect(lights).toBeLessThan(0.75);
    expect(day).toBeGreaterThan(0);
  }
  for (let minute = 0; minute < 1440; minute++) {
    const sun = sunlight(minute / 60);
    const next = sunlight(((minute + 1) % 1440) / 60);
    if (Math.abs(Math.hypot(sun.x, sun.y, sun.z) - 1) > 1e-10) throw new Error("invalid solar direction");
    for (const key in sun) {
      if (!(Math.abs(sun[key] - next[key]) < 0.025)) throw new Error(key + " jumps at minute " + minute);
    }
  }
});

test("lamp pools follow the heads on both sides of the road and retain collision ids", () => {
  const lamps = lampLocations([
    { kind: "parking", x: 3, z: 5 },
    { kind: "lamp", x: 13.36, z: 7, side: 1 },
    { kind: "bollard", x: 2, z: 6 },
    { kind: "lamp", x: 10, z: 10.36, side: -1, angle: Math.PI / 2 },
  ]);
  expect(lamps.map((lamp) => lamp.id)).toEqual([1, 3]);
  for (const lamp of lamps) {
    expect(lamp.x).toBeCloseTo(10);
    expect(lamp.z).toBeCloseTo(7);
  }
});
