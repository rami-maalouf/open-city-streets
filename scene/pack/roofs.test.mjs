import { expect, test } from "bun:test";
import { cellOf, cellSize } from "../../deck/cells.js";
import { pieceFile } from "../../deck/cell-file.js";
import { packRoofs, readRoofs, roofAt, roofField, square } from "./roofs.mjs";

const folder = new URL("../../deck/city/", import.meta.url);

test("a mast fills one square, a slab every square below it, and a tree has a crown", () => {
  const field = roofField(), x = 40, z = -900;
  // a slab of 20 m by 12 m that is 30 m high, and a mast like a needle on top of it.
  const slab = [[x, 30, z], [x + 20, 30, z], [x + 20, 30, z + 12], [x, 30, z + 12]];
  field.add({ positions: slab.flat(), indices: [0, 1, 2, 0, 2, 3] });
  field.add({ positions: [x + 9, 30, z + 5, x + 9.1, 30, z + 5, x + 9, 81.2, z + 5], indices: [0, 1, 2] });
  field.plant([[x + 60, z]]);
  const [cell, ...others] = field.cells();
  expect(others).toEqual([]);
  expect([cell.x, cell.z]).toEqual([0, -2]);
  const at = (x, z) => roofAt(cell.heights, x, z);
  expect([at(x + 1, z + 1), at(x + 18, z + 10), at(x + 9, z + 5), at(x + 60, z), at(x + 40, z)]).toEqual([30, 30, 82, 9, 0]);
  // the bytes give the same heights back.
  expect(readRoofs(packRoofs(cell.heights))).toEqual(cell.heights);
});

test("a plane over toronto meets the towers of the city at their real height", async () => {
  const { pieces } = await Bun.file(new URL("index.json", folder)).json(), cells = new Map();
  const files = new Map(pieces.roofs.map(([x, z, hash]) => [x + "_" + z, pieceFile("roofs", x, z, hash)]));
  async function open(key) {
    const text = Bun.gunzipSync(await Bun.file(new URL(files.get(key), folder)).bytes());
    return readRoofs(Buffer.from(new TextDecoder().decode(text), "base64"));
  }
  const highest = async (x, z) => {
    // the square of the place, and its neighbours: a needle may stand on the line between two.
    const heights = [];
    for (const u of [-square, 0, square]) for (const v of [-square, 0, square]) {
      const key = cellOf(x + u) + "_" + cellOf(z + v);
      if (!files.has(key)) continue;
      if (!cells.has(key)) cells.set(key, await open(key));
      heights.push(roofAt(cells.get(key), x + u, z + v));
    }
    return Math.max(0, ...heights);
  };
  const towers = {
    "cn tower": [-209, -357, 553], "rogers centre": [-92, -192, 83], "royal york": [-569, -790, 114],
    "commerce court north": [-886, -1003, 145], "st james": [-1066.32, -1418.66, 93], "union station": [-496, -880, 23],
    "first canadian place": [-892, -781, 355], "scotia plaza": [-975, -963, 275], "td canada trust": [-646, -1027, 263],
  };
  for (const [name, [x, z, height]] of Object.entries(towers)) {
    expect(Math.abs(await highest(x, z) - height) / height, name).toBeLessThan(0.05);
  }
  // the lake is open.
  expect(await highest(1500, 0)).toBe(0);
});
