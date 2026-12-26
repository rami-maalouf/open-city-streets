import { expect, test } from "bun:test";
import { follow, giveWay } from "./world/give-way.js";

const lane = (dx, dz, layer = 0) => ({ dx, dz, s: { layer } });
// two cars drive to the place where their streets cross, and the second one came later. how near do they get?
function drive(first, second, seconds = 14) {
  let nearest = Infinity;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const wishes = [Math.min(first.pace, follow(first, second)), Math.min(second.pace, follow(second, first), giveWay(second, first))];
    for (const [k, car] of [first, second].entries()) {
      car.speed += Math.max(-7 / 60, Math.min(2.5 / 60, wishes[k] - car.speed));
      car.x += (car.lane.dx * car.speed) / 60;
      car.z += (car.lane.dz * car.speed) / 60;
    }
    nearest = Math.min(nearest, Math.hypot(first.x - second.x, first.z - second.z));
  }
  return nearest;
}
const car = (x, z, way, pace) => ({ x, z, lane: way, speed: pace, pace });

test("two cars never stand inside each other where their streets cross", () => {
  for (const pace of [9, 13, 19])
    for (let late = -30; late <= 30; late += 2) {
      const second = car(0, -60, lane(0, 1), pace);
      expect(drive(car(-60 - late, 0, lane(1, 0), 13), second)).toBeGreaterThan(3.4);
      // and it goes on afterwards.
      expect(second.z).toBeGreaterThan(20);
    }
});

test("nobody waits for a car in the same street, on a bridge, or one that stands", () => {
  const me = car(0, -12, lane(0, 1), 9);
  expect(giveWay(me, car(3, 10, lane(0, -1), 9))).toBe(Infinity);
  expect(giveWay(me, car(-12, 0, lane(1, 0, 1), 9))).toBe(Infinity);
  expect(giveWay(me, car(-12, 0, lane(1, 0), 0))).toBe(Infinity);
  expect(giveWay(me, car(-12, 0, lane(1, 0), 9))).toBe(4);
});
