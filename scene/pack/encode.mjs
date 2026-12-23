// write one cell of scenery as a small file that a phone unpacks faster than it can read
// the plain numbers from its storage. deck/stream-worker.js reads it.
//
// a short json header names the parts. four streams follow: places in steps of a
// 512th of a metre from the corner of the cell, directions of ten bits, texture places
// and triangles. meshopt orders the bytes and gzip closes the gaps.
import { createHash } from "node:crypto";
import { MeshoptEncoder } from "meshoptimizer";
import { cellSize } from "../../deck/cells.js";
import { placeSteps, textureSteps } from "./cells.mjs";
import { packTables } from "./life.mjs";

await MeshoptEncoder.ready;

export const magic = "CTY1";
const ten = n => Math.round(n / 32767 * 511) & 1023;

function attributes(array, count) {
  const stride = array.byteLength / count;
  return MeshoptEncoder.encodeVertexBufferLevel(new Uint8Array(array.buffer), count, stride, 3, 1);
}

const cm = n => Math.round(n * 100) / 100;

// lamps are { x, y, z, kind, id }, see scene/pack/lamps.mjs. ways are the tables of scene/pack/ways.mjs
// and roofs the bytes of scene/pack/roofs.mjs.
export function encodeCell(parts, x, z, { lamps = [], ways, roofs } = {}) {
  const vertices = parts.reduce((sum, part) => sum + part.positions.length / 3, 0);
  const corners = parts.reduce((sum, part) => sum + part.indices.length, 0);
  const places = new Int32Array(vertices * 3), directions = new Uint32Array(vertices);
  const textures = new Int32Array(vertices * 2), triangles = new Uint32Array(corners);
  const corner = [x * cellSize, 0, z * cellSize];
  let first = 0, start = 0;
  const table = parts.map(({ name, positions, normals, uv, indices, blocks }) => {
    const count = positions.length / 3;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) places[(first + i) * 3 + k] = Math.round((positions[i * 3 + k] - corner[k]) * placeSteps);
      for (let k = 0; k < 2; k++) textures[(first + i) * 2 + k] = Math.round(uv[i * 2 + k] * textureSteps);
      directions[first + i] = ten(normals[i * 4]) | ten(normals[i * 4 + 1]) << 10 | ten(normals[i * 4 + 2]) << 20;
    }
    for (let i = 0; i < indices.length; i++) triangles[start + i] = first + indices[i];
    first += count;
    start += indices.length;
    return { name, ...blocks };
  });
  const streams = [
    attributes(places, vertices), attributes(directions, vertices), attributes(textures, vertices),
    MeshoptEncoder.encodeGltfBuffer(new Uint8Array(triangles.buffer), corners, 4, "TRIANGLES"),
  ];
  const json = JSON.stringify({
    vertices, corners, streams: streams.map(stream => stream.length), parts: table,
    ...(lamps.length && { lamps: lamps.map(({ x, y, z, kind, id }) => [cm(x - corner[0]), cm(y), cm(z - corner[2]), kind, id]) }),
    ...(ways && { ways: packTables(ways) }),
    ...(roofs && { roofs: Buffer.from(roofs).toString("base64") }),
  });
  const header = Buffer.alloc(8);
  header.write(magic);
  header.writeUInt32LE(Buffer.byteLength(json), 4);
  const plain = Buffer.concat([header, Buffer.from(json), ...streams]);
  return {
    vertices, corners, bytes: Bun.gzipSync(plain, { level: 9 }),
    // the name must not change with the version of the compressor.
    hash: createHash("sha256").update(plain).digest("hex").slice(0, 12),
  };
}
