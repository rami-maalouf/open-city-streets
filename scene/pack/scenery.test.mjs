import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cellSize } from "../../deck/cells.js";
import { addLevels } from "./levels.mjs";
import { shape, tower, writeModel } from "./model.mjs";
import { openCell, shapeFiles } from "./read.mjs";
import { packScenery } from "./scenery.mjs";
import { faceOutward, roofHeights } from "./sides.mjs";

// each of these packs a whole small city, and other work may fill the machine.
setDefaultTimeout(60000);

let folder;
beforeEach(async () => { folder = await mkdtemp(join(tmpdir(), "scenery-")); });
afterEach(() => rm(folder, { recursive: true, force: true }));
const city = () => join(folder, "city");
async function pack(model, name = "model.glb") {
  await Bun.write(join(folder, name), model);
  return packScenery([join(folder, name)], city());
}

// a road and a lake that cross many cells, a house on a corner of four, towers and small things.
function town(height = 40) {
  const road = shape("asphalt"), lake = shape("lake"), walls = shape("facade"), roof = shape("rooftop");
  const rail = shape("steel"), crane = shape("steel"), lens = shape("green");
  const grass = shape("grass", { trees: "[[1,2,3]]", parking: "[[4,5,6]]" });
  road.face([[-700, 0, -3], [900, 0.5, -3], [900, 0.5, 6], [-700, 0, 6]], [0, 1, 0]);
  lake.face([[600, -1, -900], [1800, -1, -900], [1800, -1, 1300], [600, -1, 1300]], [0, 1, 0]);
  grass.face([[-60, 0.1, 20], [-60, 0.1, 80], [-10, 0.1, 80]], [0, 1, 0]);
  tower(walls, roof, -20, -15, 32, 12);
  tower(walls, roof, 200, 100, 30, height);
  tower(walls, roof, -600, -700, 30, 90);
  rail.face([[40, 1, 10], [44, 1, 10], [44, 1.1, 10], [40, 1.1, 10]], [0, 0, 1]);
  crane.face([[50, 0, 40], [52, 0, 40], [52, 60, 40], [50, 60, 40]], [0, 0, 1]);
  // one lamp of six quads around its centre.
  const ring = Array.from({ length: 7 }, (_, i) => [Math.cos(i * Math.PI / 3) * 0.1, Math.sin(i * Math.PI / 3) * 0.1]);
  for (let i = 0; i < 6; i++) lens.face([[7, 5, 9], [7 + ring[i][0], 5 + ring[i][1], 9], [7 + ring[i + 1][0], 5 + ring[i + 1][1], 9.02], [7, 5, 9]], [0, 0, 1]);
  rail.positions.push(...crane.positions);
  rail.normals.push(...crane.normals);
  rail.uv.push(...crane.uv);
  rail.indices.push(...crane.indices.map((i) => i + 4));
  return { parts: [grass, road, lake, walls, roof, rail], lens };
}

// the area of a surface and the sums of place, normal and texture over it. cutting a triangle
// changes none of them, and losing, moving or stretching one changes at least one.
function measure(sums, name, corners) {
  const [a, b, c] = corners, u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => c[k] - a[k]);
  const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const area = Math.hypot(...face) / 2, sum = (sums[name] ??= Array(12).fill(0));
  sum[0] += area;
  for (let k = 0; k < 8; k++) sum[k + 1] += area * (a[k] + b[k] + c[k]) / 3;
  for (let k = 0; k < 3; k++) sum[k + 9] += Math.abs(face[k]);
}

const ten = (n, shift) => (n << (22 - shift) >> 22) / 511;
async function open(file) {
  const { cell, metres } = await openCell(city(), file);
  const corner = (v) => [...metres.subarray(v * 3, v * 3 + 3), ...[0, 10, 20].map((s) => ten(cell.normals[v], s)), ...cell.uv.subarray(v * 2, v * 2 + 2)];
  return { cell, corner };
}

test("every surface of the model is in the cell where it lies, and none is lost or stretched", async () => {
  const { parts, lens } = town();
  const index = await pack(writeModel([...parts, lens]));
  const before = {}, after = {};
  for (const { name, positions: p, normals, uv, indices } of parts) for (let i = 0; i < indices.length; i += 3) {
    measure(before, name, indices.slice(i, i + 3).map((v) => [...p.slice(v * 3, v * 3 + 3), ...normals.slice(v * 3, v * 3 + 3), ...uv.slice(v * 2, v * 2 + 2)]));
  }
  for (const file of shapeFiles(index)) {
    const { kind, x, z, vertices, corners, bytes, top } = file;
    expect(Bun.file(join(city(), file.name)).size).toBe(bytes);
    const { cell, corner } = await open(file);
    expect([cell.places.length / 3, cell.corners.length]).toEqual([vertices, corners]);
    let start = 0, highest = -Infinity;
    const astray = [], inside = ([u, y, w], b) => u >= b[0] && y >= b[1] && w >= b[2] && u <= b[3] && y <= b[4] && w <= b[5];
    for (const { name, counts, boxes } of cell.parts) {
      const end = start + counts[0].reduce((a, b) => a + b, 0);
      for (let i = start; i < end; i += 3) {
        const face = [...cell.corners.subarray(i, i + 3)].map(corner);
        measure(after, name, face);
        const [left, top] = [0, 2].map((k) => Math.floor((face[0][k] + face[1][k] + face[2][k]) / 3 / cellSize));
        if (left !== x || top !== z) astray.push([name, "in another cell", left, top]);
        highest = Math.max(highest, ...face.map(([, y]) => y));
        // the ground stops at the edge of its cell. a house stays in one piece.
        if (["asphalt", "lake"].includes(name)) for (const [u, , w] of face) {
          const over = Math.max(x * cellSize - u, u - (x + 1) * cellSize, z * cellSize - w, w - (z + 1) * cellSize);
          if (over >= 0.01) astray.push([name, "over the edge", over]);
        }
        for (const point of face) if (!boxes.some((b) => inside(point, b))) astray.push([name, "outside its boxes", ...point]);
      }
      start += counts.flat().reduce((sum, n) => sum + Math.max(0, n), 0);
    }
    expect(astray).toEqual([]);
    expect(top).toBeGreaterThanOrEqual(highest);
    if (kind === "detail") expect(cell.parts.map(({ name }) => name)).toEqual(["steel"]);
  }
  expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
  // walls may turn around, so their direction does not count.
  for (const [name, sums] of Object.entries(before)) sums.forEach((sum, k) => {
    if (name === "facade" && k > 3 && k < 7) return;
    expect(Math.abs(after[name][k] - sum)).toBeLessThan(0.003 * before[name][0] + 0.02);
  });
  // a crane shows from further away than a rail.
  const base = await open(shapeFiles(index).find(({ kind, x, z }) => kind === "base" && !x && !z));
  expect(base.cell.parts.map(({ name }) => name)).toContain("steel");
  const planted = await Bun.file(join(city(), "planted.json")).json();
  expect(planted).toMatchObject({ trees: [[1, 2, 3]], parking: [[4, 5, 6]], signals: [{ y: 5 }] });
  expect(index.materials).not.toContain("green");
});

test("a changed building gives a new name to its own cell only", async () => {
  await pack(writeModel(town().parts));
  const before = new Set(await readdir(city()));
  await pack(writeModel(town().parts));
  expect(new Set(await readdir(city()))).toEqual(before);
  await pack(writeModel(town(44).parts));
  const after = new Set(await readdir(city()));
  expect(after.size).toBe(before.size);
  expect([...after].filter((name) => !before.has(name)).map((name) => name.split(".").slice(0, 2))).toEqual([["0_0", "base"]]);
});

test("invalid or transformed models cannot replace a city", async () => {
  const good = writeModel(town().parts);
  await pack(good);
  const before = (await readdir(city())).sort();
  for (const model of [
    good.subarray(0, 40),
    writeModel(town().parts, (data) => { data.nodes[0].translation = [1000, 0, 0]; }),
    writeModel(town().parts, (data) => { data.accessors[3].count += 3; }),
  ]) {
    await expect(pack(model)).rejects.toThrow("unsupported city model");
    expect((await readdir(city())).sort()).toEqual(before);
  }
});

// a street of small towers. each has four walls of its own and a flat top.
function street(material) {
  const mesh = shape(material);
  for (let i = 0; i < 400; i++) tower(mesh, mesh, (i % 20) * 30, Math.floor(i / 20) * 30, 0.4 + i % 3 * 6, 1 + i % 7 * 9);
  const normals = Int16Array.from({ length: mesh.normals.length / 3 * 4 }, (_, i) => i % 4 === 3 ? 0 : mesh.normals[Math.floor(i / 4) * 3 + i % 4] * 32767);
  return addLevels({
    positions: Float32Array.from(mesh.positions), normals, uv: Float32Array.from(mesh.uv), indices: Uint32Array.from(mesh.indices),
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
