// what a road needs where it leaves the ground. a bridge has walls at its sides, girders below it and rows of columns. a ramp
// stands on earth between two walls. where a road goes down, walls hold the ground back, a street that crosses there gets a
// bridge, and a tunnel has a roof. roads that run together at the same height are one, so the walls follow the outline of all.
import * as T from "./three.js";
import { openRoad, shoulders } from "./open-road.js";
import { cell, key } from "./region-survey.js";
import { inTunnel } from "./street-finish.js";
import { deckOf, pointKey } from "./street-map.js";

const clamp = (v) => Math.max(0, Math.min(1, v));
const tone = (hex) => new T.Color(hex).toArray();
export const tones = {
  gold: tone(0xf7c951),
  wall: tone(0x76787c),
  gravel: tone(0x756d5e),
  steel: tone(0x899093),
  underside: tone(0x474e52),
  pale: tone(0xa9a598),
  earth: tone(0x7b7150),
  grass: tone(0x8b8453),
};
const { wall, steel, underside, pale } = tones;

// a road that is so far above the ground has walls, and one that is so far below it lies in an opening of the ground.
const step = 0.4, sunk = -0.15;
// roads that are closer to each other than the first one are one surface. from the second one on, one passes over the other.
const same = 0.6, room = 2.4;
// a tunnel is so high, and has a roof where that lies below the streets. a street over a cutting is so thick.
const clear = 5.6, slab = 0.9;
export const roofed = -5.3;
// no daylight reaches a road that lies so much lower than at the mouth of its tunnel.
const night = 1.1;
// how wide a kerb is, how thick the wall beside it, and how far it is from one row of columns to the next. a high bridge has
// half as many, and they are stronger.
const kerb = 0.68, thick = 0.36, bay = 32, tall = 14;
// the beams below a deck are so deep. where a road passes close below, they leave so much room for a car, but the deck keeps the
// last number. a row of columns has a beam that needs even more.
const beams = 1.5, headroom = 2.2, shallow = 0.45, low = 4.6;
// two roads that leave the end of another one turn away from it by up to so much, in metres for each metre from its middle. on a
// bridge the edge of a road moves by one metre in so many.
const gore = 0.25, taper = 6;
const sides = [-1, 1];

// does this piece of a road leave the ground? the country has roads on banks of earth, and these are not meant.
export const lifted = ([, , , , , up, banks], k) => !!up && !banks && !!(up[k / 2] || up[k / 2 + 1]);

// the parts of the way from 0 to 1 on which something holds. it looks at so many places, and finds the change between two.
export function spans(holds, count) {
  const list = [];
  let was = holds(0), from = 0;
  for (let n = 1; n <= count; n++) {
    if (holds(n / count) === was) continue;
    let a = (n - 1) / count, b = n / count;
    for (let i = 0; i < 9; i++) {
      const middle = (a + b) / 2;
      if (holds(middle) === was) a = middle;
      else b = middle;
    }
    if (was) list.push([from, a]);
    from = b;
    was = !was;
  }
  if (was) list.push([from, 1]);
  return list;
}
// what lies between two places, and what lies between the parts of a list.
const cut = (list, t, u) => list.map(([a, b]) => [Math.max(a, t), Math.min(b, u)]).filter(([a, b]) => a < b);
const between = (list) => [0, ...list.flat(), 1].flatMap((a, n, all) => (n % 2 || a >= all[n + 1] ? [] : [[a, all[n + 1]]]));

// the wall beside a deck. band draws a strip along it: from so far outwards and so high, to so far outwards and so high.
export function parapet(band, beam, deep = beams) {
  band(0, 0.12, 0.1, 0.96, wall, pale);
  band(0.1, 0.96, thick, 0.96, pale);
  band(thick, 0.96, thick, beam ? -0.3 : -0.1, pale);
  band(0.2, 1.2, 0.26, 1.27, steel);
  if (beam) band(0.2, -0.3, 0.2, -deep, underside);
}

export function createDecks({ chunks, rise, surface, gap, grain, lengthsOf }, roads, height) {
  // a straight piece of a road, from its point k to the next.
  function piece(r, k) {
    const road = roads.at(r), [, width, layer, , p] = road, [x, z] = [p[k], p[k + 1]], length = Math.hypot(p[k + 2] - x, p[k + 3] - z);
    const u = (p[k + 2] - x) / (length || 1), v = (p[k + 3] - z) / (length || 1), hem = width / 2 + kerb + (openRoad(road, z) ? shoulders[1] : 0);
    const high = (t) => rise(r, k, t, x + t * length * u, z + t * length * v), top = (t, a, b) => surface(r, k, t, a, b);
    return { r, k, p, layer, x, z, u, v, width, length, hem, off: lifted(road, k), high, top };
  }
  // the pieces of other roads close to this one.
  function around({ r, k, p, hem }) {
    const [south, north] = [Math.max(p[k], p[k + 2]), Math.min(p[k], p[k + 2])], [west, east] = [Math.max(p[k + 1], p[k + 3]), Math.min(p[k + 1], p[k + 3])];
    const far = hem + 6, seen = new Set(), found = [];
    for (let i = cell(north - far); i <= cell(south + far); i++)
      for (let j = cell(east - far); j <= cell(west + far); j++) {
        const refs = chunks.get(key(i, j))?.refs ?? [];
        for (let a = 0; a < refs.length; a += 2) {
          const [, width, , , q] = roads.at(refs[a]), n = refs[a + 1], reach = far + width / 2, id = refs[a] * 65536 + n;
          if (refs[a] === r || Math.min(q[n], q[n + 2]) > south + reach || Math.max(q[n], q[n + 2]) < north - reach) continue;
          if (Math.min(q[n + 1], q[n + 3]) > west + reach || Math.max(q[n + 1], q[n + 3]) < east - reach || seen.has(id)) continue;
          seen.add(id);
          found.push(piece(refs[a], n));
        }
      }
    return found;
  }
  // how far the nearest of these pieces lies above a height, or below it, at a place that it covers, with so many metres beside
  // it. only what is further above than low counts, and less far than high.
  function nearest(pieces, a, b, here, beside, low, high) {
    const ground = height(a, b);
    let best = null;
    for (const other of pieces) {
      const along = (a - other.x) * other.u + (b - other.z) * other.v;
      if (along < -0.3 || along > other.length + 0.3 || Math.abs((b - other.z) * other.u - (a - other.x) * other.v) > other.hem + beside) continue;
      const there = other.top(clamp(along / other.length), a, b), more = there - here;
      // a tunnel with a roof needs no place among the streets.
      if (other.layer < 0 && here - ground > sunk && there - ground < roofed) continue;
      if (more > low && more < high && (best === null || Math.abs(more) < Math.abs(best))) best = more;
    }
    return best;
  }
  // how sharply a road turns at an end of a piece, as the tangent of half the angle: two pieces meet there without a gap. the
  // map cuts a long bridge into many ways, so the road can go on with another number.
  function onward({ r, k, p, u, v, high }, last, near) {
    // the way of another piece as somebody finds it who drives on.
    const straight = (next, on) => on * (u * next.u + v * next.v);
    const bend = (next, on) => ((last ? 1 : -1) * on * (u * next.v - v * next.u)) / (1 + straight(next, on));
    if (last ? k + 4 < p.length : k > 0) {
      const next = piece(r, last ? k + 2 : k - 2);
      return { bend: next.off ? bend(next, 1) : 0, own: true, all: [] };
    }
    const here = pointKey(p[last ? k + 2 : k], p[last ? k + 3 : k + 1]), all = [];
    let best = 0.7, found = { bend: 0, all };
    for (const next of near)
      for (const [end, at, on] of [[next.k === 0, 0, 1], [next.k === next.p.length - 4, 1, -1]]) {
        const way = last ? on : -on, now = straight(next, way);
        if (!end || !next.off || now <= 0.7 || pointKey(next.p[next.k + 2 * at], next.p[next.k + 2 * at + 1]) !== here) continue;
        if (Math.abs(next.high(at) - high(+last)) > same) continue;
        all.push(next);
        if (now <= best) continue;
        best = now;
        found = { bend: bend(next, way), next, all };
      }
    return found;
  }
  // where a road on a bridge is narrower than the one before it, its edge comes in slowly. this says how much further out it
  // starts, at both ends of the road and there on both sides.
  let flared = { r: -1 };
  function flaresOf(r) {
    if (flared.r === r) return flared.list;
    const last = roads.at(r)[4].length - 4;
    flared = { r, list: [0, 1].map((end) => {
      const one = piece(r, end * last), { x, z, u, v, length, hem, high, top } = one;
      if (high(end) <= step) return [0, 0];
      const near = around(one), more = Math.max(0, ...onward(one, !!end, near).all.map((next) => next.hem - hem));
      // another road that leaves the same place may cover it there.
      const s = end ? length - Math.min(2.5, length / 2) : Math.min(2.5, length / 2);
      return sides.map((side) => {
        const [a, b] = [x + s * u - side * (hem + 0.3) * v, z + s * v + side * (hem + 0.3) * u];
        return more > same && nearest(near, a, b, top(s / length, a, b), 0, -same, same) === null ? more : 0;
      });
    }) };
    return flared.list;
  }
  // where the ground is open above a road, as parts of a piece. between two of its points a road has one slope.
  const openings = ({ layer, high, length }) => spans((t) => high(t) < sunk && (layer >= 0 || high(t) > roofed), Math.ceil(length / 4));

  // what the land has to know of a piece: a line, its width, and whether it is a deck that keeps the sun off the ground. a very
  // high one does nothing to the land below it. in an opening nothing grows, and above a tunnel everything does.
  function marks(r, k) {
    const one = piece(r, k), { x, z, u, v, layer, width, length, high } = one, count = Math.ceil(length / 4);
    const line = ([a, b], wide, deck) => [x + a * length * u, z + a * length * v, x + b * length * u, z + b * length * v, wide, deck];
    const deck = (t) => layer > 0 && high(t) > room;
    return [
      ...spans((t) => deck(t) && high(t) < tall, count).map((part) => line(part, width + 2 * kerb, true)),
      ...spans((t) => high(t) >= sunk && !deck(t), count).map((part) => line(part, width + 2 * kerb, false)),
      ...openings(one).map((part) => line(part, width + 2 * kerb + 2, false)),
    ];
  }

  // draws a piece with the function quad: the road between two kerbs, and what carries it or holds the ground back. it goes on
  // in parts, and gives back the lines along which it needs the ground to be open.
  function* lay(r, k, quad) {
    const one = piece(r, k), { x, z, u, v, layer, width, length, hem, high, top } = one;
    if (length < 0.02) return [];
    const near = around(one), ends = [false, true].map((last) => onward(one, last, near)), [count] = grain(r, k);
    // a place at a part t of the length, q metres to the right of the middle and some metres further along. two pieces meet in
    // the middle of their bend.
    const spot = (t, q, on = 0) => {
      const s = t * length + (t === 0 ? q * ends[0].bend : t === 1 ? -q * ends[1].bend : 0) + on;
      return [x + s * u - q * v, z + s * v + q * u];
    };
    // the wheels stand on so many straight parts of the road. so everything goes straight from one end of a part to the other.
    const straight = (find) => (t, q, y, on) => {
      const n = t * count, m = Math.floor(n + 1e-6), [a, b] = spot(t, q, on), at = (t, on) => find(t, ...spot(t, q, on));
      return [a, y + (n - m < 1e-6 || on ? at(t, on) : at(m / count) + (n - m) * (at((m + 1) / count) - at(m / count))), b];
    };
    // a place on the road and one on the ground below it, y metres higher.
    const at = straight(top), from = straight((t, a, b) => height(a, b));
    const foot = (t, q) => from(t, q, -0.3);
    // a strip along the road from t to u, on one of its sides.
    const strip = (t, u, side, hem) => (q, y, s, top, ...tones) =>
      quad(at(t, side * (hem + q), y), at(t, side * (hem + s), top), at(u, side * (hem + s), top), at(u, side * (hem + q), y), ...tones);
    // how far the daylight has gone at a place, and what the inside of a tunnel tells its shader there.
    const dark = (t) => (layer < 0 ? clamp((roofed - high(t)) / night) : 0), start = lengthsOf(r)[k / 2];
    const inside = (t, y) => inTunnel.wall(dark(t), y, start + t * length);
    // how far another road is above or below this one at a place. nothing if there is none.
    const other = (t, q, beside, ...limits) => {
      if (!near.length) return null;
      const [a, b] = spot(t, q);
      return nearest(near, a, b, top(t, a, b), beside, ...limits);
    };
    // how far the edge of the road is from its middle, on one of its sides.
    const flares = flaresOf(r), whole = lengthsOf(r).at(-1), flaring = flares.flat().some((more) => more > 0);
    const edge = (t, n) => {
      if (!flaring) return hem;
      const s = start + t * length;
      return hem + Math.max(0, flares[0][n] - s / taper, flares[1][n] - (whole - s) / taper);
    };
    // a strip along that edge.
    const rail = (t, u, n) => (q, y, s, top, ...tones) =>
      quad(at(t, sides[n] * (edge(t, n) + q), y), at(t, sides[n] * (edge(t, n) + s), top), at(u, sides[n] * (edge(u, n) + s), top), at(u, sides[n] * (edge(u, n) + q), y), ...tones);
    const under = (t, q, beside = 1) => other(t, q, beside, -Infinity, -room) !== null;
    // the roads that pass close below this one, and how much room there is between two places. few pieces have any.
    const tight = near.filter((one) => Math.min(high(0), high(1)) - Math.max(one.high(0), one.high(1)) < low + 1 && Math.max(high(0), high(1)) - Math.min(one.high(0), one.high(1)) > same);
    function space(t, u) {
      let least = Infinity;
      if (!tight.length || high((t + u) / 2) < same) return least;
      const count = Math.ceil(((u - t) * length) / 3) || 1;
      for (let n = 0; n <= count; n++)
        for (const q of [-hem, 0, hem]) {
          const on = t + ((u - t) * n) / count, [a, b] = spot(on, q), more = nearest(tight, a, b, top(on, a, b), 1, -low, -same);
          if (more !== null) least = Math.min(least, -more);
        }
      return least;
    }
    // how high above the ground another road passes over this one.
    const over = (t, q) => {
      const more = other(t, q, 0.02, room, Infinity), [a, b] = spot(t, q);
      return more === null ? null : more + top(t, a, b) - height(a, b);
    };

    // each side of the road, where no other one runs beside it at its height. a wall stands there as soon as it leaves the ground.
    const lone = (side) => spans((t) => other(t, side * hem, 0, -same, same) === null, Math.ceil(length / 1.5));
    const outline = sides.map((side) => (near.length ? lone(side).filter(([a, b]) => a === 0 || b === 1 || (b - a) * length > 2) : [[0, 1]]));
    const off = spans((t) => high(t) > step || high(t) < sunk, count), walls = outline.map((side) => off.flatMap(([a, b]) => cut(side, a, b)));
    yield;
    // where nothing but columns may stand below the road: a high bridge, and every place where another road passes.
    const bare = spans((t) => high(t) > 0 && ((layer > 0 && high(t) > room) || [-hem, 0, hem].some((q) => under(t, q))), Math.ceil(length / 3));
    // where a street crosses a cutting.
    const cutting = openings(one), crossed = [-hem, 0, hem].map((q) => (cutting.length && near.length ? spans((t) => high(t) < sunk && over(t, q) !== null, Math.ceil(length / 2)) : []));
    yield;

    // everything changes at one of these places.
    const stops = new Set(Array.from({ length: count + 1 }, (_, n) => n / count));
    for (const list of [off, bare, cutting, crossed[0], crossed[2]]) for (const part of list) part.forEach((t) => stops.add(t));
    const [first, last] = [high(0), high(1)];
    if (first * last < 0) stops.add(first / (first - last));
    if (flaring) for (const n of [0, 1]) for (const s of [flares[0][n] * taper, whole - flares[1][n] * taper]) if (s > start && s < start + length) stops.add((s - start) / length);
    const line = [...stops].sort((a, b) => a - b), among = (list, t) => list.some(([a, b]) => a <= t && t <= b);
    let filled = null;
    for (let n = 1; n < line.length; n++) {
      if (n % 6 === 5) yield;
      const [t, u] = [line[n - 1], line[n]], middle = (t + u) / 2;
      if ((u - t) * length < 0.01 || gap(...spot(middle, 0)) < -1) continue;
      const [here, there] = [t, u].map((t) => deckOf(layer) / 2 + inTunnel.road(dark(t)));
      const paved = (green, from, y, to, top) => quad(at(t, from(t), y), at(t, to(t), top), at(u, to(u), top), at(u, from(u), y), [0, green, here], [0, green, here], [0, green, there], [0, green, there]);
      const [left, right] = [(t) => -edge(t, 0), (t) => edge(t, 1)], [lane, lane_] = [(t) => kerb + left(t), (t) => right(t) - kerb];
      paved(0, lane, 0.12, lane_, 0.12);
      paved(1, left, 0.13, lane, 0.12);
      paved(1, lane_, 0.12, right, 0.13);
      if (high(middle) > 0) deck(t, u, among(bare, middle));
      else trench(t, u, middle);
    }
    for (const end of [0, 1]) close(end);
    if (cutting.length) bridges();
    const wide = hem + 0.07;
    // the ground is open a little further than the road, so that no corner of it stays in a bend.
    return cutting.map(([a, b]) => {
      const [from, to] = [a === 0 ? -Math.abs(ends[0].bend) * wide : a * length, b === 1 ? length + Math.abs(ends[1].bend) * wide : b * length];
      return [x + from * u, z + from * v, x + to * u, z + to * v, wide];
    });

    // one flat stretch above the ground, on columns or on earth.
    function deck(t, u, open) {
      const far = (t, n) => edge(t, n) + thick, deep = open ? Math.max(shallow, Math.min(beams, space(t, u) - headroom)) : 0;
      sides.forEach((side, n) => {
        for (const [a, b] of cut(walls[n], t, u)) {
          parapet(rail(a, b, n), open, deep);
          for (const end of [a, b]) if (end > 0 && end < 1 && walls[n].flat().includes(end)) cap(end, n);
        }
        // beside another road only the edge of this one shows, where the two are not equally high.
        for (const [a, b] of cut(between(outline[n]), t, u)) strip(a, b, side, hem)(0, 0.1, 0, open ? -deep : -same, underside);
        if (open) return;
        for (const [a, b] of cut(outline[n], t, u)) {
          rail(a, b, n)(0, 0.1, thick, 0.1, pale);
          const [out, out_] = [side * far(a, n), side * far(b, n)];
          quad(at(a, out, 0.1), at(b, out_, 0.1), foot(b, out_), foot(a, out), wall);
        }
      });
      // the earth ends behind a wall where the way below the road begins.
      const face = (t) => quad(at(t, -far(t, 0), -0.1), at(t, far(t, 1), -0.1), foot(t, far(t, 1)), foot(t, -far(t, 0)), wall);
      if (filled !== null && filled !== !open) face(t);
      if (!open) for (const end of [t, u]) if ((end === 0 || end === 1) && high(end) > room - 0.05) face(end);
      filled = !open;
      if (!open) return;
      quad(at(t, -far(t, 0), -0.4), at(t, far(t, 1), -0.4), at(u, far(u, 1), -0.4), at(u, -far(u, 0), -0.4), underside);
      // girders carry the road. somebody who drives below it sees them.
      const inner = 2 * hem - 1.6, girders = Math.max(1, Math.round(inner / 2.8) - 1);
      for (let n = 1; n <= girders && deep > shallow; n++) {
        const q = (n / (girders + 1) - 0.5) * inner, girder = strip(t, u, 1, q);
        girder(-0.22, -0.4, -0.22, -deep, underside);
        girder(-0.22, -deep, 0.22, -deep, underside);
        girder(0.22, -deep, 0.22, -0.4, underside);
      }
      const apart = high((t + u) / 2) > tall ? 2 * bay : bay, on = ((Math.ceil((start + t * length) / apart - 0.5) + 0.5) * apart - start) / length;
      if (on >= u || high(on) < room || space(on, on) < low) return;
      // a row of columns stands below the deck. where a road runs there, it stands beside that road, and a longer beam carries
      // the deck.
      const rows = [width > 9 ? [-0.275 * width, 0.275 * width] : [0], [-hem - 1, hem + 1], [0]], row = rows.find((row) => row.every((q) => !under(on, q, 1.2)));
      if (row) columns(on, row);
    }
    // the end of a wall.
    function cap(t, n) {
      const [out, side] = [edge(t, n), sides[n]];
      quad(at(t, side * out, 0.12), at(t, side * (out + 0.1), 0.96), at(t, side * (out + thick), 0.96), at(t, side * (out + thick), -0.5), pale);
    }
    function columns(on, row) {
      const box = (left, right, half, top, bottom) => {
        const corner = (n, y) => at(on + (n === 1 || n === 2 ? half : -half) / length, n < 2 ? left : right, y);
        const low = (n) => (bottom == null ? foot(on + (n === 1 || n === 2 ? half : -half) / length, n < 2 ? left : right) : corner(n, bottom));
        for (let n = 0; n < 4; n++) quad(corner(n, top), corner((n + 1) % 4, top), low((n + 1) % 4), low(n), pale);
        if (bottom != null) quad(low(0), low(1), low(2), low(3), underside);
      };
      // the beam lies on the columns, below the whole deck.
      const beam = high(on) > room + 1, half = Math.max(Math.max(...row) + 0.8, 0.7 * hem), strong = high(on) > tall ? 1.1 : 0.55;
      if (beam) box(-half, half, strong + 0.2, -1.45, -2.4);
      for (const q of row) box(q - strong, q + strong, strong, beam ? -2.3 : -1.45);
    }
    // how high the wall of a cutting is above the streets around it. below a road that passes over it, it ends in the deck of that one.
    function rim(t, passes) {
      return Math.min(0.95, -1.5 * high(t), passes === null ? Infinity : passes < same ? -0.02 : passes - shallow);
    }
    // one stretch below the ground.
    function trench(t, u, middle) {
      if (high(middle) > sunk) return;
      const deep = layer < 0 && high(middle) < roofed;
      sides.forEach((side, n) => {
        const q = side * (hem - 0.08), back = side * (hem + 0.22);
        for (const [a, b] of cut(walls[n], t, u)) {
          if (deep) {
            quad(at(a, q, 0.1), at(a, q, clear), at(b, q, clear), at(b, q, 0.1), inside(a, 0.1), inside(a, clear), inside(b, clear), inside(b, 0.1));
            continue;
          }
          const passes = over((a + b) / 2, side * hem), [top, end] = [a, b].map((t) => rim(t, passes === null ? null : (over(t, side * hem) ?? passes)) - high(t));
          quad(at(a, q, 0.1), at(a, q, top), at(b, q, end), at(b, q, 0.1), wall, pale);
          if (passes !== null && passes < same) continue;
          quad(at(a, q, top), at(a, back, top), at(b, back, end), at(b, q, end), pale);
          quad(at(a, back, top), foot(a, back), foot(b, back), at(b, back, end), pale);
        }
      });
      if (!deep) return;
      // the ceiling lies on the walls, and reaches further where another road runs beside this one.
      const far = hem + 0.22, [left, right] = sides.map((side, n) => side * (among(walls[n], middle) ? hem - 0.08 : far));
      const [here, there] = [t, u].map((t) => inside(t, inTunnel.ceiling));
      quad(at(t, left, clear), at(t, right, clear), at(u, right, clear), at(u, left, clear), here, here, there, there);
      // the face above the entrance, up to the land and a little higher. the tunnel starts where the road is deep enough for a roof, or
      // at the end of an open road that already lies deeper. a street that passes over the entrance has no wall in its lanes.
      for (const end of [t, u]) {
        if (Math.abs(high(end) - roofed) > 0.05 && !((end === 0 || end === 1) && ends[end].all.some((next) => next.layer >= 0))) continue;
        const place = (s) => (2 * s - 1) * far, top = rim(end, null);
        for (const [a, b] of spans((s) => over(end, place(s)) === null, Math.ceil(far)))
          quad(at(end, place(a), clear), at(end, place(b), clear), from(end, place(b), top), from(end, place(a), top), pale);
      }
    }
    // a street on the ground that crosses the cutting lies on a slab, with a wall at each side of it.
    function bridges() {
      const [left, middle, right] = crossed, far = hem + 0.3, even = left.length === middle.length && right.length === middle.length;
      middle.forEach((part, n) => {
        const passes = over((part[0] + part[1]) / 2, 0);
        if (passes === null || passes > same) return;
        const [one, two] = even ? [left[n], right[n]] : [part, part];
        quad(from(one[0], -far, -slab), from(one[1], -far, -slab), from(two[1], far, -slab), from(two[0], far, -slab), underside);
        // a street that runs along the cutting needs no wall across it.
        if (!even) return;
        for (const [end, way] of [[0, 1], [1, -1]]) {
          // it goes on above the next piece of this road.
          if (one[end] === end || two[end] === end) continue;
          const [a, b] = [one[end], two[end]], inner = (0.25 * way) / length, edge = (y, more = 0) => [from(a + more, -far, y), from(b + more, far, y)];
          const [low, low_] = edge(-slab), [top, top_] = edge(1), [back, back_] = edge(1, inner), [floor, floor_] = edge(0.1, inner);
          quad(low, top, top_, low_, pale);
          quad(top, back, back_, top_, pale);
          quad(back, floor, floor_, back_, wall);
        }
      });
    }
    // where the next way in a cutting is narrower than this one, a wall closes the rest of the end.
    function close(end) {
      if (ends[end].own || (high(end) < step && high(end) > sunk) || gap(...spot(end, 0)) < 0) return;
      const way = end ? 1 : -1, place = (s) => (2 * s - 1) * hem;
      // two roads that go on here leave a gap between them, and the road reaches so far into it.
      if (ends[end].all.length > 1) quad(at(end, -hem, 0.1), at(end, hem, 0.1), at(end, hem, 0.1, way * gore * hem), at(end, -hem, 0.1, way * gore * hem), [0, 0, deckOf(layer) / 2 + inTunnel.road(dark(end))]);
      // on a bridge the edge of the next one comes in slowly.
      if (ends[end].all.length && high(end) > step) return;
      const free = spans((s) => {
        const q = place(s);
        return [0.2, 0.2 + gore * Math.abs(q)].every((on) => {
          const [a, b] = spot(end, q, on * way);
          return nearest(near, a, b, top(end, a, b), 0, -same, same) === null;
        });
      }, Math.ceil(4 * hem));
      // nothing goes on here.
      if (free.length === 1 && free[0][0] === 0 && free[0][1] === 1) return;
      for (const [a, b] of free) {
        if ((b - a) * 2 * hem < 0.3) continue;
        const [left, right] = [place(a) - (a === 0 ? thick : 0), place(b) + (b === 1 ? thick : 0)], top = layer < 0 && high(end) < roofed ? clear : rim(end, high(end) < 0 ? over(end, (place(a) + place(b)) / 2) : null) - high(end);
        if (high(end) > 0) parapet((q, y, s, top, tone, other) => quad(at(end, left, y, way * q), at(end, left, top, way * s), at(end, right, top, way * s), at(end, right, y, way * q), tone, other), high(end) > room);
        else if (top === clear) quad(at(end, left, 0.1), at(end, right, 0.1), at(end, right, top), at(end, left, top), inside(end, 0.1), inside(end, 0.1), inside(end, top), inside(end, top));
        else quad(at(end, left, 0.1), at(end, right, 0.1), at(end, right, top), at(end, left, top), wall);
      }
    }
  }
  return { lay, marks };
}
