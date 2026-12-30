// the years of the parts of a street, from the packed city, as the game asks for them.
import { expect, test } from "bun:test";
import { readCell, positions } from "../deck/cell-file.js";
import { MeshoptDecoder } from "../deck/meshopt.js";
import { yearsOf } from "../deck/past-worker.js";

// the years of everything of these materials in a box: north, east, south, west, and the lowest height.
async function yearsAt(i, j, kind, names, [north, east, south, west, low = 0.3]) {
  await MeshoptDecoder.ready;
  const folder = new URL("../deck/city/", import.meta.url).pathname, [file] = [...new Bun.Glob(`${i}_${j}.${kind}.*`).scanSync(folder)];
  const cell = readCell(Bun.gunzipSync(await Bun.file(folder + file).bytes()).buffer, MeshoptDecoder), metres = positions(cell, i, j);
  const { corners } = await yearsOf(cell, metres), years = new Set();
  let start = 0;
  for (const part of cell.parts) {
    const end = start + part.counts.flat().reduce((sum, n) => sum + Math.max(0, n), 0);
    if (names.test(part.name)) for (let k = start; k < end; k++) {
      const v = cell.corners[k], [x, y, z] = metres.subarray(v * 3, v * 3 + 3);
      if (x > north && x < south && z > east && z < west && y > low) years.add(corners[v * 2]);
    }
    start = end;
  }
  return [...years];
}

test("the frames and the handles of the eaton centre leave with its doors", async () => {
  const doors = [-1698.5, -858, -1687, -854];
  expect(await yearsAt(-4, -2, "base", /^(door|eatonentry)$/, doors)).toEqual([1977]);
  expect(await yearsAt(-4, -2, "detail", /^(rim|steel|ivory)$/, doors)).toEqual([1977]);
});
