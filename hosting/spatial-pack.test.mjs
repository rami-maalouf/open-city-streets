import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GLTFLoader, MeshoptDecoder } from "../deck/three.js";
import { addLevels } from "./scenery-levels.mjs";
import { faceOutward, roofHeights } from "./scenery-sides.mjs";
import { packScenery } from "./spatial-pack.mjs";
import { stageScenery } from "./stage-scenery.mjs";

let deck;
const staged = name => Bun.file(join(deck, "scenery", name));
const load = async file => (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await file.arrayBuffer(), "")).scene;
const permanent = ["grass", "path", "lake", "asphalt", "green", "cnTower", "facade", "newLandmark"];

beforeEach(async () => {
  deck = await mkdtemp(join(tmpdir(), "scenery-"));
});
afterEach(() => rm(deck, { recursive: true, force: true }));

// one small glb in blender's layout. the first faces cross grid boundaries,
// vertices 4 and 7 share a position across a uv seam, and the last three
// faces represent a wide slab, a tall wall and a roof.
function fixture(edit = () => {}) {
  const positions = new Float32Array([
    -513, 0, -2, -511, 0, -2, -512, 0, 1, -514, 0, -2,
    511, 0, -1, 513, 0, -1, 512, 0, 2, 511, 0, -1, 514, 0, -1,
    -1, 0, -513, 1, 0, -513, 0, 0, -510,
    0, 0, 0, 64, 0, 0, 0, 0, 5, 0, 16, 0,
    4, 30, 4, 5, 30, 4, 4, 30, 5,
  ]);
  const count = positions.length / 3;
  const normals = Int16Array.from({ length: count * 4 }, (_, i) => i % 4 === (i < 28 ? 1 : 2) ? 32767 : 0);
  const uv = Float32Array.from({ length: count * 2 }, (_, i) => i / 8);
  const indices = new Uint32Array([
    0, 1, 2, 0, 2, 3, 4, 5, 6, 7, 6, 8, 9, 10, 11, 12, 13, 14, 12, 14, 15, 16, 17, 18,
  ]);
  const names = [...permanent, "stone", "white", "steel"];
  const nodes = names.map((name, mesh) => ({ name, mesh }));
  nodes[0].extras = { trees: "[1,2,3]", parking: "[4,5,6]" };
  const arrays = [positions, normals, uv, indices];
  const binary = Buffer.concat(arrays.map(a => Buffer.from(a.buffer)));
  let byteOffset = 0;
  const bufferViews = arrays.map(({ byteLength }) => {
    const view = { buffer: 0, byteOffset, byteLength, ...(byteOffset === positions.byteLength && { byteStride: 8 }) };
    byteOffset += byteLength;
    return view;
  });
  const data = {
    asset: { version: "2.0" }, extensionsUsed: ["KHR_mesh_quantization"], scene: 0, scenes: [{ nodes: nodes.map(n => n.mesh) }], nodes,
    materials: names.map(name => ({ name })),
    meshes: names.map((name, material) => ({
      name, primitives: [{
        attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
        indices: name === "steel" ? 4 : 3, material,
      }],
    })),
    accessors: [
      { bufferView: 0, type: "VEC3", componentType: 5126, count, min: [-514, 0, -513], max: [514, 30, 5] },
      { bufferView: 1, type: "VEC3", componentType: 5122, normalized: true, count },
      { bufferView: 2, type: "VEC2", componentType: 5126, count },
      { bufferView: 3, type: "SCALAR", componentType: 5125, count: indices.length },
      { bufferView: 3, type: "SCALAR", componentType: 5125, count: 6 },
    ],
    bufferViews, buffers: [{ byteLength: binary.length }],
  };
  edit(data);
  const json = JSON.stringify(data);
  const padded = json.padEnd(Math.ceil(json.length / 4) * 4);
  const header = new Uint32Array([0x46546c67, 2, 28 + padded.length + binary.length, padded.length, 0x4e4f534a]);
  const bin = new Uint32Array([binary.length, 0x004e4942]);
  return Buffer.concat([Buffer.from(header.buffer), Buffer.from(padded), Buffer.from(bin.buffer), binary]);
}

// compare complete oriented triangles. the packer numbers the vertices again, and
// may start a triangle from another corner.
function triangles(scene) {
  const records = [];
  for (const { material, geometry } of scene.children) {
    const { index, attributes: { position, normal, uv } } = geometry;
    for (let i = 0; i < index.count; i += 3) {
      const corners = [...index.array.subarray(i, i + 3)].map(id => JSON.stringify(
        [position, normal, uv].flatMap(a => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(id, k)))));
      const first = corners.indexOf(corners.toSorted()[0]);
      records.push([material.name, ...corners.slice(first), ...corners.slice(0, first)].join());
    }
  }
  return records.sort();
}

test("a staged build provides independent compressed files without the monolith", async () => {
  const file = Bun.file(join(deck, "bremner.glb"));
  await Bun.write(file, fixture());
  const before = triangles(await load(file));
  await stageScenery(deck);
  const index = await staged("index.json").json();
  expect(await file.exists()).toBe(false);
  const after = [];
  for (const item of [{ file: index.core }, ...index.tiles]) {
    expect(item.file).toMatch(/\.[a-f0-9]{20}\.glb\.gz$/);
    const bytes = Bun.gunzipSync(await staged(item.file).bytes());
    after.push(...triangles(await load(new Blob([bytes]))));
  }
  expect(after.sort()).toEqual(before);
});

test("the game loader sees the same triangles, material names and lookup geometry after streaming", async () => {
  const file = Bun.file(join(deck, "bremner.glb"));
  const source = fixture();
  await Bun.write(file, source);
  const before = await load(file);
  const index = await packScenery(deck);
  expect(Buffer.from(await file.bytes())).toEqual(source);
  expect(await staged("index.json").json()).toEqual(index);
  expect(index).toMatchObject({ version: 1, cellSize: 512, core: "core.glb" });
  expect(index.tiles.map(t => t.file)).toEqual(["-2_-1.glb", "-1_-1.glb", "0_-1.glb", "0_0.glb", "1_0.glb"]);
  const core = await load(staged(index.core));
  expect(core.children.map(o => o.material.name)).toEqual(before.children.map(o => o.material.name));
  expect(core.getObjectByName("grass").userData).toEqual(before.getObjectByName("grass").userData);
  for (const name of permanent) {
    const expected = before.getObjectByName(name).geometry;
    const actual = core.getObjectByName(name).geometry;
    expect(actual.index.count).toBe(expected.index.count);
    expect(actual.attributes.position.count).toBe(expected.attributes.position.count);
  }
  expect(core.getObjectByName("stone").geometry.index.count).toBe(9);
  expect(core.getObjectByName("white").geometry.index.count).toBe(6);
  expect(core.getObjectByName("steel").geometry.index.count).toBe(3);
  const all = triangles(core);
  for (const { x, z, file, bytes } of index.tiles) {
    expect(file).toBe(x + "_" + z + ".glb");
    const tile = await load(staged(file));
    // the streaming budget counts what a tile takes up once it is unpacked.
    const buffers = tile.children.flatMap(({ geometry: g }) => [g.index, ...Object.values(g.attributes)]
      .map(a => Math.ceil((a.data?.array ?? a.array).byteLength / 4) * 4));
    expect(buffers.reduce((sum, n) => sum + n, 0)).toBe(bytes);
    for (const { geometry, material } of tile.children) {
      expect(permanent).not.toContain(material.name);
      expect(geometry.index.array).toBeInstanceOf(Uint16Array);
      const { position } = geometry.attributes;
      const box = geometry.boundingBox.clone();
      geometry.computeBoundingBox();
      expect(geometry.boundingBox.equals(box)).toBe(true);
      for (let i = 0; i < geometry.index.count; i += 3) {
        const ids = [...geometry.index.array.subarray(i, i + 3)];
        const cell = axis => Math.floor(ids.reduce((sum, id) => sum + position.array[3 * id + axis], 0) / 1536);
        expect([cell(0), cell(2)]).toEqual([x, z]);
      }
    }
    all.push(...triangles(tile));
  }
  expect(all.sort()).toEqual(triangles(before));
});

// a street of small towers. each has four walls of its own and a flat top.
function street(material) {
  const positions = [], normals = [], uv = [], indices = [];
  function quad(corners, [x, y, z]) {
    const first = positions.length / 3;
    for (const [i, corner] of corners.entries()) {
      positions.push(...corner);
      normals.push(x * 32767, y * 32767, z * 32767, 0);
      uv.push(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  for (let i = 0; i < 400; i++) {
    const x = (i % 20) * 30, z = Math.floor(i / 20) * 30, w = 0.4 + i % 3 * 6, h = 1 + i % 7 * 9;
    const ring = [[x, z], [x, z + w], [x + w, z + w], [x + w, z]];
    ring.forEach(([a, b], k) => {
      const [c, d] = ring[(k + 1) % 4], n = [[-1, 0, 0], [0, 0, 1], [1, 0, 0], [0, 0, -1]][k];
      quad([[a, 0, b], [c, 0, d], [c, h, d], [a, h, b]], n);
    });
    quad(ring.map(([a, b]) => [a, h, b]), [0, 1, 0]);
  }
  return addLevels({
    positions: Float32Array.from(positions), normals: Int16Array.from(normals),
    uv: Float32Array.from(uv), indices: Uint16Array.from(indices),
  }, material);
}

test("distant copies of a block only leave things out within their stated error", () => {
  const { positions: p, normals, indices, blocks: { boxes, counts, errors } } = street("rowhouse");
  const sum = list => list.reduce((total, n) => total + Math.max(0, n), 0);
  expect(boxes.length).toBeGreaterThan(1);
  expect(counts.every(level => level.length === boxes.length)).toBe(true);
  expect(sum(counts[0])).toBe(400 * 30);
  expect(sum(counts.flat())).toBe(indices.length);
  expect(errors).toEqual([0, 0.6, 1.5, 4]);
  // every copy of a block is smaller than the last one, or is not stored.
  boxes.forEach((_, i) => counts.reduce((last, level) => {
    if (level[i] < 0) return last;
    expect(level[i]).toBeLessThan(last * 0.85);
    return level[i];
  }, Infinity));
  expect(sum(counts[3])).toBeLessThan(sum(counts[0]) / 2);
  let start = 0;
  for (const [level, error] of errors.entries()) for (const [i, count] of counts[level].entries()) {
    const box = boxes[i];
    for (let k = start; k < start + Math.max(0, count); k++) {
      const v = indices[k] * 3;
      for (let axis = 0; axis < 3; axis++) {
        expect(p[v + axis]).toBeGreaterThanOrEqual(box[axis]);
        expect(p[v + axis]).toBeLessThanOrEqual(box[axis + 3]);
      }
    }
    // corners may be cut, but almost no surface may turn away from its own light.
    let area = 0, turned = 0;
    for (let k = start; k < start + Math.max(0, count); k += 3) {
      const [a, b, c] = indices.slice(k, k + 3);
      const u = [0, 1, 2].map(n => p[b * 3 + n] - p[a * 3 + n]), w = [0, 1, 2].map(n => p[c * 3 + n] - p[a * 3 + n]);
      const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      area += Math.hypot(...face);
      if (face.reduce((total, n, axis) => total + n * normals[a * 4 + axis], 0) < 0) turned += Math.hypot(...face);
    }
    expect(turned).toBeLessThanOrEqual(area * (error && 0.03));
    start += Math.max(0, count);
  }
  // a tower wider and taller than the error keeps its full height.
  const starts = counts.map((level, k) => level.map((_, i) => sum(counts.slice(0, k).flat()) + sum(level.slice(0, i))));
  for (const [coarsest, error] of errors.entries()) {
    const tops = new Float32Array(400);
    boxes.forEach((_, i) => {
      let level = coarsest;
      while (counts[level][i] < 0) level--;
      for (const v of indices.subarray(starts[level][i], starts[level][i] + counts[level][i])) {
        const tower = Math.floor(v / 20);
        tops[tower] = Math.max(tops[tower], p[v * 3 + 1]);
      }
    });
    tops.forEach((top, i) => {
      if (i % 3 && i % 7) expect([error, i, top]).toEqual([error, i, 1 + i % 7 * 9]);
    });
  }
});

test("a wall that faces its own roof is turned to the street, and a doubtful one is left alone", () => {
  // the corners of a wall along x, and the direction its winding gives it.
  const wall = (z, top, flip) => {
    const ring = [[0, 0, z], [20, 0, z], [20, top, z], [0, top, z]], order = flip ? [3, 2, 1, 0] : [0, 1, 2, 3];
    return { corners: order.map(i => ring[i]), normal: [0, 0, flip ? -1 : 1] };
  };
  const roof = (from, to, y) => ({ corners: [[0, y, to], [20, y, to], [20, y, from], [0, y, from]], normal: [0, 1, 0] });
  const mesh = (name, quads) => ({
    node: { name },
    positions: Float32Array.from(quads.flatMap(q => q.corners.flat())),
    normals: Int16Array.from(quads.flatMap(q => q.corners.flatMap(() => [...q.normal.map(n => n * 32767), 0]))),
    uv: Float32Array.from(quads.flatMap(() => [0, 0, 1, 0, 1, 1, 0, 1])),
    indices: Uint16Array.from(quads.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map(v => v + i * 4))),
  });
  // a roof from z 0 to 10 lies a parapet below its walls. a slab juts out beside one.
  const roofs = mesh("rooftop", [roof(0, 10, 19.1)]), slab = mesh("dark", [roof(10, 12, 19.7)]);
  const right = wall(10, 20), wrong = wall(0, 20), alone = wall(40, 20), low = wall(10, 9);
  const walls = mesh("slate", [alone, right, wrong, low]);
  const turned = faceOutward(walls, roofHeights([roofs, slab, walls]));
  const describe = i => {
    const ids = [...turned.indices.subarray(i, i + 3)];
    const [a, b, c] = ids.map(v => [...turned.positions.subarray(v * 3, v * 3 + 3)]);
    const face = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return [a[2], Math.max(a[1], b[1], c[1]), Math.sign(face), ...ids.map(v => Math.sign(turned.normals[v * 4 + 2]))].join();
  };
  // sure walls come first: the right one as it was, the wrong one with its light turned too.
  expect(turned.outward).toBe(12);
  expect([0, 3, 6, 9].map(describe)).toEqual(["10,20,1,1,1,1", "10,20,1,1,1,1", "0,20,-1,-1,-1,-1", "0,20,-1,-1,-1,-1"]);
  expect([12, 15, 18, 21].map(describe)).toEqual(["40,20,1,1,1,1", "40,20,1,1,1,1", "10,9,1,1,1,1", "10,9,1,1,1,1"]);
  expect(turned.indices).toHaveLength(walls.indices.length);
  expect(turned.uv).toHaveLength(turned.positions.length / 3 * 2);

  const { blocks } = addLevels(turned, "slate");
  expect(blocks).toMatchObject({ outward: 1, parapet: 1 });
  expect(blocks.counts[0]).toEqual([12, 12]);
  expect(addLevels(walls, "cnTower").blocks.outward).toBeUndefined();
});

test("landmarks keep every triangle at any distance", () => {
  const { indices, blocks } = street("cnTower");
  expect(indices).toHaveLength(400 * 30);
  expect(blocks.counts).toHaveLength(1);
  expect(blocks.errors).toEqual([0]);
});

test("invalid or transformed exports cannot publish a partial manifest", async () => {
  for (const source of [
    fixture().subarray(0, 40),
    fixture(data => { data.nodes[0].translation = [1000, 0, 0]; }),
    fixture(data => { data.accessors[3].count += 3; }),
  ]) {
    await Bun.write(join(deck, "bremner.glb"), source);
    await expect(packScenery(deck)).rejects.toThrow("unsupported bremner.glb");
    expect(await staged("index.json").exists()).toBe(false);
  }
});
