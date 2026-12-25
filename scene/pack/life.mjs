// cut the map into the cells that the game loads around the player. deck/life-file.js says how
// a cell is written, deck/life.js hands it to the systems of the game.
import { cellNumber, cellOf, cellSize } from "../../deck/cells.js";
import { createLife } from "../../deck/life.js";
import { carGap, points, readLife, reach, units } from "../../deck/life-file.js";
import { kinds as fences } from "../../deck/barriers.js";
import { kinds as hung } from "../../deck/wires.js";
import { spots } from "../../deck/furniture.js";
import { polesOf } from "../../deck/poles.js";
import { floor, furniture } from "../../deck/props.js";
import { brim, layers } from "../../deck/map-streets.js";
import { habitat } from "./habitat.mjs";
import { signalDelays } from "./phases.mjs";

// the part of an outline inside a square, side by side.
export function clip(outline, x0, z0, x1, z1) {
  for (const [axis, limit, sign] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) {
    const inside = p => (p[axis] - limit) * sign >= 0, next = [];
    let last = outline.at(-1);
    for (const point of outline) {
      if (inside(point) !== inside(last)) {
        const t = (limit - last[axis]) / (point[axis] - last[axis]);
        next.push(last.map((n, k) => n + (point[k] - n) * t));
      }
      if (inside(point)) next.push(point);
      last = point;
    }
    outline = next;
    if (!outline.length) break;
  }
  return outline;
}

const highway = Math.max(...layers.filter(({ name }) => name === "viaducts").map(({ width }) => width));
const metres = ([a, b], [c, d]) => Math.hypot(c - a, d - b);
// a place on the way from one point to another, in whole centimetres.
const between = (a, b, t) => a.map((n, k) => Math.round((n + (b[k] - n) * t) * 100) / 100);

// the parts of a street, each inside one cell. they meet in the same point, so a driver in one
// cell finds the lane that goes on in the next.
export function pieces(line) {
  const list = [];
  for (let n = 1; n < line.length; n++) {
    const a = line[n - 1], b = line[n], stops = [0, 1];
    for (const k of [0, 1]) {
      const from = a[k] / cellSize, to = b[k] / cellSize;
      for (let edge = Math.floor(Math.min(from, to)) + 1; edge < Math.max(from, to); edge++) stops.push((edge - from) / (to - from));
    }
    stops.sort((p, q) => p - q);
    for (let s = 1; s < stops.length; s++) {
      const [from, to] = [stops[s - 1], stops[s]].map(t => (t === 0 ? a : t === 1 ? b : between(a, b, t)));
      if (metres(from, to) < 0.005) continue;
      const [i, j] = between(from, to, 0.5).map(cellOf), last = list.at(-1);
      if (last?.i === i && last.j === j && last.points.at(-1).join() === from.join()) last.points.push(to);
      else list.push({ i, j, points: [from, to] });
    }
  }
  return list;
}

// a pavement as sections of at most ninety metres. each has its own walkers.
export function sections(line) {
  const spans = [0], list = [];
  for (let n = 1; n < line.length; n++) spans.push(spans[n - 1] + metres(line[n - 1], line[n]));
  const length = spans.at(-1), count = Math.ceil(length / 90);
  const at = s => {
    const n = Math.max(1, spans.findIndex(span => span >= s));
    return between(line[n - 1], line[n], (s - spans[n - 1]) / Math.max(0.001, spans[n] - spans[n - 1]));
  };
  for (let k = 0; k < count; k++) {
    const from = (k * length) / count, to = ((k + 1) * length) / count;
    list.push({
      middle: at((from + to) / 2),
      points: [k ? at(from) : line[0], ...line.filter((_, n) => spans[n] > from + 0.01 && spans[n] < to - 0.01), k + 1 < count ? at(to) : line.at(-1)],
    });
  }
  return list;
}

// the parts of a line inside a box.
export function runs(line, x0, z0, x1, z1) {
  const list = [];
  for (let n = 1; n < line.length; n++) {
    const a = line[n - 1], b = line[n];
    let from = 0, to = 1;
    for (const [p, q, low, high] of [[a[0], b[0], x0, x1], [a[1], b[1], z0, z1]]) {
      if (p === q) {
        if (p < low || p > high) to = -1;
        continue;
      }
      const enter = (low - p) / (q - p), leave = (high - p) / (q - p);
      from = Math.max(from, Math.min(enter, leave));
      to = Math.min(to, Math.max(enter, leave));
    }
    if (from >= to) continue;
    const [start, end] = [from, to].map(t => (t === 0 ? a : t === 1 ? b : between(a, b, t))), last = list.at(-1);
    if (last?.at(-1).join() === start.join()) last.push(end);
    else list.push([start, end]);
  }
  return list;
}

// tables as they go into a file. x and z say from which cell its places count.
export const sheet = (x = 0, z = 0) => ({ x, z, names: [], tables: {} });
export function write({ tables, names, x: i, z: j }, name, row, places) {
  const table = (tables[name] ??= {});
  const put = (key, value) => {
    const corner = (key === "x" ? i : key === "z" ? j : 0) * cellSize;
    (table[key] ??= []).push(Math.round((value - corner) * (units[key] ?? 1)));
  };
  for (let [key, value] of Object.entries(row)) {
    if (typeof value === "string") {
      let at = names.indexOf(value);
      if (at < 0) at = names.push(value) - 1;
      value = at;
    }
    put(key, Number(value));
  }
  if (!places) return;
  put(points, places.length);
  for (const [x, z, y] of places) {
    put("x", x);
    put("z", z);
    if (y !== undefined) put("y", y);
  }
}

// key names the city. crowd(x, z) says how busy a pavement is, one is ordinary. counts are the traffic surveys, and
// viaducts the middle lines of motorways on pillars.
export function cutLife({ key = "toronto-drive", district, footways, planted = {}, raccoons, crowd = () => 1, counts = [], viaducts = [] }) {
  const cells = new Map(), poles = polesOf(key);
  function cell(x, z) {
    const id = cellNumber(x, z);
    if (!cells.has(id)) cells.set(id, sheet(x, z));
    return cells.get(id);
  }
  // a thing with one place belongs to one cell.
  const own = (name, row) => write(cell(cellOf(row.x), cellOf(row.z)), name, row);
  // a thing with a size is in every cell that it reaches.
  function touch(name, x0, z0, x1, z1, row, places) {
    for (let i = cellOf(x0); i <= cellOf(x1); i++) for (let j = cellOf(z0); j <= cellOf(z1); j++) {
      const list = places?.(i * cellSize, j * cellSize);
      if (!places || list.length > 2) write(cell(i, j), name, row, list);
    }
  }
  const { roads = [], buildings = [], water = [], parks = [], barriers = [], wires = [], obstacles = [], props = [] } = district ?? {};
  const { trees = [], parking = [] } = planted;
  const margin = 2 * carGap;
  for (const [name, outlines] of Object.entries({ buildings, water, parks })) for (const outline of outlines) {
    if (outline.length < 3) continue;
    const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
    // a lake is larger than a cell. a house stays whole.
    const whole = name === "buildings";
    touch(name, Math.min(...xs) - margin, Math.min(...zs) - margin, Math.max(...xs) + margin, Math.max(...zs) + margin, {},
      (x, z) => whole ? outline : clip(outline, x - margin, z - margin, x + cellSize + margin, z + cellSize + margin));
  }
  // the discs of a parked car move with it, see deck/parking.js.
  const still = obstacles.filter(([x, z, r]) => r !== 0.99 || !parking.some(([u, v]) => Math.hypot(x - u, z - v) < 1.29));
  for (const [x, z, r] of still) touch("obstacles", x - r, z - r, x + r, z + r, { x, z, r });
  // the simulation knows a prop and a parked car by its number.
  // a pole has one of the looks of its city, and a small thing says when it stands in a park.
  const lookOf = (kind, look) => (poles.kinds.includes(kind) ? poles.number(kind, look) : look === "park");
  props.forEach(({ kind, x, z, angle = 0, side = 1, look, sign = "" }, id) =>
    own("props", { id, kind: furniture.indexOf(kind), x, z, angle, side, look: lookOf(kind, look), sign }));
  // where people can sit or wait, and the way that they look. who uses a thing goes when it falls.
  props.forEach(({ kind, x, z, angle, look }, prop) => {
    for (const [use, along, y, out] of spots[kind] ?? []) {
      const dx = Math.cos(angle), dz = -Math.sin(angle);
      own("spots", { x: x + out * dx - along * dz, y: y + floor(look === "park"), z: z + out * dz + along * dx, dx: -dx, dz: -dz, use, prop });
    }
  });
  parking.forEach(([x, z, angle], id) => own("parking", { id, x, z, angle }));
  // a tree without a kind gets one from the streets of its city, see deck/trees.js.
  for (const [x, z, kind = "", height = 0] of trees) own("trees", { x, z, kind, height });
  if (raccoons) for (const site of habitat(district, footways)) own("raccoons", site);
  for (const { name, one, width, points: line } of roads) for (const { i, j, points: part } of pieces(line)) {
    write(cell(i, j), "streets", { name, one, width }, part);
    // on the map the street also covers a strip of the cells beside it.
    const pad = width / 2 + 2 * brim, xs = part.map(p => p[0]), zs = part.map(p => p[1]);
    for (let u = cellOf(Math.min(...xs) - pad); u <= cellOf(Math.max(...xs) + pad); u++)
      for (let v = cellOf(Math.min(...zs) - pad); v <= cellOf(Math.max(...zs) + pad); v++) {
        if (u === i && v === j) continue;
        const [x, z] = [u * cellSize, v * cellSize];
        for (const run of runs(part, x - pad, z - pad, x + cellSize + pad, z + cellSize + pad)) write(cell(u, v), "brims", { width }, run);
      }
  }
  for (const [kind, height, ...line] of barriers) for (const { i, j, points: part } of pieces(line)) {
    write(cell(i, j), "barriers", { kind: fences.indexOf(kind), height }, part);
  }
  // a wire is in the cell where it starts. it goes when one of the poles that hold it falls.
  for (const [kind, [prop = -1, other = -1], ...line] of wires) {
    for (let from = 0, to; from < line.length - 1; from = to) {
      const [i, j] = [cellOf(line[from][0]), cellOf(line[from][1])];
      for (to = from + 1; to < line.length - 1 && cellOf(line[to][0]) === i && cellOf(line[to][1]) === j;) to++;
      write(cell(i, j), "wires", { kind: hung.indexOf(kind), prop: prop ?? -1, other: other ?? -1 }, line.slice(from, to + 1));
    }
  }
  for (const line of viaducts) {
    const pad = highway / 2 + 2 * brim, xs = line.map(p => p[0]), zs = line.map(p => p[1]);
    for (let u = cellOf(Math.min(...xs) - pad); u <= cellOf(Math.max(...xs) + pad); u++)
      for (let v = cellOf(Math.min(...zs) - pad); v <= cellOf(Math.max(...zs) + pad); v++) {
        const [x, z] = [u * cellSize, v * cellSize];
        for (const run of runs(line, x - pad, z - pad, x + cellSize + pad, z + cellSize + pad)) write(cell(u, v), "viaducts", {}, run);
      }
  }
  for (const line of footways?.walks ?? []) for (const { middle: [x, z], points: part } of sections(line)) {
    write(cell(cellOf(x), cellOf(z)), "paths", { from: 0, to: 0, density: crowd(x, z) }, part);
  }
  for (const [a, b, first, last] of footways?.crossings ?? []) {
    const [x, z] = between(a, b, 0.5);
    write(cell(cellOf(x), cellOf(z)), "paths", { from: first, to: last, density: crowd(x, z) }, [a, b]);
  }
  // a light that falls takes its lamps with it.
  const heads = props.flatMap((prop, id) => prop.kind === "signal" ? poles.heads(prop).map(head => ({ ...head, prop: id })) : []);
  const near = (name, row) => touch(name, row.x - reach[name], row.z - reach[name], row.x + reach[name], row.z + reach[name], row);
  signalDelays(roads, heads).forEach((delay, i) => {
    const { x, y, z, dx, dz, flat, prop } = heads[i];
    near("signals", { x, y, z, dx, dz, flat, delay, prop });
  });
  for (const [x, z, year, rate, morning, evening] of counts) near("counts", { x, z, year, rate, morning, evening });
  return [...cells.values()];
}

// the tables of one cell for a file. the numbers become steps from one to the next.
export function packTables({ names, tables }) {
  const steps = list => list.map((n, i) => n - (list[i - 1] ?? 0));
  return {
    ...(names.length && { names }),
    ...Object.fromEntries(Object.entries(tables).map(([name, columns]) =>
      [name, Object.fromEntries(Object.entries(columns).map(([key, list]) => [key, steps(list)]))])),
  };
}
export const writeLife = (life) => JSON.stringify(packTables(life));

// the life of a whole map at once, for tools and tests. the game never does this.
export function openLife(map) {
  const life = createLife();
  for (const cell of cutLife(map)) life.add(readLife(writeLife(cell), cell.x, cell.z));
  return life;
}
