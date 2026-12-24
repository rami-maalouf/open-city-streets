// small models of a city in the layout that scene/build.py exports, for the tests.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cityFiles } from "../../deck/cell-file.js";
import { openCell } from "./read.mjs";
import { packScenery } from "./scenery.mjs";

// parts: { name, positions, normals, uv, indices, extras }. normals hold three numbers each.
// houses holds a row and a number for each corner of an ordinary building.
export function writeModel(parts, edit = () => {}) {
  const views = [], accessors = [], blobs = [];
  let byteOffset = 0;
  function add(array, accessor, stride) {
    views.push({ buffer: 0, byteOffset, byteLength: array.byteLength, ...(stride && { byteStride: stride }) });
    blobs.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength), Buffer.alloc(-array.byteLength & 3));
    byteOffset += array.byteLength + (-array.byteLength & 3);
    return accessors.push({ bufferView: views.length - 1, ...accessor }) - 1;
  }
  const meshes = parts.map(({ name, positions, normals, uv, indices, houses }, material) => {
    const count = positions.length / 3;
    const padded = Int16Array.from({ length: count * 4 }, (_, i) => i % 4 === 3 ? 0 : Math.round(normals[Math.floor(i / 4) * 3 + i % 4] * 32767));
    return { name, primitives: [{ material, attributes: {
      POSITION: add(Float32Array.from(positions), { type: "VEC3", componentType: 5126, count }),
      NORMAL: add(padded, { type: "VEC3", componentType: 5122, normalized: true, count }, 8),
      TEXCOORD_0: add(Float32Array.from(uv), { type: "VEC2", componentType: 5126, count }),
      ...(houses && { _BUILDING: add(Float32Array.from(houses.flatMap(pair => [...pair, 0])), { type: "VEC3", componentType: 5126, count }) }),
    }, indices: add(Uint32Array.from(indices), { type: "SCALAR", componentType: 5125, count: indices.length }) }] };
  });
  const data = {
    asset: { version: "2.0" }, extensionsUsed: ["KHR_mesh_quantization"], scene: 0,
    scenes: [{ nodes: parts.map((_, i) => i) }], materials: parts.map(({ name }) => ({ name })), meshes, accessors, bufferViews: views,
    nodes: parts.map(({ name, extras }, mesh) => ({ name, mesh, ...(extras && { extras }) })), buffers: [{ byteLength: byteOffset }],
  };
  edit(data);
  const json = Buffer.from(JSON.stringify(data)), text = Buffer.concat([json, Buffer.alloc(-json.length & 3, " ")]);
  const header = new Uint32Array([0x46546c67, 2, 28 + text.length + byteOffset, text.length, 0x4e4f534a]);
  const middle = new Uint32Array([byteOffset, 0x004e4942]);
  return Buffer.concat([Buffer.from(header.buffer), text, Buffer.from(middle.buffer), ...blobs]);
}

// one material of a model, built from flat faces. every corner has its place, normal and texture.
export function shape(name, extras) {
  const part = { name, positions: [], normals: [], uv: [], indices: [], ...(extras && { extras }) };
  part.face = (corners, normal, textures = corners.map(([x, , z]) => [x / 4, z / 4])) => {
    const first = part.positions.length / 3;
    corners.forEach((corner, i) => {
      part.positions.push(...corner);
      part.normals.push(...normal);
      part.uv.push(...textures[i]);
    });
    for (let i = 2; i < corners.length; i++) part.indices.push(first, first + i - 1, first + i);
    return part;
  };
  return part;
}

// the four walls and the flat roof of a tower.
export function tower(walls, roof, x, z, width, height) {
  const ring = [[x, z], [x, z + width], [x + width, z + width], [x + width, z]];
  ring.forEach(([a, b], k) => {
    const [c, d] = ring[(k + 1) % 4], normal = [[-1, 0, 0], [0, 0, 1], [1, 0, 0], [0, 0, -1]][k];
    walls.face([[a, 0, b], [c, 0, d], [c, height, d], [a, height, b]], normal, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  });
  roof.face(ring.map(([a, b]) => [a, height, b]), [0, 1, 0]);
}

// pack the parts of a model and read every file of the city back, as the game does.
export async function packModel(parts) {
  const folder = await mkdtemp(join(tmpdir(), "city-")), directory = join(folder, "city");
  try {
    await Bun.write(join(folder, "model.glb"), writeModel(parts));
    const index = await packScenery([join(folder, "model.glb")], directory);
    return await Promise.all(cityFiles(index).map(async (file) => ({ ...file, ...(await openCell(directory, file)) })));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
