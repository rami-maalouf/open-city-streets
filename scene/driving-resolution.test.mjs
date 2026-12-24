import { expect, test } from "bun:test";
import { drivingResolution } from "../deck/driving-resolution.js";

function sample(tick, fps, seconds) {
  let ratio;
  for (let i = 0; i < fps * seconds; i++) ratio = tick(1 / fps, true);
  return ratio;
}

test("a late frame and short dips leave the full driving view intact", () => {
  const tick = drivingResolution(1440, 810, 1.5);
  expect(sample(tick, 60, 1)).toBe(1.5);
  expect(tick(0.8, true)).toBe(1.5);
  expect(sample(tick, 60, 1)).toBe(1.5);
  expect(sample(tick, 30, 1)).toBe(1.5);
  expect(sample(tick, 120, 2)).toBe(1.5);
});

test("a sustained slowdown reduces only extra pixels and recovery waits for steady frames", () => {
  const tick = drivingResolution(1440, 810, 1.5);
  expect(sample(tick, 30, 2.1)).toBe(1.25);
  expect(sample(tick, 30, 8)).toBe(1);
  expect(sample(tick, 52, 4)).toBe(1);
  expect(sample(tick, 60, 5)).toBe(1);
  expect(sample(tick, 60, 2)).toBe(1.25);
  expect(sample(tick, 60, 7)).toBe(1.5);
  expect(sample(tick, 30, 5)).toBe(1);
  expect(tick(1 / 60, false)).toBe(1.5);
  expect(sample(tick, 30, 1)).toBe(1.5);
});

test("phones, small windows and displays without extra pixels retain their detail", () => {
  for (const [w, h, dpr] of [[390, 844, 1.25], [768, 420, 1.5], [1920, 1080, 1], [2880, 1800, 0.9]]) {
    expect(sample(drivingResolution(w, h, dpr), 24, 15)).toBe(dpr);
  }
  const floor = sample(drivingResolution(1024, 576, 1.5), 24, 15);
  expect(floor).toBe(1.25);
});
