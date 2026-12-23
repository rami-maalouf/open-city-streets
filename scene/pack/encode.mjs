// write one cell of scenery as a small file that a phone unpacks faster than it can read
// the plain numbers from its storage. deck/stream-worker.js reads it.
//
// a short json header names the parts. four streams follow: places in steps of a
// 512th of a metre from the corner of the cell, directions of ten bits, texture places
// and triangles. meshopt orders the bytes and gzip closes the gaps.
//
// the walls and roofs of the ordinary buildings have no texture. they keep two whole
// numbers there: a place on the wall in steps of a 64th, and which building and wall it is.
// a fifth stream holds a row of four numbers for each building of the cell.
import { createHash } from "node:crypto";
import { MeshoptEncoder } from "meshoptimizer";
import { cellSize } from "../../deck/cells.js";
import { buildingOf, kindOf, placeSteps, textureSteps } from "./cells.mjs";
import { packTables } from "./life.mjs";

await MeshoptEncoder.ready;

export const magic = "CTY1";
const ten = n => Math.round(n / 32767 * 511) & 1023;

export function attributes(array, count) {
  const stride = array.byteLength / count;
  return MeshoptEncoder.encodeVertexBufferLevel(new Uint8Array(array.buffer), count, stride, 3, 1);
}

const cm = n => Math.round(n * 100) / 100;

// lamps are { x, y, z, kind, id }, see scene/pack/lamps.mjs. ways are the tables of scene/pack/ways.mjs.
// buildings are the rows of scene/architecture.py. cover is what scene/pack/cover.mjs knows of the ground.
export function encodeCell(parts, x, z, { lamps = [], ways, buildings, cover } = {}) {
  const vertices = parts.reduce((sum, part) => sum + part.positions.length / 3, 0);
  const corners = parts.reduce((sum, part) => sum + part.indices.length, 0);
  const places = new Int32Array(vertices * 3), directions = new Uint32Array(vertices);
  const textures = new Int32Array(vertices * 2), triangles = new Uint32Array(corners);
  const corner = [x * cellSize, 0, z * cellSize], rows = new Map();
  // the buildings of a cell get numbers of their own.
  const local = house => {
    const row = buildingOf(house);
    if (!rows.has(row)) rows.set(row, rows.size);
    return rows.get(row) | kindOf(house) << 16;
  };
  const step = metres => Math.max(0, Math.min(65535, Math.round(metres * 64)));
  let first = 0, start = 0;
  const table = parts.map(({ name, positions, normals, uv, houses, indices, blocks }) => {
    const count = positions.length / 3;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) places[(first + i) * 3 + k] = Math.round((positions[i * 3 + k] - corner[k]) * placeSteps);
      if (houses) textures.set([step(uv[i * 2]) | step(uv[i * 2 + 1]) << 16, local(houses[i])], (first + i) * 2);
      else for (let k = 0; k < 2; k++) textures[(first + i) * 2 + k] = Math.round(uv[i * 2 + k] * textureSteps);
      directions[first + i] = ten(normals[i * 4]) | ten(normals[i * 4 + 1]) << 10 | ten(normals[i * 4 + 2]) << 20;
    }
    for (let i = 0; i < indices.length; i++) triangles[start + i] = first + indices[i];
    first += count;
    start += indices.length;
    return { name, ...blocks, ...(houses && { houses: [first - count, first] }) };
  });
  const list = Uint32Array.from([...rows.keys()].flatMap(row => buildings.slice(row * 4, row * 4 + 4)));
  const streams = [
    attributes(places, vertices), attributes(directions, vertices), attributes(textures, vertices),
    MeshoptEncoder.encodeGltfBuffer(new Uint8Array(triangles.buffer), corners, 4, "TRIANGLES"),
    ...(rows.size ? [attributes(list, rows.size)] : []),
  ];
  const json = JSON.stringify({
    vertices, corners, rows: rows.size || undefined, streams: streams.map(stream => stream.length), parts: table,
    ...(lamps.length && { lamps: lamps.map(({ x, y, z, kind, id }) => [cm(x - corner[0]), cm(y), cm(z - corner[2]), kind, id]) }),
    ...(ways && { ways: packTables(ways) }), cover: cover?.length,
  });
  const header = Buffer.alloc(8);
  header.write(magic);
  header.writeUInt32LE(Buffer.byteLength(json), 4);
  const plain = Buffer.concat([header, Buffer.from(json), ...streams, ...(cover ? [cover] : [])]);
  return {
    vertices, corners, rows: rows.size, bytes: Bun.gzipSync(plain, { level: 9 }),
    // the name must not change with the version of the compressor.
    hash: createHash("sha256").update(plain).digest("hex").slice(0, 12),
  };
}
