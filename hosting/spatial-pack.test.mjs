import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GLTFLoader } from "../deck/three.js";
import { packScenery } from "./spatial-pack.mjs";
import { stageScenery } from "./stage-scenery.mjs";

let deck;
const staged = name => Bun.file(join(deck, "scenery", name));
const load = async file => (await new GLTFLoader().parseAsync(await file.arrayBuffer(), "")).scene;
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
  const uv = Float32Array.from({ length: count * 2 }, (_, i) => i / 7);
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

// compare complete oriented triangles, independent of vertex renumbering.
function triangles(scene) {
  const records = [];
  for (const { material, geometry } of scene.children) {
    const { index, attributes: { position, normal, uv } } = geometry;
    for (let i = 0; i < index.count; i += 3) {
      const triangle = [material.name];
      for (const id of index.array.subarray(i, i + 3)) {
        for (const a of [position, normal, uv]) {
          for (let k = 0; k < a.itemSize; k++) triangle.push(a.getComponent(id, k));
        }
      }
      records.push(JSON.stringify(triangle));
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
    if (item.bytes) expect(bytes.length).toBe(item.bytes);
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
    expect(actual.index.array).toEqual(expected.index.array);
    expect(actual.attributes.position.array).toEqual(expected.attributes.position.array);
  }
  expect(core.getObjectByName("stone").geometry.index.count).toBe(9);
  expect(core.getObjectByName("white").geometry.index.count).toBe(6);
  expect(core.getObjectByName("steel").geometry.index.count).toBe(3);
  const all = triangles(core);
  for (const { x, z, file, bytes } of index.tiles) {
    expect(file).toBe(x + "_" + z + ".glb");
    expect(staged(file).size).toBe(bytes);
    const tile = await load(staged(file));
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
