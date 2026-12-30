import { expect, test } from "bun:test";
import { courseHeight } from "../../deck/course-file.js";
import { roadIndex } from "../../deck/gta/shared.js";

test("a course samples the actual spacing and clamps at its start and finish", () => {
  const route = { length: 5.4, free: { rise: Float64Array.of(1, 3, 0, -2) } };
  expect(courseHeight(route, -1)).toBe(1);
  expect(courseHeight(route, 0.9)).toBeCloseTo(2);
  expect(courseHeight(route, 2.7)).toBeCloseTo(1.5);
  expect(courseHeight(route, 4.5)).toBeCloseTo(-1);
  expect(courseHeight(route, 5.4)).toBe(-2);
  expect(courseHeight(route, 10)).toBe(-2);
});

test("a race keeps the wheels on the selected road through a stacked junction", () => {
  const roads = [
    ["Gardiner Expressway", 9, 1, 1, [500, 1120, 500, 1330], [1100, 1100]],
    ["Lake Shore Boulevard West", 12, 0, 1, [500, 1110, 500, 1200, 500, 1340]],
    ["Approach", 8, 0, 0, [450, 1200, 550, 1200], [150, 150]],
  ];
  const index = roadIndex({ roads, core: [-1, -1, 380, 1800], airports: [], buildings: [] }, () => 1.5);
  for (const [level, street] of [[1.62, "Lake Shore Boulevard West"], [12.62, "Gardiner Expressway"]]) {
    for (const [z, heading] of [[1199.5, 0], [1200, Math.PI / 2], [1200.5, 0]]) {
      const car = { x: 500, z, heading };
      index.position(car, level);
      expect(car.street).toBe(street);
      expect(car.roadY).toBeCloseTo(level);
      expect(car.roadPitch).toBeCloseTo(0);
      expect(car.roadRoll).toBeCloseTo(0);
    }
  }
});
