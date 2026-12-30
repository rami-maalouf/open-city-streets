import { test, expect } from "bun:test";
import { face, scale } from "../deck/speedometer.js";

test("each car gets a scale that ends just above its own redline", () => {
  for (const [redline, top] of [[9000, 10], [7200, 8], [6500, 7]]) {
    expect(scale(redline)).toBe(top * 1000);
    const plate = face(redline);
    const numbers = [...plate.matchAll(/<text[^>]*>([^<]+)</g)].map((m) => Number(m[1]));
    expect(numbers).toEqual(Array.from({ length: Math.floor(top / 2) + 1 }, (_, i) => 2 * i));
    const hot = [...plate.matchAll(/class="mark hot"/g)].length;
    expect(hot).toBe(top * 2 - Math.ceil(redline / 500) + 1);
    expect(plate).not.toContain("NaN");
  }
});

test("the red zone starts at the redline and ends with the scale", () => {
  const [, x1, y1, x2, y2] = face(7200).match(/class="zone" d="M(\S+) (\S+)A.* (\S+) (\S+)"\/><g class="mark"><path/).map(Number);
  const turn = (x, y) => ((Math.atan2(y - 100, x - 100) * 180) / Math.PI + 360 - 135) % 360;
  expect(turn(x1, y1)).toBeCloseTo(270 * 0.9, 0);
  expect(turn(x2, y2)).toBeCloseTo(270, 0);
});
