// cut the picture of trees and railway gravel into the cells of the city. scene/massing.py draws it,
// and deck/ground-cover.js puts the cells around the player together again.
//
// every point of a cell is one byte: the share of trees in steps of a fifteenth, and the highest
// bit for gravel.
import sharp from "sharp";
import { cellOf, coverSide } from "../../deck/cells.js";

// metres that the survey goes past the edge of the map.
const margin = 180;

export async function readCover(path, bounds) {
  const { data, info: { width, height, channels } } = await sharp(path).raw().toBuffer({ resolveWithObject: true });
  const [left, top] = [bounds[0], bounds[1]].map((edge) => cellOf(edge - margin) * coverSide);
  const [right, bottom] = [bounds[2], bounds[3]].map((edge) => (cellOf(edge + margin - 1e-3) + 1) * coverSide);
  if (right - left !== width || bottom - top !== height) throw Error("run scene/massing.py again, the map has another size");
  // beyond the picture its edge goes on.
  const within = (n, size) => Math.max(0, Math.min(size - 1, n));
  return (x, z) => Uint8Array.from({ length: coverSide ** 2 }, (_, i) => {
    const column = within(x * coverSide - left + i % coverSide, width), row = within(z * coverSide - top + Math.floor(i / coverSide), height);
    const at = (row * width + column) * channels;
    return Math.round(data[at + 1] / 17) | (data[at] > 127 ? 128 : 0);
  });
}
