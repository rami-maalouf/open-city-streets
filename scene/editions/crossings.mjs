// where the roads of a region cross each other, lie side by side or go on into each other. see heights.mjs.

// two roads go on into each other if they turn by less than this, as the cosine of the angle.
const straight = 0.7;
// two roads that share at least a metre of their width are one surface.
const shared = 1;
// one number for a place, and one for a piece of a road.
export const spot = (x, z) => Math.round(10 * x) * 0x800000 + Math.round(10 * z);
export const pieceOf = (r, k) => r * 65536 + k;

// do streets cross at a point, so that it stays on the ground? the roads that meet there go on into each other if all of them
// run about the same way. bridges may meet as they like.
export function meet(ends) {
  const group = ends.map((_, n) => n), root = (n) => (group[n] === n ? n : root(group[n])), paired = new Set();
  for (let a = 0; a < ends.length; a++)
    for (let b = 0; b < a; b++) {
      if (Math.abs(ends[a][1] * ends[b][1] + ends[a][2] * ends[b][2]) < straight) continue;
      paired.add(a).add(b);
      group[root(a)] = root(b);
    }
  const ground = ends.flatMap(([up], n) => (up ? [] : [n]));
  return ground.some((n) => !paired.has(n) || root(n) !== root(ground[0]));
}

// what lies near a road that leaves the ground, each place as [road, point, part of the piece]. crossings are the places where
// one road passes over another, and half is how far the upper one reaches to each side, along the lower one. pairs are places
// on two roads that lie side by side. decks are such places too, on two bridges of different levels or on two tunnels, and the
// upper one comes first.
export function neighbours(roads, gap, square = 160) {
  const squares = new Map(), crossings = [], pairs = [], decks = [], seen = new Set();
  function each(p, k, more, use) {
    const [a, b] = [p[k], p[k + 2]].sort((a, b) => a - b), [c, d] = [p[k + 1], p[k + 3]].sort((a, b) => a - b), to = (n) => Math.floor(n / square);
    for (let i = to(a - more); i <= to(b + more); i++) for (let j = to(c - more); j <= to(d + more); j++) use(i * 65536 + j);
  }
  roads.forEach(([, , layer, , p, up]) => {
    if (layer || up) for (let k = 0; k < p.length - 2; k += 2) each(p, k, square, (id) => squares.set(id, []));
  });
  roads.forEach(([, , , , p], r) => {
    for (let k = 0; k < p.length - 2; k += 2) if (p[k] !== p[k + 2] || p[k + 1] !== p[k + 3]) each(p, k, 8, (id) => squares.get(id)?.push(r, k));
  });
  function look(r, k, s, m) {
    const [, width, layer, , p] = roads[r], x = p[k], z = p[k + 1], dx = p[k + 2] - x, dz = p[k + 3] - z, long = Math.hypot(dx, dz);
    const [, wide, other, , q] = roads[s], u = q[m], v = q[m + 1], ex = q[m + 2] - u, ez = q[m + 3] - v, far = Math.hypot(ex, ez), cross = dx * ez - dz * ex;
    const t = ((u - x) * ez - (v - z) * ex) / cross, w = ((u - x) * dz - (v - z) * dx) / cross;
    if (other !== layer && t >= 0 && t < 1 && w >= 0 && w < 1) {
      if (gap(x + t * dx, z + t * dz) < 0) return;
      const [over, under] = layer > other ? [[r, k, t], [s, m, w]] : [[s, m, w], [r, k, t]];
      return void crossings.push({ over, under, half: Math.min(15, (roads[over[0]][1] / 2) * ((long * far) / Math.abs(cross))) });
    }
    if (Math.abs(dx * ex + dz * ez) < 0.9 * long * far) return;
    // the stretch of the first one beside the second one, and in it a pair of places every few metres.
    const near = (width + wide) / 2 - shared, along = (a, b) => ((a - x) * dx + (b - z) * dz) / long ** 2, beside = (t) => ((x + t * dx - u) * ez - (z + t * dz - v) * ex) / far;
    let [from, to] = [along(u, v), along(u + ex, v + ez)].sort((a, b) => a - b);
    const [a, b] = [beside(0), beside(1)], turn = b - a;
    if (Math.abs(turn) > 0.01) {
      const [c, d] = [(-near - a) / turn, (near - a) / turn].sort((a, b) => a - b);
      [from, to] = [Math.max(from, c), Math.min(to, d)];
    } else if (Math.abs(a) > near) return;
    [from, to] = [Math.max(0, from), Math.min(1, to)];
    if (to - from <= 0) return;
    const count = Math.ceil(((to - from) * long) / 15), stacked = layer * other > 0 && layer !== other;
    for (let n = 0; n <= count; n++) {
      const t = from + ((to - from) * n) / count, w = ((x + t * dx - u) * ex + (z + t * dz - v) * ez) / far ** 2;
      const pair = [[r, k, t], [s, m, Math.max(0, Math.min(1, w))]];
      if (stacked) decks.push(layer > other ? pair : pair.reverse());
      else pairs.push(pair);
    }
  }
  for (const list of squares.values())
    for (let a = 0; a < list.length; a += 2)
      for (let b = 0; b < a; b += 2) {
        const [r, k, s, m] = [list[a], list[a + 1], list[b], list[b + 1]], key = r + ":" + k + ":" + s + ":" + m;
        if (r === s || seen.has(key)) continue;
        seen.add(key);
        look(r, k, s, m);
      }
  return { crossings, pairs, decks };
}

// the map cuts a long bridge into many ways. here each one is whole, the longest one first, and so are the tunnels: ways are
// [road, does it run the other way], and way is 1 for a bridge and -1 for a tunnel. skip(r) knows the roads that do not count.
export function chains(roads, skip) {
  const tips = new Map(), seen = new Set(), list = [];
  const tip = (r, last) => (([p, k]) => spot(p[k], p[k + 1]))([roads[r][4], last ? roads[r][4].length - 2 : 0]);
  // the way in which a road leaves the map at one of its ends.
  function out(r, last) {
    const p = roads[r][4], k = last ? p.length - 2 : 0, from = last ? k - 2 : 2, dx = p[k] - p[from], dz = p[k + 1] - p[from + 1], length = Math.hypot(dx, dz) || 1;
    return [dx / length, dz / length];
  }
  const own = roads.flatMap(([, , layer], r) => (layer && !skip(r) ? [r] : []));
  for (const r of own) for (const last of [false, true]) (tips.get(tip(r, last)) ?? tips.set(tip(r, last), []).get(tip(r, last))).push([r, last]);
  function onward(r, last) {
    const [x, z] = out(r, last);
    let best = straight, next;
    for (const [s, end] of tips.get(tip(r, last))) {
      const [u, v] = out(s, end), turn = -(x * u + z * v);
      if (seen.has(s) || roads[s][2] * roads[r][2] < 0 || turn < best) continue;
      [best, next] = [turn, [s, end]];
    }
    if (next) seen.add(next[0]);
    return next;
  }
  for (const r of own) {
    if (seen.has(r)) continue;
    seen.add(r);
    const ways = [[r, false]];
    for (let next = onward(r, true); next; next = onward(next[0], !next[1])) ways.push(next);
    for (let next = onward(r, false); next; next = onward(next[0], !next[1])) ways.unshift([next[0], !next[1]]);
    const long = ways.reduce((sum, [r]) => sum + roads[r][4].reduce((sum, _, k, p) => sum + (k % 2 || !k ? 0 : Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1])), 0), 0);
    list.push({ ways, way: Math.sign(roads[r][2]), long });
  }
  return list.sort((a, b) => b.long - a.long);
}
