// the banff springs hotel: brown limestone with pale windows below steep roofs of slate, and the convention centre
// beside it under green ones. region/springs.py says where each block stands and how its roof closes.
import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { sunlight } from "./time.js";

// one picture of the wall shows so many windows beside and above each other. a window is a bay of the wall.
const columns = 8, rows = 4, bay = 2.9, storey = 3.4, pixels = 128;
const far = mobile ? 5000 : 9000;
const linear = (hex) => new T.Color(hex).toArray().map((v) => Math.round(255 * v));
const pale = linear(0xcfc6b3), lead = linear(0x43474a), green = linear(0x3f5f4c), stone = linear(0x6d5a4c), white = linear(0xf1efe8), red = linear(0xc8202f), steel = linear(0x9da2a4);

// the same dice every time, so the hotel has the same stones and the same lit rooms on every visit.
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function drawn(wide, high, draw) {
  const canvas = new OffscreenCanvas(wide, high), c = canvas.getContext("2d");
  draw((color, ...box) => {
    c.fillStyle = color;
    c.fillRect(...box);
  }, c);
  return canvas;
}

// courses of rough stones. each window has a frame, two sashes, a lintel and a sill.
const frame = { left: 38, right: 90, top: 30, low: 106 };
function wall() {
  const luck = dice(7), tones = ["#6b5849", "#7a6351", "#5c4c41", "#84705e", "#645346", "#544740", "#75604f"];
  return drawn(columns * pixels, rows * pixels, (rect) => {
    for (let y = 0; y < rows * pixels; y += 8)
      for (let x = 0; x < columns * pixels; ) {
        const long = 12 + Math.floor(26 * luck());
        rect("#8b7f70", x, y, long, 8);
        rect(tones[Math.floor(tones.length * luck())], x + 1, y + 1, long - 1, 7);
        x += long;
      }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const x = i * pixels, y = j * pixels, { left, right, top, low } = frame, wide = right - left;
        rect("#b9ae9b", x + left - 6, y + top - 8, wide + 12, 8);
        rect("#c8bfad", x + left - 8, y + low, wide + 16, 7);
        rect("#e2dccd", x + left, y + top, wide, low - top);
        for (const [a, b] of [[top + 5, 64], [70, low - 5]]) {
          rect("#27323a", x + left + 5, y + a, wide - 10, b - a);
          rect(luck() < 0.35 ? "#6c7d86" : "#3d4c56", x + left + 5, y + a, wide - 10, (b - a) * (0.3 + 0.4 * luck()));
          rect("#e2dccd", x + left + wide / 2 - 1.5, y + a, 3, b - a);
        }
      }
  });
}
// about four in ten guests are in their rooms.
function lamps() {
  const luck = dice(11), glow = ["#ffcf8a", "#ffddab", "#f3b262", "#ffe6c4"];
  return drawn(columns * pixels, rows * pixels, (rect) => {
    rect("#000", 0, 0, columns * pixels, rows * pixels);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        if (luck() > 0.42) continue;
        const x = i * pixels + frame.left + 5, y = j * pixels, wide = frame.right - frame.left - 10, tone = glow[Math.floor(4 * luck())], drape = luck() < 0.5 ? wide * 0.3 : 0;
        for (const [a, b] of [[frame.top + 5, 64], [70, frame.low - 5]]) {
          rect(tone, x + drape, y + a, wide - 2 * drape, b - a);
          rect("#000", x + wide / 2 - 1.5, y + a, 3, b - a);
        }
      }
  });
}
// slates of twenty centimetres, four metres of them in each direction.
function slates(tones) {
  const luck = dice(23);
  return drawn(256, 256, (rect) => {
    for (let y = 0, row = 0; y < 256; y += 16, row++)
      for (let x = row % 2 ? -10 : 0; x < 256; x += 20) {
        rect(tones[Math.floor(tones.length * luck())], x, y, 20, 16);
        rect("#0006", x, y + 14, 20, 2);
        rect("#0004", x + 19, y, 1, 16);
      }
  });
}

// flat pieces with a picture on them.
function sheets() {
  const points = [], normals = [], uv = [];
  function quad(a, b, c, d, corners) {
    const p = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], q = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], size = Math.hypot(...n) || 1;
    for (const [k, v] of [a, b, c, a, c, d].entries()) {
      points.push(...v);
      normals.push(...n.map((m) => m / size));
      uv.push(...corners[[0, 1, 2, 0, 2, 3][k]]);
    }
  }
  function mesh(material) {
    const geometry = new T.BufferGeometry();
    for (const [name, list, size] of [["position", points, 3], ["normal", normals, 3], ["uv", uv, 2]]) geometry.setAttribute(name, new T.Float32BufferAttribute(list, size));
    return Object.assign(new T.Mesh(geometry, material), { castShadow: true, receiveShadow: true });
  }
  return { quad, mesh };
}

// one block of the house: its walls, its roof, and what stands on the roof.
function raise([x, z, long, wide, eaves, angle, top, atop, across, dormers, kind, lift], floor, { walls, roofs, trim, luck }) {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)], hall = kind === 1;
  const at = (a, b, y) => [x + a * cos - b * sin, floor + y, z + a * sin + b * cos];
  const box = (a, b, half, deep, low, high, tone) => trim.box(at(a, b, 0).filter((_, k) => k !== 1), [cos, sin], half, deep, floor + low, floor + high, tone);
  const low = lift ?? -14, rise = top - eaves;
  // the four sides, each from its left corner to its right one for somebody who looks at it: half its length, how
  // far it is from the middle, both of them again at the top of the roof, and how it is turned.
  const sides = [
    { half: long / 2, away: wide / 2, end: atop / 2, close: across / 2, place: (s, o, y) => at(s, o, y) },
    { half: long / 2, away: wide / 2, end: atop / 2, close: across / 2, place: (s, o, y) => at(-s, -o, y) },
    { half: wide / 2, away: long / 2, end: across / 2, close: atop / 2, place: (s, o, y) => at(o, -s, y) },
    { half: wide / 2, away: long / 2, end: across / 2, close: atop / 2, place: (s, o, y) => at(-o, s, y) },
  ];
  for (const { half, away, end, close, place } of sides) {
    const bays = Math.max(1, Math.round((2 * half) / bay)), first = Math.floor(columns * luck()) / columns;
    // the storeys hang from the eaves, so the last row of windows is whole.
    const across = (s) => first + ((s / half + 1) / 2) * (bays / columns), down = (y) => 1 - (eaves - y) / (storey * rows);
    walls.quad(place(-half, away, low), place(half, away, low), place(half, away, eaves), place(-half, away, eaves), [[across(-half), down(low)], [across(half), down(low)], [across(half), 1], [across(-half), 1]]);
    const gable = away - close < 0.5 && half - end > 1;
    if (gable) {
      // the wall goes up to the ridge, and a pale edge follows the roof.
      walls.quad(place(-half, away, eaves), place(half, away, eaves), place(end, away, top), place(-end, away, top), [[across(-half), 0], [across(half), 0], [across(end), rise / (storey * rows)], [across(-end), rise / (storey * rows)]]);
      const edge = (s, y) => place(s, away + 0.4, y);
      for (const d of [-1, 1]) trim.quad(edge(d * (half + 0.4), eaves - 0.5), edge(d * (half + 0.4), eaves), edge(d * end, top + 0.35), edge(d * end, top - 0.4), hall ? white : pale);
    } else {
      const over = 0.45, slant = Math.hypot(rise, away - close) / 4, turn = luck();
      roofs[kind].quad(place(-half - over, away + over, eaves - 0.15), place(half + over, away + over, eaves - 0.15), place(end, close, top), place(-end, close, top), [[turn - half / 4, 0], [turn + half / 4, 0], [turn + end / 4, slant], [turn - end / 4, slant]]);
      // rows of dormers. each one is a window of the wall in front of a small roof.
      const inward = (y) => away + (close - away) * ((y - eaves) / rise), reach = (y) => half + (end - half) * ((y - eaves) / rise);
      for (let row = 0; row < dormers; row++) {
        const y = eaves + 0.7 + row * Math.min(4.6, (rise - 2.4) / dormers), high = y + 2, room = reach(high) - 1.2, count = Math.floor((2 * room) / 3.7) + 1;
        if (room < 0.5) continue;
        for (let k = 0; k < count; k++) {
          const s = count > 1 ? -room + (2 * room * k) / (count - 1) : 0, front = inward(y) + 0.12, back = inward(high + 0.75), w = 0.85;
          const i = Math.floor(columns * luck()) * pixels, j = Math.floor(rows * luck()) * pixels;
          const u = [i + frame.left - 5, i + frame.right + 5].map((v) => v / (columns * pixels)), v = [j + frame.low + 6, j + frame.top - 7].map((n) => 1 - n / (rows * pixels));
          walls.quad(place(s - w, front, y), place(s + w, front, y), place(s + w, front, high), place(s - w, front, high), [[u[0], v[0]], [u[1], v[0]], [u[1], v[1]], [u[0], v[1]]]);
          const tone = hall ? green : lead;
          for (const d of [-1, 1]) {
            trim.quad(place(s + d * w, front, y), place(s + d * w, front, high), place(s + d * w, inward(high), high), place(s + d * w, front, y), tone);
            trim.quad(place(s + d * (w + 0.3), front + 0.3, high - 0.1), place(s, front + 0.3, high + 0.95), place(s, back - 0.4, high + 0.95), place(s + d * (w + 0.3), inward(high), high - 0.1), tone);
          }
          trim.quad(place(s - w, front, high), place(s + w, front, high), place(s, front, high + 0.85), place(s - w, front, high), pale);
        }
      }
    }
    // a pale course of stone below the roof, and one more a storey lower.
    for (const [y, thick] of eaves > 15 ? [[eaves - 0.55, 0.5], [eaves - storey - 0.35, 0.3]] : [[eaves - 0.55, 0.45]]) {
      const out = away + 0.22;
      trim.quad(place(-half - 0.22, out, y), place(half + 0.22, out, y), place(half + 0.22, out, y + thick), place(-half - 0.22, out, y + thick), pale);
      trim.quad(place(-half - 0.22, out, y + thick), place(half + 0.22, out, y + thick), place(half, away, y + thick), place(-half, away, y + thick), pale);
    }
  }
  // the flat top, or the ridge.
  if (atop > 1.5 && across > 1.5) trim.quad(at(-atop / 2, -across / 2, top), at(atop / 2, -across / 2, top), at(atop / 2, across / 2, top), at(-atop / 2, across / 2, top), hall ? green : lead);
  if (dormers > 0 && !hall && Math.max(long, wide) > 24)
    for (const s of [-0.31, 0.24]) {
      const [a, b] = long > wide ? [s * long, Math.min(3, across / 2)] : [Math.min(3, atop / 2), s * wide];
      box(a, b, 0.95, 0.7, top - 4, top + 2.1, stone);
      box(a, b, 1.1, 0.85, top + 2.1, top + 2.45, pale);
    }
  if (atop < 0.5 && across < 0.5) box(0, 0, 0.09, 0.09, top - 0.4, top + 2.4, lead);
}

export function springs({ at: [x, z], blocks }, { scene, height, shape, material, printed }) {
  let group, own, steps;
  function* build() {
    const picture = (canvas) => {
      const map = Object.assign(new T.CanvasTexture(canvas), { colorSpace: T.SRGBColorSpace, anisotropy: 8 });
      map.wrapS = map.wrapT = T.RepeatWrapping;
      return map;
    };
    const [stones, rooms, slate, copper, dark] = [wall(), lamps(), slates(["#4d5250", "#565b58", "#454a4a", "#5d615b", "#4a4e4f"]), slates(["#3f6350", "#466b57", "#3a5a4a", "#4b705b"]), new OffscreenCanvas(1, 1)].map(picture);
    yield;
    own = { maps: [stones, rooms, slate, copper, dark], wall: printed(stones, rooms), roofs: [printed(slate, dark), printed(copper, dark)] };
    own.wall.roughness = 0.88;
    own.roofs.forEach((roof) => (roof.roughness = 0.78));
    const parts = { walls: sheets(), roofs: [sheets(), sheets()], trim: shape(), luck: dice(3) }, floor = height(x, z);
    for (const block of blocks) {
      raise(block, floor, parts);
      yield;
    }
    // the flag above the north wing.
    const [a, b] = [x - 21, z - 35.5], high = floor + 26;
    parts.trim.round([a, b], high - 1, high + 13, 0.11, 0.07, steel, 6);
    const cloth = (s, y) => [a + 0.35 * Math.sin(s * 1.3) * (s > 0), high + y, b - s];
    [[0, 1.1, red], [1.1, 3.3, white], [3.3, 4.4, red]].forEach(([s, t, tone]) => parts.trim.quad(cloth(s, 10.6), cloth(t, 10.6), cloth(t, 12.8), cloth(s, 12.8), tone));
    for (const side of [-0.03, 0.03]) parts.trim.quad(...[[2.2, 11], [2.75, 11.75], [2.2, 12.5], [1.65, 11.75]].map(([s, y]) => cloth(s, y).map((v, k) => (k ? v : v + side))), red);
    yield;
    group = new T.Group();
    group.name = "banff springs";
    const trim = Object.assign(parts.trim.mesh(material), { castShadow: true, receiveShadow: true });
    group.add(parts.walls.mesh(own.wall), ...parts.roofs.map((roof, k) => roof.mesh(own.roofs[k])), trim);
  }
  function dispose() {
    group?.removeFromParent();
    group?.children.forEach(({ geometry }) => geometry.dispose());
    own?.maps.forEach((map) => map.dispose());
    if (own) for (const surface of [own.wall, ...own.roofs]) surface.dispose();
    group = own = steps = undefined;
  }
  return {
    busy: () => !!steps,
    dispose,
    // it is built bit by bit until the deadline, and stands there when it is complete.
    update(p, hour, deadline) {
      const away = Math.hypot(p.x - x, p.z - z);
      // it stays a little longer when it is complete. half built it goes at once, so that nobody waits for it.
      if (away > far + (group ? 500 : 0)) return dispose();
      if (!group) {
        steps ??= build();
        while (performance.now() < deadline) if (steps.next().done) break;
        if (!group) return;
        steps = undefined;
        scene.add(group);
      }
      if (own) own.wall.emissiveIntensity = 1.1 * sunlight(hour).lights;
    },
  };
}
