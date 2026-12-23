// read a packed city back, for the tools and tests that need its shape.
import { join } from "node:path";
import { cityFiles, copyParts, positions, readCell } from "../../deck/cell-file.js";
import { MeshoptDecoder } from "../../deck/meshopt.js";

// the files with a shape. deck/life-file.js and deck/far-city.js read the others.
export const shapeFiles = (index) => cityFiles(index).filter(({ kind }) => kind === "base" || kind === "detail");

export async function openCell(directory, { name, x, z }) {
  await MeshoptDecoder.ready;
  const cell = readCell(Bun.gunzipSync(await Bun.file(join(directory, name)).bytes()).buffer, MeshoptDecoder);
  return { cell, metres: positions(cell, x, z) };
}

export async function readCity(directory) {
  const index = await Bun.file(join(directory, "index.json")).json();
  const cells = await Promise.all(shapeFiles(index).map((file) => openCell(directory, file)));
  // the original triangles of one material, a list for each file. every corner has five
  // numbers: its place and its texture.
  const pieces = (name) => cells.flatMap(({ cell, metres }) => copyParts(cell, metres, new Set([name])))
    .map(({ corners }) => corners);
  return {
    materials: index.materials,
    pieces,
    // the same as one list of points, and the box around them.
    batch(name) {
      const points = pieces(name).flatMap((corners) => Array.from({ length: corners.length / 5 }, (_, i) => corners.subarray(i * 5, i * 5 + 5)));
      const min = [Infinity, Infinity, Infinity], max = min.map((n) => -n);
      for (const point of points) for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], point[k]);
        max[k] = Math.max(max[k], point[k]);
      }
      return { points, min, max, triangles: points.length / 3 };
    },
  };
}
