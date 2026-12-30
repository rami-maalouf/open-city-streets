// the stone of sidon: walls along the outlines of the map, domes, minarets, the castle in the sea and what stands
// along the water. nothing here knows about pictures or the card, so the tests can look at every corner.
import { ShapeUtils, Vector2 } from "./three.js";

export const square = 256;
export const kinds = {
  rough: 0, house: 1, blind: 2, roof: 3, paving: 4, wood: 5, smooth: 6, tiles: 7, bronze: 8, dark: 9, rock: 10, white: 11, dome: 12, hall: 13, paint: 14, steel: 15,
  render: 16, glass: 17, slats: 18, solar: 19, coat: 20,
  // these have a colour of their own instead of a tone, and some a second one. see tint.
  wall: 21, cloth: 22, plain: 23, shutter: 24, bars: 25, mesh: 26, clad: 27,
};
// a colour as one number for the card, with five bits for each part of it.
export const tint = (hex) => [19, 11, 3].reduce((sum, k) => sum * 32 + ((parseInt(hex.slice(1), 16) >> k) & 31), 0);
const storey = 3.3;

// the same number for the same place, between nought and one.
export function luck(a, b = 0) {
  const n = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return n - Math.floor(n);
}
export const pairs = (flat) => Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);
export function within([x, z], ring) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) odd = !odd;
  }
  return odd;
}
const middle = (ring) => ring.reduce(([a, b], [x, z]) => [a + x / ring.length, b + z / ring.length], [0, 0]);

// a heap of faces around a middle. each corner knows how far it lies along its wall and above the ground, a tone,
// its kind, how long and how high its wall is, and how much of the light of the lamps at night it gets.
export function quarry(x0, z0) {
  const position = [], stone = [], wall = [], index = [];
  const put = ([x, y, z, u, v], { kind = 0, tone = 0.5, long = 0, top = 0, glow = 0 }) => {
    position.push(x - x0, y, z - z0);
    stone.push(u, v, tone, kind);
    wall.push(long, top, glow);
    return position.length / 3 - 1;
  };
  const face = (corners, look) => {
    const first = put(corners[0], look);
    let last = put(corners[1], look);
    for (const corner of corners.slice(2)) {
      const next = put(corner, look);
      index.push(first, last, next);
      last = next;
    }
  };
  // a flat piece at one height, or on a slope.
  function plate(ring, holes, y, look, along = (x, z) => [x, z]) {
    const at = typeof y === "function" ? y : () => y, all = [ring, ...holes].map((r) => r.map(([x, z]) => new Vector2(x, z)));
    const points = all.flat();
    for (const triangle of ShapeUtils.triangulateShape(all[0], all.slice(1))) face(triangle.map((k) => [points[k].x, at(points[k].x, points[k].y), points[k].y, ...along(points[k].x, points[k].y)]), look);
  }
  // walls along rings from one height to another. a ruin has a broken edge.
  function extrude(rings, low, high, look = {}) {
    const { marks, ragged = 0, foot = () => low, roof = kinds.roof, parapet = 0, ceiling } = look;
    for (const [n, ring] of rings.entries()) {
      let run = 0;
      for (const [i, a] of ring.entries()) {
        const b = ring[(i + 1) % ring.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (long < 0.02) continue;
        const base = foot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), hidden = marks?.[n]?.[i] === "1";
        const own = { ...look, kind: hidden && look.kind === kinds.house ? kinds.blind : look.kind, long, top: high - base }, steps = ragged ? Math.ceil(long / 1.1) : 1;
        const from = ragged || look.kind === kinds.rough ? run : 0;
        for (let k = 0; k < steps; k++) {
          const s = (k * long) / steps, t = ((k + 1) * long) / steps, at = (d) => [a[0] + ((b[0] - a[0]) * d) / long, a[1] + ((b[1] - a[1]) * d) / long];
          const up = high - (ragged ? ragged * Math.floor(4 * luck(Math.round(a[0] * 3 + b[1] * 7), k)) / 4 : 0), [p, q] = [at(s), at(t)];
          face([[p[0], low, p[1], from + s, low - base], [q[0], low, q[1], from + t, low - base], [q[0], up, q[1], from + t, up - base], [p[0], up, p[1], from + s, up - base]], own);
        }
        run += long;
      }
    }
    if (roof !== null) plate(rings[0], rings.slice(1), high - parapet - ragged * 0.8, { ...look, kind: roof });
    if (ceiling) plate(rings[0], rings.slice(1), low, { ...look, kind: kinds.blind });
  }
  // a box by its middle, its sides and its turn.
  const corners = (x, z, w, d, turn) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [x + (a * w * c - b * d * s) / 2, z + (a * w * s + b * d * c) / 2]);
  };
  const box = (x, z, w, d, turn, low, high, look = {}) => extrude([corners(x, z, w, d, turn)], low, high, { roof: look.kind ?? 0, ...look });
  // a shape that is round, or has so many sides. its outline is a list of radii and heights.
  function lathe(x, z, y, outline, sides, look = {}, turn = 0) {
    const at = ([r, h], k) => {
      const angle = turn + (k * 2 * Math.PI) / sides;
      return [x + r * Math.cos(angle), y + h, z + r * Math.sin(angle), (k * 2 * Math.PI * Math.max(outline[0][0], 0.6)) / sides, y + h - (look.ground ?? y)];
    };
    for (let i = 1; i < outline.length; i++)
      for (let k = 0; k < sides; k++) {
        const own = { ...look, kind: outline[i][2] ?? look.kind }, [a, b] = [outline[i - 1], outline[i]];
        if (!b[0]) face([at(a, k), at(a, k + 1), at(b, k)], own);
        else if (!a[0]) face([at(a, k), at(b, k + 1), at(b, k)], own);
        else face([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], own);
      }
  }
  // a thick wall from one place to another, with a pointed arch in it where somebody walks or the water flows.
  function arched(a, b, thick, low, top, openings, look = {}) {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / long, dz = (b[1] - a[1]) / long, stops = new Set([0, long]);
    for (let s = 0; s < long; s += 0.9) stops.add(s);
    for (const { at, wide } of openings) for (let k = -8; k <= 8; k++) stops.add(Math.max(0, Math.min(long, at + (wide / 2) * Math.sin((k * Math.PI) / 16))));
    const line = [...stops].sort((p, q) => p - q), over = (s) => {
      for (const { at, wide, spring, rise, blunt = 0.62 } of openings) {
        const t = Math.abs(s - at) / (wide / 2);
        if (t < 0.999) return low + spring + rise * (1 - t ** (1 / blunt)) ** blunt;
      }
      return low;
    };
    const p = (s, side, y) => [a[0] + dx * s - (dz * side * thick) / 2, y, a[1] + dz * s + (dx * side * thick) / 2, s, y - (look.ground ?? low)];
    for (let i = 1; i < line.length; i++) {
      const [s, t] = [line[i - 1], line[i]];
      if (t - s < 1e-4) continue;
      const mid = (s + t) / 2, high = typeof top === "function" ? top(mid) : top, open = over(mid) > low;
      const [u, v] = open ? [Math.max(over(s), over(s + 1e-3)), Math.max(over(t), over(t - 1e-3))] : [low, low];
      for (const side of [-1, 1]) face([p(s, side, u), p(t, side, v), p(t, side, high), p(s, side, high)], look);
      // the stones on top lie across it.
      face([[s, -1], [t, -1], [t, 1], [s, 1]].map(([d, side]) => [...p(d, side, high).slice(0, 3), (side * thick) / 2, d]), { ...look, kind: look.roof ?? look.kind });
      if (open) face([p(s, -1, u), p(t, -1, v), p(t, 1, v), p(s, 1, u)], look);
      // the sides of the opening, the steps of a ruin and the ends of the wall.
      for (const [d, e] of [[s, mid], [t, mid]]) {
        const next = d === s ? line[i - 2] : line[i + 1], beyond = next === undefined ? low - 1 : typeof top === "function" ? top((d + next) / 2) : top;
        if (beyond < high - 0.01) face([p(d, -1, Math.max(beyond, low)), p(d, 1, Math.max(beyond, low)), p(d, 1, high), p(d, -1, high)], look);
        if (!open && next !== undefined && over((d + next) / 2) > low) face([p(d, -1, low), p(d, 1, low), p(d, 1, over(d + (next - d) * 0.001)), p(d, -1, over(d + (next - d) * 0.001))], look);
      }
    }
  }
  // the dark of a window or a vault, a hand in front of its wall.
  function gap(x, z, turn, low, wide, high, look = { kind: kinds.dark }) {
    const c = Math.cos(turn), s = Math.sin(turn), points = [[-wide / 2, 0], [wide / 2, 0]], spring = Math.max(high - 0.75 * wide, high * 0.3);
    for (let k = 6; k >= -6; k--) points.push([(k / 6) * (wide / 2), spring + (high - spring) * (1 - Math.abs(k / 6) ** 1.6) ** 0.62]);
    face(points.map(([u, v]) => [x + c * u, low + v, z + s * u, u, v]), look);
  }
  // a stone that has lain in the sea for a long time.
  const ball = [[0, 1, 0], [0.89, 0.45, 0], [0.28, 0.45, 0.85], [-0.72, 0.45, 0.53], [-0.72, 0.45, -0.53], [0.28, 0.45, -0.85], [0.72, -0.45, 0.53], [-0.28, -0.45, 0.85], [-0.89, -0.45, 0], [-0.28, -0.45, -0.85], [0.72, -0.45, -0.53]];
  const sides = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5], [0, 5, 1], [1, 6, 2], [2, 7, 3], [3, 8, 4], [4, 9, 5], [5, 10, 1], [6, 7, 2], [7, 8, 3], [8, 9, 4], [9, 10, 5], [10, 6, 1]];
  function rock(x, y, z, size, flat = 0.7) {
    const seed = luck(x, z), turn = seed * 6.3, c = Math.cos(turn), s = Math.sin(turn), look = { kind: kinds.rock, tone: luck(z, x) };
    const first = ball.map(([a, b, d], k) => {
      const r = size * (0.72 + 0.5 * luck(k + seed * 90, 3)), p = [x + r * (a * c - d * s), y + r * b * flat, z + r * (a * s + d * c)];
      return put([...p, p[0] + p[2], p[1]], look);
    })[0];
    for (const [a, b, d] of sides) index.push(first + a, first + b, first + d);
  }
  return {
    face, plate, extrude, corners, box, lathe, arched, gap, rock,
    done: () => ({ position: new Float32Array(position), stone: new Float32Array(stone), wall: new Float32Array(wall), index: new Uint32Array(index) }),
  };
}

const area = (ring) => Math.abs(ring.reduce((sum, [a, b], i) => sum + a * ring[(i + 1) % ring.length][1] - b * ring[(i + 1) % ring.length][0], 0)) / 2;

// one house of the old city. a lane may run below it, so it comes in pieces of different heights.
export function house(q, [low, top, tone, loops], height) {
  const rings = loops.map(([flat]) => pairs(flat)), marks = loops.map(([, m]) => m), [x, z] = middle(rings[0]);
  const ground = rings[0].reduce((sum, p) => sum + height(...p), 0) / rings[0].length, deep = Math.min(...rings[0].map((p) => height(...p))) - 0.5;
  const look = { kind: kinds.house, tone: tone / 256, marks, foot: height, parapet: 0.75 };
  const whole = low > 0 || top > 4;
  q.extrude(rings, low ? ground + low : deep, ground + top, { ...look, roof: whole ? kinds.roof : null, ceiling: low > 0 });
  if (!whole || !within([x, z], rings[0]) || rings.slice(1).some((r) => within([x, z], r))) return;
  // tanks, a shed over the stairs and now and then a new room of concrete blocks.
  const size = area(rings[0]), y = ground + top - 0.75, n = luck(tone, x);
  if (size > 55 && n < 0.7) q.box(x, z, 2.4, 3.2, n * 6, y, y + 2.3, { kind: kinds.blind, tone: 0.9 - 0.4 * n, roof: kinds.roof });
  for (let k = 0; k < Math.min(3, size / 60); k++) {
    const angle = 6.3 * luck(k, tone + 9), r = Math.min(3.4, Math.sqrt(size) * 0.28), p = [x + r * Math.cos(angle), z + r * Math.sin(angle)];
    if (within(p, rings[0])) q.lathe(...p, y, [[0.55, 0.35], [0.55, 1.45], [0, 1.6]], 9, { kind: k % 2 ? kinds.white : kinds.dark, tone: 0.5 });
  }
}

export function minaret(q, x, z, y, r, high, wooden) {
  const look = { kind: kinds.smooth, tone: luck(x, z) * 0.5 + 0.3, glow: 0.5 }, foot = Math.min(high * 0.34, 9), balcony = high * 0.74;
  q.box(x, z, 2.1 * r, 2.1 * r, luck(z) * 0.4, y - 1, y + foot, look);
  q.lathe(x, z, y, [[r, foot - 0.1], [0.92 * r, foot + 1], [0.8 * r, balcony - 1.1], [1.15 * r, balcony - 0.35], [1.55 * r, balcony], [1.55 * r, balcony + 0.15], [0, balcony + 0.16]], 14, look);
  if (wooden) {
    // the gallery of the great mosque has posts of dark wood below a wide roof.
    for (let k = 0; k < 8; k++) q.box(x + 1.4 * r * Math.cos((k * Math.PI) / 4), z + 1.4 * r * Math.sin((k * Math.PI) / 4), 0.14, 0.14, 0, y + balcony, y + balcony + 2.4, { kind: kinds.wood, tone: 0.2 });
    q.lathe(x, z, y, [[0.7 * r, balcony], [0.7 * r, balcony + 2.4]], 12, look);
    q.lathe(x, z, y, [[0, balcony + 2.35], [1.85 * r, balcony + 2.35, kinds.wood], [1.75 * r, balcony + 2.6, kinds.wood], [0.62 * r, balcony + 2.9, kinds.wood], [0.62 * r, balcony + 3.6], [0, high + 1.4]], 14, look);
  } else {
    q.lathe(x, z, y, [[1.55 * r, balcony], [1.55 * r, balcony + 1], [1.45 * r, balcony + 1], [1.45 * r, balcony]], 14, look);
    q.lathe(x, z, y, [[0.66 * r, balcony], [0.62 * r, high * 0.89], [0.85 * r, high * 0.9], [0.85 * r, high * 0.905], [0.62 * r, high * 0.91], [0.5 * r, high * 0.945], [0.2 * r, high * 0.985], [0, high]], 14, look);
  }
  q.lathe(x, z, y + high, [[0.05, -0.1], [0.05, 1.1], [0, 1.15]], 5, { kind: kinds.bronze });
}

export function dome(q, x, z, y, r) {
  const look = { kind: kinds.dome, tone: luck(x, z), glow: 0.35 }, curve = Array.from({ length: 8 }, (_, k) => [r * Math.cos((k * Math.PI) / 14), 0.16 * r + 0.95 * r * Math.sin((k * Math.PI) / 14)]);
  q.lathe(x, z, y, [[1.04 * r, -0.4], [1.04 * r, 0.16 * r], ...curve, [0, 1.13 * r]], 20, look);
  q.lathe(x, z, y + 1.12 * r, [[0.05, 0], [0.05, 0.25 * r], [0, 0.26 * r]], 5, { kind: kinds.bronze });
}

export function belfry(q, x, z, y, r, high) {
  const look = { kind: kinds.smooth, tone: 0.55, glow: 0.4 }, wide = 1.8 * r, turn = luck(x, z) < 0.5 ? 0 : 0.2;
  q.box(x, z, wide, wide, turn, y - 1, y + high - 1.6, look);
  for (let k = 0; k < 4; k++) {
    const angle = turn + (k * Math.PI) / 2, out = wide / 2 + 0.04;
    q.gap(x + out * Math.cos(angle), z + out * Math.sin(angle), angle + Math.PI / 2, y + high - 4.6, wide * 0.42, 2.4);
  }
  q.box(x, z, wide + 0.5, wide + 0.5, turn, y + high - 1.6, y + high - 1.3, look);
  q.lathe(x, z, y + high - 1.3, [[0.72 * wide, 0], [0, 0.8 * wide]], 4, { kind: kinds.tiles, tone: 0.5 }, turn + Math.PI / 4);
  q.box(x, z, 0.1, 0.1, turn, y + high - 1.3 + 0.75 * wide, y + high + 1.6 + 0.3 * wide, { kind: kinds.steel });
  q.box(x, z, 0.8, 0.1, turn, y + high + 0.9 + 0.3 * wide, y + high + 1.02 + 0.3 * wide, { kind: kinds.steel });
}

const omari = 1447180221;
export function hall(q, { high, faith, way, ring, gable }, height) {
  const rings = ring.map(pairs), [first] = rings, ground = first.reduce((sum, p) => sum + height(...p), 0) / first.length, deep = Math.min(...first.map((p) => height(...p))) - 0.6;
  const tone = luck(way), top = ground + high, great = way === omari;
  q.extrude(rings, deep, top, { kind: great ? kinds.rough : kinds.hall, tone, foot: () => ground, parapet: gable ? 0 : 0.7, glow: 0.4 });
  if (great)
    for (const [i, a] of first.entries()) {
      // the crusaders built this wall for a church of the knights, with a pillar of stone every few metres.
      const b = first[(i + 1) % first.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / long, dz = (b[1] - a[1]) / long;
      if (long < 11) continue;
      const out = within([(a[0] + b[0]) / 2 - dz * 0.5, (a[1] + b[1]) / 2 + dx * 0.5], first) ? -1 : 1, count = Math.round(long / 6);
      for (let k = 0; k <= count; k++) {
        const s = 0.9 + ((long - 1.8) * k) / count, x = a[0] + dx * s, z = a[1] + dz * s, turn = Math.atan2(dz, dx), p = (u, w) => [x + dx * u - dz * out * w, z + dz * u + dx * out * w];
        const foot = [p(-0.9, 0), p(0.9, 0), p(0.9, 1.5), p(-0.9, 1.5)], y = top - 2.3;
        q.extrude([foot], deep, y, { kind: kinds.rough, tone, foot: () => ground, roof: null, glow: 0.4 });
        q.face([[...p(-0.9, 1.5).toSpliced(1, 0, y), 0, 8], [...p(0.9, 1.5).toSpliced(1, 0, y), 1.8, 8], [...p(0.9, 0).toSpliced(1, 0, y + 1.7), 1.8, 10], [...p(-0.9, 0).toSpliced(1, 0, y + 1.7), 0, 10]], { kind: kinds.rough, tone, glow: 0.4 });
        for (const u of [-0.9, 0.9]) q.face([[...p(u, 1.5).toSpliced(1, 0, y), 0, 8], [...p(u, 0).toSpliced(1, 0, y), 1.5, 8], [...p(u, 0).toSpliced(1, 0, y + 1.7), 1.5, 10]], { kind: kinds.rough, tone, glow: 0.4 });
        if (k < count) {
          const [gx, gz] = [a[0] + dx * (s + 3), a[1] + dz * (s + 3)], [ox, oz] = [-dz * out * 0.05, dx * out * 0.05];
          for (const u of [-0.8, 0.8]) q.gap(gx + dx * u + ox, gz + dz * u + oz, turn, ground + 1.3, 0.75, 1.6);
          q.gap(gx + ox, gz + oz, turn, ground + 5.2, 0.7, 1.5);
        }
      }
    }
  if (gable) {
    const [x, z, w, d, turn] = gable, c = Math.cos(turn), s = Math.sin(turn), rise = Math.min(4, d * 0.32), over = 0.35, look = { kind: kinds.tiles, tone };
    const p = (u, v, y) => [x + c * u - s * v, top + y, z + s * u + c * v, u, v * 1.15 + 40];
    const [l, m] = [w / 2 + over, d / 2 + over];
    for (const side of [-1, 1]) q.face([p(-l, side * m, -0.12), p(l, side * m, -0.12), p(l, 0, rise), p(-l, 0, rise)], look);
    for (const end of [-1, 1]) q.face([p((end * w) / 2, -d / 2, 0), p((end * w) / 2, d / 2, 0), p((end * w) / 2, 0, rise)], { kind: kinds.smooth, tone, glow: 0.3 });
  }
  return top;
}

// the castle that the crusaders built on a rock in the sea in 1228, and the causeway that leads to it.
export function castle(q, c) {
  const y = c.platform, ring = (name) => pairs(c[name]), look = (more) => ({ kind: kinds.rough, roof: kinds.rough, tone: 0.5, glow: 1, ground: 0, foot: () => 0, ...more });
  const outline = ring("outline");
  q.extrude([outline], -1.6, y, look({ roof: kinds.paving }));
  for (const [i, a] of outline.entries()) {
    const b = outline[(i + 1) % outline.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0.6; s < long; s += 1.9) {
      const [x, z] = [a[0] + ((b[0] - a[0]) * s) / long, a[1] + ((b[1] - a[1]) * s) / long], [mx, mz] = [x - 36290, z - 12082], far = Math.hypot(mx, mz), out = 0.5 + 1.6 * luck(x, z);
      q.rock(x + (mx / far) * out, -0.35, z + (mz / far) * out, 0.8 + 0.7 * luck(z, x), 0.55);
    }
  }
  // the keep in the west: a square body, and a round one before it that rises above.
  const keep = ring("tower");
  q.extrude([keep], y, y + 12, look({ ragged: 1.6 }));
  const front = Array.from({ length: 18 }, (_, k) => [36305.6 + 5.9 * Math.cos((k * Math.PI) / 9), 12107 + 5.9 * Math.sin((k * Math.PI) / 9)]);
  q.extrude([front], y - 1, y + 14.6, look({ ragged: 0.5 }));
  for (const [x, z, turn, low, wide, high] of [[36311.62, 12107, Math.PI / 2, 10.6, 0.8, 1.2], [36310.4, 12111.1, 2.35, 5.2, 0.9, 2], [36310, 12103, 0.75, 6.6, 0.6, 1.6], [36300.6, 12123.2, 1.38 + Math.PI, 6, 1.1, 2.2], [36291.2, 12109.4, -0.31 + 1.88 + Math.PI, 5, 1.3, 2.4]]) q.gap(x, z, turn, y + low, wide, high);
  q.box(36303, 12109, 0.09, 0.09, 0, y + 14, y + 19.4, { kind: kinds.steel });
  q.extrude([ring("annex")], y, y + 5, look({ ragged: 1.5 }));
  // the wall towards the town is low, and climbs in broken steps to the gate.
  const climb = (s) => y + (s < 8 ? 1.3 + luck(Math.floor(s / 1.8), 1) : s < 15.5 ? 1.8 + Math.floor((s - 8) / 1.5) * 0.75 : 6.2);
  q.arched([36311, 12101.5], [36312.4, 12083.4], 1.7, y - 0.4, climb, [], look({}));
  const gate = (s) => y + [5.4, 6.4, 7.2, 8.6, 8.1, 9.2, 8.3, 7.4, 7.9, 6.8, 6.1][Math.min(10, Math.floor(s))];
  q.arched([36312.4, 12083.4], [36312.7, 12072.8], 1.9, y - 0.05, gate, [{ at: 5.2, wide: 3, spring: 1.9, rise: 2.1 }], look({}));
  q.arched([36312.7, 12072.8], [36311.2, 12050.5], 1.6, y - 0.4, (s) => y + (s < 16 ? 6 : 5.6) + 0.5 * luck(Math.floor(s / 1.3), 7), [], look({}));
  // the vaulted halls behind it, with grass and rubble on their roof.
  q.extrude([ring("hall")], y, y + 5.9, look({ ragged: 0.6 }));
  for (const [x, z, turn, wide, high] of [[36296.6, 12084.2, 1.317, 5.4, 4.6], [36288.2, 12074.6, 1.6, 2.2, 3.6], [36286.68, 12071.6, 1.62, 3.6, 4.2], [36303.35, 12078.3, 1.27, 3.4, 4.3], [36275.2, 12064.8, 0.645, 4.6, 4.7], [36286.0, 12054.05, 3.1, 2.4, 3.4], [36270.6, 12061.3, 0.65, 2.6, 3.8]]) {
    const inside = within([x + 0.3 * Math.sin(turn), z - 0.3 * Math.cos(turn)], ring("hall")) ? -1 : 1;
    q.gap(x + inside * 0.06 * Math.sin(turn), z - inside * 0.06 * Math.cos(turn), turn, y, wide, high);
  }
  // the little mosque of the ottomans on the roof.
  const mosque = ring("mosque"), high = y + 11.4;
  q.extrude([mosque], y + 5, high, look({ parapet: 0.4 }));
  for (const [x, z, turn] of [[36302.6, 12068.8, 1.44], [36302.2, 12066.2, 1.44], [36299.2, 12064, -0.27], [36295.9, 12069.6, 1.4]]) {
    const [dx, dz] = [x - 36299.1, z - 12069], far = Math.hypot(dx, dz);
    q.gap(x + (dx / far) * 0.12, z + (dz / far) * 0.12, turn, y + 8.6, 0.6, 1.1);
  }
  q.lathe(36299.1, 12069, high - 0.4, [[2.45, 0], [2.45, 0.5], [2.3, 0.6], [2.15, 1.3], [1.7, 2.05], [0.95, 2.6], [0, 2.8]], 20, look({ ground: 0 }));
  q.extrude([ring("ruin")], y, y + 5.2, look({ ragged: 2.4 }));
  // the round foot of a tower that fell in the south.
  q.lathe(36307.4, 12044.4, y - 0.5, [[5.1, 0], [5, 3.1], [3.2, 3.5], [0, 3.4]], 16, look({ ground: 0 }));
  for (const flat of c.stubs) q.extrude([pairs(flat)], y, y + 1.6, look({ ragged: 0.5 }));
  // columns of grey granite from roman sidon lie in the court.
  for (const [x, z, turn] of [[36278, 12090, 0.4], [36274.6, 12096, 1.1], [36270.5, 12083, 2.2], [36290.6, 12097.4, 0.2], [36276, 12074, 1.6]])
    for (let k = 0; k < 4; k++) q.box(x + 0.62 * k * Math.cos(turn), z + 0.62 * k * Math.sin(turn), 0.58, 0.62, turn, y, y + 0.55 + 0.02 * k, { kind: kinds.rock, tone: 0.8 });

  // the causeway: piers with sharp noses against the waves, and low arches between them.
  const from = [36421, 12034], to = [36330.4, 12068.4], long = Math.hypot(to[0] - from[0], to[1] - from[1]), dx = (to[0] - from[0]) / long, dz = (to[1] - from[1]) / long;
  const deck = c.walks[1][5], piers = [22.5, 34, 47.5, 61, 73, 85.5], arches = piers.slice(1).map((s, i) => ({ at: (s + piers[i]) / 2, wide: 4.4, spring: 1.1, rise: 1.3, blunt: 0.75 }));
  arches.unshift({ at: 16.5, wide: 4, spring: 1.1, rise: 1.2, blunt: 0.75 });
  const spot = (s, w) => [from[0] + dx * s - dz * w, from[1] + dz * s + dx * w];
  // it begins where the ramp ends.
  const begin = 4.8;
  q.arched(spot(begin, 0), to, 4.2, -1.4, deck, arches.map((arch) => ({ ...arch, at: arch.at - begin })), look({ roof: kinds.paving, glow: 0.45 }));
  for (const s of piers)
    for (const side of [-1, 1]) {
      const p = (u, w, h) => [...spot(s + u, side * w).toSpliced(1, 0, h), u, h], stone = look({ glow: 0.45 });
      q.face([p(-1.7, 2.1, -1.4), p(0, 4.6, -1.4), p(0, 3.1, 1.5), p(-1.7, 2.1, 2.2)], stone);
      q.face([p(1.7, 2.1, -1.4), p(0, 4.6, -1.4), p(0, 3.1, 1.5), p(1.7, 2.1, 2.2)], stone);
      q.face([p(-1.7, 2.1, 2.2), p(0, 3.1, 1.5), p(1.7, 2.1, 2.2)], stone);
    }
  for (const side of [-1, 1]) q.arched(spot(7, side * 1.95), spot(long - 4, side * 1.95), 0.3, deck, deck + 0.32, [], look({ glow: 0.3 }));
  const [a, b] = [c.walks[0].slice(0, 2), c.walks[0].slice(2, 4)], up = (t) => c.walks[0][5] + (deck - c.walks[0][5]) * t, w = 2.1, slope = Math.hypot(b[0] - a[0], b[1] - a[1]), turn = Math.atan2(b[1] - a[1], b[0] - a[0]), n = [-Math.sin(turn) * w, Math.cos(turn) * w];
  const ramp = (t, side, h) => [a[0] + (b[0] - a[0]) * t + n[0] * side, h ?? up(t), a[1] + (b[1] - a[1]) * t + n[1] * side, slope * t, h ?? up(t)], floor = (t, side) => ramp(t, side).with(4, side * w);
  q.face([floor(0, -1), floor(1, -1), floor(1, 1), floor(0, 1)], look({ kind: kinds.paving }));
  for (const side of [-1, 1]) q.face([ramp(0, side, -0.6), ramp(1, side, -0.6), ramp(1, side), ramp(0, side)], look({}));
  q.extrude([[[36325.6, 12070.6], [36328, 12066], [36332, 12066.6], [36333.6, 12070.2], [36335.3, 12076], [36333.4, 12080.6], [36328.7, 12078.6], [36326.6, 12074.6]]], -1.4, deck, look({ roof: kinds.paving, glow: 0.45 }));
  // the last metres are a bridge of wood, as in the days when it could be taken away.
  for (const [k, walk] of [c.walks[3], c.walks[4]].entries()) {
    const [x, z, u, v, half, h, e] = walk, far = Math.hypot(u - x, v - z), turn = Math.atan2(v - z, u - x), side = [-Math.sin(turn), Math.cos(turn)];
    q.arched([x, z], [u, v], 2 * half, Math.min(h, e) - 0.2, (s) => h + ((e - h) * s) / far + 0.03, [], { kind: kinds.wood, tone: 0.5, ground: 0 });
    for (const s of [-1, 1]) for (const up of [0.55, 1]) q.arched([x + side[0] * half * s, z + side[1] * half * s], [u + side[0] * half * s, v + side[1] * half * s], 0.07, (h + e) / 2 + up, (h + e) / 2 + up + 0.07, [], { kind: kinds.wood, tone: 0.3, ground: 0 });
    if (!k) q.box((x + u) / 2, (z + v) / 2, 1, 2.6, turn, -1.4, Math.min(h, e) - 0.2, look({}));
  }
  for (const [x, z] of c.posts) q.lathe(x, z, 0.4, [[0.14, 0], [0.14, 1], [0.09, 1.12], [0, 1.15]], 8, { kind: kinds.steel, tone: 0.2 });
}

// the tower above the cave of our lady of mantara: six leaning sides with white ribs, balconies, and a mother with
// her child in bronze.
export function mantara(q, [x, z, terrace], height) {
  const ring = pairs(terrace), y = Math.max(height(x, z), ...ring.map((p) => height(...p))) + 0.5, low = Math.min(...ring.map((p) => height(...p))) - 1, high = 28;
  q.extrude([ring], low, y, { kind: kinds.smooth, tone: 0.6, foot: () => y - 3, roof: kinds.paving });
  const at = (h) => 6.4 - (h / high) * 4, six = (k) => (k * Math.PI) / 3 + 0.2, look = { kind: kinds.smooth, tone: 0.42, glow: 0.8 };
  q.lathe(x, z, y, [[at(0), 0], [at(high), high]], 6, look, 0.2);
  for (let k = 0; k < 6; k++) {
    const p = (r, side, h) => [x + r * Math.cos(six(k)) - side * Math.sin(six(k)), y + h, z + r * Math.sin(six(k)) + side * Math.cos(six(k)), side, h], rib = { kind: kinds.white, tone: 0.8, glow: 0.8 };
    const [a, b] = [at(0) + 0.45, at(high) + 0.35];
    q.face([p(a, -0.55, 0), p(a, 0.55, 0), p(b, 0.4, high), p(b, -0.4, high)], rib);
    for (const side of [-1, 1]) q.face([p(a - 1, side * 0.55, 0), p(a, side * 0.55, 0), p(b, side * 0.4, high), p(b - 0.8, side * 0.4, high)], rib);
  }
  for (const [side, h] of [[0, 5], [2, 7.5], [4, 6], [1, 12], [3, 14], [5, 13], [0, 19], [2, 20.5], [4, 21]]) {
    // the middle of a side is closer than its edges.
    const angle = six(side) + Math.PI / 6, r = at(h) * Math.cos(Math.PI / 6), wide = at(h) * 0.72, c = Math.cos(angle), s = Math.sin(angle);
    q.box(x + (r + 0.1) * c, z + (r + 0.1) * s, 1.5, wide, angle, y + h - 0.55, y + h + 0.45, { kind: kinds.white, tone: 0.8, glow: 0.7 });
    q.box(x + (r - 0.35) * c, z + (r - 0.35) * s, 1, wide * 0.86, angle, y + h + 0.45, y + h + 1.75, { kind: kinds.dark });
    q.box(x + (r - 0.2) * c, z + (r - 0.2) * s, 1.1, wide * 0.94, angle, y + h + 1.75, y + h + 2, { kind: kinds.white, tone: 0.8, glow: 0.7 });
  }
  const crown = { kind: kinds.white, tone: 0.9, glow: 0.8 };
  q.lathe(x, z, y + high, [[2.6, -1.4], [3.5, -0.5], [3.5, 0.5], [3.3, 0.5], [3.3, 0], [1.9, 0], [1.8, 2.3], [2.3, 2.5], [2.3, 3.3], [2.15, 3.3], [2.15, 2.8], [1.2, 2.8], [1.1, 3.9], [0, 3.9]], 6, crown, 0.2);
  const s = y + high + 3.9, bronze = { kind: kinds.bronze, tone: 0.5, glow: 0.7 };
  q.lathe(x, z, s, [[1.25, 0], [1.32, 0.25], [1.12, 1.6], [1.05, 3.2], [1.22, 4.6], [1.34, 5.6], [1.12, 6.5], [0.55, 7], [0.5, 7.2], [0.66, 7.7], [0.62, 8.2], [0.36, 8.55], [0, 8.65]], 14, bronze);
  // the folded arms, and the child on the left one.
  const [c, d] = [Math.cos(2.6), Math.sin(2.6)], ball = (u, v, h, r, tall) => q.lathe(x + c * u - d * v, z + d * u + c * v, s + h, [[0, -tall], [0.7 * r, -0.7 * tall], [r, 0], [0.7 * r, 0.7 * tall], [0, tall]], 9, bronze);
  ball(1, 0, 5, 0.75, 0.42);
  ball(0.95, 0.75, 5.9, 0.46, 0.85);
  ball(1, 0.8, 6.95, 0.33, 0.38);
}

export const seaLevel = -0.22;
// the edge of the land. a quay is a kerb of stone, and rocks lie where the waves come in.
export function edge(q, [kind, rail, side, flat], height, inside) {
  const line = pairs(flat);
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], long = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / long, dz = (b[1] - a[1]) / long;
    if (long < 0.05) continue;
    const p = (u, w) => [a[0] + dx * u - dz * side * w, a[1] + dz * u + dx * side * w];
    if (inside(...p(long / 2, 0))) {
      if (kind !== "reef") {
        q.arched(p(-0.3, 0.45), p(long + 0.3, 0.45), 1, seaLevel - 1.2, 0.5, [], { kind: kinds.white, tone: 0.32, ground: 0 });
        if (rail) {
          for (const h of [0.6, 1.1]) q.arched(p(0, 0.7), p(long, 0.7), 0.06, 0.45 + h, 0.5 + h, [], { kind: kinds.steel, tone: 0.8 });
          for (let u = 1 - (s % 2); u < long; u += 2) if (u > 0) q.box(...p(u, 0.7), 0.07, 0.07, 0, 0.45, 1.6, { kind: kinds.steel, tone: 0.8 });
        }
      }
      if (kind !== "quay")
        for (let u = 1 - (s % 1.7); u < long; u += 1.7)
          for (const row of [0, 1]) {
            if (u < 0) continue;
            const chance = luck(a[0] + u, row + b[1]), [x, z] = p(u + chance - 0.5, -0.9 - 1.9 * row - 0.8 * chance);
            q.rock(x, seaLevel + (kind === "reef" ? 0 : 0.35) - 0.35 * row, z, (kind === "reef" ? 0.7 : 0.95) + 0.65 * luck(z, x), kind === "reef" ? 0.35 : 0.72);
          }
    }
    s += long;
  }
}

// a small boat of wood for one or two fishermen. the larger ones have a cabin.
const paints = [0.02, 0.19, 0.36, 0.52, 0.69, 0.86];
export function boat(q, [x, z, turn, long, hue]) {
  const c = Math.cos(turn), s = Math.sin(turn), beam = long * 0.17, count = 7, tone = paints[hue];
  const p = (u, v, y) => [x + c * u - s * v, seaLevel + y, z + s * u + c * v, u, y];
  const wide = (t) => beam * (t < 0.55 ? 0.86 + 0.25 * t : (1 - ((t - 0.55) / 0.45) ** 2.2) * 0.99), sheer = (t) => 0.62 + 0.55 * t ** 3 + 0.1 * (1 - t) ** 2, u = (t) => (t - 0.5) * long;
  for (let k = 0; k < count; k++) {
    const [t, e] = [k / count, (k + 1) / count];
    for (const side of [-1, 1]) {
      const strake = (from, to, look) => q.face([p(u(t), side * wide(t) * from[1], sheer(t) * from[0]), p(u(e), side * wide(e) * from[1], sheer(e) * from[0]), p(u(e), side * wide(e) * to[1], sheer(e) * to[0]), p(u(t), side * wide(t) * to[1], sheer(t) * to[0])], look);
      strake([-0.3, 0.55], [0.72, 0.95], { kind: kinds.white, tone: 0.85 });
      strake([0.72, 0.95], [1, 1], { kind: kinds.paint, tone });
      strake([1, 1], [0.98, 0.86], { kind: kinds.wood, tone: 0.7 });
      strake([0.98, 0.86], [0.42, 0.8], { kind: kinds.wood, tone: 0.45 });
    }
    q.face([p(u(t), -wide(t) * 0.82, 0.3), p(u(e), -wide(e) * 0.82, 0.3), p(u(e), wide(e) * 0.82, 0.3), p(u(t), wide(t) * 0.82, 0.3)], { kind: kinds.wood, tone: 0.35 });
  }
  q.face([p(u(0), -wide(0), -0.2), p(u(0), wide(0), -0.2), p(u(0), wide(0), sheer(0)), p(u(0), -wide(0), sheer(0))], { kind: kinds.paint, tone });
  for (const t of [0.24, 0.5]) q.box(...at(t), 0.3, 1.7 * wide(t), turn, seaLevel + 0.48, seaLevel + 0.56, { kind: kinds.wood, tone: 0.6 });
  function at(t) { return [x + c * u(t), z + s * u(t)]; }
  if (long > 7.5) {
    q.box(...at(0.34), long * 0.2, beam * 1.2, turn, seaLevel + 0.3, seaLevel + 2.1, { kind: kinds.white, tone: 0.9 });
    q.box(...at(0.345), long * 0.203, beam * 1.22, turn, seaLevel + 1.25, seaLevel + 1.75, { kind: kinds.dark, roof: null });
    q.box(...at(0.34), long * 0.26, beam * 1.45, turn, seaLevel + 2.1, seaLevel + 2.2, { kind: kinds.paint, tone });
    q.box(...at(0.45), 0.09, 0.09, turn, seaLevel + 0.3, seaLevel + 4.4, { kind: kinds.wood, tone: 0.5 });
  }
}

// the paving of the lanes, cut out of the ground along the line around the old city. it bends where the ground does.
export function paving(q, ring, height, [north, , , west], above, post = 11.25, look = { kind: kinds.paving, tone: above > 0 ? 0.9 : 0.3 }) {
  const [xs, zs] = [0, 1].map((k) => ring.map((p) => p[k]));
  const cut = (points, [ax, az], [bx, bz]) => {
    const side = ([x, z]) => (bx - ax) * (z - az) - (bz - az) * (x - ax), out = [];
    for (const [i, p] of points.entries()) {
      const next = points[(i + 1) % points.length], [d, e] = [side(p), side(next)];
      if (d >= 0) out.push(p);
      if (d > 0 !== e > 0 && d !== e) out.push([0, 1].map((k) => p[k] + ((next[k] - p[k]) * d) / (d - e)));
    }
    return out;
  };
  const start = (v, o) => Math.floor((v - o) / post);
  for (let r = start(Math.min(...xs), north); r <= start(Math.max(...xs), north); r++)
    for (let c = start(west, Math.max(...zs)); c <= start(west, Math.min(...zs)); c++) {
      const [x, z] = [north + r * post, west - c * post], e = [x + post, z], f = [x, z - post];
      for (const triangle of [[[x, z], e, f], [[x + post, z - post], f, e]]) {
        const [a, b, d] = triangle, turned = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0 ? triangle : [a, d, b];
        let part = ring;
        for (let k = 0; k < 3 && part.length > 2; k++) part = cut(part, turned[k], turned[(k + 1) % 3]);
        if (part.length > 2 && area(part) > 0.01) q.plate(part, [], (u, v) => height(u, v) + above, look);
      }
    }
}
export { area, middle, storey };
