import { test, expect } from "bun:test";
import { crowdActivity } from "./pack/crowd.mjs";
import survey from "../deck/activity.json";
test("the city counts favour busy crossings and fade to neutral elsewhere", () => {
  const activity = crowdActivity(survey.sites);
  expect(activity(-1736, -853)).toBeGreaterThan(1.4);
  expect(activity(-17, -314)).toBeLessThan(1.1);
  expect(activity(6000, -9000)).toBe(1);
  for (const [x, z] of survey.sites) {
    expect(activity(x, z)).toBeGreaterThanOrEqual(0.55 - 1e-6);
    expect(activity(x, z)).toBeLessThanOrEqual(1.65 + 1e-6);
  }
});
test("older counts carry less weight and changes across grid cells are smooth", () => {
  const old = crowdActivity([[0, 0, 2000, 2010]]),
    fresh = crowdActivity([[0, 0, 2000, 2025]]);
  expect(fresh(0, 0)).toBeGreaterThan(old(0, 0));
  expect(fresh(199.99, 0)).toBeCloseTo(fresh(200.01, 0), 7);
  expect(crowdActivity([])(0, 0)).toBe(1);
});
