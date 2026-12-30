// where the roads of a region cross each other, lie side by side or go on into each other. see heights.mjs.

// two roads go on into each other if they turn by less than this, as the cosine of the angle.
const straight = 0.7;
// two roads that share at least a metre of their width are one surface.
const shared = 1;
// two roads that leave the same place are apart as soon as their lanes share less than half a metre. up to there, a place on each of
// them is compared every few metres. but two roads on different levels that share their lanes for longer than the last number lie
// above each other.
const apart = -0.5, stride = 6, lying = 130;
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
// upper one comes first. forks are lists of such places on two roads that leave the same junction, up to where their lanes are
// apart, and around is the same for the two roads of a crossing.
export function neighbours(roads, gap, square = 160) {
  const squares = new Map(), crossings = [], pairs = [], decks = [], forks = [], legs = new Map(), seen = new Set();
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
    // two roads that share a point of the map meet there, and none passes over the other.
    const meets = [k, k + 2].some((n) => [m, m + 2].some((o) => p[n] === q[o] && p[n + 1] === q[o + 1]));
    if (!meets && other !== layer && t >= 0 && t < 1 && w >= 0 && w < 1) {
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

  // the ways in which a car leaves each point of the map: a place on a road, whether it drives on or back there, and its direction.
  function leg(r, k, t, way) {
    const p = roads[r][4], [dx, dz] = [p[k + 2] - p[k], p[k + 3] - p[k + 1]], long = Math.hypot(dx, dz);
    return { r, k, t, way, u: (way * dx) / long, v: (way * dz) / long };
  }
  seen.clear();
  for (const list of squares.values())
    for (let a = 0; a < list.length; a += 2) {
      const [r, k] = [list[a], list[a + 1]], p = roads[r][4];
      if (seen.has(pieceOf(r, k))) continue;
      seen.add(pieceOf(r, k));
      for (const [n, t, way] of [[k, 0, 1], [k + 2, 1, -1]]) {
        const id = spot(p[n], p[n + 1]);
        (legs.get(id) ?? legs.set(id, []).get(id)).push(leg(r, k, t, way));
      }
    }
  const beside = besides(roads, legs), turn = (a, b) => a.u * b.u + a.v * b.v;
  for (const list of legs.values())
    list.forEach((a, n) => {
      for (const b of list.slice(0, n)) if (a.r !== b.r && turn(a, b) > -0.2) forks.push(beside(a, b));
    });
  // each half of a road that crosses another one lies beside that half of the other one which goes about the same way.
  for (const one of crossings) {
    const [over, under] = [one.over, one.under].map((place) => [1, -1].map((way) => leg(...place, way)));
    const facing = (leg, halves) => beside(turn(leg, halves[0]) < 0 ? halves[1] : halves[0], leg);
    one.around = [...over.flatMap((leg) => facing(leg, under).map(([a, b]) => [b, a])), ...under.flatMap((leg) => facing(leg, over))];
  }
  return { crossings, pairs, decks, forks: forks.filter((list) => list.length > 1) };
}

// two roads go on from the same place. this finds pairs of places on them that lie beside each other, up to where their lanes are
// apart. legs are the ways in which a car leaves each point of the map.
function besides(roads, legs) {
  // the straight pieces of a road from a place on. where the map cuts it, it goes on with the straightest way, but not with the
  // road that not() names.
  function* along({ r, k, t, way }, not) {
    for (let far = 0, u, v; ; ) {
      const p = roads[r][4], end = way > 0 ? k + 2 : k, x = p[k] + t * (p[k + 2] - p[k]), z = p[k + 1] + t * (p[k + 3] - p[k + 1]), long = Math.hypot(p[end] - x, p[end + 1] - z);
      if (long) {
        [u, v] = [(p[end] - x) / long, (p[end + 1] - z) / long];
        yield { r, k, x, z, u, v, long, far, from: t, to: way > 0 ? 1 : 0 };
      }
      far += long;
      [k, t] = [k + 2 * way, way > 0 ? 0 : 1];
      if (k >= 0 && k < p.length - 2) continue;
      let best = straight, next = null;
      for (const leg of legs.get(spot(p[end], p[end + 1])) ?? []) {
        const same = leg.u * u + leg.v * v;
        if (leg.r !== r && leg.r !== not() && same > best) [best, next] = [same, leg];
      }
      if (!next) return;
      ({ r, k, t, way } = next);
    }
  }
  const place = ({ r, k, from, to, long }, s) => [r, k, from + ((to - from) * s) / long];
  return (a, b) => {
    const one = [], two = [], first = along(a, () => two.at(-1)?.r ?? b.r), second = along(b, () => one.at(-1)?.r ?? a.r), found = [];
    // finds the pieces of a road up to so many metres from the start, if it is so long.
    function until(list, more, far) {
      while (!list.length || list.at(-1).far + list.at(-1).long < far) {
        const { value } = more.next();
        if (!value) return false;
        list.push(value);
      }
      return true;
    }
    // the place on the second road so many metres from the start, the nearest one on the first road, and how far their lanes are apart.
    function at(s) {
      if (!until(two, second, s)) return null;
      until(one, first, 1.5 * s + 20);
      const here = two.find(({ far, long }) => far + long >= s), on = s - here.far, x = here.x + on * here.u, z = here.z + on * here.v;
      let best = Infinity, there, t;
      for (const piece of one) {
        const along = Math.max(0, Math.min(piece.long, (x - piece.x) * piece.u + (z - piece.z) * piece.v)), far = Math.hypot(x - piece.x - along * piece.u, z - piece.z - along * piece.v);
        if (far < best) [best, there, t] = [far, piece, along];
      }
      if (!there || there.r === here.r) return null;
      return { s, pair: [place(there, t), place(here, on)], far: best - (roads[here.r][1] + roads[there.r][1]) / 2 };
    }
    let level = true;
    for (let last, next = at(0); next && next.s < 400; next = at(next.s + stride)) {
      if (next.far > apart) {
        // the last pair is where the lanes come apart.
        const end = last && at(last.s + ((apart - last.far) / (next.far - last.far)) * (next.s - last.s));
        if (end) found.push(end.pair);
        break;
      }
      const [[r], [s]] = next.pair;
      level &&= roads[r][2] === roads[s][2];
      if (!level && next.s > lying) return [];
      found.push(next.pair);
      last = next;
    }
    return found;
  };
}

// the map cuts a long bridge into many ways. here each one is whole, the longest one first, and so are the tunnels: ways are
// [road, does it run the other way]. wayOf(r) is 1 for a bridge and -1 for a tunnel, and 0 for a road that does not count.
export function chains(roads, wayOf) {
  const tips = new Map(), seen = new Set(), list = [];
  const tip = (r, last) => (([p, k]) => spot(p[k], p[k + 1]))([roads[r][4], last ? roads[r][4].length - 2 : 0]);
  // the way in which a road leaves the map at one of its ends.
  function out(r, last) {
    const p = roads[r][4], k = last ? p.length - 2 : 0, from = last ? k - 2 : 2, dx = p[k] - p[from], dz = p[k + 1] - p[from + 1], length = Math.hypot(dx, dz) || 1;
    return [dx / length, dz / length];
  }
  const side = roads.map((_, r) => wayOf(r)), own = side.flatMap((way, r) => (way ? [r] : []));
  for (const r of own) for (const last of [false, true]) (tips.get(tip(r, last)) ?? tips.set(tip(r, last), []).get(tip(r, last))).push([r, last]);
  function onward(r, last) {
    const [x, z] = out(r, last);
    let best = straight, next;
    for (const [s, end] of tips.get(tip(r, last))) {
      const [u, v] = out(s, end), turn = -(x * u + z * v);
      if (seen.has(s) || side[s] !== side[r] || turn < best) continue;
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
    list.push({ ways, way: side[r], long });
  }
  return list.sort((a, b) => b.long - a.long);
}
