import { fromSpace } from "./chart-pictures.js";
import { sendInBands } from "./picture-memory.js";
import * as T from "./three.js";

// local x points south, z west. the atlas starts in the northwest.
const tile = 128;
let cells, step, column, span, north, west, bounds;
// a region has one grid of heights. where its roads lead far away from the city, a coarser one goes on west of the
// first, with the same heights along the edge that they share. it comes in strips.
let city, strips = [], beyond;
// a town in the first grid may have finer posts of its own. along its edge they lie on the ground around it.
let patches = [];
// walkways above the ground, as in regional.rs: two ends, half the width, and the height of each end.
let decks = [];
const uv = (x, z) => [(west - z) / (column*cells), (x - north) / span];
const clamp = (x, top) => Math.max(0, Math.min(top, x));
let street = false;

function height(row, col, grid = city) {
  const h = grid.samples[row * (grid.cols + 1) + col] * grid.metre;
  if (!street) return h;
  // sink the low resolution terrain beneath the street mesh. ease out along the suburbs.
  const x = north + row * step,
    z = west - col * step;
  const d = Math.max(-2700 - x, x - 3750, -4000 - z, z - 3500);
  const t = clamp((d - 260) / 2500, 1);
  return -1.4 + (h + 1.4) * t * t * (3 - 2 * t);
}

// the strip that a place beyond the city lies in, if it is here.
const stripAt = (z) => strips[Math.min(beyond.count - 1, Math.floor((z - west) / beyond.long))];
// are the heights of this place here?
export const charted = (z) => !beyond || z <= west || !!stripAt(z);

// does a box that begins at a place and goes south and east lie in a grid, at least a part of it?
const within = (g, x, z, south, east) => x + south >= g.north && x <= g.north + g.step * g.rows && z >= g.west - g.column * g.cols && z - east <= g.west;

// what somebody stands on.
export function terrainHeight(x, z) {
  let high = groundHeight(x, z);
  for (const [a, b, c, d, half, from, to] of decks) {
    const dx = c - a, dz = d - b, long = dx * dx + dz * dz, t = ((x - a) * dx + (z - b) * dz) / long, off = (x - a) * dz - (z - b) * dx;
    if (t >= 0 && t <= 1 && off * off <= half * half * long) high = Math.max(high, from + (to - from) * t);
  }
  return high;
}
// the land alone, without what is built above it.
export function groundHeight(x, z) {
  if (!city) return 0;
  const grid = patches.find((patch) => within(patch, x, z, 0, 0)) ?? ((z > west && beyond && stripAt(z)) || city);
  const i = clamp((x - grid.north) / grid.step, grid.rows),
    j = clamp((grid.west - z) / grid.column, grid.cols);
  const row = Math.min(grid.rows - 1, Math.floor(i)),
    col = Math.min(grid.cols - 1, Math.floor(j));
  const a = i - row,
    b = j - col,
    s = height(row + 1, col, grid),
    e = height(row, col + 1, grid);
  // use the same diagonal as the nearest detail level, including near cliffs.
  return a + b <= 1
    ? (1 - a - b) * height(row, col, grid) + a * s + b * e
    : (a + b - 1) * height(row + 1, col + 1, grid) + (1 - a) * e + (1 - b) * s;
}

// the corners of the physics cells in a square, row by row from its north-western corner. past
// the edge of the simulation there are none.
export function corners(x, z, [south, east]) {
  // a tile that touches the town has the posts of the town. their seams lie on those of the larger cells.
  const patch = patches.find((one) => within(one, x, z, south, east));
  if (patch) {
    const count = Math.round(south / patch.step), out = new Float32Array((count + 1) ** 2);
    for (let r = 0, k = 0; r <= count; r++) for (let c = 0; c <= count; c++) out[k++] = groundHeight(x + r * patch.step, z - c * patch.column);
    return out;
  }
  for (const grid of [city, ...strips]) {
    if (!grid) continue;
    const row = Math.round((x - grid.north) / grid.step),
      col = Math.round((grid.west - z) / grid.column),
      count = Math.round(south / grid.step);
    if (row < 0 || col < 0 || row + count > grid.rows || col + Math.round(east / grid.column) > grid.cols) continue;
    const out = new Float32Array((count + 1) ** 2);
    for (let r = 0, k = 0; r <= count; r++) for (let c = 0; c <= count; c++) out[k++] = height(row + r, col + c, grid);
    return out;
  }
  return null;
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

// the heights that everything stands on.
export async function loadHeights({ grid: { bounds: [n, e, s, w], cells: [rows, cols], metre }, imageBounds, strips: more, patches: towns = [], decks: walks = [] }) {
  const [data, steps] = await Promise.all([
    asset("world.bin").then((r) => r.arrayBuffer()),
    Promise.all(towns.map(({ file }) => asset(file).then((r) => new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()))),
  ]);
  if (data.byteLength !== 2 * (rows + 1) * (cols + 1)) throw new Error("Invalid elevation grid");
  [north, west, cells, span, step, column] = [n, w, rows, s - n, (s - n) / rows, (w - e) / cols];
  bounds = imageBounds;
  city = { north, west, step, column, rows, cols, metre, samples: new Int16Array(data) };
  [strips, beyond, street] = [[], more, false];
  patches = towns.map((town, k) => unpack(town, new Int16Array(steps[k])));
  decks = walks;
  return data;
}

// every row begins with a height and goes on with what is added to it.
function added(steps, cols) {
  const samples = new Int16Array(steps.length);
  for (let i = 0, h = 0; i < steps.length; i++) samples[i] = h = i % (cols + 1) ? h + steps[i] : steps[i];
  return samples;
}
function unpack({ bounds: [n, e, s, w], cells: [rows, cols], metre }, steps) {
  if (steps.length !== (rows + 1) * (cols + 1)) throw new Error("Invalid elevation grid of a town");
  return { north: n, west: w, step: (s - n) / rows, column: (w - e) / cols, rows, cols, metre, samples: added(steps, cols) };
}

// the heights of one strip.
export function addHeights(n, changes) {
  const samples = added(changes, beyond.cols);
  strips[n] = { ...beyond, west: beyond.from + beyond.long * (n + 1), samples };
}

export async function createTerrain({ scene, profile, renderer, send, pace }) {
  const asItIs = { colorSpaceConversion: "none", premultiplyAlpha: "none" };
  const [data, image] = await Promise.all([loadHeights(profile), fromSpace("world.webp", asItIs)]);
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
      positions[k * 3 + 1] = height(i, j) - 0.22;
      positions[k * 3 + 2] = west - j * column;
      coords[2 * k] = j / cells;
      coords[2 * k + 1] = i / cells;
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
    if (city?.samples.buffer === data) city = undefined;
  }
  for (const chunk of chunks) {
    await pace.rest();
    rebuild(chunk, detail(chunk, 0, 0));
  }
  scene.add(group);
  return { group, material, bounds, uv, update, setStreetMode, dispose };
}
