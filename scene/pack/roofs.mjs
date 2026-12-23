// how high the city reaches, for a plane above it. each cell has the highest point in every square
// of four metres, with the masts, the crowns of the towers and the trees. logic/src/ground.rs reads
// these bytes.
import { cellNumber, cellOf, cellSize } from "../../deck/cells.js";
import { writer } from "./ground.mjs";

export const square = 4;
const side = cellSize / square, crown = 9;

export function roofField() {
  const cells = new Map();
  let last, heights;
  // u and v count squares.
  function mark(u, v, height) {
    const x = Math.floor(u / side), z = Math.floor(v / side), id = cellNumber(x, z);
    if (id !== last) {
      if (!cells.has(id)) cells.set(id, { x, z, heights: new Uint16Array(side * side) });
      heights = cells.get(last = id).heights;
    }
    const at = (u - x * side) * side + v - z * side;
    if (height > heights[at]) heights[at] = Math.ceil(height);
  }
  function edge(ax, ay, az, bx, by, bz) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(bz - az))));
    for (let n = 0; n <= steps; n++) {
      const t = n / steps;
      mark(Math.floor(ax + (bx - ax) * t), Math.floor(az + (bz - az) * t), ay + (by - ay) * t);
    }
  }
  function face(p, i, j, k) {
    const ay = p[i + 1], by = p[j + 1], cy = p[k + 1];
    if (Math.max(ay, by, cy) < 1) return;
    const ax = p[i] / square, az = p[i + 2] / square, bx = p[j] / square, bz = p[j + 2] / square;
    const cx = p[k] / square, cz = p[k + 2] / square;
    // walk every edge. a thin wall, a mast or a parapet need not contain the middle of a square.
    edge(ax, ay, az, bx, by, bz);
    edge(bx, by, bz, cx, cy, cz);
    edge(cx, cy, cz, ax, ay, az);
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(det) < 0.001) return;
    const south = Math.max(ax, bx, cx), west = Math.max(az, bz, cz);
    for (let u = Math.floor(Math.min(ax, bx, cx)); u <= south; u++)
      for (let v = Math.floor(Math.min(az, bz, cz)); v <= west; v++) {
        const dx = u + 0.5 - ax, dz = v + 0.5 - az;
        const s = (dx * (cz - az) - dz * (cx - ax)) / det, t = (dz * (bx - ax) - dx * (bz - az)) / det;
        if (s >= 0 && t >= 0 && s + t <= 1) mark(u, v, ay + s * (by - ay) + t * (cy - ay));
      }
  }
  return {
    add({ positions, indices }) {
      for (let i = 0; i < indices.length; i += 3) face(positions, indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3);
    },
    plant(trees) {
      for (const [x, z, , height] of trees) mark(Math.floor(x / square), Math.floor(z / square), height || crown);
    },
    cells: () => [...cells.values()],
  };
}

// a height lasts for some squares, then it changes by a step.
export function packRoofs(heights) {
  const { bytes, number } = writer();
  for (let i = 0, last = 0; i < heights.length;) {
    let end = i;
    while (heights[end] === heights[i]) end++;
    number(end - i);
    number(heights[i] - last);
    last = heights[i];
    i = end;
  }
  return Uint8Array.from(bytes);
}

// the heights of one cell again, for the tools and tests.
export function readRoofs(bytes) {
  const heights = new Uint16Array(side * side);
  let at = 0, height = 0, place = 0;
  const number = () => {
    let value = 0, unit = 1, byte;
    do {
      byte = bytes[at++];
      value += (byte & 127) * unit;
      unit *= 128;
    } while (byte > 127);
    return value % 2 ? -(value + 1) / 2 : value / 2;
  };
  while (at < bytes.length) {
    const run = number();
    height += number();
    heights.fill(height, place, place += run);
  }
  return heights;
}
export const roofAt = (heights, x, z) =>
  heights[Math.floor((x - cellOf(x) * cellSize) / square) * side + Math.floor((z - cellOf(z) * cellSize) / square)];
