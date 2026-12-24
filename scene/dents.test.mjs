import { expect, test } from "bun:test";
import { Vector3 } from "../deck/three.js";
import { createDents, hitOf } from "../deck/dents.js";

// a car that looks along the heading drives with this speed, and turns with this rate.
const at = (carHeading, speed, yaw = 0, damage = 0) => ({
  carHeading,
  velocityX: Math.sin(carHeading) * speed,
  velocityZ: -Math.cos(carHeading) * speed,
  yaw,
  damage,
  speed,
});
const crash = (...poses) => {
  const dents = createDents();
  for (const pose of poses) dents.read(pose);
  return dents;
};
const moved = (dents, ...place) => dents.move(new Vector3(), ...place).distanceTo(new Vector3(...place));

test("a hit stands where the push and the turn of the car show it, whatever way the car looks", () => {
  for (const heading of [0, 1.2, -2.6]) {
    const wall = hitOf(at(heading, 3), at(heading, 20));
    expect(wall.z).toBeCloseTo(2.22, 5);
    expect(wall.x).toBeCloseTo(0, 5);
    expect(wall.nz).toBeCloseTo(-1, 5);
    const behind = hitOf(at(heading, 14), at(heading, 8));
    expect(behind.z).toBeCloseTo(-2.22, 5);
    // a post at the right corner in front holds that side back, so the car turns to the right. x goes to the left.
    const post = hitOf(at(heading, 12, 4), at(heading, 20));
    expect(post.z).toBeCloseTo(2.22, 5);
    expect(post.x).toBeCloseTo(-0.744, 2);
    // a push from the left hits the left door.
    const door = hitOf({ ...at(heading, 0), velocityX: Math.cos(heading) * 5, velocityZ: Math.sin(heading) * 5 }, at(heading, 0));
    expect(door.x).toBeCloseTo(0.93, 5);
    expect(door.nx).toBeCloseTo(-1, 5);
  }
});

test("the metal gives way at the place of the hit, and the rest of the car stays whole", () => {
  const dents = crash(at(0, 25), at(0, 4, 0, 0.45));
  expect(dents.move(new Vector3(), 0.1, 0.5, 2.15).z).toBeLessThan(2.05);
  expect(moved(dents, 0.1, 0.5, 2.15)).toBeLessThan(0.45);
  for (const place of [[0, 0.6, -2.25], [0.9, 0.6, -0.4], [0, 1.25, 0], [0.7, 0.8, -2]]) expect(moved(dents, ...place)).toBe(0);
  // paint, lamps and glass lie one behind the other, and no dent changes their order.
  for (let x = -0.9; x <= 0.9; x += 0.05) for (let y = 0.1; y < 1.1; y += 0.1) {
    let last = Infinity;
    for (let z = 2.3; z > 0.9; z -= 0.01) {
      const now = dents.move(new Vector3(), x, y, z).z;
      expect(now).toBeLessThan(last);
      last = now;
    }
  }
});

test("a hit without a push, as in a saved game, bends the end that leads", () => {
  expect(moved(crash({ damage: 0.5, speed: 0, carHeading: 1 }), 0, 0.5, 2.1)).toBeGreaterThan(0.05);
  expect(moved(crash({ damage: 0.5, speed: -4, carHeading: 1 }), 0, 0.5, -2.1)).toBeGreaterThan(0.05);
});

test("many hits stay few dents, no dent goes too deep, and a repair takes all of them away", () => {
  const dents = createDents();
  let damage = 0;
  for (let i = 0; i < 40; i++) {
    dents.read(at(i * 0.7, 15, 0, damage));
    dents.read(at(i * 0.7 + 0.4 * (i % 5), 2, (i % 3) - 1, (damage += 0.024)));
  }
  for (let x = -0.93; x <= 0.93; x += 0.03) for (const z of [-2.2, 2.2]) expect(moved(dents, x, 0.55, z)).toBeLessThan(0.75);
  const { version } = dents;
  dents.read(at(0, 0, 0, damage));
  expect(dents.version).toBe(version);
  dents.read(at(0, 0));
  expect(dents.version).toBe(version + 1);
  expect(moved(dents, 0, 0.5, 2.2)).toBe(0);
});

test("the light follows the folds: a bent side leans, and a whole one looks as before", () => {
  const dents = crash(at(0, 25), at(0, 4, 0, 0.45));
  const front = dents.lean(new Vector3(0, 0, 1), 0.45, 0.6, 2.1), rear = dents.lean(new Vector3(0, 0, -1), 0.45, 0.6, -2.1);
  expect(front.length()).toBeCloseTo(1, 5);
  expect(front.z).toBeLessThan(0.995);
  expect(front.z).toBeGreaterThan(0.6);
  expect(rear.toArray()).toEqual([0, 0, -1]);
});
