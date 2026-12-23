// read what stands, grows and lives in one cell. scene/pack/life.mjs writes it.
//
// a file is a set of tables, and a table is a set of columns. every column is a list of whole
// numbers, each written as the step from the last one. places count centimetres from the corner
// of the cell, so a number comes back exactly as the map has it.
import { tiles } from "./cell-file.js";
import { cellSize } from "./cells.js";

// how many units make a metre, a radian or one. a column that is not here counts things.
export const units = {
  x: 100, y: 100, z: 100, r: 1000, width: 100, from: 100, to: 100, angle: 1e6, dx: 1e4, dz: 1e4, density: 1000,
  left: 100, right: 100, rise: 100, u: 100, v: 100, along: 100, half: 1000,
};
// a table with this column has rows of several points. it says how many each row has.
export const points = "points";

// metres from which a driver watches a traffic light, and around a survey that it speaks for.
// these stand in every cell that they reach, so one cell answers for any place inside it.
export const reach = { signals: 72, counts: 190 };

// metres that a car needs beside a wall, see openGround in deck/spatial.js.
export const carGap = 1.2;
// what stands in the way is sorted into tiles of this size.
export const lifeTile = 32;

function column(name, steps, x, z) {
  const unit = units[name] ?? 1, list = new Float64Array(steps.length);
  let sum = (name === "x" ? x : name === "z" ? z : 0) * cellSize * unit;
  for (let i = 0; i < steps.length; i++) list[i] = (sum += steps[i]) / unit;
  return list;
}

// say in which tiles of the cell every row of a table lies. box gives its edges. a row that
// only reaches into the next cell is in no tile here.
function sorted(table, count, x, z, box) {
  const left = x * cellSize, top = z * cellSize, boxes = [], rows = [];
  for (let i = 0; i < count; i++) {
    const [x0, z0, x1, z1] = box(i);
    if (x1 < left || z1 < top || x0 > left + cellSize || z0 > top + cellSize) continue;
    rows.push(i);
    boxes.push(x0 - left, z0 - top, x1 - left, z1 - top);
  }
  const { first, items } = tiles(boxes, lifeTile);
  return Object.assign(table, { first, items: items.map(i => rows[i]) });
}

// where the points of each row start, and the box around them.
export function lines(table) {
  const { x, z, count } = table, start = new Uint32Array(count + 1), box = new Float64Array(count * 4);
  for (let i = 0; i < count; i++) {
    const from = start[i], to = (start[i + 1] = from + table.points[i]);
    const xs = x.subarray(from, to), zs = z.subarray(from, to);
    box.set([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], i * 4);
  }
  return Object.assign(table, { start, box });
}

// the points of one row.
export function line({ x, z, start }, i) {
  return Array.from({ length: start[i + 1] - start[i] }, (_, k) => [x[start[i] + k], z[start[i] + k]]);
}

// floor plans close around: the walls of all of them, and the plans near each tile.
function plans(table, x, z) {
  const { x: px, z: pz, start, box, count } = lines(table), walls = [];
  for (let i = 0; i < count; i++) {
    for (let j = start[i + 1] - 1, k = start[i]; k < start[i + 1]; j = k++) {
      const length = Math.hypot(px[k] - px[j], pz[k] - pz[j]);
      if (length > 0.001) walls.push(px[j], pz[j], (px[k] - px[j]) / length, (pz[k] - pz[j]) / length, length);
    }
  }
  sorted(table, count, x, z, i => {
    const [x0, z0, x1, z1] = box.subarray(i * 4, i * 4 + 4);
    return [x0 - carGap, z0 - carGap, x1 + carGap, z1 + carGap];
  });
  return walls;
}

// the bare tables. the lists of a whole city are written the same way, from the middle of the map.
export const readTables = (text, x, z) => openTables(JSON.parse(text), x, z);
export function openTables({ names = [], ground = "", ...sheets }, x = 0, z = 0) {
  // what the simulation knows of the cell stays as it is, see deck/map-supply.js.
  const tables = { names, ground };
  for (const [name, columns] of Object.entries(sheets)) {
    const table = Object.fromEntries(Object.entries(columns).map(([key, steps]) => [key, column(key, steps, x, z)]));
    tables[name] = Object.assign(table, { count: (table[points] ?? Object.values(table)[0]).length });
  }
  return tables;
}

export function readLife(text, x, z) {
  const life = { x, z, ...readTables(text, x, z) };
  // a camera, a walker or a lamp that falls asks what stands around it.
  const { buildings, water, obstacles, props, raccoons, signals } = life;
  if (buildings) {
    const data = Float64Array.from(plans(buildings, x, z));
    life.walls = sorted({ data }, data.length / 5, x, z, i => {
      const [ax, az, tx, tz, length] = data.subarray(i * 5, i * 5 + 5), bx = ax + tx * length, bz = az + tz * length;
      return [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
    });
  }
  if (water) plans(water, x, z);
  const round = (table, radius) => table && sorted(table, table.count, x, z, i => {
    const r = radius(i);
    return [table.x[i] - r, table.z[i] - r, table.x[i] + r, table.z[i] + r];
  });
  round(obstacles, i => obstacles.r[i]);
  round(props, () => 0);
  round(raccoons, () => 0);
  round(signals, () => reach.signals);
  for (const name of ["streets", "paths", "parks", "brims", "viaducts"]) if (life[name]) lines(life[name]);
  return life;
}
