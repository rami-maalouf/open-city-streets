import { sendInBands } from "./picture-memory.js";
import * as T from "./three.js";

// local x points south, z west. the atlas starts in the northwest.
const tile = 128;
let cells, stride, step, column, span, north, west, bounds;
const uv = (x, z) => [(west - z) / (column*cells), (x - north) / span];
const clamp = (x, top) => Math.max(0, Math.min(top, x));
let samples;
let street = false;

function height(row, col) {
  const h = samples[row * stride + col];
  if (!street) return h;
  // sink the low resolution terrain beneath the street mesh. ease out along the suburbs.
  const x = north + row * step,
    z = west - col * step;
  const d = Math.max(-2700 - x, x - 3750, -4000 - z, z - 3500);
  const t = clamp((d - 260) / 2500, 1);
  return -1.4 + (h + 1.4) * t * t * (3 - 2 * t);
}

export function terrainHeight(x, z) {
  if (!samples) return 0;
  const i = clamp((x - north) / step, cells),
    j = clamp((west - z) / column, cells);
  const row = Math.min(cells - 1, Math.floor(i)),
    col = Math.min(cells - 1, Math.floor(j));
  const a = i - row,
    b = j - col,
    s = height(row + 1, col),
    e = height(row, col + 1);
  // use the same diagonal as the nearest detail level, including near cliffs.
  return a + b <= 1
    ? (1 - a - b) * height(row, col) + a * s + b * e
    : (a + b - 1) * height(row + 1, col + 1) + (1 - a) * e + (1 - b) * s;
}

// the corners of a square of physics cells, row by row from the north-west. past the edge
// of the simulation there are none.
export function corners(row, col, count) {
  if (row < 0 || col < 0 || row + count > cells || col + count > cells) return null;
  const out = new Float32Array((count + 1) ** 2);
  for (let r = 0, k = 0; r <= count; r++) for (let c = 0; c <= count; c++) out[k++] = samples[(row + r) * stride + col + c];
  return out;
}

// even a distant tile keeps every edge vertex. a triangle fan along the rim
// stitches it to any neighboring resolution without skirts or visible gaps.
function topology(skip) {
  const ids = new Map(),
    offsets = [],
    indices = [];
  function vertex(row, col) {
    const key = row * (tile + 1) + col;
    if (!ids.has(key)) {
      ids.set(key, offsets.length);
      offsets.push([row, col]);
    }
    return ids.get(key);
  }
  for (let i = 0; i < tile; i += skip)
    for (let j = 0; j < tile; j += skip) {
      const r = i + skip,
        c = j + skip;
      const corners = [
        [i, j],
        [r, j],
        [r, c],
        [i, c],
      ];
      if (skip === 1 || (i && j && r < tile && c < tile)) {
        const [a, b, d, e] = corners.map(([x, z]) => vertex(x, z));
        indices.push(a, b, e, b, d, e);
        continue;
      }
      const middle = vertex(i + skip / 2, j + skip / 2);
      for (let k = 0; k < 4; k++) {
        const [x, z] = corners[k],
          [u, v] = corners[(k + 1) % 4];
        const border = (x === u && (x === 0 || x === tile)) || (z === v && (z === 0 || z === tile));
        const n = border ? skip : 1;
        let prev = vertex(x, z);
        for (let m = 1; m <= n; m++) {
          const id = vertex(x + ((u - x) * m) / n, z + ((v - z) * m) / n);
          indices.push(middle, prev, id);
          prev = id;
        }
      }
    }
  return { offsets, index: indices };
}

async function asset(name) {
  const response = await fetch(new URL(name, import.meta.url), { priority: "low" });
  if (!response.ok) throw new Error("Unable to load " + name);
  return response;
}

// the sun and the sky of the hour shine on the picture of the land. it was painted for a
// bright day, when both together send back about two.
const lit = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <color_fragment>",
    "#include <color_fragment>\n diffuseColor.rgb *= .5 * (skyAbove + sunlight * max(sun.y, 0.));",
  );
};

// the picture of the land, once for each wish. a worker takes it apart.
function pictures(...wishes) {
  const worker = new Worker(new URL("picture-worker.js", import.meta.url), { type: "module" });
  const jobs = wishes.map(() => Promise.withResolvers()), all = jobs.map(({ promise }) => promise);
  const fail = (error) => jobs.forEach(({ reject }) => reject(Error(error)));
  worker.onmessage = ({ data: { n, image, error } }) => (error ? fail(error) : jobs[n].resolve(image));
  worker.onerror = () => fail("Unable to load the picture of the land");
  Promise.allSettled(all).then(() => worker.terminate());
  worker.postMessage({ url: new URL("world.webp", import.meta.url).href, wishes });
  return all;
}
const forMaps = { resizeHeight: 2560 };
const forLand = { imageOrientation: "flipY", colorSpaceConversion: "none", premultiplyAlpha: "none" };
export function loadChart() {
  const [chart] = pictures(forMaps);
  // a map without its picture still shows the roads.
  chart.catch(() => {});
  return chart;
}

// the same heights as the simulation has them.
export const raster = () => samples;

// the heights that everything stands on.
export async function loadHeights(profile) {
  cells = profile?.cells ?? 2048;
  stride = cells + 1;
  bounds = profile?.imageBounds ?? [-184320,-230400,184320,138240];
  north = bounds[0];
  west = bounds[3];
  span = bounds[2] - north;
  step = span / cells;
  column = (west - bounds[1]) / cells;
  const data = await asset("world.bin").then((r) => r.arrayBuffer());
  if (data.byteLength !== stride * stride * 2) throw new Error("Invalid elevation grid");
  samples = new Int16Array(data);
  street = false;
  return data;
}

export async function createTerrain({ scene, profile, renderer, send, pace }) {
  const [land, chart] = pictures(forLand, forMaps);
  chart.catch(() => {});
  const [data, image] = await Promise.all([loadHeights(profile), land]);
  const texture = Object.assign(new T.Texture(), { flipY: false, colorSpace: T.SRGBColorSpace, anisotropy: 4 });
  await sendInBands(renderer, send, texture, image);
  const group = new T.Group();
  group.name = "Regional terrain";
  // the atlas already includes slope shading and a satellite-based natural light pass.
  const material = new T.MeshBasicMaterial({ map: texture });
  material.onBeforeCompile = lit;
  const chunks = [],
    levels = new Map();
  function rebuild(chunk, skip) {
    if (!levels.has(skip)) levels.set(skip, topology(skip));
    const { index, offsets } = levels.get(skip);
    const positions = new Float32Array(offsets.length * 3);
    const coords = new Float32Array(offsets.length * 2);
    for (let k = 0; k < offsets.length; k++) {
      const i = chunk.i + offsets[k][0],
        j = chunk.j + offsets[k][1];
      positions[k * 3] = north + i * step;
      positions[k * 3 + 1] = height(i, j) - (profile ? 0.22 : 0);
      positions[k * 3 + 2] = west - j * column;
      coords[2 * k] = j / cells;
      coords[2 * k + 1] = 1 - i / cells;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute(coords, 2));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    if (chunk.mesh) {
      chunk.mesh.geometry.dispose();
      chunk.mesh.geometry = geometry;
    } else {
      chunk.mesh = new T.Mesh(geometry, material);
      chunk.mesh.matrixAutoUpdate = false;
      group.add(chunk.mesh);
    }
    chunk.skip = skip;
  }
  for (let i = 0; i < cells; i += tile)
    for (let j = 0; j < cells; j += tile) {
      chunks.push({ i, j, x: north + (i + tile / 2) * step, z: west - (j + tile / 2) * column });
    }
  const half = (tile * Math.max(step,column)) / 2;
  const gap = (chunk, x, z) =>
    Math.hypot(Math.max(0, Math.abs(chunk.x - x) - half), Math.max(0, Math.abs(chunk.z - z) - half));
  function detail(chunk, x, z) {
    const d = gap(chunk, x, z);
    return d < 13000 ? 1 : d < 30000 ? 2 : d < 62000 ? 4 : d < 110000 ? 8 : 16;
  }
  function updateTiles(x, z) {
    for (const chunk of chunks) {
      const skip = detail(chunk, x, z);
      if (chunk.skip !== skip) rebuild(chunk, skip);
    }
  }
  function update(camera) {
    if (!group.visible) return;
    const { x, z } = camera.position;
    updateTiles(x, z);
  }
  function setStreetMode(enabled) {
    if (street === enabled) return;
    street = enabled;
    for (const chunk of chunks) if (gap(chunk, 0, 0) < 10000) rebuild(chunk, chunk.skip);
  }
  function dispose() {
    group.removeFromParent();
    for (const chunk of chunks) chunk.mesh.geometry.dispose();
    texture.dispose();
    material.dispose();
    if (samples?.buffer === data) samples = undefined;
  }
  for (const chunk of chunks) {
    await pace.rest();
    rebuild(chunk, detail(chunk, 0, 0));
  }
  scene.add(group);
  return { group, material, bounds, uv, chart, update, setStreetMode, dispose };
}
