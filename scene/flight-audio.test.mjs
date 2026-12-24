import { expect, test } from "bun:test";
import { partsMix } from "../deck/airframe-audio.js";
import { flightMix } from "../deck/flight-audio.js";

const plane = { jet: false, speed: 60, throttle: 0.8, verticalSpeed: -1, gear: 1, state: 2 };

test("the runway fades out at rotation while wind keeps growing to cruise", () => {
  for (const jet of [false, true]) {
    const rolling = { ...plane, jet, state: 1, speed: jet ? 71 : 58 };
    const airborne = { ...rolling, state: 2 };
    const lift = flightMix(airborne, undefined, rolling);
    const cruise = flightMix({ ...airborne, speed: jet ? 141 : 112 });
    expect(flightMix(rolling).rumble).toBeGreaterThan(flightMix({ ...rolling, speed: 15 }).rumble);
    expect(lift.rumble).toBe(0);
    expect(lift.wind).toBe(flightMix(rolling).wind);
    expect(cruise.wind).toBeGreaterThan(lift.wind);
    expect(lift.liftoff).toBe(true);
    expect(flightMix(airborne, undefined, airborne).liftoff).toBe(false);
  }
});

test("the cabin softens the engine and the passenger seat favours it over the wind", () => {
  const chase = flightMix(plane);
  const cockpit = flightMix(plane, "driver");
  const window = flightMix(plane, "window");
  expect(window.engine).toBeLessThan(chase.engine);
  expect(window.engine).toBeGreaterThan(cockpit.engine);
  expect(window.wind).toBeLessThan(cockpit.wind);
  expect(cockpit.wind).toBeLessThan(chase.wind);
  expect(window.cutoff).toBeLessThan(cockpit.cutoff);
  expect(cockpit.cutoff).toBeLessThan(chase.cutoff);
  expect(window.pitch).toBe(chase.pitch);
});

// what each frame of the moving parts sounds like, for a list of changes.
const heard = (frames) => {
  const rest = { gear: 0, flap: 0, spoiler: 0, contact: 0, nose: 1, jumped: false }, all = frames.map((part) => ({ ...rest, ...part }));
  return all.map((parts, i) => partsMix(parts, all[i - 1]));
};
const frames = (list, key) => list.flatMap((mix, i) => (mix[key] ? [i] : []));

test("the gear leaves its hooks once, pumps while it moves and locks once, up and down", () => {
  for (const way of [[0, 0, 0.02, 0.4, 0.98, 1, 1], [1, 1, 0.98, 0.4, 0.02, 0, 0]]) {
    const mix = heard(way.map((gear) => ({ gear })));
    expect(frames(mix, "release")).toEqual([2]);
    expect(frames(mix, "lock")).toEqual([5]);
    expect(frames(mix, "pump")).toEqual([2, 3, 4, 5]);
  }
});

test("the main wheels, the nose wheel and the spoilers each sound in the frame that moves them", () => {
  const mix = heard([
    { nose: 1 }, { nose: 0.078, contact: 1.4 }, { nose: 0.05, spoiler: 0.05 }, { nose: 0.02, spoiler: 0.3 }, { nose: 0.004, spoiler: 0.9 }, { nose: 0, spoiler: 1 },
  ]);
  expect(frames(mix, "contact")).toEqual([1]);
  expect(frames(mix, "spoilers")).toEqual([3]);
  expect(frames(mix, "nose")).toEqual([4]);
});

test("a jump in time and an aircraft at rest are silent", () => {
  const silent = { pump: 0, motor: 0, release: false, lock: false, contact: 0, nose: false, spoilers: false };
  expect(heard([{ gear: 0 }, { gear: 1, contact: 2, jumped: true }])[1]).toEqual(silent);
  expect(heard([{ gear: 1, flap: 0.2 }, { gear: 1, flap: 0.2 }])[1]).toEqual(silent);
});

test("touchdown uses the last descent rate and never repeats during rollout or a crash", () => {
  const landed = { ...plane, state: 4, verticalSpeed: 0 };
  const soft = flightMix(landed, undefined, plane);
  const firm = flightMix(landed, undefined, { ...plane, verticalSpeed: -4 });
  expect(soft.touchdown).toBeGreaterThan(0);
  expect(firm.touchdown).toBeGreaterThan(soft.touchdown);
  expect(soft.rumble).toBeGreaterThan(0);
  expect(flightMix(landed, "driver", landed).touchdown).toBeNull();
  expect(flightMix({ ...landed, speed: 0 }).rumble).toBe(0);
  expect(flightMix({ ...plane, state: 5 }, undefined, plane)).toMatchObject({
    touchdown: null, wind: 0, intake: 0, engine: 0, rumble: 0,
  });
});
