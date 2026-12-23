// turn the front of every ordinary wall to the street.
//
// half of the walls in a view show the camera their inner side. only a parapet above
// the roof can really be seen from there, so from a distance deck/blocks.js lets the
// gpu throw that half away before it does any work on it. that needs walls that face
// the right way. the roof tells: it lies behind its walls. a wall that faces its own
// roof is turned around, and one without a clear answer always shows both sides.
export const walls = new Set(["balcony", "facade", "rowhouse", "sand", "slate"]);
// metres that scene/build.py raises a wall above a flat roof.
export const parapet = 1;
const roofs = new Set(["rooftop", "stone"]);

const cell = 8;
const place = (x, z) => x * 100003 + z;

function triangle({ positions: p, indices }, i) {
  const at = [0, 1, 2].map(k => indices[i + k] * 3);
  const [a, b, c] = at.map(v => [p[v], p[v + 1], p[v + 2]]);
  const u = b.map((n, k) => n - a[k]), v = c.map((n, k) => n - a[k]);
  const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return { a, b, c, normal, length: Math.hypot(...normal) };
}

// look up the height of the roofs over a point.
export function roofHeights(meshes) {
  const cells = new Map();
  for (const mesh of meshes) for (let i = 0; roofs.has(mesh.node.name) && i < mesh.indices.length; i += 3) {
    const { a, b, c, normal, length } = triangle(mesh, i);
    if (Math.abs(normal[1]) <= length * 0.4 || Math.max(a[1], b[1], c[1]) < 2) continue;
    const range = axis => [Math.min, Math.max].map(f => Math.floor(f(a[axis], b[axis], c[axis]) / cell));
    const [left, right] = range(0), [near, far] = range(2);
    for (let x = left; x <= right; x++) for (let z = near; z <= far; z++) {
      const key = place(x, z);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push([a, b, c]);
    }
  }
  return (x, z) => {
    const heights = [];
    for (const [a, b, c] of cells.get(place(Math.floor(x / cell), Math.floor(z / cell))) ?? []) {
      const area = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / area;
      const v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) heights.push(u * a[1] + v * b[1] + (1 - u - v) * c[1]);
    }
    return heights;
  };
}

// "out", "in", or nothing when the roofs do not settle it.
function facing({ a, b, c, normal }, heights) {
  const level = Math.hypot(normal[0], normal[2]);
  if (level <= Math.abs(normal[1])) return;
  const top = Math.max(a[1], b[1], c[1]);
  // how far the nearest roof lies below the top of the wall, just off each side.
  const [front, back] = [0.2, -0.2].map(step => {
    const [x, z] = [0, 2].map(k => (a[k] + b[k] + c[k]) / 3 + normal[k] / level * step);
    return Math.min(Infinity, ...heights(x, z).filter(y => y < top + 1).map(y => top - y));
  });
  if (back < 2 && front > back + 1) return "out";
  if (front < 2 && back > front + 1) return "in";
}

// put the walls that are sure to face outward first, and count their corners.
export function faceOutward(mesh, heights) {
  const { positions, normals, uv, indices } = mesh, count = positions.length / 3;
  const sure = [], unsure = [], turned = new Map(), order = [];
  const turn = v => {
    if (!turned.has(v)) {
      turned.set(v, count + order.length);
      order.push(v);
    }
    return turned.get(v);
  };
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3);
    const side = facing(triangle(mesh, i), heights);
    if (side === "in") sure.push(turn(a), turn(c), turn(b));
    else (side ? sure : unsure).push(a, b, c);
  }
  const extend = (array, size, sign = 1) => {
    const all = new array.constructor(array.length + order.length * size);
    all.set(array);
    order.forEach((v, i) => {
      for (let k = 0; k < size; k++) all[array.length + i * size + k] = sign * array[v * size + k];
    });
    return all;
  };
  return {
    ...mesh, positions: extend(positions, 3), normals: extend(normals, 4, -1), uv: extend(uv, 2),
    indices: Uint32Array.from([...sure, ...unsure]), outward: sure.length,
  };
}
