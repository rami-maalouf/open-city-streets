// what a road is made of, and what the years did to it.
//
// one list of numbers for each city. the pixels draw it and the wheels roll over it, so
// you see, hear and feel the same seam. lengths are metres and heights millimetres.
import { dice } from "./street-map.js";

// what can lie under a wheel. the first four can be a whole road, and their number is
// the kind that street-map.js keeps for each piece.
export const grounds = ["asphalt", "concrete", "setts", "brick", "patch", "seal", "iron", "steel"];
export const ground = Object.fromEntries(grounds.map((name, i) => [name, i]));

// asphalt goes down in sections of this length, and each one ages by itself.
export const section = 61;

// a work lies somewhere in its own stretch of a lane, and a share of the stretches has
// one. `long` and `wide` give its smallest and its largest size. without `wide` it
// crosses the whole road, `wander` bends it, and with a `radius` it is round. a later
// one lies on top.
export const cities = {
  "midtown-drive": {
    slab: 6.1,
    works: [
      { ground: "seal", every: 13, share: 0.55, long: [0.03, 0.07], wander: 0.16, high: [-3, 2] },
      { ground: "patch", every: 41, share: 0.5, long: [2.5, 13], wide: [1.3, 3.3], high: [-4, 7] },
      { ground: "patch", every: 97, share: 0.6, long: [0.8, 1.5], high: [-9, -3] },
      { ground: "patch", every: 23, share: 0.34, long: [0.9, 2.4], wide: [0.8, 1.7], high: [2, 9] },
      { ground: "iron", every: 47, share: 0.7, radius: 0.38, high: [-13, -5] },
      { ground: "steel", every: 230, share: 0.3, long: [1.5, 1.5], wide: [2.4, 3], high: [22, 25] },
    ],
  },
};

// five numbers from one throw: how likely, and four places from nought to one.
const spread = (roll, shift) => ((roll >>> shift) & 63) / 63;
const lanesOf = (row, at = 0) => {
  const half = row[at + 5], code = row[at + 7], lanes = (code >> 3) & 15;
  return { half, lanes, laneWide: (2 * half) / lanes, number: row[at + 6], kind: code >> 7 };
};

// where work k lies in one stretch of a lane: its middle and half its size, along the
// road and across it. work() in the shader below throws the same dice.
const box = { s: 0, d: 0, long: 0, wide: 0, roll: 0 };
function place({ every, share, long, wide, radius }, k, road, stretch, lane) {
  const roll = dice(road.number + k * 0x100000, stretch * 16 + (wide || radius ? lane : 15));
  if (roll >>> 24 >= share * 256) return null;
  box.roll = roll;
  box.long = radius ?? (long[0] + (long[1] - long[0]) * spread(roll, 0)) / 2;
  box.wide = radius ?? (wide ? Math.min(wide[0] + (wide[1] - wide[0]) * spread(roll, 6), road.laneWide) / 2 : road.half);
  box.s = (stretch + 0.5) * every + (spread(roll, 12) - 0.5) * (every - 2 * box.long);
  box.d = wide || radius ? (lane + 0.5) * road.laneWide - road.half + (spread(roll, 18) - 0.5) * (road.laneWide - 2 * box.wide) : 0;
  return box;
}
const bend = (d, roll) => Math.sin(d * 1.7 + (roll & 63)) + 0.5 * Math.sin(d * 5.3 + (roll & 511));

// every metre of the works on one piece of road, for the map of the streets.
export const touch = ({ works }) => (row, mark) => {
  const [ax, az, bx, bz, start] = row, length = Math.hypot(bx - ax, bz - az), u = (bx - ax) / length, v = (bz - az) / length;
  const road = lanesOf(row), rim = 0.7;
  works.forEach((work, k) => {
    const reach = rim + 1.5 * (work.wander ?? 0);
    for (let stretch = Math.floor(start / work.every); stretch * work.every < start + length; stretch++)
      for (let lane = 0; lane < (work.wide || work.radius ? road.lanes : 1); lane++) {
        const at = place(work, k, road, stretch, lane);
        if (!at) continue;
        const from = Math.max(at.s - at.long - reach, start) - start, to = Math.min(at.s + at.long + reach, start + length) - start;
        for (let s = from; s < to + 1; s++)
          for (let d = at.d - at.wide - rim; d < at.d + at.wide + rim + 1; d++) {
            const a = Math.min(s, to), b = Math.min(d, at.d + at.wide + rim);
            mark(k, ax + u * a - v * b, az + v * a + u * b);
          }
      }
  });
};

// what lies under a wheel: the ground, how high it stands in millimetres, and a number
// that changes with every edge that the wheel passes.
export function surfaceAt({ works, slab }, rows, spot, out) {
  const road = lanesOf(rows, spot.row), { along, aside } = spot;
  const lane = Math.min(Math.max(Math.floor((aside + road.half) / road.laneWide), 0), road.lanes - 1);
  for (let k = works.length - 1; k >= 0; k--) {
    if (!((spot.works >> k) & 1)) continue;
    const { every, radius, wander, high } = works[k], stretch = Math.floor(along / every);
    const at = place(works[k], k, road, stretch, lane);
    if (!at) continue;
    const s = along - at.s - (wander ? wander * bend(aside, at.roll) : 0), d = aside - at.d;
    if (radius ? Math.hypot(s, d) > radius : Math.abs(s) > at.long || Math.abs(d) > at.wide) continue;
    return found(out, ground[works[k].ground], k * 0x10000 + stretch * 16 + lane + 0x1000000, high, at.roll);
  }
  const concrete = road.kind === ground.concrete, part = Math.floor(along / (concrete ? slab : section)) * 16 + (concrete ? lane : 15);
  return found(out, road.kind, part, [-2, 2], dice(road.number, part));
}
function found(out, ground, piece, [low, high], roll) {
  out.ground = ground;
  out.piece = piece;
  out.high = low + (high - low) * (((roll >>> 8) & 255) / 255);
  return out;
}

const n = (x) => (Number.isInteger(x) ? x + "." : String(x));
const pair = ([a, b]) => `vec2(${n(a)}, ${n(b)})`;

// the same for a pixel. work() returns the metres inside, along and across, and half the
// size, and leaves its dice in roll. each work of the city becomes one call, in the order
// of the list, for the squares that it touches.
export const workCode = `
  uint roll;
  float rolled(int shift) { return float(roll >> shift & 63u) / 63.; }
  vec4 work(Street street, int lane, float laneWide, int k, float every, float share, vec2 lengths, vec2 widths, float wander) {
    float stretch = floor(street.along / every);
    roll = dice(street.number + (k << 20), int(stretch) * 16 + (widths.y > 0. ? lane : 15));
    if (float(roll >> 24) >= share * 256.) return vec4(-1e3, -1e3, 1., 1.);
    vec2 size = vec2(mix(lengths.x, lengths.y, rolled(0)),
      widths.y > 0. ? min(mix(widths.x, widths.y, rolled(6)), laneWide) : 2. * street.wide) * .5;
    float s = street.along - (stretch + .5) * every - (rolled(12) - .5) * (every - 2. * size.x);
    if (wander > 0.) s -= wander * (sin(street.aside * 1.7 + float(roll & 63u)) + .5 * sin(street.aside * 5.3 + float(roll & 511u)));
    float d = street.aside - (widths.y > 0. ? (float(lane) + .5) * laneWide - street.wide + (rolled(18) - .5) * (laneWide - 2. * size.y) : 0.);
    return vec4(size - abs(vec2(s, d)), size);
  }
`;
export const eachWork = ({ works }, draw) => works.map(({ ground, every, share, long, wide, radius, wander = 0 }, k) => {
  const size = radius ? [radius * 2, radius * 2] : null;
  return `if ((street.works >> ${k} & 1) == 1) {
      vec4 at = work(street, lane, laneWide, ${k}, ${n(every)}, ${n(share)}, ${pair(size ?? long)}, ${pair(size ?? wide ?? [0, 0])}, ${n(wander)});
      ${draw(ground)}
    }`;
}).join("\n");
