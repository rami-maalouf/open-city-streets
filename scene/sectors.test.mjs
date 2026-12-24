import { test, expect } from "bun:test";
import { sectors } from "../deck/sector-results.js";

test("a run can improve a sector while losing the overall record", () => {
  const first = sectors([300, 720]);
  expect(first.rows.map(r => r.delta)).toEqual([null, null]);
  const second = sectors([240, 780], first.rows.map(r => r.best));
  expect(second.rows.map(r => r.delta)).toEqual([-60, 120]);
  expect(second.total).toBe(660);
  expect(second.loss).toBe(120);
  expect(second.index).toBe(1);
});

test("invalid sector history leaves the run as its own baseline", () => {
  for (const prior of [[1], [-1, 10], null, ["f", 12]]) {
    expect(sectors([123, 310], prior).total).toBe(310);
  }
});
