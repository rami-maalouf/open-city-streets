import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const cellSize = 512;
const quantized = "KHR_mesh_quantization";

// scene/build.py extrudes whole buildings, then adds storefronts, balcony trim,
// street furniture and road markings. stream only known detail batches. new
// landmarks, all facade shells and runtime geometry queries stay in the core.
const details = new Set([
  "dark", "datepalm", "entryglass", "frond", "gutter", "hedge", "ivory", "red",
  "rim", "seam", "shopfront", "steel", "stone", "white", "wood", "yellow",
]);

function check(valid, reason) {
  if (!valid) throw new Error("unsupported bremner.glb: " + reason);
}

// the blender export is one flat, indexed mesh per material. reject layout
// changes instead of silently dropping attributes or partitioning local space.
function readScene(bytes) {
  check(bytes.length >= 28 && bytes.toString("ascii", 0, 4) === "glTF" &&
    bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length, "invalid glb header");
  const jsonEnd = 20 + bytes.readUInt32LE(12);
  const start = jsonEnd + 8;
  check(start <= bytes.length && bytes.toString("ascii", 16, 20) === "JSON" &&
    bytes.toString("ascii", jsonEnd + 4, start) === "BIN\0" &&
    start + bytes.readUInt32LE(jsonEnd) === bytes.length, "invalid glb chunks");
  const gltf = JSON.parse(bytes.toString("utf8", 20, jsonEnd));
  const scene = gltf.scenes?.[0];
  check(gltf.scenes?.length === 1 && scene.nodes.length === gltf.nodes.length &&
    gltf.buffers?.length === 1 && !gltf.buffers[0].uri && String(gltf.extensionsUsed) === quantized &&
    !gltf.animations && !gltf.textures, "expected a single static scene");

  function attribute(id, type, count) {
    const a = gltf.accessors[id];
    const view = gltf.bufferViews[a?.bufferView];
    const components = { VEC2: 2, VEC3: 3, SCALAR: 1 }[type];
    const Format = type === "SCALAR" ? { 5123: Uint16Array, 5125: Uint32Array }[a?.componentType]
      : a?.componentType === 5126 && Float32Array;
    check(Format && a.type === type && a.count > 0 && (count === undefined || a.count === count) &&
      !a.normalized && !a.sparse && view?.buffer === 0 && !view.byteStride, "unexpected " + type + " accessor");
    const offset = a.byteOffset ?? 0;
    const base = start + (view.byteOffset ?? 0);
    const length = a.count * components;
    check(base >= start && offset >= 0 && offset + length * Format.BYTES_PER_ELEMENT <= view.byteLength &&
      base + view.byteLength <= bytes.length, "accessor outside binary chunk");
    return new Format(bytes.buffer, bytes.byteOffset + base + offset, length);
  }

  // scene/compact.py pads three signed shorts to four, one row per vertex.
  function directions(id, count) {
    const a = gltf.accessors[id];
    const view = gltf.bufferViews[a?.bufferView];
    check(a?.type === "VEC3" && a.componentType === 5122 && a.normalized && a.count === count && !a.byteOffset &&
      !a.sparse && view?.buffer === 0 && view.byteStride === 8 && view.byteLength === count * 8, "unexpected normals");
    const base = start + (view.byteOffset ?? 0);
    check(base + view.byteLength <= bytes.length, "accessor outside binary chunk");
    return new Int16Array(bytes.buffer, bytes.byteOffset + base, count * 4);
  }

  const names = new Set();
  return scene.nodes.map(id => {
    const node = gltf.nodes[id];
    const mesh = gltf.meshes[node.mesh];
    const p = mesh?.primitives[0];
    const material = gltf.materials[p?.material];
    check(Object.keys(node).every(key => ["mesh", "name", "extras"].includes(key)) &&
      node.name && material?.name === node.name && !names.has(node.name) &&
      mesh.primitives.length === 1 && (p.mode ?? 4) === 4 && !p.targets &&
      Object.keys(p.attributes).length === 3, "expected one named triangle mesh per material");
    names.add(node.name);
    const positions = attribute(p.attributes.POSITION, "VEC3");
    const count = positions.length / 3;
    const normals = directions(p.attributes.NORMAL, count);
    const uv = attribute(p.attributes.TEXCOORD_0, "VEC2", count);
    const indices = attribute(p.indices, "SCALAR");
    check(indices.length % 3 === 0, "incomplete triangle");
    for (const index of indices) check(index < count, "index outside vertex array");
    return { node, material, positions, normals, uv, indices };
  });
}

function partition(mesh, core, tiles) {
  const { node, positions: p, indices } = mesh;
  if (node.extras || !details.has(node.name)) {
    core.push({ mesh });
    return;
  }

  const retained = [];
  const cells = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const minY = Math.min(p[a + 1], p[b + 1], p[c + 1]);
    const maxY = Math.max(p[a + 1], p[b + 1], p[c + 1]);
    const spanX = Math.max(p[a], p[b], p[c]) - Math.min(p[a], p[b], p[c]);
    const spanZ = Math.max(p[a + 2], p[b + 2], p[c + 2]) - Math.min(p[a + 2], p[b + 2], p[c + 2]);
    // keep stone roofs intact, as well as tall or wide geometry that can be
    // visible well before the camera reaches a triangle's centroid.
    if ((node.name === "stone" && minY > 1 && maxY === minY) ||
      maxY - minY >= 16 || Math.max(spanX, spanZ) >= 64) {
      retained.push(i);
      continue;
    }
    const x = Math.floor((p[a] + p[b] + p[c]) / (3 * cellSize));
    const z = Math.floor((p[a + 2] + p[b + 2] + p[c + 2]) / (3 * cellSize));
    const key = x + "_" + z;
    if (!cells.has(key)) cells.set(key, { x, z, faces: [] });
    cells.get(key).faces.push(i);
  }

  // materials and their lighting hooks are initialized once on the core.
  // retain one real triangle for an otherwise local material, without copies.
  if (!retained.length) retained.push(cells.values().next().value.faces.pop());
  core.push({ mesh, faces: retained });
  for (const [key, { x, z, faces }] of cells) {
    if (!faces.length) continue;
    if (!tiles.has(key)) tiles.set(key, { x, z, file: key + ".glb", parts: [] });
    tiles.get(key).parts.push({ mesh, faces });
  }
}

// preserve indices at uv seams and hard edges. the same spatial position may
// intentionally have different normals or texture coordinates on either side.
function subset(mesh, faces) {
  const vertices = new Map();
  const indices = new Uint32Array(faces.length * 3);
  let next = 0;
  for (const face of faces) {
    for (let i = face; i < face + 3; ++i) {
      const source = mesh.indices[i];
      if (!vertices.has(source)) vertices.set(source, vertices.size);
      indices[next++] = vertices.get(source);
    }
  }
  const positions = new Float32Array(vertices.size * 3);
  const normals = new Int16Array(vertices.size * 4);
  const uv = new Float32Array(vertices.size * 2);
  for (const [source, dest] of vertices) {
    for (let k = 0; k < 3; k++) {
      positions[dest * 3 + k] = mesh.positions[source * 3 + k];
      normals[dest * 4 + k] = mesh.normals[source * 4 + k];
    }
    uv[dest * 2] = mesh.uv[source * 2];
    uv[dest * 2 + 1] = mesh.uv[source * 2 + 1];
  }
  return { positions, normals, uv, indices: vertices.size <= 65535 ? new Uint16Array(indices) : indices };
}

function bounds(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }
  check(min.concat(max).every(Number.isFinite), "non-finite position");
  return { min, max };
}

function encode(parts) {
  const nodes = [], meshes = [], materials = [], accessors = [], bufferViews = [], buffers = [];
  let size = 0;
  function append(array, type, count, range) {
    const componentType = array instanceof Float32Array ? 5126 : array instanceof Uint16Array ? 5123
      : array instanceof Int16Array ? 5122 : 5125;
    const target = type === "SCALAR" ? 34963 : 34962;
    const bufferView = bufferViews.length;
    const stride = componentType === 5122 && { byteStride: 8 };
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: array.byteLength, ...stride, target });
    buffers.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    size += array.byteLength;
    if (size % 4) {
      const pad = 4 - size % 4;
      buffers.push(Buffer.alloc(pad));
      size += pad;
    }
    return accessors.push({ bufferView, type, componentType, count, ...range }) - 1;
  }
  for (const { mesh, faces } of parts) {
    const { positions, normals, uv, indices } = faces ? subset(mesh, faces) : mesh;
    const count = positions.length / 3;
    const attributes = {
      POSITION: append(positions, "VEC3", count, bounds(positions)),
      NORMAL: append(normals, "VEC3", count, { normalized: true }),
      TEXCOORD_0: append(uv, "VEC2", count),
    };
    const primitive = { attributes, indices: append(indices, "SCALAR", indices.length), material: materials.length };
    materials.push(mesh.material);
    nodes.push({ ...mesh.node, mesh: meshes.length });
    meshes.push({ name: mesh.node.name, primitives: [primitive] });
  }
  const json = Buffer.from(JSON.stringify({
    asset: { version: "2.0" }, extensionsUsed: [quantized], extensionsRequired: [quantized],
    scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength: size }],
  }));
  const padded = Math.ceil(json.length / 4) * 4;
  const header = Buffer.alloc(28 + padded, 32);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + size, 8);
  header.writeUInt32LE(padded, 12);
  header.write("JSON", 16);
  json.copy(header, 20);
  header.writeUInt32LE(size, 20 + padded);
  header.write("BIN\0", 24 + padded);
  return Buffer.concat([header, ...buffers]);
}

// only stage into a fresh directory. the source glb remains available to the
// caller until the entire pack succeeds and its manifest has been written.
export async function packScenery(deckDir) {
  const source = await Bun.file(join(deckDir, "bremner.glb")).arrayBuffer();
  const meshes = readScene(Buffer.from(source));
  const core = [], tiles = new Map();
  for (const mesh of meshes) partition(mesh, core, tiles);
  const directory = join(deckDir, "scenery");
  await mkdir(directory);
  const manifest = { version: 1, cellSize, core: "core.glb", tiles: [] };
  await writeFile(join(directory, manifest.core), encode(core));
  for (const { x, z, file, parts } of [...tiles.values()].sort((a, b) => a.x - b.x || a.z - b.z)) {
    const data = encode(parts);
    await writeFile(join(directory, file), data);
    manifest.tiles.push({ x, z, file, bytes: data.length });
  }
  await writeFile(join(directory, "index.json"), JSON.stringify(manifest));
  return manifest;
}
