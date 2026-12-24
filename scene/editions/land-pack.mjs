// read the land back from its packs, for the tests.
import { join } from "node:path";
import sharp from "sharp";
import { heights, pack, samples } from "./world/land-grid.js";

export const row = 24;
// the rows of numbers at the front of a pack: four lengths, a height and a unit.
export const open = (buffer, start, count) =>
  Array.from({ length: count * count }, (_, k) => {
    const view = new DataView(buffer, start + row * k, row);
    return { parts: [0, 1, 2, 3].map((n) => view.getUint32(4 * n, true)), base: view.getFloat32(16, true), unit: view.getFloat32(20, true) };
  });

// the heights of one tile, with the samples that it shares with its neighbours.
export async function reliefOf(folder, level, i, j) {
  const buffer = await Bun.file(join(folder, `${level}-${i >> 2}-${j >> 2}.bin`)).arrayBuffer(),
    tiles = open(buffer, 0, pack),
    k = (i % pack) * pack + (j % pack);
  const at = tiles.slice(0, k).reduce((sum, { parts }) => sum + parts.reduce((a, b) => a + b), row * tiles.length);
  const { data, info } = await sharp(Buffer.from(buffer, at, tiles[k].parts[0])).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== samples || info.height !== samples) throw Error("the relief has the wrong size");
  return heights(data, tiles[k].base, tiles[k].unit);
}
