// the quarter behind the sweet shop, house by house: blocks of flats on their measured outlines with real openings in
// their walls, balconies where a picture from above shows them, and on the roofs the panels, rooms and terraces of today.
// scene/beirut/region/sidon-quarter.json has the measures, and sidon-fronts.json beside it what the street shows: colours,
// cloths, shutters, and the boards of the shops.
import { kinds, luck, middle, pairs, paving, tint, within } from "./sidon-stone.js";

const storey = 3.2, brim = 1, room = 3.4;
const steel = { kind: kinds.steel, tone: 0.75 }, iron = { kind: kinds.steel, tone: 0.12 }, dark = { kind: kinds.dark };
export const coat = (n) => ({ kind: kinds.coat, tone: n / 32 });
const pale = coat(2), terra = coat(3), membrane = coat(6), pink = coat(7), blue = coat(10), slab = coat(11);

// what the words of the survey mean: [kind, from, to] in parts of the wall.
export const words = (text) => text.split(" ").filter(Boolean).map((word) => {
  const [from, to = from] = word.slice(1).split("-").map(Number);
  return [word[0], from, to];
});

export function topOf({ floors, metres, ground = 4, front }) {
  return metres ? metres - 0.5 : floors > 1 ? ground + (front?.storey ?? storey) * (floors - 1) : room;
}
const hued = (kind, one, other = one) => ({ kind: kinds[kind], tone: tint(one), glow: tint(other) });

// one wall of a house. `on` gives a place on it from the metres along it and before it. somebody who looks at the wall
// from outside has its beginning on the left or on the right, as the ring turns.
export function wallOf(ring, n) {
  const [[ax, az], [bx, bz]] = [ring[n], ring[(n + 1) % ring.length]], wide = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / wide, dz = (bz - az) / wide;
  const turned = ring.reduce((sum, [a, b], i) => sum + a * ring[(i + 1) % ring.length][1] - b * ring[(i + 1) % ring.length][0], 0) > 0 ? 1 : -1;
  return { wide, turned, out: [dz * turned, -dx * turned], on: (s, o) => [ax + dx * s + dz * turned * o, az + dz * s - dx * turned * o] };
}
export const footOf = (ring, height) => ring.reduce((sum, p) => sum + height(...p), 0) / ring.length + 0.05;

// the boards of the shops on a house: four corners as somebody on the street reads them, from the lower left one.
export function boards(one, height) {
  const ring = pairs(one.ring), y0 = footOf(ring, height), out = [];
  for (const sign of one.front?.signs ?? []) {
    const { wide, turned, on } = wallOf(ring, sign.wall), [low, high] = sign.y.map((y) => y0 + y);
    const add = (p, r) => out.push({ sign, wide: Math.hypot(p[0] - r[0], p[1] - r[1]), tall: high - low, corners: [[...p, low], [...r, low], [...r, high], [...p, high]].map(([x, z, y]) => [x, y, z]) });
    if (sign.blade) {
      const s = sign.at * wide, [near, far] = sign.blade;
      add(on(s - 0.05 * turned, far), on(s - 0.05 * turned, near));
      add(on(s + 0.05 * turned, near), on(s + 0.05 * turned, far));
    } else {
      const [left, right] = sign.at.map((t) => t * wide).sort((a, b) => (b - a) * turned), o = (sign.out ?? 0.2) + 0.012;
      add(on(left, o), on(right, o));
    }
  }
  return out;
}

export function block(q, one, height) {
  const { tone, floors = 1, metres, form, shops, walls, ground = 4, front = {} } = one, ring = pairs(one.ring), seed = luck(ring[0][0], ring[0][1]), { storey: rise = storey } = front;
  const deep = Math.min(...ring.map((p) => height(...p))) - 0.6, y0 = footOf(ring, height);
  const edge = metres ? 0.5 : brim, top = y0 + topOf(one), level = (n) => y0 + (n ? ground + (n - 1) * rise : 0);
  const known = front.paint !== undefined, stone = (part) => (front.stone === "all" || front.stone === part ? "clad" : "wall");
  const plaster = known ? hued(stone("upper"), front.paint) : { kind: kinds.render, tone }, trim = known ? hued("wall", front.trim ?? front.paint) : { kind: kinds.render, tone: tone * 0.55 };
  const base = known ? hued(stone("base"), front.base ?? front.paint) : floors > 3 ? { kind: kinds.smooth, tone: 0.35 + 0.5 * seed } : plaster;
  const tall = floors > 3, frame = seed < 0.5 ? 0.1 : seed < 0.75 ? 0.3 : 0.7;
  // three kinds of balconies: a wall of render, a low wall with a rail on it, or bars alone.
  const fence = tall ? (luck(seed, 4) < 0.62 ? 0 : 1) : 2;
  const solid = (corners, low, high, look, under = true) => {
    q.extrude([corners], low, high, { ...look, roof: look.kind });
    if (under) q.plate(corners, [], low, look);
  };

  if (form === "tents") return tents();
  for (const n of ring.keys()) side(n);
  for (const one of front.deck ?? []) deck(one);
  roof();

  // a slab with a low wall that runs along several walls, often the terrace over the shops.
  function deck({ walls: list, out: most, y: [low, high], colour, rail, pane, over = [0, 0] }) {
    // like the balconies it ends before the asphalt.
    const look = hued("wall", colour), out = Math.min(most, ...list.map((n) => (one.rooms[n] < 1.45 ? one.rooms[n] + 0.25 : most)));
    for (const [k, n] of list.entries()) {
      const { wide, on, out: [nx, nz] } = wallOf(ring, n);
      // at a corner between two of its walls the slab ends on the line between them.
      const corner = (other, s) => {
        const [mx, mz] = wallOf(ring, other).out, t = out / (1 + nx * mx + nz * mz), [x, z] = on(s, 0);
        return [x + (nx + mx) * t, z + (nz + mz) * t];
      };
      const a = k ? corner(list[k - 1], 0) : on(-over[0], out), b = k < list.length - 1 ? corner(list[k + 1], wide) : on(wide + over[1], out);
      solid([on(k ? 0 : -over[0], 0), on(k < list.length - 1 ? wide : wide + over[1], 0), b, a], y0 + low, y0 + high, look);
      if (!rail) continue;
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]), posts = Math.max(1, Math.round(long / 1.5)), turn = Math.atan2(b[1] - a[1], b[0] - a[0]), metal = hued("plain", rail);
      const at = (t) => [0, 1].map((i) => a[i] + (b[i] - a[i]) * t - 0.06 * [nx, nz][i]);
      if (pane) q.box(...at(0.5), long, 0.015, turn, y0 + high + 0.05, y0 + high + 0.42, hued("plain", pane));
      for (const h of pane ? [0, 0.42] : [0.2, 0.42]) q.box(...at(0.5), long, 0.04, turn, y0 + high + h, y0 + high + h + 0.04, metal);
      for (let i = 0; i <= posts; i++) q.box(...at(i / posts), 0.04, 0.04, turn, y0 + high, y0 + high + 0.42, metal);
    }
  }

  function side(n) {
    const { wide, on } = wallOf(ring, n), pick = luck(n * 7.7 + 3, seed);
    // a place on this wall: metres along it, before it and above the sea.
    const point = (s, o, y, u = s, v = y - y0) => [on(s, o)[0], y, on(s, o)[1], u, v];
    // a box before the wall, without the side that nobody sees.
    const bar = (s0, s1, o0, o1, low, high, look, under = true) => {
      const ring = [on(s0, o0), on(s1, o0), on(s1, o1), on(s0, o1)];
      for (let i = Math.abs(o0) < 0.03 ? 1 : 0; i < 4; i++) {
        const [[a, b], [c, d]] = [ring[i], ring[(i + 1) % 4]], long = i % 2 ? Math.abs(o1 - o0) : Math.abs(s1 - s0);
        q.face([[a, low, b, 0, 0], [c, low, d, long, 0], [c, high, d, long, high - low], [a, high, b, 0, high - low]], { ...look, long, top: high - low });
      }
      for (const y of under ? [low, high] : [high]) q.face(ring.map(([x, z]) => [x, y, z, x, z]), look);
    };
    // a thin rail or post is two strips that cross.
    const rod = (s0, s1, o, low, high, look) => {
      if (s1 - s0 > high - low) for (const [a, b, y] of [[o, o, high], [o - 0.04, o, high]]) q.face([point(s0, a, a === b ? low : y), point(s1, a, a === b ? low : y), point(s1, b, y), point(s0, b, y)], look);
      else for (const [a, b, c, d] of [[s0, s1, o, o], [(s0 + s1) / 2, (s0 + s1) / 2, o - 0.04, o]]) q.face([point(a, c, low), point(b, d, low), point(b, d, high), point(a, c, high)], look);
    };
    const sheet = (s0, s1, o, low, high, look, lean = 0) => q.face([point(s0, o + lean, low, 0, 0), point(s1, o + lean, low, s1 - s0, 0), point(s1, o, high, s1 - s0, high - low), point(s0, o, high, 0, high - low)], { ...look, long: s1 - s0, top: high - low });
    // most floors of a wall are alike.
    const alike = floors > 1 ? above(walls[n]) : null, each = Array.from({ length: floors }, (_, floor) => (!floor ? { upper: below(), balconies: [] } : front.floor?.[n]?.[floor] === undefined ? alike : above(front.floor[n][floor]))), holes = [];
    for (let floor = 0; floor < floors; floor++)
      for (const hole of each[floor].upper) holes.push({ ...hole, floor, from: hole.at - hole.wide / 2, to: hole.at + hole.wide / 2, under: level(floor) + hole.low, over: level(floor) + hole.high, seed: luck(n * 31 + floor * 7.3 + seed, hole.at) });

    // the wall in pieces around its openings.
    const steps = (list) => [...new Set(list.map((v) => Math.round(v * 1000) / 1000))].sort((p, r) => p - r);
    const across = steps([0, wide, ...holes.flatMap(({ from, to }) => [from, to])]), split = floors > 1 ? level(1) : top + edge;
    const up = steps([deep, split, top + edge, ...holes.flatMap(({ under, over }) => [under, over])]);
    for (let j = 1; j < up.length; j++) {
      const mid = (up[j] + up[j - 1]) / 2, row = holes.filter(({ under, over }) => mid > under && mid < over);
      const look = { ...(form === "hall" ? { kind: kinds.slats, tone: 0.7 } : mid < split ? base : plaster), long: wide, top: top + edge - y0 };
      for (let i = 1, from = 0; i <= across.length; i++) {
        const open = i < across.length && row.some((hole) => (across[i] + across[i - 1]) / 2 > hole.from && (across[i] + across[i - 1]) / 2 < hole.to);
        if (i < across.length && !open) continue;
        const to = across[i - 1];
        if (to > from) q.face([point(from, 0, up[j - 1]), point(to, 0, up[j - 1]), point(to, 0, up[j]), point(from, 0, up[j])], look);
        from = across[i];
      }
    }
    for (const hole of holes) opening(hole);
    // the cap of the parapet and its inner side.
    bar(-0.06, wide + 0.06, -0.2, 0.07, top + edge, top + edge + 0.09, trim, false);
    if (wide > 0.6) q.face([point(0.05, -0.18, top), point(wide - 0.05, -0.18, top), point(wide - 0.05, -0.18, top + edge), point(0.05, -0.18, top + edge)], { ...plaster, long: wide, top: edge });
    if (form === "hall") bar(0, wide, 0.02, 0.3, top - (n ? 0.3 : 1.5), top + edge, blue);
    if (floors > 1 && wide > 1.5) bar(-0.05, wide + 0.05, -0.02, 0.1, level(1) - 0.28, level(1) - 0.04, trim);
    // a pipe for the rain runs down beside the corner.
    if (tall && wide > 5) bar(wide - 0.34, wide - 0.24, 0.02, 0.12, deep, top, { kind: kinds.steel, tone: 0.55 });
    for (const s of front.pipes?.[n] ?? []) bar(s * wide - 0.06, s * wide + 0.06, 0.02, (one.rooms[n] < 1.4 ? one.rooms[n] : 1.45) + 0.03, level(1), top, hued("plain", front.trim ?? front.paint));
    for (const [floor, { balconies }] of each.entries()) for (const [from, to] of balconies) gallery(from, to, floor);
    for (const sign of front.signs ?? []) if (sign.wall === n) board(sign);

    // what the survey saw on the upper floors. a wall that no picture shows gets what its neighbours have.
    function above(text) {
      let list = words(text);
      if (!text && wide > 2.4) {
        const front = shops[n] === "1" || pick < 0.55;
        if (!tall) list = Array.from({ length: Math.max(1, Math.floor(wide / 3.2)) }, (_, k, all = Math.max(1, Math.floor(wide / 3.2))) => ["w", (k + 0.5) / all]);
        else if (wide < 4.6) list = [["w", 0.5]];
        else if (wide < 8.5) list = front ? [["b", 0.12, 0.88]] : [["w", 0.27], ["w", 0.73]];
        else if (wide < 15) list = front ? [["b", 0.06, 0.6], ["w", 0.8]] : [["w", 0.16], ["s", 0.42], ["b", 0.6, 0.94]];
        else {
          const parts = Math.round(wide / 9);
          for (let k = 0; k < parts; k++) list.push(["b", (k + 0.1) / parts, (k + 0.66) / parts], ["w", (k + 0.84) / parts]);
        }
      }
      const upper = [], balconies = [];
      for (const [kind, a, b] of list) {
        const at = Math.max(0.75, Math.min(wide - 0.75, a * wide));
        if (kind === "w" && wide > 1.8) upper.push({ at, wide: tall ? 1.25 : 1.1, low: 0.95, high: 2.35, blind: true, sill: true });
        else if (kind === "g") upper.push({ at, wide: 1.3, low: 0.85, high: 2.35, sill: true, bay: ["bars", "#e8eae8", "#5d7489"] });
        else if (kind === "k" && wide > 1.2) upper.push({ at: Math.max(0.6, Math.min(wide - 0.6, a * wide)), wide: 0.65, low: 1.35, high: 2.1, sill: true });
        else if (kind === "p") upper.push({ at, wide: 0.95, low: 0.45, high: 2.6, bay: ["mesh", front.trim ?? front.paint, "#3a3633"] });
        else if (kind === "l") upper.push({ at: ((a + b) / 2) * wide, wide: (b - a) * wide - 0.2, low: 0.9, high: 2.35, sill: !front.panel, bay: ["panes"], panel: front.panel });
        else if (kind === "s") upper.push({ at, wide: 0.62, low: 0.5, high: 2.7, stairs: true });
        else if (kind === "b") {
          const from = Math.max(0.05, a * wide), to = Math.min(wide - 0.05, b * wide), long = to - from, doors = Math.max(1, Math.round(long / 3.5));
          if (long < 1.4) continue;
          balconies.push([from, to]);
          for (let k = 0; k < doors; k++) {
            const broad = Math.min(2.5, long / doors - 0.5) * (k % 2 ? 0.72 : 1);
            upper.push({ at: from + (long * (k + 0.5)) / doors, wide: broad, low: 0.05, high: 2.45, blind: true, cool: true });
          }
        }
      }
      return { upper: apart(upper), balconies };
    }

    // shops look at the street. behind them are doors and small windows.
    function below() {
      if (one.name === "33" && n === 6) return [];
      if (front.bays?.[n])
        return front.bays[n].filter(([kind]) => kind !== "awn").map(([kind, from, to, one, other, y]) => {
          const [low, high] = y ?? [0.02, Math.min(kind[0] === "^" ? 3.3 : 2.9, (metres ? top + edge : level(1)) - y0 - 0.5)];
          return { at: ((from + to) / 2) * wide, wide: (to - from) * wide, low, high, arch: kind[0] === "^", bay: [kind.replace("^", ""), one, other] };
        });
      if (form === "hall") return n ? [] : [0.2, 0.5, 0.8].map((s) => ({ at: s * wide, wide: s === 0.5 ? 8 : 5.5, low: s === 0.5 ? 0.02 : 0.7, high: 3.1, stairs: true }));
      if (walls[n] === "n" && metres) return n === 0 && metres < 3.5 ? [{ at: wide / 2, wide: Math.min(wide - 0.4, 1.6), low: 0.9, high: 2.1 }] : [];
      const high = metres ? 2.6 : floors > 1 ? 3.05 : 2.75;
      if (shops[n] === "1" && wide > 3.2) {
        const bays = Math.max(1, Math.round(wide / 4.3)), each = wide / bays, door = tall && wide > 11 ? Math.floor(bays * (0.3 + 0.5 * pick)) : -1;
        return Array.from({ length: bays }, (_, k) => k === door ? { at: (k + 0.5) * each, wide: 1.9, low: 0.02, high: 2.7, stairs: true, porch: true } : { at: (k + 0.5) * each, wide: each - 0.55, low: 0.02, high, shop: 1 + k });
      }
      if (wide < 2) return [];
      const count = Math.max(1, Math.floor(wide / 3.6)), door = Math.floor(count * pick);
      return Array.from({ length: count }, (_, k) => {
        const at = ((k + 0.5) * wide) / count;
        return k === door && (tall || !n || walls[n] === "") ? { at, wide: 1.1, low: 0.02, high: 2.2, leaf: true } : { at, wide: 1, low: 1.1, high: 2.2, sill: true, bars: true };
      });
    }
    function apart(list) {
      const out = [];
      for (const hole of list.sort((p, r) => p.at - r.at)) if (hole.at - hole.wide / 2 > 0.12 && hole.at + hole.wide / 2 < wide - 0.12 && !out.some((o) => Math.abs(o.at - hole.at) < (o.wide + hole.wide) / 2 + 0.15)) out.push(hole);
      return out;
    }

    // what somebody saw in an opening of the ground floor, or in a window with bars.
    function filling([kind, one = "#8d8f8e", other = "#1a1a1c"], from, to, under, over, depth) {
      const glass = (low, high, tone = 1) => {
        const count = Math.max(1, Math.round((to - from) / 1.5));
        for (let k = 0; k < count; k++) sheet(from + ((to - from) * k) / count, from + ((to - from) * (k + 1)) / count, -depth, low, high, { kind: kinds.glass, tone });
      };
      if (kind === "glass") return glass(under, over);
      if (kind === "panes") return glass(under, over, 0.05 + 0.9 * luck(from, over));
      if (kind === "door") return sheet(from, to, -depth, under, over, { kind: kinds.wood, tone: 0.3 });
      if (kind === "open") return sheet(from, to, -depth, under, over, dark);
      if (kind === "half") {
        glass(under, under + 1.9);
        return sheet(from, to, -depth + 0.05, under + 1.9, over, hued("shutter", one));
      }
      sheet(from, to, -depth, under, over, hued({ shut: "shutter", gate: "bars", grid: "mesh" }[kind] ?? kind, one, other));
    }
    // the wall over an arch, on both sides of its top.
    function spandrels(from, to, over, look) {
      const mid = (from + to) / 2, half = (to - from) / 2, high = Math.min(half, 1.1), curve = (s) => over - high * (1 - Math.sqrt(Math.max(0, 1 - ((s - mid) / half) ** 2)));
      for (let k = 0; k < 12; k++) {
        const [a, b] = [k, k + 1].map((v) => mid - half * Math.cos((v * Math.PI) / 12));
        q.face([point(a, 0, curve(a)), point(b, 0, curve(b)), point(b, 0, over + 0.001), point(a, 0, over + 0.001)], look);
        q.face([point(a, 0, curve(a)), point(b, 0, curve(b)), point(b, -0.3, curve(b)), point(a, -0.3, curve(a))], look);
      }
    }
    function opening({ floor, from, to, under, over, seed: s, blind, sill, stairs, shop, leaf, bars, porch, cool, bay, arch, panel }) {
      const depth = shop || (bay && !floor) ? 0.35 : 0.18, reveal = floor ? plaster : base;
      for (const [p, r, low, high] of [[from, from, under, over], [to, to, under, over], [from, to, under, under], [from, to, over, over]])
        q.face([point(p, 0, low), point(r, 0, p === r ? high : low), point(r, -depth, p === r ? high : low), point(p, -depth, low)], { ...reveal, long: wide, top: top - y0 });
      if (bay) {
        filling(bay, from, to, under, over, depth);
        // between two of these windows the wall has a colour of its own.
        if (panel) bar(from - 0.05, to + 0.05, 0, 0.05, over, Math.min(over + rise - 1.45, top + edge), hued("plain", panel), false);
        if (arch) spandrels(from, to, over, { ...reveal, long: wide, top: top - y0 });
        if (sill) bar(from - 0.08, to + 0.08, -depth, 0.08, under - 0.07, under, trim, false);
        return;
      }
      if (shop) return store(from, to, under, over, s, shop);
      if (leaf) return sheet(from, to, -depth, under, over, { kind: kinds.wood, tone: s });
      // the light on the stairs is on all night.
      sheet(from, to, -depth, under, over, { kind: kinds.glass, tone: stairs ? 1 : 0.02 + 0.9 * s });
      if (sill) bar(from - 0.08, to + 0.08, -depth, 0.08, under - 0.07, under, trim, false);
      if (bars) for (let k = 1; k < 5; k++) bar(from + ((to - from) * k) / 5 - 0.012, from + ((to - from) * k) / 5 + 0.012, -0.05, -0.026, under, over, iron, false);
      if (porch) {
        bar(from - 0.7, to + 0.7, 0, one.rooms[n], over + 0.12, over + 0.3, trim);
        for (const edge of [from - 0.28, to]) bar(edge, edge + 0.28, -0.05, 0.12, under, over + 0.12, { kind: kinds.smooth, tone: 0.8 }, false);
      }
      if (!blind) return;
      // a blind of slats is down as far as the people like.
      const down = s < 0.35 ? 0.16 : s < 0.78 ? 0.3 + 0.55 * s : over - under;
      sheet(from, to, -depth + 0.07, Math.max(under, over - down), over, front.blind ? hued("shutter", front.blind) : { kind: kinds.slats, tone: frame });
      if (s > 0.5 && s < 0.74 && to + 1.05 < wide) cooler(to + 0.56, level(floor) + (cool ? 1.95 : 0.3));
    }
    function cooler(s, y) {
      bar(s - 0.41, s + 0.41, 0.02, 0.35, y, y + 0.56, { kind: kinds.white, tone: 0.86 });
      q.face(Array.from({ length: 8 }, (_, k) => point(s - 0.1 + 0.21 * Math.cos(k * 0.7854), 0.36, y + 0.28 + 0.21 * Math.sin(k * 0.7854))), { kind: kinds.steel, tone: 0.25 });
    }
    // a shutter of steel or a window full of light, a board above it, and at some a cloth against the sun.
    function store(from, to, under, over, s, k) {
      const shut = s < 0.42, board = over + 0.06;
      sheet(from, to, -0.35, under, over, shut ? { kind: kinds.slats, tone: s < 0.2 ? 0.7 : s < 0.3 ? 0.1 : 0.5 } : { kind: kinds.glass, tone: 1 });
      // nobody has read the board of this shop.
      if (floors > 1 && !known) bar(from - 0.1, to + 0.1, 0, 0.16, board, board + 0.58, { kind: kinds.paint, tone: luck(k + 3 * n, seed) }, true);
      if (s > 0.7) sheet(from, to, 0.05, board - 0.42, board, { kind: kinds.slats, tone: 0.9 }, one.rooms[n] - 0.2);
    }

    // cloth hangs in folds from the slab above, on the outer side of the rail.
    function cloth(from, to, o, low, high, one, other, lean = 0.06) {
      const folds = Math.max(2, Math.round((to - from) / 0.7)), look = hued("cloth", one, other), at = (k) => from + ((to - from) * k) / folds, off = (k) => o + lean + (k % 2 ? 0.05 : -0.02) + 0.03 * luck(k, from);
      for (let k = 0; k < folds; k++) q.face([point(at(k), off(k), low, at(k), 0), point(at(k + 1), off(k + 1), low, at(k + 1), 0), point(at(k + 1), o, high, at(k + 1), high - low), point(at(k), o, high, at(k), high - low)], look);
    }
    // the board of a shop is a flat box. its letters come from shopnames.js.
    function board({ at, y: [low, high], out = 0.2, blade, paper = "#dddddd", rim = [paper].flat()[0] }) {
      const look = hued("plain", rim);
      if (blade) return bar(at * wide - 0.045, at * wide + 0.045, ...blade, y0 + low, y0 + high, look);
      bar(Math.min(...at) * wide, Math.max(...at) * wide, Math.max(0, out - 0.14), out, y0 + low, y0 + high, look);
    }

    function gallery(from, to, floor) {
      const reach = Math.min(one.rooms[n], front.reach ?? (tall ? 1.45 : 1.1)), deepness = 0.17, y = level(floor), over = y + rise - deepness;
      const [wall, style, metal, pane] = front.fence ? [...front.fence, "#d8dad8", "#44546a"] : [[0.98, 0.5, 0][fence], fence === 1 ? "rail" : fence ? "bars" : ""], thin = metal ? hued("plain", metal) : iron, low = front.band ? hued("wall", front.band) : plaster;
      if (floor === floors - 1) bar(from, to, 0, reach + (front.eave ?? 0), top - deepness, top, trim);
      bar(from, to, 0, reach, y - deepness, y, trim);
      if (front.under) sheet(from + 0.05, to - 0.05, 0, over - 0.015, over - 0.015, hued("plain", front.under), reach - 0.05);
      if (wall) for (const [s0, s1, o0, o1] of [[from, to, reach - 0.11, reach], [from, from + 0.11, 0, reach - 0.11], [to - 0.11, to, 0, reach - 0.11]]) bar(s0, s1, o0, o1, y, y + wall, low, false);
      const dress = (front.dress?.[n] ?? []).filter(([list]) => [list].flat().includes(floor)).map(([, kind, a, b, ...hues]) => [kind, a * wide, b * wide, ...hues]).filter(([, a, b]) => a < to && b > from);
      const closed = ([kind, a, b]) => kind !== "cloth" && kind !== "rail" && a < from + 0.4 && b > to - 0.4;
      const own = dress.find(([kind]) => kind === "rail"), look = own ? hued("plain", own[3]) : thin;
      if (style && !dress.some(closed)) {
        for (const h of style === "bars" ? [0.12, 1] : style === "pane" ? [wall + 0.02, wall + 0.3] : [0.74, 1]) {
          rod(from, to, reach - 0.04, y + h, y + h + 0.04, look);
          for (const s of [from + 0.03, to - 0.03]) q.face([point(s, 0, y + h), point(s, reach - 0.04, y + h), point(s, reach - 0.04, y + h + 0.04), point(s, 0, y + h + 0.04)], look);
        }
        if (style === "pane") sheet(from + 0.5, to - 0.5, reach - 0.06, y + wall + 0.06, y + wall + 0.3, hued("plain", own?.[4] ?? pane));
        const posts = Math.max(1, Math.round((to - from) / (style === "bars" ? 0.32 : 1.4)));
        for (let k = 0; k <= posts; k++) {
          const s = from + 0.03 + ((to - from - 0.1) * k) / posts, broad = style === "bars" ? 0.02 : 0.04;
          rod(s, s + broad, reach - 0.04, y + wall, y + (style === "pane" ? wall + 0.3 : 1.02), look, false);
        }
      }
      // what the pictures show on this very floor.
      for (const [kind, a, b, one = "#e6e6e2", other = "#4a4d50"] of dress) {
        const s0 = Math.max(from + 0.04, a), s1 = Math.min(to - 0.04, b), foot = y + wall;
        if (kind === "cloth") cloth(s0, s1, reach - 0.02, y + Math.max(0.3, wall - 0.25), over, one, other);
        else if (kind === "cooler") cooler((a + b) / 2, y + 1.6);
        else if (kind === "glass" || kind === "box") {
          const count = Math.max(1, Math.round((s1 - s0) / 1.1));
          for (let k = 0; k < count; k++) sheet(s0 + ((s1 - s0) * k) / count, s0 + ((s1 - s0) * (k + 1)) / count, reach - 0.06, foot + (kind === "box" ? 0.55 : 0), over, { kind: kinds.glass, tone: 0.05 + 0.9 * luck(k, y) });
          for (let k = 0; k <= count; k++) bar(s0 + ((s1 - s0) * k) / count - 0.03, s0 + ((s1 - s0) * k) / count + 0.03, reach - 0.08, reach - 0.01, foot, over, hued("plain", one), false);
          for (const h of [foot, over - 0.07]) bar(s0, s1, reach - 0.08, reach - 0.01, h, h + 0.07, hued("plain", one), false);
          if (kind === "box") bar(s0, s1, reach - 0.08, reach - 0.02, foot, foot + 0.55, hued("plain", one), false);
        } else if (kind === "bars" || kind === "mesh") {
          sheet(s0, s1, reach + 0.01, foot, over, hued(kind, one, other));
          for (const s of [s0, s1]) q.face([point(s, 0, foot, 0, 0), point(s, reach, foot, reach, 0), point(s, reach, over, reach, over - foot), point(s, 0, over, 0, over - foot)], hued(kind, one, other));
        }
      }
      if (known) {
        // where the pictures are not clear enough for each floor, cloths of the right colours hang as often as they do.
        const list = front.cloths, half = (to - from) / 2;
        if (!list || front.dress?.[n]) return;
        for (const k of [0, 1]) {
          const s = luck(floor * 3.7 + n + seed * 9 + k * 5.3, from + 2);
          if (s > front.drape) continue;
          const [one, other] = list[Math.floor((s / front.drape) * list.length * 0.999)];
          cloth(from + half * k + 0.06, from + half * (k + 0.55 + 0.42 * luck(s * 40, k)), reach - 0.02, y + Math.max(0.3, wall - 0.25) + (luck(k, s * 9) < 0.25 ? 0.7 : 0), over, one, other);
        }
        return;
      }
      // striped cloth hangs before some of them, and others are closed with glass.
      const s = luck(floor * 3.7 + n + seed * 9, from + 2), half = (to - from) / 2;
      if (s > 0.6) {
        const s0 = s > 0.8 ? from + 0.12 : from + half, s1 = Math.min(to - 0.12, s0 + half * (s > 0.7 ? 0.96 : 0.6));
        sheet(s0, s1, reach - 0.15, y + (s > 0.9 ? 1.2 : 0.55), over, { kind: kinds.slats, tone: 0.9 });
      } else if (s < 0.09 && fence === 0) sheet(from + 0.1, to - 0.1, reach - 0.05, y + wall, over, { kind: kinds.glass, tone: 0.3 });
    }
    // the cloths over the doors of the shops.
    for (const [kind, from, to, hue, other = hue, out = 1.2, low = 2.45] of front.bays?.[n] ?? [])
      if (kind === "awn") cloth(from * wide, to * wide, 0.05, y0 + low, y0 + low + 0.6, hue, other, Math.min(one.rooms[n], out) - 0.08);
  }

  function roof() {
    q.plate(ring, [], top, coat(one.roof));
    const taken = [];
    for (const [kind, flat] of one.fittings) {
      const area = pairs(flat);
      if (kind === "solar") panels(area);
      else if (kind === "room") {
        const high = top + 2.7;
        q.extrude([area], top, high, { ...plaster, roof: null });
        q.plate(area, [], high, slab);
        const [x, z] = middle(area);
        tank(x, z, high, luck(x, z));
      } else if (kind === "blue") {
        // a long basin or a roof of blue glass between low walls.
        q.extrude([area], top, top + 1.15, { ...pale, roof: null });
        q.plate(area, [], top + 1.05, blue);
      } else q.plate(area, [], top + 0.03, { terra, pink, grey: membrane }[kind]);
      if (kind !== "terra" && kind !== "pink") taken.push(area);
    }
    if (metres || form) return;
    // tanks, dishes and the machines of the coolers stand where nothing else does.
    const [xs, zs] = [0, 1].map((k) => ring.map((p) => p[k])), low = [Math.min(...xs), Math.min(...zs)], size = [Math.max(...xs) - low[0], Math.max(...zs) - low[1]];
    const free = ([x, z], r) => [0, 1.571, 3.142, 4.712].every((a) => within([x + r * Math.cos(a), z + r * Math.sin(a)], ring) && !taken.some((area) => within([x + 0.8 * r * Math.cos(a), z + 0.8 * r * Math.sin(a)], area)));
    const spots = [];
    for (let k = 0; k < 90 && spots.length < (tall ? 9 : 3); k++) {
      const p = [low[0] + size[0] * luck(k * 3.1 + 1, seed), low[1] + size[1] * luck(k * 5.7 + 2, seed)];
      if (free(p, 1.3) && !spots.some(([x, z]) => Math.hypot(x - p[0], z - p[1]) < 1.7)) spots.push(p);
    }
    for (const [k, [x, z]] of spots.entries()) {
      if (k % 3 < 2) tank(x, z, top, luck(k, seed));
      else if (k % 2) q.box(x, z, 0.95, 0.4, seed * 3, top + 0.12, top + 0.85, { kind: kinds.white, tone: 0.8 });
      else {
        dish(x, z, luck(k, seed));
      }
    }
  }
  function tank(x, z, y, s) {
    const r = 0.5 + 0.16 * s, high = 1.1 + 0.5 * s;
    q.box(x, z, 1.7 * r, 1.7 * r, s * 3, y, y + 0.4, slab);
    q.lathe(x, z, y + 0.4, [[r, 0], [r, 0.48 * high], [0.96 * r, 0.5 * high], [r, 0.52 * high], [r, high], [0.9 * r, high + 0.1], [0.3, high + 0.2], [0.3, high + 0.27], [0, high + 0.27]], 12, s < 0.7 ? { kind: kinds.white, tone: 0.9 } : { kind: kinds.steel, tone: 0.06 });
  }
  // a dish on a post looks up to the south, where the satellites are. its receiver stands on a thin arm.
  function dish(x, z, s) {
    const turn = 0.9 * s - 0.45, up = 0.87, axis = [Math.cos(up) * Math.cos(turn), Math.sin(up), Math.cos(up) * Math.sin(turn)], side = [-Math.sin(turn), 0, Math.cos(turn)];
    const over = [-Math.sin(up) * Math.cos(turn), Math.cos(up), -Math.sin(up) * Math.sin(turn)], y = top + 0.95;
    const at = (r, a, d) => [0, 1, 2].map((k) => [x, y, z][k] + r * (Math.cos(a) * side[k] + Math.sin(a) * over[k]) + d * axis[k]), rings = [[0.02, 0], [0.3, 0.07], [0.52, 0.2]], look = { kind: kinds.white, tone: 0.8 };
    q.box(x, z, 0.07, 0.07, 0, top, y, steel);
    for (let k = 0; k < 10; k++) for (let j = 1; j < 3; j++) {
      const [a, b] = [k, k + 1].map((v) => (v * Math.PI) / 5);
      q.face([[...at(rings[j - 1][0], a, rings[j - 1][1]), 0, 0], [...at(rings[j - 1][0], b, rings[j - 1][1]), 1, 0], [...at(rings[j][0], b, rings[j][1]), 1, 1], [...at(rings[j][0], a, rings[j][1]), 0, 1]], look);
    }
    const [c, d] = [at(0.5, -Math.PI / 2, 0.2), at(0.05, -Math.PI / 2, 0.62)];
    q.face([[...c, 0, 0], [c[0], c[1] + 0.04, c[2], 0, 1], [d[0], d[1] + 0.04, d[2], 1, 1], [...d, 1, 0]], steel);
    q.box(d[0], d[2], 0.1, 0.1, turn, d[1] - 0.04, d[1] + 0.08, look);
  }
  // panels on a frame of steel. they lean to the south, and on a high roof people walk below them.
  function panels(area) {
    const [a, b] = area.map((p, i) => [p, area[(i + 1) % area.length]]).sort(([p, r], [s, t]) => Math.hypot(s[0] - t[0], s[1] - t[1]) - Math.hypot(p[0] - r[0], p[1] - r[1]))[0];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], south = Math.max(...area.map(([x]) => x));
    const lift = floors > 3 ? 2.1 : 0.3, lean = floors > 3 ? 0.1 : 0.14, y = (x) => top + lift + lean * (south - x);
    q.plate(area, [], (x) => y(x), { kind: kinds.solar }, (x, z) => [(x - a[0]) * u[0] + (z - a[1]) * u[1], (z - a[1]) * u[0] - (x - a[0]) * u[1]]);
    const [mx, mz] = middle(area);
    for (const [i, [x, z]] of area.entries()) {
      const [c, d] = area[(i + 1) % area.length], count = Math.max(1, Math.round(Math.hypot(c - x, d - z) / 3.6));
      for (let k = 0; k < count; k++) {
        const p = [x + ((c - x) * k) / count, z + ((d - z) * k) / count].map((v, j) => v + ([mx, mz][j] - v) * 0.03);
        q.box(...p, 0.08, 0.08, 0, top, y(p[0]) - 0.02, steel);
      }
      // the beam below the edge.
      const p = [[x, z], [c, d]].map(([v, w]) => [v, y(v), w]);
      q.face([[p[0][0], p[0][1] - 0.1, p[0][2], 0, 0], [p[1][0], p[1][1] - 0.1, p[1][2], 1, 0], [p[1][0], p[1][1] + 0.02, p[1][2], 1, 0.1], [p[0][0], p[0][1] + 0.02, p[0][2], 0, 0.1]], steel);
    }
  }
  // four white roofs of cloth side by side.
  function tents() {
    const [a, b, c, d] = ring, at = (s, t, y) => {
      const p = [0, 1].map((k) => (b[k] * (1 - t) + a[k] * t) * (1 - s) + (c[k] * (1 - t) + d[k] * t) * s);
      return [p[0], y0 + y, p[1], s * 12, t * 7];
    };
    for (let k = 0; k < 4; k++) {
      const s = k / 4 + 0.01, e = (k + 1) / 4 - 0.01, m = (s + e) / 2;
      for (const v of [s, e]) q.face([at(v, 0, 2.5), at(v, 1, 2.5), at(m, 1, 3.6), at(m, 0, 3.6)], pale);
      for (const t of [0, 1]) {
        q.face([at(s, t, 2.5), at(e, t, 2.5), at(m, t, 3.6)], pale);
        for (const v of [s, e]) q.box(at(v, t, 0)[0], at(v, t, 0)[2], 0.07, 0.07, 0, deep, y0 + 2.5, steel);
      }
    }
  }
}

// everything around the houses: the kinds of ground, painted lines, walls and three lorries. each work names its place.
export function works({ houses, ground: areas, over, lines, fences, lorries }, height, bounds, near) {
  for (const one of houses) near(...middle(pairs(one.ring)), (q) => block(q, one, height), 3000);
  for (const [k, [n, flat]] of areas.entries()) near(flat[0], flat[1], (q) => paving(q, pairs(flat), height, bounds, k < areas.length - over ? 0.02 : 0.035, 11.25, coat(n)), 1800);
  for (const [a, b, c, d] of lines)
    near(a, b, (q) => {
      const long = Math.hypot(c - a, d - b), x = (-(d - b) / long) * 0.06, z = ((c - a) / long) * 0.06;
      q.face([[a + x, b + z], [c + x, d + z], [c - x, d - z], [a - x, b - z]].map(([u, v]) => [u, height(u, v) + 0.05, v, u, v]), coat(5));
    }, 700);
  for (const [high, flat] of fences) {
    const line = pairs(flat);
    for (let i = 1; i < line.length; i++) {
      const [[a, b], [c, d]] = [line[i - 1], line[i]], long = Math.hypot(c - a, d - b), count = Math.ceil(long / 5), turn = Math.atan2(d - b, c - a);
      for (let k = 0; k < count; k++) {
        const x = a + ((c - a) * (k + 0.5)) / count, z = b + ((d - b) * (k + 0.5)) / count;
        near(x, z, (q) => {
          const y = height(x, z);
          q.box(x, z, long / count + 0.02, 0.2, turn, y - 0.5, y + high, { kind: kinds.render, tone: 0.5 });
          q.box(x, z, long / count + 0.02, 0.28, turn, y + high, y + high + 0.08, { kind: kinds.render, tone: 0.2 });
        }, 1200);
      }
    }
  }
  for (const [x, z, turn, long] of lorries)
    near(x, z, (q) => {
      const y = height(x, z), at = (s) => [x + Math.cos(turn) * s, z + Math.sin(turn) * s], cab = 1.7;
      q.box(...at(-cab / 2), long - cab - 0.1, 2.3, turn, y + 0.95, y + 3.1, { kind: kinds.white, tone: 0.95 });
      q.box(...at(long / 2 - cab / 2), cab, 2.1, turn, y + 0.5, y + 1.45, { kind: kinds.white, tone: 0.9 });
      q.box(...at(long / 2 - cab / 2 - 0.1), cab - 0.3, 2, turn, y + 1.45, y + 2.3, { kind: kinds.glass, tone: 0.1 });
      q.box(...at(-cab / 2), long - cab, 0.9, turn, y + 0.6, y + 0.95, dark);
      for (const s of [-long / 2 + 1, long / 2 - 1]) for (const o of [-0.95, 0.95]) q.box(at(s)[0] - Math.sin(turn) * o, at(s)[1] + Math.cos(turn) * o, 0.85, 0.28, turn, y + 0.02, y + 0.85, dark);
    }, 900);
}
