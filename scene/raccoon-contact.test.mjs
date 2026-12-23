import { expect, test } from "bun:test";
import { strikeRaccoon, tumbleRaccoon } from "../deck/raccoon-contact.js";
import { streetClearance } from "../deck/spatial.js";
import { carSweep } from "../deck/walker-impacts.js";
import { openLife } from "./pack/life.mjs";

const road = () => 0;
function contact(speed, x = 0) {
  const a = { x, z: 0, y: 0, scale: 1, style: 3, yaw: 0, motion: 1, sniff: 0.8, alert: 0 };
  const car = { carX: 0, carZ: 2.5 * Math.sign(speed), carHeading: 0, speed };
  const sweep = carSweep(car, { ...car, carZ: car.carZ - speed / 12 }, 1 / 12);
  strikeRaccoon(a, a.x, a.z, sweep);
  return { a, sweep };
}

test("raccoons deflect only on contact, including reversing and passing between frames", () => {
  expect(contact(1).a.fall).toBeUndefined();
  expect(contact(60, 1.18).a.fall).toBeUndefined();
  expect(contact(60, 1).a.fall.vx).toBeGreaterThan(0);
  expect(contact(-9).a.fall.vz).toBeGreaterThan(0);
  const { a, sweep } = contact(60);
  expect(a.fall.vz).toBeLessThan(0);
  expect(a.fall.vy).toBeGreaterThan(contact(6).a.fall.vy);
  expect(strikeRaccoon(a, a.x, a.z, sweep)).toBe(false);
  tumbleRaccoon(a, 0, road);
  expect(a.fall.age).toBe(0);
});

test("the same animal tumbles, bounces, slides and lands on its feet at different frame rates", () => {
  const results = [];
  for (const fps of [24, 60, 144]) {
    const { a } = contact(18);
    let peak = 0, roll = 0, bounce, slide, settled;
    for (let i = 0; i < 4 * fps && a.fall; i++) {
      tumbleRaccoon(a, 1 / fps, road);
      if (!a.fall) break;
      const { age, height, vy, grounded, still } = a.fall;
      peak = Math.max(peak, height);
      roll = Math.max(roll, Math.abs(a.fall.roll));
      if (age > 0.65 && vy > 0) bounce = true;
      if (grounded) slide ??= a.z;
      if (still) settled ??= a.z;
    }
    expect(peak).toBeGreaterThan(1);
    expect(roll).toBeGreaterThan(Math.PI);
    expect(bounce).toBe(true);
    expect(settled).toBeLessThan(slide - 0.2);
    expect(a.fall).toBeNull();
    expect(a.alert).toBe(1);
    results.push(a.z);
  }
  expect(Math.max(...results) - Math.min(...results)).toBeLessThan(0.01);
});

test("a wall and a braking car deflect a raccoon without trapping it or lifting it instantly", () => {
  const { a } = contact(12);
  const block = [[-10, -4], [10, -4], [10, -6], [-10, -6]];
  const clearance = streetClearance(openLife({ district: { buildings: [block] } }), { radius: 0.19 });
  const car = { carHeading: 0, carX: 0, carZ: 2.2 };
  let closest = Infinity, rise = 0;
  for (let i = 0; i < 4 * 60 && a.fall; i++) {
    car.carZ = Math.max(-1.65, car.carZ - 12 / 60);
    const start = a.fall.height;
    tumbleRaccoon(a, 1 / 60, road, clearance, car);
    closest = Math.min(closest, a.z);
    if (a.fall) rise = Math.max(rise, a.fall.height - start);
  }
  expect(closest).toBeCloseTo(-3.81, 3);
  expect(rise).toBeLessThan(0.16);
  expect(a.z).toBeGreaterThan(closest);
  expect(a.fall).toBeNull();
});
