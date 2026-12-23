// pack clean recordings made by check-race.mjs into the local starter ghosts.
import assert from "node:assert/strict";
import { join } from "node:path";
import { distance } from "../deck/route.js";
import { packedCourses } from "./packed.mjs";
import { clock } from "../deck/sprint.js";
const { courses } = await packedCourses();
const records = {};
const directory = process.env.RECORDS;
assert.ok(directory, "set RECORDS to the folder containing clean check-race runs");
for (const { id, route } of courses) {
  const { frames, ticks, splits } = await Bun.file(join(directory, id + ".json")).json();
  assert.equal(frames[0][0], 0);
  assert.equal(frames.at(-1)[0], ticks);
  const timing = [];
  let previous = -1;
  for (const [time, x, z, h] of frames) {
    assert.ok([time, x, z, h].every(Number.isFinite) && time >= previous);
    previous = time;
    const m = route.gates[timing.length];
    if (m !== undefined && distance(route.at(m), [x, z]) <= 11) timing.push(time);
  }
  assert.equal(timing.length, route.gates.length, id + " no longer reaches every checkpoint");
  assert.equal(timing.at(-1), ticks);
  records[id] = { ticks, splits: splits ?? timing, frames };
  console.log(id, clock(ticks), timing.length, "gates");
}
await Bun.write(new URL("../deck/pace.json", import.meta.url), JSON.stringify(records));
