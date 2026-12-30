// a block of flats behind the sweet shop, on the outline of the map. its roof follows what a satellite sees: a white
// parapet, a room over the stairs with solar panels on top, tanks and a light canopy. nobody has a picture of its walls,
// so the windows, the balconies and the colours are those of its neighbourhood.
import { kinds, luck, middle, pairs } from "./sidon-stone.js";

const foot = 3.9, storey = 3.2, brim = 1.1;
const coat = { kind: kinds.render, tone: 0.15 }, clad = { kind: kinds.smooth, tone: 0.55 }, trim = { kind: kinds.white, tone: 0.86 }, iron = { kind: kinds.steel, tone: 0.12 }, zinc = { kind: kinds.steel, tone: 0.8 };
const door = (at) => ({ at, wide: 1.9, low: 0.04, high: 2.4, blind: true }), window = (at) => ({ at, wide: 1.35, low: 0.95, high: 2.35, blind: true, sill: true });
const small = (at) => ({ at, wide: 0.7, low: 1.45, high: 2.25, sill: true });

// what each wall has on its upper floors and on the ground, in metres from its left end on the map. the first wall looks
// at the street, and the others follow around the house.
const fronts = [
  {
    upper: [door(3.2), door(7.3), small(10.7), { at: 13.2, wide: 1.5, low: 0.35, high: 2.75, stairs: true }, small(15.7), door(19.1), door(23.2)],
    lower: [
      { at: 3.1, wide: 3.3, low: 0.02, high: 2.9, shutter: 0.72 }, { at: 7.6, wide: 3.3, low: 0.02, high: 2.9, shutter: 0.72 }, { at: 13.2, wide: 2.3, low: 0.02, high: 2.65, stairs: true },
      { at: 18.8, wide: 3.3, low: 0.9, high: 2.9, sill: true }, { at: 23.3, wide: 3.3, low: 0.9, high: 2.9, sill: true },
    ],
    balconies: [[1.4, 9.1], [17.3, 25]],
  },
  { upper: [window(2.5), small(5.1), window(7.8)], lower: [small(2.5), small(5.1), small(7.8)], balconies: [] },
  { upper: [window(2.3), window(5.6), door(9.4), door(12.4)], lower: [window(2.3), window(5.6), window(9.4), window(12.4)], balconies: [[7.8, 14]] },
  { upper: [door(2.9), door(7), door(11.1)], lower: [window(2.9), window(7), window(11.1)], balconies: [[1.2, 12.8]] },
  { upper: [door(4.4), window(9), small(12), window(15.2)], lower: [window(4.4), small(9), small(12), window(15.2)], balconies: [[2.3, 6.5]] },
];

export function flats(q, { ring: flat, floors }, height) {
  const ring = pairs(flat), [a, b] = ring, long = Math.hypot(b[0] - a[0], b[1] - a[1]), heart = middle(ring);
  const grounds = ring.map((p) => height(...p)), deep = Math.min(...grounds) - 0.6;
  // the floor lies level with the paving at the door, since feet and wheels feel the ground alone.
  const y0 = (grounds[0] + grounds[1]) / 2 + 0.05;
  const level = (n) => y0 + (n ? foot + (n - 1) * storey : 0), top = level(floors);
  // metres along the street from the west end, and metres behind the front.
  const [ux, uz] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], back = (heart[0] - a[0]) * -uz + (heart[1] - a[1]) * ux > 0 ? 1 : -1;
  const at = (u, v) => [a[0] + ux * u - uz * back * v, a[1] + uz * u + ux * back * v];
  const solid = (corners, low, high, look) => {
    q.extrude([corners], low, high, { ...look, roof: look.kind });
    q.plate(corners, [], low, look);
  };
  const block = (u0, u1, v0, v1, low, high, look) => solid([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], low, high, look);

  for (const [n, front] of fronts.entries()) side(n, ring[n], ring[(n + 1) % ring.length], front);
  roof();
  yard();

  function side(n, [ax, az], [bx, bz], { upper, lower, balconies }) {
    const wide = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / wide, dz = (bz - az) / wide, out = (heart[0] - ax) * dz - (heart[1] - az) * dx < 0 ? 1 : -1;
    // a place on this wall: metres along it, before it and above the sea.
    const on = (s, o) => [ax + dx * s + dz * out * o, az + dz * s - dx * out * o], point = (s, o, y, u = s, v = y - y0) => [on(s, o)[0], y, on(s, o)[1], u, v];
    const bar = (s0, s1, o0, o1, low, high, look) => solid([on(s0, o0), on(s1, o0), on(s1, o1), on(s0, o1)], low, high, look);
    const sheet = (s0, s1, o, low, high, look) => q.face([point(s0, o, low, 0, 0), point(s1, o, low, s1 - s0, 0), point(s1, o, high, s1 - s0, high - low), point(s0, o, high, 0, high - low)], { ...look, long: s1 - s0, top: high - low });
    const holes = [];
    for (let floor = 0; floor < floors; floor++)
      for (const one of floor ? upper : lower) holes.push({ ...one, floor, from: one.at - one.wide / 2, to: one.at + one.wide / 2, under: level(floor) + one.low, over: level(floor) + one.high, seed: luck(n * 31 + floor * 7.3, one.at) });
    // the wall in pieces around its windows, clad with stone on the ground floor.
    const steps = (list) => [...new Set(list.map((v) => Math.round(v * 1000) / 1000))].sort((p, r) => p - r);
    const across = steps([0, wide, ...holes.flatMap(({ from, to }) => [from, to])]), up = steps([deep, level(1), top + brim, ...holes.flatMap(({ under, over }) => [under, over])]);
    for (let j = 1; j < up.length; j++) {
      const mid = (up[j] + up[j - 1]) / 2, row = holes.filter(({ under, over }) => mid > under && mid < over), look = { ...(mid < level(1) ? clad : coat), long: wide, top: top + brim - y0 };
      for (let i = 1, from = 0; i <= across.length; i++) {
        const open = i < across.length && row.some((one) => (across[i] + across[i - 1]) / 2 > one.from && (across[i] + across[i - 1]) / 2 < one.to);
        if (i < across.length && !open) continue;
        const to = across[i - 1];
        if (to > from) q.face([point(from, 0, up[j - 1]), point(to, 0, up[j - 1]), point(to, 0, up[j]), point(from, 0, up[j])], look);
        from = across[i];
      }
    }
    for (const { floor, from, to, under, over, seed, blind, sill, stairs, shutter } of holes) {
      const deepness = shutter ? 0.3 : 0.2, reveal = floor ? coat : clad;
      for (const [s, t, low, high] of [[from, from, under, over], [to, to, under, over], [from, to, under, under], [from, to, over, over]])
        q.face([point(s, 0, low), point(t, 0, s === t ? high : low), point(t, -deepness, s === t ? high : low), point(s, -deepness, low)], { ...reveal, long: wide, top: top - y0 });
      if (shutter) {
        sheet(from, to, -deepness, under, over, { kind: kinds.slats, tone: shutter });
        continue;
      }
      // the light on the stairs is on all night.
      sheet(from, to, -deepness, under, over, { kind: kinds.glass, tone: stairs ? 1 : 0.02 + 0.9 * seed });
      if (sill) bar(from - 0.1, to + 0.1, -deepness, 0.09, under - 0.07, under, trim);
      if (!blind) continue;
      // a blind of slats is down as far as the people like.
      const down = seed < 0.3 ? 0.16 : seed < 0.75 ? 0.3 + 0.5 * seed : 1.5;
      sheet(from, to, -deepness + 0.07, Math.max(under, over - down), over, { kind: kinds.slats, tone: 0.1 });
      if (seed > 0.42 && seed < 0.86) cooler(to + 0.55, level(floor) + 2.05);
    }
    function cooler(s, y) {
      bar(s - 0.41, s + 0.41, 0.06, 0.36, y, y + 0.56, trim);
      q.face(Array.from({ length: 10 }, (_, k) => point(s - 0.1 + 0.21 * Math.cos(k * 0.6283), 0.37, y + 0.28 + 0.21 * Math.sin(k * 0.6283))), { kind: kinds.dark });
    }
    // a band of stone over the ground floor, thin lines at the floors and the cap of the parapet.
    bar(-0.1, wide + 0.1, -0.05, 0.13, level(1) - 0.3, level(1) - 0.02, trim);
    for (let floor = 2; floor <= floors; floor++) bar(-0.04, wide + 0.04, -0.05, 0.05, level(floor) - 0.16, level(floor) - 0.03, trim);
    bar(-0.08, wide + 0.08, -0.26, 0.08, top + brim, top + brim + 0.1, trim);
    q.face([point(0.1, -0.2, top), point(wide - 0.1, -0.2, top), point(wide - 0.1, -0.2, top + brim), point(0.1, -0.2, top + brim)], { ...trim, tone: 0.7 });
    bar(wide - 0.42, wide - 0.32, 0.02, 0.12, deep, top, zinc);

    for (const [k, [from, to]] of balconies.entries()) {
      const reach = n ? 1.25 : 1.45;
      // the highest one has a roof of its own.
      bar(from, to, 0, reach, top - 0.16, top, trim);
      for (let floor = 1; floor < floors; floor++) {
        const y = level(floor), over = y + storey - 0.16;
        bar(from, to, 0, reach, y - 0.16, y, trim);
        for (const [s0, s1, o0, o1] of [[from, to, reach - 0.12, reach], [from, from + 0.12, 0, reach], [to - 0.12, to, 0, reach]]) bar(s0, s1, o0, o1, y, y + 0.42, coat);
        for (const h of [0.6, 0.79, 1]) {
          bar(from, to, reach - 0.08, reach - 0.04, y + h, y + h + 0.035, iron);
          for (const s of [from + 0.04, to - 0.08]) bar(s, s + 0.04, 0, reach - 0.04, y + h, y + h + 0.035, iron);
        }
        const posts = Math.round((to - from) / 1.3);
        for (let i = 0; i <= posts; i++) {
          const s = from + 0.04 + ((to - from - 0.12) * i) / posts;
          bar(s, s + 0.04, reach - 0.08, reach - 0.04, y + 0.42, y + 1.03, iron);
        }
        // a wall parts two flats, and striped cloth keeps the sun out.
        const seed = luck(floor * 3.7 + n, k + 2), half = (to - from) / 2;
        if (seed > 0.45) {
          const s0 = seed > 0.75 ? from + 0.15 : from + half, s1 = s0 + half * (seed > 0.6 ? 0.96 : 0.6);
          sheet(s0, s1, reach - 0.16, y + 0.5, over, { kind: kinds.slats, tone: 0.9 });
        }
      }
    }
    if (n) return;
    // the way in: a frame of pale stone, a slab, a roof on two posts and a lamp.
    const s = 13.2, y = y0;
    for (const [s0, s1, low, high] of [[s - 1.45, s - 1.15, y, y + 2.95], [s + 1.15, s + 1.45, y, y + 2.95], [s - 1.15, s + 1.15, y + 2.65, y + 2.95]]) bar(s0, s1, -0.05, 0.16, low, high, trim);
    bar(s - 2, s + 2, 0, 1.9, y - 0.8, y, clad);
    bar(s - 2.1, s + 2.1, 0, 2, y + 3.05, y + 3.24, trim);
    for (const side of [-1.85, 1.8]) bar(s + side, s + side + 0.09, 1.7, 1.79, y, y + 3.05, iron);
    bar(s - 0.35, s + 0.35, 0.7, 1.1, y + 2.98, y + 3.05, { kind: kinds.glass, tone: 1 });
    for (const side of [-0.14, 0.1]) bar(s + side, s + side + 0.04, -0.17, -0.11, y + 0.75, y + 1.55, zinc);
    // two pots with a little tree each stand at the steps.
    for (const side of [-3.1, 3.1]) q.lathe(...on(s + side, 1.1), height(...on(s + side, 1.1)), [[0.28, -0.1], [0.42, 0.62], [0.36, 0.62], [0.34, 0.5], [0, 0.5]], 12, { kind: kinds.tiles, tone: 0.4 });
  }

  function roof() {
    q.plate(ring, [], top, { kind: kinds.roof, tone: 0.62 });
    // the room over the stairs with the panels on it. they lean to the south, away from the street.
    const high = top + 2.9;
    block(7.2, 15.4, 4.4, 14.8, top, high, coat);
    block(7, 15.6, 4.2, 15, high, high + 0.16, trim);
    q.face([[15.42, 6.2, 0], [15.42, 7.2, 0], [15.42, 7.2, 2.1], [15.42, 6.2, 2.1]].map(([u, v, y]) => [at(u, v)[0], top + y, at(u, v)[1], v, y]), { kind: kinds.slats, tone: 0.3 });
    const panels = (u0, u1, v0, v1, y) => {
      const rise = 0.36 * (v1 - v0), across = u1 - u0, along = Math.hypot(v1 - v0, rise);
      const corner = (u, v, lift = 0) => [at(u, v)[0], y + 0.35 + (rise * (v1 - v)) / (v1 - v0) + lift, at(u, v)[1]];
      q.face([[...corner(u0, v0), 0, 0], [...corner(u1, v0), across, 0], [...corner(u1, v1), across, along], [...corner(u0, v1), 0, along]], { kind: kinds.solar, long: across, top: along });
      for (let k = 0; k <= 3; k++) {
        const u = u0 + 0.15 + ((across - 0.3) * k) / 3;
        for (const v of [v0 + 0.2, v1 - 0.2]) block(u - 0.03, u + 0.03, v - 0.03, v + 0.03, y, corner(u, v)[1] - 0.02, zinc);
      }
    };
    panels(8.2, 14.6, 5, 8.9, high + 0.16);
    panels(8.2, 14.6, 10, 13.9, high + 0.16);
    panels(19.6, 22.9, 3.6, 7.5, top);
    for (const [u, v] of [[16.9, 9.4], [18.3, 9.7], [17.5, 8.1]]) {
      for (const [p, r] of [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]]) block(u + p - 0.04, u + p + 0.04, v + r - 0.04, v + r + 0.04, top, top + 0.6, zinc);
      q.lathe(...at(u, v), top + 0.55, [[0, 0], [0.6, 0], [0.6, 1.25], [0.52, 1.42], [0.2, 1.5], [0.2, 1.6], [0, 1.6]], 14, trim);
    }
    // the canopy at the back stands along the slanting wall.
    const [c, d] = [ring[2], ring[3]].map(([x, z]) => [(x - a[0]) * ux + (z - a[1]) * uz, ((z - a[1]) * ux - (x - a[0]) * uz) * back]);
    const length = Math.hypot(d[0] - c[0], d[1] - c[1]), e = [(d[0] - c[0]) / length, (d[1] - c[1]) / length], inside = (s, o) => at(c[0] + e[0] * s - Math.abs(e[1]) * o, c[1] + e[1] * s - Math.abs(e[0]) * o);
    q.face([[3, 0.5, 2.3], [11, 0.5, 2.3], [11, 3.3, 2.65], [3, 3.3, 2.65]].map(([s, o, y]) => [inside(s, o)[0], top + y, inside(s, o)[1], s, o]), { ...trim, tone: 0.95 });
    for (const s of [3.1, 7, 10.9]) for (const [o, y] of [[0.6, 2.3], [3.2, 2.63]]) q.box(...inside(s, o), 0.07, 0.07, 0, top, top + y, zinc);
    for (const [u, v] of [[2.2, 2], [3.6, 2], [24.6, 1.6]]) block(u, u + 0.9, v, v + 0.36, top + 0.1, top + 0.85, trim);
  }

  // the drive on the west side has a gate at the street and a low wall at its end.
  function yard() {
    const ground = (u, v) => height(...at(u, v));
    for (const u of [-8.5, -0.75]) {
      block(u, u + 0.45, 3.7, 4.15, ground(u, 3.9) - 0.4, ground(u, 3.9) + 1.9, clad);
      block(u - 0.06, u + 0.51, 3.64, 4.21, ground(u, 3.9) + 1.9, ground(u, 3.9) + 2, trim);
    }
    const y = ground(-6, 3.9) + 0.08;
    for (const h of [0, 1.5]) block(-8.05, -4.6, 3.9, 3.96, y + h, y + h + 0.06, iron);
    for (let u = -8; u < -4.6; u += 0.17) block(u, u + 0.03, 3.915, 3.945, y, y + 1.5, iron);
    const low = Math.min(ground(-6, 17.9), ground(0, 17.9));
    block(-6.1, 0, 17.7, 17.9, low - 0.5, low + 1.4, coat);
    block(-6.1, 0, 17.66, 17.94, low + 1.4, low + 1.48, trim);
  }
}
