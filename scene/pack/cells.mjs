// hand every triangle of the city to one cell.
//
// scene/build.py extrudes whole buildings, then adds storefronts, balcony trim, street
// furniture and road markings. that fine work is most of the data and only shows from
// nearby, so it goes into a file of its own next to the shells and streets of the cell.
import { cellKey, cellOf, cellSize } from "../../deck/cells.js";
import { walls } from "./sides.mjs";

const fine = new Set([
  "dark", "datepalm", "entryglass", "frond", "gutter", "hedge", "ivory", "red",
  "rim", "seam", "shopfront", "steel", "stone", "white", "wood", "yellow",
]);
// what stands on the ordinary roofs counts as fine work too: louvres, iron, tanks and the gables over
// bay windows, but not the barrels that make a skyline. the numbers come from scene/architecture.py.
const louvre = 2, timber = 4;
export const isGable = kind => (kind & 63) === 63;
// a corner of an ordinary building keeps one number: the row of its building in the table of the
// whole city, and the sixteen bits that say what kind of wall or roof it is.
export const buildingOf = house => Math.floor(house / 65536), kindOf = house => house % 65536;
const loose = ({ node, houses }, v) => {
  const kind = houses && kindOf(houses[v]);
  return node.name === "roofing" ? kind >= louvre && kind !== timber : node.name === "wall" && isGable(kind);
};
// metres. a taller or wider piece shows from beyond the reach of the fine work.
const tall = 16, wide = 64;
// roads, lawns and the lake are drawn in long flat triangles.
const flat = 1;

const spread = (a, b, c) => Math.max(a, b, c) - Math.min(a, b, c);

// a corner of a mesh as numbers: its place, its normal and its texture. a mesh that was cut has more corners and other faces.
export const cornerOf = ({ positions: p, normals, uv }, v) =>
  [p[v * 3], p[v * 3 + 1], p[v * 3 + 2], normals[v * 4], normals[v * 4 + 1], normals[v * 4 + 2], uv[v * 2], uv[v * 2 + 1]];
export function withCorners(mesh, added, faces) {
  const extend = (array, size, from, width) => {
    const all = new array.constructor(array.length + added.length * size);
    all.set(array);
    added.forEach((point, i) => {
      for (let k = 0; k < width; k++) all[array.length + i * size + k] = point[from + k];
    });
    return all;
  };
  return {
    ...mesh, positions: extend(mesh.positions, 3, 0, 3), normals: extend(mesh.normals, 4, 3, 3), uv: extend(mesh.uv, 2, 6, 2),
    indices: Uint32Array.from(faces),
  };
}

// cut every flat triangle where it leaves its cell. a cell then has all of its own ground
// and nothing that lies under another one.
export function cutGround(mesh) {
  const { node, positions: p, indices } = mesh, count = p.length / 3;
  // the pattern of a wall is worked out from its corners, so a wall stays whole.
  if (walls.has(node.name) || mesh.houses) return mesh;
  const added = [], faces = [], cuts = new Map();
  const vertex = v => v < count ? cornerOf(mesh, v) : added[v - count];
  // two triangles that share an edge must cut it at the very same point.
  function cut(u, v, axis, line) {
    const key = Math.min(u, v) + "," + Math.max(u, v) + "," + axis + "," + line;
    if (cuts.has(key)) return cuts.get(key);
    let a = vertex(u), b = vertex(v);
    if (a[0] - b[0] || a[2] - b[2] || a[1] - b[1]) {
      if ((a[0] - b[0] || a[2] - b[2] || a[1] - b[1]) > 0) [a, b] = [b, a];
    }
    const t = (line - a[axis]) / (b[axis] - a[axis]);
    const point = a.map((n, i) => n + (b[i] - n) * t);
    point[axis] = line;
    cuts.set(key, count + added.length);
    added.push(point);
    return cuts.get(key);
  }
  // both sides of one line, each as a loop of vertices.
  function split(loop, axis, line) {
    const low = [], high = [];
    loop.forEach((v, i) => {
      const next = loop[(i + 1) % loop.length];
      const here = vertex(v)[axis] - line, there = vertex(next)[axis] - line;
      if (here <= 0) low.push(v);
      if (here >= 0) high.push(v);
      if (here * there < 0) {
        const middle = cut(v, next, axis, line);
        low.push(middle);
        high.push(middle);
      }
    });
    return [low, high];
  }
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3), at = [a * 3, b * 3, c * 3];
    let loops = [[a, b, c]];
    if (spread(...at.map(v => p[v + 1])) < flat) for (const axis of [0, 2]) {
      const row = at.map(v => p[v + axis]);
      const first = cellOf(Math.min(...row)) + 1, last = Math.ceil(Math.max(...row) / cellSize) - 1;
      for (let line = first; line <= last; line++) {
        loops = loops.flatMap(loop => split(loop, axis, line * cellSize)).filter(loop => loop.length > 2);
      }
    }
    for (const loop of loops) for (let k = 2; k < loop.length; k++) faces.push(loop[0], loop[k - 1], loop[k]);
  }
  return added.length ? withCorners(mesh, added, faces) : mesh;
}

// add the triangles of one mesh to the cells they lie in. walls that surely face the
// street stay apart from the rest, see scene/pack/sides.mjs.
export function shareOut(mesh, cells) {
  const { node, positions: p, indices, outward = 0 } = mesh;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const low = Math.min(p[a + 1], p[b + 1], p[c + 1]), height = spread(p[a + 1], p[b + 1], p[c + 1]);
    // flat stone roofs belong to their buildings.
    const near = (fine.has(node.name) || loose(mesh, indices[i])) && height < tall && !(node.name === "stone" && low > 1 && height === 0) &&
      Math.max(spread(p[a], p[b], p[c]), spread(p[a + 2], p[b + 2], p[c + 2])) < wide;
    const x = cellOf((p[a] + p[b] + p[c]) / 3), z = cellOf((p[a + 2] + p[b + 2] + p[c + 2]) / 3);
    const key = cellKey(x, z), kind = near ? "detail" : "base";
    if (!cells.has(key)) cells.set(key, { x, z, base: new Map(), detail: new Map() });
    const parts = cells.get(key)[kind];
    if (!parts.has(node.name)) parts.set(node.name, []);
    const pieces = parts.get(node.name);
    let piece = pieces.at(-1);
    if (piece?.mesh !== mesh) pieces.push(piece = { mesh, sure: [], rest: [] });
    (i < outward ? piece.sure : piece.rest).push(indices[i], indices[i + 1], indices[i + 2]);
  }
}

// drop the tail of each float. a millimetre, or a fraction of a texel, is far below what a
// screen can show, and the zeros compress away.
export const trim = (n, steps) => Math.round(n * steps) / steps;
export const placeSteps = 512, textureSteps = 4096;
// the outline of an ordinary building is not known to the millimetre.
const houseSteps = 64;

// number the vertices in the order the triangles use them, and leave out the rest.
// neighbours in the city are then neighbours in memory and in the file. a seam or a hard
// edge keeps its separate vertices.
export function gather(pieces) {
  const total = pieces.reduce((sum, { faces }) => sum + faces.length, 0);
  const indices = new Uint32Array(total), order = [];
  let at = 0;
  for (const { mesh, faces } of pieces) {
    const vertices = new Map();
    for (const v of faces) {
      if (!vertices.has(v)) {
        vertices.set(v, order.length);
        order.push([mesh, v]);
      }
      indices[at++] = vertices.get(v);
    }
  }
  const positions = new Float32Array(order.length * 3), normals = new Int16Array(order.length * 4);
  const uv = new Float32Array(order.length * 2), houses = pieces[0].mesh.houses && new Float64Array(order.length);
  order.forEach(([mesh, v], i) => {
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = trim(mesh.positions[v * 3 + k], houses ? houseSteps : placeSteps);
      normals[i * 4 + k] = mesh.normals[v * 4 + k];
    }
    for (let k = 0; k < 2; k++) uv[i * 2 + k] = trim(mesh.uv[v * 2 + k], textureSteps);
    if (houses) houses[i] = mesh.houses[v];
  });
  return { positions, normals, uv, indices, ...(houses && { houses }) };
}

// one material of one cell. the walls that face the street come first.
export function joinPieces(pieces) {
  const sure = pieces.map(({ mesh, sure }) => ({ mesh, faces: sure }));
  const rest = pieces.map(({ mesh, rest }) => ({ mesh, faces: rest }));
  return { ...gather([...sure, ...rest]), outward: sure.reduce((sum, { faces }) => sum + faces.length, 0) };
}
