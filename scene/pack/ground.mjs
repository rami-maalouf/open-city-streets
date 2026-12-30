// what the simulation knows of one cell: walls, shores, parks, poles, parked cars and streets.
// logic/src/ground.rs reads these bytes.
//
// a shape is in every cell that it reaches, so a question about one place needs one block.
// places are whole centimetres, each written as the step from the last one.
import { cellNumber, cellOf, cellSize } from "../../deck/cells.js";
import { thick } from "../../deck/barriers.js";
import { fixed } from "../../deck/furniture.js";
import { furniture } from "../../deck/props.js";

// metres around a car or a walker in which a shape can matter to them.
export const gap = 4;
// radii, widths and angles are whole thousandths.
const fine = 1000, coarse = 100;

export function writer() {
  const bytes = [];
  // small numbers take one byte, and most steps two.
  function number(n) {
    if (!Number.isInteger(n) || Math.abs(n) > 2 ** 30) throw Error("not a step on the map: " + n);
    let rest = n < 0 ? -2 * n - 1 : 2 * n;
    do {
      bytes.push(rest % 128 + (rest > 127 ? 128 : 0));
      rest = Math.floor(rest / 128);
    } while (rest);
  }
  let x = 0, z = 0;
  return {
    bytes, number,
    exact(value, unit) {
      const n = Math.round(value * unit);
      if (Math.abs(n / unit - value) > 1e-6) throw Error("the map is finer than a block: " + value);
      number(n);
    },
    // go to a place, and write how far it is.
    go(px, pz) {
      const [u, v] = [px, pz].map(value => Math.round(value * coarse));
      if (Math.hypot(u / coarse - px, v / coarse - pz) > 1e-6) throw Error("the map is finer than a block: " + [px, pz]);
      number(u - x);
      number(v - z);
      [x, z] = [u, v];
    },
    from(i, j) { [x, z] = [i * cellSize * coarse, j * cellSize * coarse]; },
  };
}

// the cells that the map covers. nobody drives or flies into a building beyond them.
export const within = ([north, east, south, west]) => ({ x, z }) =>
  x >= cellOf(north) && x <= cellOf(south) && z >= cellOf(east) && z <= cellOf(west);

// a fence or a wall stops a car like a house: a thin box along each of its straight pieces.
const boxes = ([kind, , ...line]) => line.slice(1).flatMap(([x, z], i) => {
  const [u, v] = line[i], long = Math.hypot(x - u, z - v), half = thick[kind] / 2;
  if (long < 0.05) return [];
  const [a, b] = [(-half * (z - v)) / long, (half * (x - u)) / long];
  return [[[u + a, v + b], [x + a, z + b], [x - a, z - b], [u - a, v - b]].map((p) => p.map((n) => Math.round(n * coarse) / coarse))];
});

// district.json and the parked cars of planted.json as blocks: { x, z, bytes }.
export function cutBlocks(district, parking = []) {
  const cells = new Map();
  const table = () => ({ faces: [], parks: [], obstacles: [], props: [], parking: [], roads: [] });
  function touch(kind, x0, z0, x1, z1, shape) {
    for (let i = cellOf(x0 - gap); i <= cellOf(x1 + gap); i++) for (let j = cellOf(z0 - gap); j <= cellOf(z1 + gap); j++) {
      const id = cellNumber(i, j);
      if (!cells.has(id)) cells.set(id, { x: i, z: j, ...table() });
      cells.get(id)[kind].push(shape);
    }
  }
  const { bounds, buildings, water = [], parks = [], barriers = [], obstacles, props, roads } = district;
  for (const [kind, outlines] of [["faces", [...buildings, ...water, ...barriers.flatMap(boxes)]], ["parks", parks]]) for (const outline of outlines) {
    if (outline.length < 3) throw Error("missing polygon vertices");
    const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
    touch(kind, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), outline);
  }
  // the scene exporter stores three circles around each parked car. they move with the car,
  // so verify them here and leave them out.
  const cars = new Set();
  for (const [x, z, angle] of parking) for (const offset of [-1.27, 0, 1.27]) {
    const id = obstacles.findIndex(([u, v, r], n) =>
      r === 0.99 && !cars.has(n) && Math.hypot(u - x + Math.sin(angle) * offset, v - z + Math.cos(angle) * offset) < 0.02);
    if (id < 0) throw Error("parked car does not match the map at " + [x, z]);
    cars.add(id);
  }
  obstacles.forEach(([x, z, r], n) => {
    if (r <= 0) throw Error("invalid obstacle radius");
    if (!cars.has(n)) touch("obstacles", x - r, z - r, x + r, z + r, [x, z, r]);
  });
  props.forEach(({ kind, x, z, look }, id) => {
    if (!furniture.includes(kind)) throw Error("unknown breakable kind " + kind);
    if (!fixed.has(kind) && !fixed.has(look)) touch("props", x, z, x, z, [id, x, z, furniture.indexOf(kind)]);
  });
  parking.forEach(([x, z, angle], id) => touch("parking", x, z, x, z, [id, x, z, angle]));
  for (const { name, width, points } of roads) {
    if (!(width > 0) || points.length < 2) throw Error("invalid road " + name);
    const half = width / 2;
    for (let i = 1; i < points.length; i++) {
      const [x, z] = points[i - 1], [u, v] = points[i];
      if (Math.hypot(x - u, z - v) <= 0.01) continue;
      touch("roads", Math.min(x, u) - half, Math.min(z, v) - half, Math.max(x, u) + half, Math.max(z, v) + half, [x, z, u, v, half]);
    }
  }
  return [...cells.values()].filter(within(bounds)).map(({ x, z, ...kinds }) => ({ x, z, bytes: block(x, z, kinds) }));
}

export function block(i, j, { faces, parks, obstacles, props, parking, roads }) {
  const { bytes, number, exact, go, from } = writer();
  for (const outlines of [faces, parks]) {
    from(i, j);
    number(outlines.length);
    for (const outline of outlines) {
      number(outline.length);
      for (const [x, z] of outline) go(x, z);
    }
  }
  from(i, j);
  number(obstacles.length);
  for (const [x, z, r] of obstacles) {
    go(x, z);
    exact(r, fine);
  }
  for (const things of [props, parking]) {
    let last = 0;
    from(i, j);
    number(things.length);
    for (const [id, x, z, value] of things) {
      number(id - last);
      last = id;
      go(x, z);
      // the kind of a prop, or the direction of a car.
      if (things === props) number(value);
      else number(Math.round(value * fine));
    }
  }
  from(i, j);
  number(roads.length);
  for (const [x, z, u, v, half] of roads) {
    go(x, z);
    go(u, v);
    exact(half, fine);
  }
  return Uint8Array.from(bytes);
}

// blocks one after the other, for a program that carries them: x, z, size and bytes of each.
export function shelf(blocks) {
  const size = blocks.reduce((sum, { bytes }) => sum + 8 + bytes.length, 0), out = new Uint8Array(size), view = new DataView(out.buffer);
  let at = 0;
  for (const { x, z, bytes } of blocks) {
    view.setInt16(at, x, true);
    view.setInt16(at + 2, z, true);
    view.setUint32(at + 4, bytes.length, true);
    out.set(bytes, at + 8);
    at += 8 + bytes.length;
  }
  return out;
}
