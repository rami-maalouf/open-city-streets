import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { tyreEffects } from "../deck/tyre-effects.js";
import { streetWind } from "../deck/conditions.js";

function rig() {
  const scene = new T.Scene();
  const fx = tyreEffects(scene, new T.PerspectiveCamera(), null, () => null);
  const mist = scene.getObjectByName("tyre-mist");
  const marks = scene.getObjectByName("tyre-marks");
  const axle = { x: 0.81, z: -1.31 };
  const step = (overrides = {}) => fx.update({
    carX: 0, carZ: 0, carHeading: 0, speed: 16, slip: 0, impact: 0, rpm: 1800,
    sky: "clear", ...overrides,
  }, 1 / 60, 0, axle);
  return { fx, mist, marks, step };
}

test("only sliding draws dry rubber, with bounded marks and a single mist mesh", () => {
  const { step, mist, marks, fx } = rig();
  expect(step()).toBeFalse();
  expect(step({ slip: 0.9, speed: 1 })).toBeFalse();
  expect(step({ slip: 0.9, impact: 0.5 })).toBeFalse();
  for (let i = 0; i < 600; i++) step({ slip: 0.8, carZ: -i * 0.25 });
  expect(marks.count).toBe(512);
  expect(mist.visible).toBeTrue();
  expect(mist.geometry.drawRange.count).toBeGreaterThan(0);
  expect(mist.geometry.drawRange.count).toBeLessThanOrEqual(16 * 6);
  expect(mist.geometry.attributes.position.array.every(Number.isFinite)).toBeTrue();
  for (let i = 0; i < 60; i++) step({ walking: true });
  expect(mist.visible).toBeFalse();
  expect(marks.count).toBe(512);
  fx.reset();
  expect(marks.count).toBe(0);
});

test("rain and snow kick up spray at speed and never paint rubber over tracks", () => {
  const { step, mist, marks } = rig();
  step({ slip: 1 });
  step({ slip: 1, carZ: -1 });
  expect(marks.count).toBe(2);
  for (const sky of ["rain", "snow"]) {
    expect(step({ sky, speed: 2 })).toBeFalse();
    expect(step({ sky })).toBeTrue();
    expect(mist.geometry.drawRange.count).toBe(12);
    step({ sky, slip: 0.8, carZ: -1 });
    expect(marks.count).toBe(0);
  }
});

test("cold exhaust comes from behind the stopped car and dissipates after exit", () => {
  const { step, mist } = rig();
  expect(step({ speed: 0 })).toBeFalse();
  expect(step({ speed: 0, cold: true, rpm: 0 })).toBeFalse();
  expect(step({ speed: 0, cold: true })).toBeTrue();
  expect(mist.geometry.drawRange.count).toBe(6);
  expect(mist.geometry.attributes.position.getZ(0)).toBeGreaterThan(2);
  for (let i = 0; i < 60; i++) step({ walking: true, cold: true, speed: 0 });
  expect(mist.visible).toBeFalse();
});

test("cold plumes follow the 911 centre pipes, M3 diffuser and G 63 side exits", () => {
  for (const [vehicle, x, z] of [["gt", 0.073, 2.32], ["sedan", 0.421, 2.42], ["trail", 1.01, 0.727]]) {
    const { step, mist } = rig();
    step({ vehicle, speed: 0, cold: true });
    const p = mist.geometry.attributes.position;
    expect(Math.abs((p.getX(0) + p.getX(2)) / 2 - x)).toBeLessThan(0.01);
    expect(Math.abs((p.getZ(0) + p.getZ(2)) / 2 - z)).toBeLessThan(0.01);
  }
});

test("wind follows the south and west scene axes and is sheltered at street level", () => {
  expect(streetWind({})).toBeNull();
  const wind = bearing => streetWind({ wind_speed_10m: 20, wind_direction_10m: bearing });
  expect(wind(0).x).toBe(4);
  expect(wind(90).z).toBe(4);
  expect(wind(180).x).toBe(-4);
  expect(wind(270).z).toBe(-4);
});
