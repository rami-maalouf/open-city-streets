import { expect, test } from "bun:test";
import { join } from "node:path";

// the old city counts the buildings, the lamps and the roofs of the map of today.
test("the files of the past belong to this map", () => {
  const { exitCode, stderr } = Bun.spawnSync([process.execPath, join(import.meta.dir, "past.mjs"), "--check"]);
  expect(stderr.toString()).toBe("");
  expect(exitCode).toBe(0);
}, 30000);
