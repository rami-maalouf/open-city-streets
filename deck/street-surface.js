// what a road and its pavement are made of, and what the years did to them.
//
// one list of numbers for each city. the pixels draw it and the wheels roll over it, so
// you see, hear and feel the same seam. lengths are metres, heights millimetres, and
// colours the share of the light that comes back.
import { dice, laneOf, marks } from "./street-map.js";

// what can lie under a wheel or a foot. the first five can be a whole road, and their
// number is the kind that street-map.js keeps for each piece.
export const grounds = ["asphalt", "concrete", "setts", "brick", "grooved", "patch", "seal", "iron", "steel", "grate", "flags", "rail", "water", "soil"];
export const ground = Object.fromEntries(grounds.map((name, i) => [name, i]));

// asphalt goes down in sections of this length, and each one ages by itself.
export const section = 61;
// from one groove of a steep street to the next.
export const groove = 0.17;

// a work lies somewhere in its own stretch of a lane, and a share of the stretches has
// one. `long` and `wide` give its smallest and its largest size. without `wide` it
// crosses the whole road, `wander` bends it, and with a `radius` it is round. one with
// `kerb` keeps that distance from the kerb, in the gutter or, below nought, on the
// pavement. a later one lies on top.
//
// `kinds` names the roads that are not asphalt. asphalt slides while it is laid on a hill,
// so a block that climbs more than `steep` is concrete with grooves for the tyres. `dash` is the length of a line and the
// distance to the next one, `quiet` the width of a road that has no lines, `bars` the
// width of a bar of a crossing and the distance to the next one, and `rails` the two
// lines that close it. `tracks` has the gauge of the rails and half the width of the
// concrete around each track.
//
// a kerb may have a `strip` of concrete behind it, and `paint` on a share of its stretches.
// a share of the `flags` is `broken`. `pit` is the hole of a tree along the road and across
// it, with a grate or a rim of stone. `gum` is the share of small squares that have a spot,
// and `leaf` the colour of what falls from the trees. a `footpath` between gardens leaves
// the rest of its pavement to the grass.
const cover = (every, share, high, radius = 0.36) => ({ ground: "iron", every, share, radius, high });
const drain = (every, share) => ({ ground: "grate", every, share, long: [0.6, 0.6], wide: [0.36, 0.36], kerb: 0.3, high: [-14, -6] });
export const cities = {
  "toronto-drive": {
    old: [0.124, 0.118, 0.109], grit: 1, polish: 0.1, cracks: 0.6, slab: 3,
    dash: [3, 9], quiet: 8.6, bars: [0.6, 1.2], rails: true, yellow: [0.62, 0.37, 0.05], singleYellow: true,
    kerb: { wide: 0.17, strip: 0.45, tone: [0.318, 0.305, 0.279] },
    flags: { size: [1.52, 1.6], tone: [0.266, 0.254, 0.231], swing: 0.24, broken: 0.18 }, footpath: [1.35, 3.25],
    tactile: [0.2, 0.19, 0.18], pit: { size: [1.35, 1.2] }, gum: 0.4, leaf: [0.21, 0.14, 0.045],
    tracks: { tram: { gauge: 1.495, bed: 1.78 }, slab: 3 },
    works: [
      { ground: "seal", every: 17, share: 0.4, long: [0.03, 0.06], wander: 0.16, high: [-4, 2] },
      { ground: "patch", every: 37, share: 0.5, long: [3, 14], wide: [1.4, 3.4], high: [-5, 7] },
      { ground: "patch", every: 83, share: 0.6, long: [0.9, 1.7], high: [-13, -4] },
      { ground: "patch", every: 21, share: 0.3, long: [0.8, 2.2], wide: [0.7, 1.6], high: [2, 9] },
      drain(52, 0.8),
      cover(43, 0.72, [-16, -5], 0.34),
      { ground: "iron", every: 27, share: 0.4, long: [0.5, 0.7], wide: [0.5, 0.7], kerb: -1.3, high: [-2, 3] },
      { ground: "steel", every: 61, share: 0.4, long: [1.2, 2.1], wide: [0.9, 1.3], kerb: -3.1, high: [1, 4] },
    ],
  },
  "midtown-drive": {
    old: [0.118, 0.112, 0.104], grit: 0.85, polish: 0.1, cracks: 0.6, slab: 6.1,
    dash: [3.05, 12.2], quiet: 9.5, bars: [0.5, 1.1], yellow: [0.62, 0.36, 0.045],
    kerb: { wide: 0.16, tone: [0.222, 0.213, 0.197] },
    flags: { size: [1.52, 1.52], tone: [0.262, 0.25, 0.229], swing: 0.28, broken: 0.2 },
    tactile: [0.5, 0.34, 0.07], pit: { size: [2.7, 1.45], rim: [0.15, 0.143, 0.132] }, gum: 0.8, leaf: [0.19, 0.135, 0.05],
    works: [
      { ground: "concrete", every: 173, share: 0.4, long: [14, 24], wide: [3, 3.3], high: [-4, 5] },
      { ground: "seal", every: 13, share: 0.55, long: [0.03, 0.07], wander: 0.16, high: [-3, 2] },
      { ground: "patch", every: 41, share: 0.5, long: [2.5, 13], wide: [1.3, 3.3], high: [-4, 7] },
      { ground: "patch", every: 97, share: 0.6, long: [0.8, 1.5], high: [-9, -3] },
      { ground: "patch", every: 23, share: 0.34, long: [0.9, 2.4], wide: [0.8, 1.7], high: [2, 9] },
      drain(61, 0.8),
      cover(47, 0.7, [-13, -5], 0.38),
      { ground: "steel", every: 230, share: 0.3, long: [1.5, 1.5], wide: [2.4, 3], high: [22, 25] },
      { ground: "grate", every: 67, share: 0.4, long: [5, 14], wide: [1.3, 1.6], kerb: -1.35, high: [-2, 0] },
      { ground: "steel", every: 31, share: 0.3, long: [1.4, 1.8], wide: [1.3, 1.5], kerb: -3.4, high: [2, 6] },
    ],
  },
  "beirut-drive": {
    old: [0.15, 0.141, 0.126], grit: 0.45, polish: 0.22, cracks: 0.5, slab: 4,
    kinds: { Monot: "setts" },
    dash: [3, 9], quiet: 9.5, bars: [0.5, 1], yellow: [0.6, 0.4, 0.09],
    kerb: { wide: 0.2, tone: [0.325, 0.298, 0.25] },
    flags: { size: [0.6, 0.4], shift: 0.5, tone: [0.32, 0.292, 0.242], swing: 0.3, broken: 0.3 },
    pit: { size: [1.1, 1.1], rim: [0.36, 0.33, 0.275] }, gum: 0.3, leaf: [0.2, 0.14, 0.06],
    works: [
      { ground: "patch", every: 47, share: 0.5, long: [14, 30], wide: [0.5, 0.7], high: [-12, 4] },
      { ground: "patch", every: 19, share: 0.5, long: [1.2, 7], wide: [0.8, 2.6], high: [-13, 11] },
      { ground: "patch", every: 53, share: 0.7, long: [0.5, 0.9], high: [-20, -6] },
      { ground: "iron", every: 31, share: 0.7, long: [0.62, 0.62], wide: [0.62, 0.62], high: [-26, -8] },
      { ground: "iron", every: 17, share: 0.3, long: [0.5, 0.5], wide: [0.5, 0.5], kerb: -1, high: [-3, 2] },
    ],
  },
  "dubai-drive": {
    old: [0.095, 0.089, 0.08], grit: 0.5, polish: 0.24, cracks: 0.1, slab: 5, sand: 2.6,
    dash: [3, 9], quiet: 0, bars: [0.6, 1.2], yellow: [0.66, 0.42, 0.05], yellowEdge: true,
    kerb: { wide: 0.16, tone: [0.6, 0.585, 0.55], turns: [0.05, 0.05, 0.05], block: 1 },
    flags: { herringbone: 0.1, tone: [0.395, 0.323, 0.238], other: [0.35, 0.217, 0.166], swing: 0.3 },
    // a palm stands in sand, with a rim of pale concrete around it.
    pit: { size: [1.7, 1.7], rim: [0.5, 0.46, 0.39], soil: [0.3, 0.22, 0.14] },
    tactile: [0.6, 0.43, 0.08],
    works: [
      { ground: "patch", every: 71, share: 0.4, long: [2.4, 6], wide: [2, 3.6], high: [-3, 3] },
      drain(64, 0.7),
      cover(59, 0.7, [-6, -1], 0.35),
      { ground: "iron", every: 33, share: 0.4, long: [0.6, 0.6], wide: [0.6, 0.6], kerb: -2.4, high: [-1, 1] },
    ],
  },
  "sf-drive": {
    old: [0.117, 0.111, 0.102], grit: 0.8, polish: 0.14, cracks: 0.5, slab: 4.6,
    kinds: { "California Street": "concrete", "Powell Street": "concrete", "Hyde Street": "asphalt" }, steep: 0.14,
    dash: [2, 9], quiet: 8, bars: [0.6, 1.5], rails: true, yellow: [0.64, 0.4, 0.05],
    gutter: 0.6,
    kerb: {
      wide: 0.15, tone: [0.275, 0.262, 0.235],
      // no stopping, goods, passengers, and ten minutes.
      paint: [{ share: 0.13, tone: [0.36, 0.045, 0.035] }, { share: 0.1, tone: [0.55, 0.36, 0.045] }, { share: 0.08, tone: [0.56, 0.55, 0.51] }, { share: 0.05, tone: [0.06, 0.21, 0.095] }],
    },
    flags: { size: [0.91, 0.91], tone: [0.262, 0.25, 0.225], swing: 0.24, broken: 0.16 },
    tactile: [0.6, 0.42, 0.07], pit: { size: [1.2, 0.95], rim: [0.2, 0.09, 0.06] }, gum: 0.55, leaf: [0.18, 0.13, 0.05],
    tracks: { tram: { gauge: 1.435, bed: 1.7 }, cable: { gauge: 1.067, bed: 1.35 }, slab: 2.4 },
    works: [
      { ground: "seal", every: 29, share: 0.4, long: [0.03, 0.06], wander: 0.16, high: [-3, 2] },
      { ground: "patch", every: 47, share: 0.45, long: [2.5, 12], wide: [1.2, 3.1], high: [-4, 6] },
      { ground: "patch", every: 71, share: 0.5, long: [0.8, 1.6], high: [-10, -3] },
      drain(58, 0.7),
      cover(39, 0.7, [-12, -3], 0.33),
      { ground: "iron", every: 11, share: 0.45, long: [0.3, 0.6], wide: [0.3, 0.45], kerb: -0.55, high: [-2, 2] },
    ],
  },
  "calgary-drive": {
    old: [0.111, 0.106, 0.098], grit: 1.15, polish: 0.12, cracks: 0.6, slab: 5,
    dash: [3, 9], quiet: 9.5, bars: [0.6, 1.2], yellow: [0.63, 0.34, 0.035],
    gutter: 0.5,
    kerb: { wide: 0.16, tone: [0.29, 0.277, 0.254] },
    flags: { size: [1.5, 1.5], tone: [0.266, 0.254, 0.233], swing: 0.22, broken: 0.2 },
    // between gardens the footpath has grass on both sides. it lies so far from the kerb, under the feet of scene/footways.py.
    footpath: [1.35, 3.25],
    pit: { size: [1.25, 1.25], grate: true }, gum: 0.25, leaf: [0.24, 0.17, 0.05],
    tracks: { tram: { gauge: 1.435, bed: 1.7 }, slab: 4 },
    works: [
      { ground: "seal", every: 9, share: 0.7, long: [0.03, 0.07], wander: 0.22, high: [-5, 3] },
      { ground: "seal", every: 34, share: 0.6, long: [9, 26], wide: [0.04, 0.08], high: [-3, 2] },
      { ground: "patch", every: 57, share: 0.4, long: [2, 9], wide: [1.2, 3], high: [-4, 8] },
      { ground: "patch", every: 91, share: 0.4, radius: 0.32, high: [-24, -12] },
      drain(63, 0.7),
      cover(61, 0.65, [-15, -4], 0.34),
      { ground: "iron", every: 37, share: 0.4, long: [0.6, 0.6], wide: [0.6, 0.6], kerb: -2.3, high: [-2, 2] },
    ],
  },
};
// only the roads around the core have hills. height(x, z) is their ground.
export const kindOf = ({ kinds = {}, steep }, height) => ({ name, kind }, from, to) => {
  const climbs = () => steep && height && Math.abs(height(...from) - height(...to)) > steep * Math.hypot(from[0] - to[0], from[1] - to[1]);
  return ground[kind ?? kinds[name] ?? (climbs() ? "grooved" : "asphalt")];
};

// places from nought to one out of one throw.
const spread = (roll, shift) => ((roll >>> shift) & 63) / 63;
const lanesOf = (row, at = 0) => {
  const half = row[at + 5], code = row[at + 7], lanes = (code >> 4) & 15;
  const laneWide = laneOf(2 * half, lanes, code & marks.highway), paved = (laneWide * lanes) / 2;
  return { half, lanes, laneWide, paved, highway: code & marks.highway, leafy: code & marks.leafy, number: row[at + 6], kind: (code >> 8) & 7, from: row[at + 8], to: row[at + 9] };
};
// a work at the kerb counts the two sides of the road, a wide one its lanes.
const rowsOf = ({ wide, radius, kerb }, { lanes }) => (kerb ? 2 : wide || radius ? lanes : 1);

// where work k lies in one stretch of a lane: its middle and half its size, along the
// road and across it. the middle of a junction belongs to several roads and has none.
// work() in the shader below throws the same dice.
const box = { s: 0, d: 0, long: 0, wide: 0, roll: 0 }, junction = 5.5;
function placeOf({ ground, every, share, long, wide, radius, kerb }, k, road, stretch, lane) {
  // no pipe lies below a highway, and nobody leaves a hole in it.
  if (road.highway && (radius || (ground !== "seal" && ground !== "patch"))) return null;
  const roll = dice(road.number + k * 0x100000, stretch * 16 + (wide || radius ? lane : 15));
  if (roll >>> 24 >= share * 256) return null;
  box.roll = roll;
  box.long = radius ?? (long[0] + (long[1] - long[0]) * spread(roll, 0)) / 2;
  box.wide = radius ?? (wide ? Math.min(wide[0] + (wide[1] - wide[0]) * spread(roll, 6), road.laneWide) / 2 : road.half);
  box.s = (stretch + 0.5) * every + (spread(roll, 12) - 0.5) * (every - 2 * box.long);
  if (Math.min(box.s - box.long - road.from, road.to - box.s - box.long) < -junction) return null;
  box.d = kerb ? (lane * 2 - 1) * (road.half - kerb)
    : wide || radius ? (lane + 0.5) * road.laneWide - road.paved + (spread(roll, 18) - 0.5) * (road.laneWide - 2 * box.wide) : 0;
  return box;
}
const bend = (d, roll) => Math.sin(d * 0.8 + (roll & 63)) + 0.6 * Math.sin(d * 2.1 + (roll & 127)) + 0.3 * Math.sin(d * 5.3 + (roll & 255)) + 0.14 * Math.sin(d * 12.7 + (roll & 511));

// every work on one piece of road of this length.
function eachOn(works, row, length, use) {
  const road = lanesOf(row), start = row[4];
  works.forEach((work, k) => {
    for (let stretch = Math.floor(start / work.every); stretch * work.every < start + length; stretch++)
      for (let lane = 0; lane < rowsOf(work, road); lane++) {
        const at = placeOf(work, k, road, stretch, lane);
        if (at) use(work, k, at);
      }
  });
}
const wayOf = ([ax, az, bx, bz]) => {
  const length = Math.hypot(bx - ax, bz - az);
  return [length, (bx - ax) / length, (bz - az) / length];
};

// every metre of the works on one piece of road, for the map of the streets.
export const touch = ({ works }) => (rows, mark) => {
  const rim = 0.7;
  for (const row of rows) {
    const [ax, az, , , start] = row, [length, u, v] = wayOf(row);
    eachOn(works, row, length, (work, k, at) => {
      const reach = rim + 2.1 * (work.wander ?? 0);
      const from = Math.max(at.s - at.long - reach, start) - start, to = Math.min(at.s + at.long + reach, start + length) - start;
      for (let s = from; s < to + 1; s++)
        for (let d = at.d - at.wide - rim; d < at.d + at.wide + rim + 1; d++) {
          const a = Math.min(s, to), b = Math.min(d, at.d + at.wide + rim);
          mark(k, ax + u * a - v * b, az + v * a + u * b);
        }
    });
  }
};

// the round covers in one piece of road, each with its dice. where two roads meet, one hides those of the other.
export function coversOn({ works }, row) {
  const [ax, az, , , start] = row, [length, u, v] = wayOf(row), { from, to } = lanesOf(row), covers = [];
  eachOn(works, row, length, ({ ground, radius }, k, { s, d, roll }) => {
    if (ground !== "iron" || !radius || s < Math.max(start, from) || s >= Math.min(start + length, to)) return;
    covers.push({ x: ax + u * (s - start) - v * d, z: az + v * (s - start) + u * d, roll });
  });
  return covers;
}

// between gardens grass lies on both sides of the footpath, and a little concrete leads through it to the street. gardenLook
// in street-look.js throws the same dice.
function inGrass([near, far], wide, road, { along, aside, kerb }) {
  if (!road.leafy || along - road.from < 1 || road.to - along < 1 || -kerb < wide || (-kerb > near && -kerb < far)) return false;
  if (-kerb > far) return true;
  const stretch = Math.floor(along / 19), door = dice(road.number * 2 + (aside > 0), stretch + 7919);
  return !(door & 48) || Math.abs(along - (stretch + 0.5) * 19 - (((door >>> 8) & 63) / 63 - 0.5) * 13) > (door & 7 ? 0.6 : 1.5);
}

// what lies under a wheel or a foot: the ground, how high it stands in millimetres, and
// a number that changes with every edge that a wheel passes.
export function surfaceAt({ works, slab, flags, pit, footpath, kerb: edge }, rows, spot, out) {
  const road = lanesOf(rows, spot.row), { along, aside, kerb } = spot;
  const lane = Math.min(Math.max(Math.floor((aside + road.paved) / road.laneWide), 0), road.lanes - 1);
  for (let k = works.length - 1; k >= 0; k--) {
    if (!((spot.works >> k) & 1)) continue;
    const { every, radius, wander, high } = works[k], stretch = Math.floor(along / every);
    const side = works[k].kerb ? +(aside > 0) : lane, at = placeOf(works[k], k, road, stretch, side);
    if (!at) continue;
    const s = along - at.s - (wander ? wander * bend(aside, at.roll) : 0), d = aside - at.d;
    if (radius ? Math.hypot(s, d) > radius : Math.abs(s) > at.long || Math.abs(d) > at.wide) continue;
    return found(out, ground[works[k].ground], k * 0x10000 + stretch * 16 + side + 0x1000000, high, at.roll);
  }
  if (footpath && inGrass(footpath, edge.wide, road, spot))
    return found(out, ground.soil, 0x6000000 + Math.floor(along / 2), [-6, 6], dice(road.number, Math.floor(along / 2)));
  if (kerb < 0 && pit && inHole(pit.size, rows, spot))
    return found(out, pit.grate ? ground.grate : ground.soil, 0x5000000 + Math.floor(along), pit.grate ? [-4, 0] : [-40, -20], road.number);
  if (kerb < 0) {
    const [long, wide] = flags.size ?? [flags.herringbone * 2, flags.herringbone];
    const piece = Math.floor(along / long) * 256 + Math.floor(-kerb / wide);
    return found(out, ground.flags, piece + 0x2000000, [-1, 1], dice(road.number, piece));
  }
  const concrete = road.kind === ground.concrete || road.kind === ground.grooved, part = Math.floor(along / (concrete ? slab : section)) * 16 + (concrete ? lane : 15);
  return found(out, road.kind, part, [-2, 2], dice(road.number, part));
}
// a tree has a hole in its pavement, which lies like the flags around it.
function inHole([long, wide], rows, { row, south, west }) {
  const dx = rows[row + 2] - rows[row], dz = rows[row + 3] - rows[row + 1], length = Math.hypot(dx, dz);
  return Math.abs(south * dx + west * dz) < (long / 2) * length && Math.abs(west * dx - south * dz) < (wide / 2) * length;
}
function found(out, ground, piece, [low, high], roll) {
  out.ground = ground;
  out.piece = piece;
  out.high = low + (high - low) * (((roll >>> 8) & 255) / 255);
  return out;
}

// the whole answer for a wheel or a foot. rails lie on top of everything, in a bed of
// concrete slabs. a wheel feels a rail as wide as its head and the groove beside it.
export function groundAt(city, streets, tracks) {
  const spot = {}, track = {};
  return (x, z, out, deck = 0) => {
    if (streets.at(x, z, spot, deck).row < 0) return found(out, ground.asphalt, -1, [0, 0], 0);
    if (city.tracks && tracks.at(x, z, track).bed > 0 && (spot.kerb > 0 || track.apart)) {
      const { slab } = city.tracks;
      if (Math.abs(track.rail) < 0.05) return found(out, ground.rail, 0x4000000 + track.number, [2, 2], 0);
      const cast = Math.floor(track.along / slab);
      return found(out, ground.concrete, 0x3000000 + cast * 2 + (track.rail < 0), [-1, 1], dice(track.number, cast));
    }
    return surfaceAt(city, streets.rows, spot, out);
  };
}

// how deep the rain stands, above nought where it covers the stones: kerb is the metres
// to the kerb, bands how far a place lies in the rut of the wheels, hollow the shape of
// the ground from nought to one, and wet the wetness of the street. the low places fill
// first and dry last.
const pools = { gutter: 0.75, rut: 0.3, hollow: 1.5, dry: 1.12, rise: 0.7 };
export const pooled = (kerb, bands, hollow, wet) =>
  pools.gutter * Math.min(1, Math.max(0, 1 - kerb / 0.9)) + pools.rut * bands + pools.hollow * hollow - pools.dry - pools.rise * (1 - wet);
// the same under a wheel. hollow(x, z) is the shape of the ground.
export function waterAt(streets, hollow) {
  const spot = {};
  return (x, z, deck, wet) => {
    const { row, along, aside, kerb } = streets.at(x, z, spot, deck);
    if (row < 0 || kerb < 0) return -1;
    const { lanes, laneWide, paved, from, to } = lanesOf(streets.rows, row), edge = aside + paved;
    const lane = Math.min(Math.max(Math.floor(edge / laneWide), 0), lanes - 1);
    const rut = (Math.abs(edge - (lane + 0.5) * laneWide) - 0.82) / 0.3;
    return pooled(kerb, along > from && along < to ? Math.exp(-rut * rut) : 0, hollow(x, z), wet);
  };
}

// numbers in the language of the shader.
export const num = (x) => (Number.isInteger(x) ? x + "." : String(x));
export const vec = (list) => `vec${list.length}(${list.map(num).join(", ")})`;

// the same for a pixel. work() returns how far the pixel lies from the middle, along the
// road and across it, and half the size, and leaves its dice in roll. each work of the
// city becomes one call, in the order of the list, for the squares that it touches.
export const workCode = `
  float pooled(float kerb, float bands, float hollow) {
    return ${num(pools.gutter)} * clamp(1. - kerb / .9, 0., 1.) + ${num(pools.rut)} * bands + ${num(pools.hollow)} * hollow - ${num(pools.dry)} - ${num(pools.rise)} * (1. - wetness);
  }
  uint roll;
  float rolled(int shift) { return float(roll >> shift & 63u) / 63.; }
  vec4 work(Street street, int lane, float laneWide, int k, float every, float share, vec2 lengths, vec2 widths, float kerb) {
    float stretch = floor(street.along / every);
    roll = dice(street.number + (k << 20), int(stretch) * 16 + (widths.y > 0. ? lane : 15));
    if (float(roll >> 24) >= share * 256.) return vec4(1e3, 1e3, 1., 1.);
    vec2 size = vec2(mix(lengths.x, lengths.y, rolled(0)),
      widths.y > 0. ? min(mix(widths.x, widths.y, rolled(6)), laneWide) : 2. * street.wide) * .5;
    float middle = (stretch + .5) * every + (rolled(12) - .5) * (every - 2. * size.x);
    if (min(middle - size.x - street.lines.x, street.lines.y - middle - size.x) < -${junction}) return vec4(1e3, 1e3, 1., 1.);
    vec2 off = vec2(street.along - middle, street.aside);
    if (kerb != 0.) off.y -= float(lane * 2 - 1) * (street.wide - kerb);
    else if (widths.y > 0.) off.y -= (float(lane) + .5 - .5 * float(street.lanes)) * laneWide + (rolled(18) - .5) * (laneWide - 2. * size.y);
    return vec4(off, size);
  }
  float bend(float aside) {
    vec4 waves = sin(aside * vec4(.8, 2.1, 5.3, 12.7) + vec4(roll & 63u, roll & 127u, roll & 255u, roll & 511u));
    return dot(waves, vec4(1., .6, .3, .14));
  }
`;
export const eachWork = ({ works }, onRoad, draw) => works.map((work, k) => {
  const { every, share, long, wide, radius, kerb = 0, wander } = work, size = radius && [radius * 2, radius * 2];
  if (kerb >= 0 !== onRoad) return "";
  return `if ((street.works >> ${k} & 1) == 1) {
      vec4 at = work(street, ${kerb ? "street.aside > 0. ? 1 : 0" : "lane"}, laneWide, ${k}, ${num(every)}, ${num(share)}, ${vec(size ?? long)}, ${vec(size ?? wide ?? [0, 0])}, ${num(kerb)});
      // most of its squares lie beside it.
      if (abs(at.x) < at.z + ${num(0.35 + 2.1 * (wander ?? 0))} + px.x && abs(at.y) < at.w + .35 + px.y) {
        ${wander ? `at.x -= ${num(wander)} * bend(street.aside);` : ""}
        ${draw[work.ground](work)}
      }
    }`;
}).join("\n");
