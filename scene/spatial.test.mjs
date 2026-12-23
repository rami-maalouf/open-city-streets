import { test, expect } from "bun:test";
import { spatialGrid, streetClearance, surfaceHeight } from "../deck/spatial.js";
import * as T from "../deck/three.js";
test("a camera arm sees candidates across cell boundaries in all quadrants", () => {
  const grid = spatialGrid(32);
  grid.add(-33, -1, -32, 0, "wall");
  grid.add(28, 16, 37, 45, "tree");
  expect(grid.at(-32, 0)).toContain("wall");
  expect(grid.at(-33, -1)).toContain("wall");
  expect(grid.at(500, -900)).toEqual([]);
  expect([...new Set(grid.overlap(-37, -4, 44, 47))]).toEqual(["wall", "tree"]);
});
test("a sweep returns the outward wall or corner normal and permits sliding away", () => {
  const wall = [[32, 0], [32, 6], [45, 6], [45, 0]];
  const sweep = streetClearance({ buildings: [wall] }, { radius: 0.5 });
  const normal = {};
  expect(sweep(30, 2, 1, 0, 5, normal)).toBeCloseTo(1.5);
  expect(normal.x).toBeCloseTo(-1);
  expect(normal.z).toBeCloseTo(0);
  expect(sweep(31.5, 2, -1, 0, 2)).toBe(2);
  expect(sweep(31.5, 2, 0, 1, 2)).toBe(2);
  expect(sweep(30, -0.3, 1, 0, 5, normal)).toBeCloseTo(1.6);
  expect(normal.x).toBeCloseTo(-0.8);
  expect(normal.z).toBeCloseTo(-0.6);
});
test("camera, pedestrians and debris share an index with optional live parked cars", () => {
  let builds = 0;
  const district = { obstacles: [[-4, 0, 0.25]] };
  const car = [-2, 0, 1];
  const parking = {
    cameraObstacles(fixed) {
      builds++;
      return { fixed, moving: [car] };
    },
  };
  const camera = streetClearance(district, { parking });
  const walker = streetClearance(district, { parking, radius: 0.28 });
  const prop = streetClearance(district, { parking, radius: 0.16, staticOnly: true });
  expect(builds).toBe(1);
  const normal = {};
  expect(camera(0, 0, -1, 0, 5)).toBeCloseTo(0.66);
  expect(walker(0, 0, -1, 0, 5, normal)).toBeCloseTo(0.72);
  expect(normal.x).toBeCloseTo(1);
  expect(prop(0, 0, -1, 0, 5)).toBeCloseTo(3.59);
  car[1] = 10;
  expect(camera(0, 0, -1, 0, 5)).toBeCloseTo(3.41);
});
test("indexed curb heights match downward rays on overlapping and sloped paths", () => {
  const scene = new T.Scene();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -18, 0.02, 20, 21, 0.1, 4, -5, 0.15, -22, -8, 0.15, -12, 16, 0.23, 6, 1, 0.24, 16, -5, 0, 0, -5, 0.1,
        3, -5, 0.1, 1,
      ],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const path = new T.Mesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  path.name = "path";
  scene.add(path);
  const sample = surfaceHeight(scene);
  expect(surfaceHeight(scene)).toBe(sample);
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
  for (const top of [0.2, 0.25]) {
    ray.far = top;
    for (let x = -20.21; x < 25; x += 1.2)
      for (let z = -23.11; z < 23; z += 1.8) {
        ray.ray.origin.set(x, top, z);
        const expected = ray.intersectObject(path, false)[0]?.point.y ?? 0;
        expect(sample(x, z, top)).toBeCloseTo(expected, 6);
      }
  }

  // the coarser copies in a hosted model are only for drawing.
  const packed = path.clone();
  packed.geometry = geometry.clone();
  packed.geometry.setIndex([0, 1, 2, ...(geometry.index?.array ?? [])]);
  packed.geometry.setDrawRange(0, 3);
  const first = surfaceHeight(new T.Scene().add(packed));
  packed.geometry = geometry.clone();
  packed.geometry.setIndex([0, 1, 2]);
  const alone = surfaceHeight(new T.Scene().add(packed));
  for (let x = -20.21; x < 25; x += 1.2)
    for (let z = -23.11; z < 23; z += 1.8) expect(first(x, z, 0.25)).toBe(alone(x, z, 0.25));
});

test("non-indexed sidewalk tiles preserve heights across negative cells and coarse hash aliases", () => {
  const geometry = new T.BufferGeometry();
  const position = [];
  for (const [centre, height] of [[-128, 0.15], [16256, 0.22]]) {
    position.push(
      centre - 65, height, -128, centre + 64, height, -128, centre, height, -64,
      centre - 65, -1, -128, centre + 64, -1, -128, centre, -1, -64,
    );
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  const path = new T.Mesh(geometry);
  path.name = "path";
  const height = surfaceHeight(path);
  for (const dx of [-16, -0.01, 0, 0.01, 16]) {
    expect(height(-128 + dx, -128)).toBeCloseTo(0.15);
    expect(height(16256 + dx, -128)).toBe(0);
    expect(height(16256 + dx, -128, 0.25)).toBeCloseTo(0.22);
    expect(height(-128 + dx, -128.001)).toBe(0);
  }
});
