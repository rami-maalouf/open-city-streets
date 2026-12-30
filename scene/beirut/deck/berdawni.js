// the shape of the berdawni: how deep it lies, where the ground opens for it, and the stone around it. nothing here
// knows about pictures or the card, so the tests can walk along it.
import { ShapeUtils, Vector2 } from "./three.js";

// the river counts as a section every so many metres, and it is built in squares of this size.
const step = 2.5, square = 256;
// the water lies below the lower bank by this much, and it falls by no more than this for each metre.
const deep = 1.35, steepest = 0.2;
// a low wall beside the river: half its width, its height, and how far its cap reaches over it.
const thick = 0.23, tall = 0.9, cap = 0.13, lip = 0.05;
// the ground ends inside that wall.
const beyond = 0.25;
export const kinds = { wall: 0, cap: 1, deck: 2, dark: 3 };

// a line of places with the way along it and the direction across it. at a bend that is as long as the corner needs.
export function trace(points) {
  const line = points.map(([x, z], i) => {
    const [a, b] = points[Math.max(i - 1, 0)], [c, d] = points[Math.min(i + 1, points.length - 1)];
    const before = Math.atan2(z - b, x - a), after = Math.atan2(d - z, c - x);
    let bend = i && i < points.length - 1 ? after - before : 0;
    bend = Math.atan2(Math.sin(bend), Math.cos(bend));
    const mean = (i ? before : after) + bend / 2, long = 1 / Math.max(0.5, Math.cos(bend / 2));
    return { x, z, nx: -Math.sin(mean) * long, nz: Math.cos(mean) * long, s: i ? Math.hypot(x - a, z - b) : 0 };
  });
  for (let i = 1; i < line.length; i++) line[i].s += line[i - 1].s;
  return line;
}
// the same line in short pieces, from one place to another.
export function pieces(line, from = 0, to = line.at(-1).s, long = step) {
  const at = (s, i) => {
    const a = line[i - 1], b = line[i], t = (s - a.s) / (b.s - a.s || 1), mix = (k) => a[k] + (b[k] - a[k]) * t;
    return { x: mix("x"), z: mix("z"), nx: mix("nx"), nz: mix("nz"), s };
  };
  const out = [];
  for (let i = 1; i < line.length; i++) {
    const a = Math.max(from, line[i - 1].s), b = Math.min(to, line[i].s);
    if (b <= a) continue;
    const count = Math.ceil((b - a) / long);
    for (let k = 0; k < count; k++) out.push(at(a + ((b - a) * k) / count, i));
    if (b === to || i === line.length - 1) out.push(at(b, i));
  }
  return out;
}
export const aside = (p, metres) => [p.x + p.nx * metres, p.z + p.nz * metres];

// the whole river with its two banks and its water. the ground goes up and down along it, but water only falls.
export function sections({ width, course }, height) {
  const list = pieces(trace(course));
  for (const [i, p] of list.entries()) {
    p.left = height(...aside(p, -width / 2));
    p.right = height(...aside(p, width / 2));
    p.level = Math.min(p.left, p.right) - deep;
    if (i) p.level = Math.min(p.level, list[i - 1].level - 0.002 * (p.s - list[i - 1].s));
  }
  for (let i = list.length - 2; i >= 0; i--) list[i].level = Math.min(list[i].level, list[i + 1].level + steepest * (list[i + 1].s - list[i].s));
  for (let i = 0; i < list.length; i++) {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += list[Math.max(0, Math.min(list.length - 1, i + k))].level;
    list[i].water = sum / 11;
  }
  return list;
}
export const isOpen = ({ open }, s) => open.some(([a, b]) => s >= a && s <= b);

// a small picture of the ground around the river: how far each place is from the edge of the opening. a half is the
// edge. `at` is its corner in the east and the north, and one over its two sides.
export function opening({ width, course, open }, fine = 3) {
  const edge = width / 2 + beyond, far = 8, margin = 24;
  const [south, west] = [0, 1].map((k) => course.map((p) => p[k])), [x0, z0] = [Math.min(...south) - margin, Math.min(...west) - margin];
  const rows = Math.ceil((Math.max(...south) + margin - x0) / fine), cols = Math.ceil((Math.max(...west) + margin - z0) / fine);
  const data = new Uint8Array(rows * cols).fill(255), line = trace(course);
  for (const [from, to] of open) {
    const span = pieces(line, from, to, 1e4);
    for (let i = 1; i < span.length; i++) {
      const a = span[i - 1], b = span[i], dx = b.x - a.x, dz = b.z - a.z, long = Math.hypot(dx, dz), reach = edge + far + fine;
      const cell = (v, o) => Math.floor((v - o) / fine);
      for (let r = cell(Math.min(a.x, b.x) - reach, x0); r <= cell(Math.max(a.x, b.x) + reach, x0); r++)
        for (let c = cell(Math.min(a.z, b.z) - reach, z0); c <= cell(Math.max(a.z, b.z) + reach, z0); c++) {
          const px = x0 + (r + 0.5) * fine - a.x, pz = z0 + (c + 0.5) * fine - a.z, t = (px * dx + pz * dz) / long, on = Math.max(0, Math.min(long, t));
          let away = Math.hypot(px - (dx / long) * on, pz - (dz / long) * on);
          // it ends straight where the river goes below the ground.
          if (i === 1) away = Math.max(t < 0 ? 0 : away, edge - t);
          if (i === span.length - 1) away = Math.max(t > long ? 0 : away, edge + t - long);
          const k = r * cols + c;
          data[k] = Math.min(data[k], Math.max(0, Math.min(255, Math.round(127.5 * (1 + (away - edge) / far)))));
        }
    }
  }
  return { data, rows, cols, at: [z0, x0, 1 / (cols * fine), 1 / (rows * fine)] };
}

// what stands or flows in each square: pairs of sections, pairs of places on a wall, decks and the ends of tunnels.
export function squares(river, height) {
  const map = new Map(), all = sections(river, height);
  const near = (x, z) => {
    const i = Math.floor(x / square), j = Math.floor(z / square), id = i + "," + j;
    if (!map.has(id)) map.set(id, { x: (i + 0.5) * square, z: (j + 0.5) * square, banks: [], walls: [], decks: [], mouths: [] });
    return map.get(id);
  };
  const long = all.at(-1).s;
  for (const [from, to] of river.open) {
    const span = all.filter(({ s }) => s >= from - step && s <= to + step);
    for (let i = 1; i < span.length; i++) near(span[i].x, span[i].z).banks.push([span[i - 1], span[i]]);
    for (const s of [from, to]) {
      const p = all.reduce((best, q) => (Math.abs(q.s - s) < Math.abs(best.s - s) ? q : best));
      near(p.x, p.z).mouths.push([p, s < (from + to) / 2 ? 1 : -1, s > 1 && s < long - 1]);
    }
  }
  for (const flat of river.walls) {
    const points = Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]), line = pieces(trace(points));
    for (let i = 1; i < line.length; i++) near(line[i].x, line[i].z).walls.push([line[i - 1], line[i], i === 1, i === line.length - 1]);
  }
  for (const flat of river.decks) near(flat[0], flat[1]).decks.push(flat);
  return [...map.values()];
}

// the stone of a square as corners around its middle. four numbers say what a corner is: metres along and up, how
// high it stands above the water, and its kind.
export function masonry({ x, z, banks, walls, decks, mouths }, width, height) {
  const position = [], stone = [], index = [];
  const quad = (corners, kind) => {
    const k = position.length / 3;
    for (const [px, py, pz, u, v, wet = 9] of corners) {
      position.push(px - x, py, pz - z);
      stone.push(u, v, wet, kind);
    }
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const half = width / 2;
  for (const [a, b] of banks)
    for (const side of [-1, 1]) {
      const at = (p, up) => {
        const [px, pz] = aside(p, side * half), y = up ? (side < 0 ? p.left : p.right) + 0.1 : p.water - 0.6;
        return [px, y, pz, p.s, y, y - p.water];
      };
      quad([at(a, 0), at(b, 0), at(b, 1), at(a, 1)], kinds.wall);
    }
  for (const [a, b, first, last] of walls) {
    const at = (p, out, up, u = p.s) => {
      const [px, pz] = aside(p, out), y = height(p.x, p.z) + up;
      return [px, y, pz, u, y];
    };
    const wide = thick + lip;
    for (const side of [-1, 1]) {
      const face = (out, low, high, kind) => quad([at(a, side * out, low), at(b, side * out, low), at(b, side * out, high), at(a, side * out, high)], kind);
      face(thick, -0.6, tall - cap, kinds.wall);
      face(wide, tall - cap, tall, kinds.cap);
    }
    for (const up of [tall - cap, tall]) quad([at(a, -wide, up, a.s), at(b, -wide, up, b.s), at(b, wide, up, b.s), at(a, wide, up, a.s)], kinds.cap);
    for (const p of [first && a, last && b]) {
      if (!p) continue;
      quad([at(p, -thick, -0.6, 0), at(p, thick, -0.6, 2 * thick), at(p, thick, tall - cap, 2 * thick), at(p, -thick, tall - cap, 0)], kinds.wall);
      quad([at(p, -wide, tall - cap, 0), at(p, wide, tall - cap, 0), at(p, wide, tall, 0), at(p, -wide, tall, 0)], kinds.cap);
    }
  }
  for (const flat of decks) {
    const ring = Array.from({ length: flat.length / 2 }, (_, i) => new Vector2(flat[2 * i], flat[2 * i + 1]));
    const at = (p, down) => [p.x, height(p.x, p.y) - down, p.y, p.x, p.y];
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length];
      quad([at(a, 0.6), at(b, 0.6), at(b, 0.06), at(a, 0.06)], kinds.deck);
    }
    for (const [a, b, c] of ShapeUtils.triangulateShape(ring, []))
      for (const down of [0.06, 0.6]) quad([ring[a], ring[b], ring[c], ring[c]].map((p) => at(p, down)), kinds.deck);
  }
  for (const [p, way, tunnel] of mouths) {
    // the end of the opening: a beam of stone, and the dark of the tunnel below it.
    const inside = 0.12 * way, dx = p.nz * inside, dz = -p.nx * inside;
    const at = (side, y) => {
      const [px, pz] = aside(p, side * half);
      return [px + dx, y, pz + dz, side * half, y, y - p.water];
    };
    const [left, right] = [p.left + 0.1, p.right + 0.1], beam = tunnel ? Math.min(left, right) - 0.62 : p.water - 0.6;
    quad([at(-1, beam), at(1, beam), at(1, right), at(-1, left)], kinds.wall);
    if (tunnel) quad([at(-1, p.water - 0.6), at(1, p.water - 0.6), at(1, beam), at(-1, beam)], kinds.dark);
  }
  return { position: new Float32Array(position), stone: new Float32Array(stone), index: new Uint32Array(index) };
}

// the water of a square: its corners, and for each the way down the river and across it.
export function surface({ x, z, banks }, width) {
  const position = [], flow = [], index = [];
  for (const pair of banks) {
    const k = position.length / 3;
    for (const p of pair)
      for (const side of [-1, 1]) {
        const [px, pz] = aside(p, side * (width / 2 + 0.05));
        position.push(px - x, p.water, pz - z);
        flow.push(p.s, (side * width) / 2, (pair[0].water - pair[1].water) / (pair[1].s - pair[0].s || 1));
      }
    index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  return { position: new Float32Array(position), flow: new Float32Array(flow), index: new Uint32Array(index) };
}
