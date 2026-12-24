// what toronto may cost a player: at the start, at any place and on any street. these limits do
// not grow with the map. a change that needs more has to save it somewhere else.
import { expect, test } from "bun:test";
import district from "../../deck/district.json";
import { cityFiles } from "../../deck/cell-file.js";
import { place } from "../../deck/location.js";
import { reach } from "../../deck/scenery.js";

const list = Bun.file(new URL("../../deck/city/index.json", import.meta.url));
const index = await list.json(), files = cityFiles(index);
const near = (x, z, size) => {
  const rate = reach({ x, z }, size);
  return files.filter((file) => rate(file, false) <= 0);
};
const megabytes = (files) => files.reduce((sum, { bytes }) => sum + bytes, 0) / 1e6;

test("the first street comes with a few megabytes", () => {
  const [x, z] = place.start;
  for (const size of ["phone", "desktop"]) expect(megabytes(near(x, z, size))).toBeLessThan(6.5);
  // the only thing that grows with the map: one row of the index for each cell.
  expect(list.size / index.cells.length).toBeLessThan(170);
});

test("every street arrives in time for the fastest car", () => {
  let place = 0, kilometre = 0;
  for (const { points } of district.roads) for (let i = 1; i < points.length; i++) {
    const [[x, z], [u, v]] = [points[i - 1], points[i]], length = Math.hypot(u - x, v - z);
    if (length < 60) continue;
    const seen = new Set(near(x, z, "desktop")), fresh = [];
    place = Math.max(place, megabytes([...seen]));
    for (let along = 128; along <= 1024; along += 128) {
      const share = along / length;
      for (const file of near(x + (u - x) * share, z + (v - z) * share, "desktop")) if (!seen.has(file)) seen.add(file) && fresh.push(file);
    }
    kilometre = Math.max(kilometre, megabytes(fresh));
  }
  // a jump to any place, and a kilometre at 300 km/h. that takes 12 seconds, so a line of 3 Mbit/s keeps up.
  expect(place).toBeLessThan(11);
  expect(kilometre).toBeLessThan(4.5);
}, 30000);

test("a new district does not bring new materials", () => {
  // each material is one more draw in every picture, and most of them one more shader at the start.
  expect(index.materials.length).toBeLessThanOrEqual(116);
});
