// split the city model into the cells that the game loads around the player.
//
//   bun scene/pack/scenery.mjs target/city.glb [more.glb ...] deck/city
//
// each cell becomes up to two files, named after what they hold, so an unchanged block
// keeps its name and stays in every cache. index.json lists them with their sizes. the
// game sets its memory aside from those numbers before a file arrives.
import { mkdir, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { cityFiles } from "../../deck/cell-file.js";
import { budget, roomFor } from "../../deck/scenery.js";
import { cutGround, gather, joinPieces, shareOut } from "./cells.mjs";
import { encodeCell } from "./encode.mjs";
import { readScene } from "./glb.mjs";
import { addLevels } from "./levels.mjs";
import { faceOutward, roofHeights, walls } from "./sides.mjs";
import { signalHeads } from "./signals.mjs";

export const kinds = ["base", "detail"];

function finish(name, pieces) {
  const near = joinPieces(pieces);
  const { indices, blocks } = addLevels(near, name);
  return { name, blocks, ...gather([{ mesh: near, faces: indices }]) };
}

export async function packScenery(sources, directory) {
  const cells = new Map(), materials = [], planted = {}, tables = {};
  for (const source of sources) {
    const meshes = readScene(Buffer.from(await Bun.file(source).arrayBuffer()));
    const heights = roofHeights(meshes);
    for (const mesh of meshes) {
      const { name, extras = {} } = mesh.node;
      for (const [key, list] of Object.entries(extras)) (key === "buildings" ? tables : planted)[key] = JSON.parse(list);
      // the game draws the lamps of the traffic lights itself.
      if (name === "green" && (planted.signals = signalHeads(mesh.positions)).length) continue;
      if (!materials.includes(name)) materials.push(name);
      // scene/architecture.py turns every wall of an ordinary building outward.
      const turned = name === "wall" ? { ...mesh, outward: mesh.indices.length } : mesh;
      shareOut(cutGround(walls.has(name) ? faceOutward(mesh, heights) : turned), cells);
    }
  }
  await mkdir(directory, { recursive: true });
  const kept = new Set(["index.json", "planted.json"]);
  const list = [];
  for (const { x, z, ...parts } of [...cells.values()].sort((a, b) => a.x - b.x || a.z - b.z)) {
    const row = [x, z];
    for (const kind of kinds) {
      // the order of the materials is the order they are drawn in.
      const ready = materials.filter(name => parts[kind].has(name)).map(name => finish(name, parts[kind].get(name)));
      if (!ready.length) {
        row.push(0);
        continue;
      }
      const { vertices, corners, rows, bytes, hash } = encodeCell(ready, x, z, tables.buildings);
      const file = `${x}_${z}.${kind}.${hash}.bin`;
      kept.add(file);
      await Bun.write(join(directory, file), bytes);
      // a cell with towers shows from further away.
      const top = Math.max(...ready.flatMap(({ blocks }) => blocks.boxes.map(box => box[4])));
      row.push([hash, vertices, corners, bytes.length, top, ...(rows ? [rows] : [])]);
    }
    list.push(row);
  }
  for (const file of await readdir(directory)) if (!kept.has(file)) await unlink(join(directory, file));
  const index = { version: 1, kinds, materials, cells: list }, files = cityFiles(index);
  index.room = Object.fromEntries(Object.keys(budget).map(size => [size, roomFor(files, size)]));
  await Bun.write(join(directory, "planted.json"), JSON.stringify(planted));
  await Bun.write(join(directory, "index.json"), JSON.stringify(index));
  return index;
}

if (import.meta.main) {
  const files = Bun.argv.slice(2), directory = files.pop();
  const started = performance.now();
  const { cells, materials } = await packScenery(files, directory);
  const total = k => kinds.map((_, i) => cells.reduce((sum, row) => sum + (row[i + 2] ? row[i + 2][k] : 0), 0));
  console.log(cells.length, "cells,", materials.length, "materials,", Math.round(performance.now() - started), "ms");
  kinds.forEach((kind, i) => {
    const [vertices, corners, bytes] = [1, 2, 3].map(k => total(k)[i]);
    console.log(kind.padEnd(7), (bytes / 1e6).toFixed(2), "MB in files,", ((vertices * 24 + corners * 4) / 1e6).toFixed(1),
      "MB in memory,", vertices, "vertices,", corners / 3, "triangles");
  });
}
