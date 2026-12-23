const quantized = "KHR_mesh_quantization";

function check(valid, reason) {
  if (!valid) throw new Error("unsupported city model: " + reason);
}

// read what scene/build.py exports and scene/compact.py shrinks.
//
// the export is one flat, indexed mesh per material. reject layout changes
// instead of silently dropping attributes or splitting local space.
export function readScene(bytes) {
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
      Object.keys(p.attributes).length === (p.attributes._BUILDING === undefined ? 3 : 4), "expected one named triangle mesh per material");
    names.add(node.name);
    const positions = attribute(p.attributes.POSITION, "VEC3");
    const count = positions.length / 3;
    const normals = directions(p.attributes.NORMAL, count);
    const uv = attribute(p.attributes.TEXCOORD_0, "VEC2", count);
    const indices = attribute(p.indices, "SCALAR");
    check(indices.length % 3 === 0, "incomplete triangle");
    for (const index of indices) check(index < count, "index outside vertex array");
    // the walls and roofs of the ordinary buildings say which building they belong to, and
    // what kind of wall they are. see scene/architecture.py and buildingOf in scene/pack/cells.mjs.
    const pairs = p.attributes._BUILDING !== undefined && attribute(p.attributes._BUILDING, "VEC3", count);
    const houses = pairs && Float64Array.from({ length: count }, (_, i) => pairs[i * 3] * 65536 + pairs[i * 3 + 1]);
    return { node, material, positions, normals, uv, indices, ...(houses && { houses }) };
  });
}
