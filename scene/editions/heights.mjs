// how far each road of a region is from the ground. the map only says which parts of a road are a bridge or a tunnel. it knows
// no height, and says nothing of the ramps before them: those are streets like any other. so the build looks for heights with
// which a car drives from road to road without a step, and a truck has room below each bridge.
//
// each point of a road has two limits, and lies on the ground if they allow it. a junction holds both limits at the ground, and
// with each metre from there they open by the grade. a bridge lifts the lower limit as far as the upper one goes, and so the
// ramps before it rise as well. a tunnel pulls the upper limit down. where a junction is so near that a bridge stays too low,
// the road below it dips. so no road is steeper than the grade, and roads that meet have the same height there.
//
// where the lanes of two roads overlap, a step between them would be a wall across a lane. so a place on each of them is tied to the
// other one, and where that is not enough, the one that is farther from the ground comes to the other one. a bridge that has no room
// for its road then comes down, and the two cross like streets. but a long bridge keeps its height, and what pulls it down gives way.
//
// all heights are measured from the ground, and a street goes up and down with it. a bridge does not: it leads straight from one
// side of a valley to the other one. a tunnel leads straight through a hill.
import { chains, meet, neighbours, pieceOf, spot } from "./crossings.mjs";
import { levelAt } from "./world/region-survey.js";

export const grade = 0.078;
// so high is a bridge where nothing else counts. a road below another one gets so much room, with the beams of that one, but
// nothing changes for less than a metre.
const level = 6.4, need = 5.6, enough = 4.8;
// a tunnel below another tunnel has a ceiling, and the other one has a floor.
const floor = 0.6;
// the places where two decks lie above each other are one stretch if no more metres are between them.
const bay = 60;
// where a road would come down between two bridges only for a moment, it stays up. so far below the ground may the lines of its
// two ramps meet, in metres.
const spare = 2;
// a deck does not dip between two places where it is higher, if they are not farther from each other than this.
const even = 240;
// two roads side by side are one surface, but for a step that nobody sees. a valley or a hill counts from so many metres on.
const step = 0.1, deep = 1;
// two places that are tied to each other differ by so much at most. from the second number on somebody sees a wall there, and from
// the third one on a car has room below the upper road.
const together = 0.3, seen = 0.35, clear = 2.4;
// a bridge with less room for its road is none. one that is longer than the second number stays so far from the ground.
const least = 3, lasting = 300;
// it is enough to look so many times for steps that are left. most maps have none after half of that.
const rounds = 60;
const tenth = (n) => Math.round(10 * n) / 10;

// a road is [name, width, layer, one way, line, heights]. gap says how far a place is outside of the inner city, where all
// streets lie on the ground. the famous bridges have heights of their own: owns(r) knows their roads, and rise(r, k, t) says
// how high one is. the roads of flat keep to the ground. it gives back all roads. one that leaves the ground has a height in
// centimetres for each point of its line, and may have got more points for that. ground is the land below, see ground.mjs.
export function liftRoads(roads, { gap, ground, owns = () => false, rise, flat = () => false }) {
  const places = [], links = [], ends = [], known = new Map(), fixed = new Map(), held = new Set();
  function point(x, z) {
    links.push([]);
    ends.push([]);
    return places.push([x, z]) - 1;
  }
  function joint(x, z) {
    const id = spot(x, z);
    if (!known.has(id)) known.set(id, point(x, z));
    return known.get(id);
  }

  // a road gets a point where it crosses another one, where it lies beside another one, and at the border of the inner city.
  // others refer to the points of the locked roads by their numbers, so these keep what they have.
  const locked = (r) => !!roads[r][5] || owns(r) || flat(r), between = new Map();
  function on(r, k, t) {
    const p = roads[r][4], [x, z, u, v] = [p[k], p[k + 1], p[k + 2], p[k + 3]], length = Math.hypot(u - x, v - z), near = (s) => Math.abs(s - t) * length < 0.5;
    if (near(0)) return joint(x, z);
    if (near(1)) return joint(u, v);
    const id = pieceOf(r, k), list = between.get(id) ?? between.set(id, []).get(id), same = list.find((one) => near(one.t));
    if (same) return same.n;
    const n = point(tenth(x + t * (u - x)), tenth(z + t * (v - z)));
    list.push({ t, n });
    return n;
  }
  const found = neighbours(roads, gap), pointOf = (place) => ({ r: place[0], ...(locked(place[0]) ? { place } : { n: on(...place) }) });
  const both = (pair) => pair.map(pointOf);
  // a crossing also knows the room that the lower road needs, and what is just good enough.
  function crossing([over, under], half = 0) {
    const more = roads[over[0]][2] < 0 ? floor : 0;
    return { over: pointOf(over), under: pointOf(under), half, need: need + more, enough: enough + 2 * more, around: [] };
  }
  const crossings = found.crossings.map(({ over, under, half, around }) => ({ ...crossing([over, under], half), around: around.map(both) }));
  const pairs = found.pairs.map(both), forks = found.forks.map((list) => list.map(both));
  const decks = found.decks.map((places) => ({ places, deck: crossing(places) }));
  roads.forEach(([, , , , p, up], r) => {
    for (let k = 0; k < p.length - 2; k += 2) {
      const here = joint(p[k], p[k + 1]), next = joint(p[k + 2], p[k + 3]), a = gap(p[k], p[k + 1]), b = gap(p[k + 2], p[k + 3]);
      if (up) fixed.set(here, up[k / 2] / 100).set(next, up[k / 2 + 1] / 100);
      else if (owns(r)) fixed.set(here, rise(r, k, 0)).set(next, rise(r, k, 1));
      else if (flat(r)) fixed.set(here, 0).set(next, 0);
      else if (a * b < 0) fixed.set(on(r, k, a / (a - b)), 0);
    }
  });
  const whole = chains(roads, (r) => (locked(r) ? 0 : Math.sign(roads[r][2]))), straights = ground ? spanned(whole) : new Map();
  const lines = roads.map((_, r) => lineOf(r));

  // all points of a road, each with the piece that it lies on.
  function lineOf(r) {
    const p = roads[r][4], line = [];
    for (let k = 0; k < p.length; k += 2) {
      line.push({ k, n: joint(p[k], p[k + 1]) });
      if (k < p.length - 2) for (const { n } of (between.get(pieceOf(r, k)) ?? []).sort((a, b) => a.t - b.t)) line.push({ k, n });
    }
    return line;
  }
  // the points of a whole bridge, and how far each one is from its start.
  function trace(ways, of = (r) => lines[r]) {
    const points = ways.flatMap(([r, turned], i) => (turned ? of(r).toReversed() : of(r)).slice(i && 1)).map(({ n }) => n), far = [0];
    for (let i = 1; i < points.length; i++) far.push(far[i - 1] + Math.hypot(places[points[i]][0] - places[points[i - 1]][0], places[points[i]][1] - places[points[i - 1]][1]));
    return { points, far };
  }
  // the bridges over valleys and the tunnels through hills: how far the straight line between their two ends is from the ground
  // at each point, and how high the road wants to be there. it bends only where the ground does. a bridge that leaves another
  // one starts at that one, so the long ones come first.
  function spanned(list) {
    const wishes = new Map(), lines = new Map();
    for (const { ways, way } of list) {
      for (const [r] of ways) {
        const p = roads[r][4];
        for (let k = 0; k < p.length - 2; k += 2) for (const t of ground.edges(p[k], p[k + 1], p[k + 2], p[k + 3])) lines.set(on(r, k, t), null);
      }
      const { points, far } = trace(ways, lineOf), land = points.map((n) => ground.height(...places[n]));
      const [from, to] = [0, points.length - 1].map((i) => lines.get(points[i]) ?? land[i] + (fixed.get(points[i]) ?? 0));
      const line = points.map((_, i) => from + (far[i] / (far.at(-1) || 1)) * (to - from)), above = line.map((h, i) => way * Math.max(0, way * (h - land[i])));
      const most = Math.max(...above.map(Math.abs));
      if (most < deep) continue;
      const lift = new Map(), more = Math.max(0, level - most);
      points.forEach((n, i) => {
        if (lines.get(n) == null) lines.set(n, line[i]);
        // at the deepest place a bridge has the usual room below it. a tunnel is so deep from its mouth on.
        lift.set(n, [above[i], way > 0 ? above[i] + more : Math.min(above[i], -level)]);
      });
      for (const [r] of ways) wishes.set(r, lift);
    }
    return wishes;
  }

  // the points between which a car drives, with the metres that the road may climb there. a bridge over a valley has its own way
  // up and down beside that. the roads whose heights are known already have a list of their own.
  const bound = new Map();
  for (const [r, line] of lines.entries()) {
    const [, , layer, , , up] = roads[r], lift = straights.get(r);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1].n, line[i].n], [x, z] = places[a], [u, v] = places[b], length = Math.hypot(u - x, v - z);
      if (!length) continue;
      for (const n of [a, b]) ends[n].push([layer || up || owns(r) ? 1 : 0, (u - x) / length, (v - z) / length]);
      if (locked(r)) {
        for (const [from, to] of [[a, b], [b, a]]) (bound.get(from) ?? bound.set(from, []).get(from)).push(to, grade * length, 0);
        continue;
      }
      const more = lift ? lift.get(b)[0] - lift.get(a)[0] : 0;
      links[a].push(b, grade * length, more);
      links[b].push(a, grade * length, -more);
    }
  }
  places.forEach(([x, z], n) => {
    if (!fixed.has(n) && (gap(x, z) < 0 || ends[n].length < 2 || meet(ends[n]))) fixed.set(n, 0);
  });

  // two bridges on different levels that run along each other are two decks, and so are two tunnels. but where one of them joins
  // the other one, they are one surface: a car needs some way to get from deck to deck.
  for (const { places, deck } of decks) {
    const { over, under } = deck, [from, to] = [over, under].map(({ n }, i) => n ?? closest(places[i]));
    if ((deck.joined = joined(from, to))) pairs.push([over, under]);
    else crossings.push(Object.assign(deck, { stacked: true }));
  }
  function closest([r, k, t]) {
    const p = roads[r][4], m = t < 0.5 ? k : k + 2;
    return joint(p[m], p[m + 1]);
  }
  // does a short way lead from one point to another one? it is short if a road that climbs all along it gets twice the room that
  // a car needs.
  function joined(from, to) {
    const climbs = new Map([[from, 0]]), list = [from];
    for (const n of list)
      for (const ways of [links[n], bound.get(n) ?? []])
        for (let a = 0; a < ways.length; a += 3) {
          const next = ways[a], climb = climbs.get(n) + ways[a + 1];
          if (climb > 2 * enough || climb >= (climbs.get(next) ?? Infinity)) continue;
          climbs.set(next, climb);
          list.push(next);
        }
    return climbs.has(to);
  }

  // the two limits. what one point holds runs along the roads, over the grade, and over the ties from one road to another. caps are
  // heights than which a place may not be lower, and others than which it may not be higher.
  const low = new Float64Array(places.length), high = low.slice(), ties = places.map(() => []), caps = [new Map(), new Map()];
  // for each limit of a place, where it came from: the place before it on a road, or -2 less that place if it came over a tie.
  const causes = [new Int32Array(places.length), new Int32Array(places.length)];
  const height = (n) => Math.max(low[n], Math.min(high[n], 0));
  function run(limit, way, from, was, cause) {
    for (const n of from) {
      // a number that is not finite never settles: it would grow this list without end.
      if (from.length > 3e6) throw Error("the limits of " + places.length + " places never settle");
      for (const ways of [links[n], ties[n]])
        for (let a = 0; a < ways.length; a += 3) {
          const to = ways[a], value = limit[n] + way * ways[a + 1] + ways[a + 2];
          if (way * (limit[to] - value) < 1e-9 || fixed.has(to)) continue;
          was?.push([to, limit[to]]);
          limit[to] = value;
          if (cause) cause[to] = ways === links[n] ? n : -2 - n;
          from.push(to);
        }
    }
  }
  function limits() {
    held.clear();
    for (const [side, limit] of [low, high].entries()) {
      limit.fill(side ? Infinity : -Infinity);
      causes[side].fill(-1);
      for (const [n, value] of caps[side]) limit[n] = value;
      for (const [n, value] of fixed) limit[n] = value;
      run(limit, side ? 1 : -1, [...fixed.keys(), ...caps[side].keys()], null, causes[side]);
    }
    // two famous bridges may lie so near to each other that the road between them has to be steeper.
    low.forEach((value, n) => {
      if (value > high[n]) low[n] = high[n] = (value + high[n]) / 2;
    });
  }
  // these points want to be at least so high, or with -1 at most. each goes as far as its other limit lets it. it gives back
  // what the limits were before.
  function ask(way, wishes) {
    const [mine, other] = way > 0 ? [low, high] : [high, low], from = [], was = [];
    for (const [n, wish] of wishes) {
      const value = way * Math.min(way * wish, way * other[n]);
      if (fixed.has(n) || way * (value - mine[n]) < 0.01) continue;
      was.push([n, mine[n]]);
      mine[n] = value;
      held.add(n);
      from.push(n);
    }
    run(mine, -way, from, was);
    return was;
  }

  const at = ({ n, place }) => {
    if (n != null) return height(n);
    const [r, k, t] = place, p = roads[r][4];
    if (owns(r)) return rise(r, k, t);
    const [a, b] = [k, k + 2].map((k) => fixed.get(joint(p[k], p[k + 1])));
    return a + t * (b - a);
  };
  // where a place is on the map, also one on a locked road, and how high its road lies above the ground a little beside it. a street
  // leans with the hillside, but a road far above it or below it is level from one side to the other, see world/roads.js.
  function spotOf({ n, place }) {
    if (n != null) return places[n];
    const [r, k, t] = place, p = roads[r][4];
    return [p[k] + t * (p[k + 2] - p[k]), p[k + 1] + t * (p[k + 3] - p[k + 1])];
  }
  function aside(one, high, [x, z]) {
    const share = ground ? levelAt(high) : 0;
    return share ? high + share * (ground.height(...spotOf(one)) - ground.height(x, z)) : high;
  }
  // two roads side by side are one surface if they are equally high at the place between them. so far the first one lies above the
  // second one there.
  const middle = (a, b) => ((p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])(spotOf(a), spotOf(b));
  const above = (a, b, m = middle(a, b)) => aside(a, at(a), m) - aside(b, at(b), m);
  // what is missing at each crossing. a change stays only if it brings the crossings around it so much more room than it takes.
  // so nothing climbs without end where a ramp goes below its own bridge.
  const missing = ({ over, under, enough }) => Math.max(0, enough - at(over) + at(under)), touch = new Map();
  let lacks;
  function attempt(way, n, value, gain) {
    const was = ask(way, [[n, value]]), around = [...new Set(was.flatMap(([n]) => touch.get(n) ?? []))], now = around.map((c) => missing(crossings[c]));
    const won = around.reduce((sum, c, i) => sum + lacks[c] - now[i], 0);
    if (was.length && won >= gain) return around.forEach((c, i) => (lacks[c] = now[i])) ?? true;
    for (const [n, value] of was.reverse()) (way > 0 ? low : high)[n] = value;
    return false;
  }
  function repeat(round) {
    for (let n = 0; n < 9 && round(); n++);
  }
  // if there is not enough room, the upper road goes higher, or with -1 the lower one goes down.
  const settle = (way) =>
    repeat(() => {
      let more = false;
      crossings.forEach(({ over, under, half, need }, c) => {
        if (!lacks[c] || (way > 0 ? over : under).n == null) return;
        if (way > 0 ? attempt(1, over.n, at(under) + need, 0.3) : attempt(-1, under.n, at(over) - need - grade * half, 0.3)) more = true;
      });
      return more;
    });
  // the bridges come first, then the tunnels. off are the points that are not on the ground after that: no other road leaves it later.
  let off;
  function solve() {
    for (const way of [1, -1])
      ask(way, lines.flatMap((line, r) => (roads[r][2] * way > 0 && !locked(r) ? line.map(({ n }) => [n, straights.get(r)?.get(n)?.[1] ?? way * level]) : [])));
    lacks = crossings.map(missing);
    touch.clear();
    crossings.forEach(({ over, under }, c) => {
      for (const { n } of [over, under]) if (n != null) (touch.get(n) ?? touch.set(n, []).get(n)).push(c);
    });
    for (const way of [1, -1]) {
      stack(way);
      settle(way);
      for (const [n, value] of stays(way)) attempt(way, n, value, 0);
      settle(way);
    }
    off = new Set(places.keys().filter((n) => Math.abs(height(n)) > 0.02));
    repeat(() => [match(), brace(1), brace(-1)].some(Boolean) && (settle(1), settle(-1), true));
  }

  // two carriageways side by side, or a ramp beside the road that it leaves, are one surface. so the lower one comes up to the
  // other one, or below the ground the upper one goes down to it. if there is room for a car between them, they are stacked.
  function match() {
    let more = false;
    for (const [a, b] of pairs) {
      const far = above(a, b), [over, under] = far > 0 ? [a, b] : [b, a], up = Math.abs(far);
      if (up < 2 * step || up > enough) continue;
      if (at(over) > 0 ? under.n != null && attempt(1, under.n, at(under) + up - step, 0) : over.n != null && attempt(-1, over.n, at(over) - up + step, 0)) more = true;
    }
    return more;
  }
  // a deck goes straight on between two of its places that are close to each other, wherever it would be lower than that, and with
  // -1 a tunnel does so wherever it would be higher.
  function brace(way) {
    let more = false;
    for (const { ways } of chains(roads, (r) => (!locked(r) && lines[r].some(({ n }) => way * height(n) > 0.02) ? 1 : 0))) {
      const { points, far } = trace(ways), land = points.map((n) => ground?.height(...places[n]) ?? 0), now = points.map((n, i) => way * (land[i] + height(n))), wish = [...now];
      for (let i = 0; i < points.length; i++) {
        let last = i, steep = -Infinity;
        while (far[last + 1] - far[i] <= even) last++;
        for (let j = last; j > i; j--) {
          wish[j] = Math.max(wish[j], now[i] + steep * (far[j] - far[i]));
          steep = Math.max(steep, (now[j] - now[i]) / (far[j] - far[i] || 1));
        }
      }
      points.forEach((n, i) => {
        if (off.has(n) && wish[i] - now[i] > step / 2 && attempt(way, n, way * wish[i] - land[i], 0)) more = true;
      });
    }
    return more;
  }

  // a deck above another one goes up as a whole, so that it stays as even as before, and with -1 the lower one of two tunnels goes
  // down. the lowest bridges come first.
  function stack(way) {
    const rooms = new Map(), floorOf = ({ ways }) => Math.max(...ways.map(([r]) => Math.abs(roads[r][2])));
    for (const { deck } of decks) {
      const { n } = way > 0 ? deck.over : deck.under;
      if (n != null && !deck.joined) rooms.set(n, [...(rooms.get(n) ?? []), deck]);
    }
    for (const chain of whole.filter((chain) => chain.way === way).sort((a, b) => floorOf(a) - floorOf(b))) {
      const { points, far } = trace(chain.ways), stretches = [];
      points.forEach((n, i) => {
        if (!rooms.has(n)) return;
        const last = stretches.at(-1);
        if (last && far[i] - far[last.to] < bay) last.to = i;
        else stretches.push({ from: i, to: i });
      });
      for (const { from, to } of stretches) {
        const own = points.slice(from, to + 1), lack = Math.max(...own.flatMap((n) => (rooms.get(n) ?? []).map(({ over, under, need }) => need - at(over) + at(under))));
        if (lack > 0) ask(way, own.map((n) => [n, height(n) + way * lack]));
      }
    }
    crossings.forEach((one, c) => (lacks[c] = missing(one)));
  }

  // the points between two bridges at which a road has no room to come down, and how high it stays there. each link between two
  // points brings the best of what comes over it. with -1 it is the same for two tunnels.
  function stays(way) {
    const up = (n) => way * height(n), comes = new Map(), wishes = [];
    const list = [...held].filter((n) => up(n) > 0).map((n) => ({ n, value: up(n), from: n }));
    for (const { n, before, value, from } of list)
      for (let a = 0; a < links[n].length; a += 3) {
        const to = links[n][a], next = value - links[n][a + 1] + way * links[n][a + 2];
        if (to === before || fixed.has(to) || (held.has(to) && up(to) > 0) || next < -spare - level) continue;
        const here = comes.get(to) ?? comes.set(to, new Map()).get(to);
        if (here.get(n)?.value >= next - 1e-6) continue;
        here.set(n, { value: next, from });
        list.push({ n: to, before: n, value: next, from });
      }
    for (const [n, here] of comes) {
      const [one, other] = [...here.values()].sort((a, b) => b.value - a.value);
      if (!other || one.value + other.value < -2 * spare) continue;
      const [p, q] = [up(one.from), up(other.from)], [a, b] = [p - one.value, q - other.value];
      wishes.push([n, way * (p + ((q - p) * a) / (a + b))]);
    }
    return wishes;
  }

  // the pairs of places at which two roads should be one surface, and those that gave way.
  const sides = [...pairs, ...forks.flat()], gone = new Set(), keyOf = (pair) => pair.map(({ n, place }) => n ?? place.join(":")).sort().join(" ");
  const wall = ([a, b]) => ((far) => far > seen && far < clear)(Math.abs(above(a, b)));
  // a bridge over a valley has its own way up and down beside that of the ground, so it is not tied to a street.
  const free = ({ r, n }) => n != null && !straights.has(r), tiedTo = (a, b) => ties[a].findIndex((to, i) => i % 3 === 0 && to === b);
  function tie([{ n: a }, { n: b }]) {
    if (a === b || tiedTo(a, b) >= 0) return false;
    ties[a].push(b, together, 0);
    ties[b].push(a, together, 0);
    return true;
  }
  // brings two places to one surface, and says whether that changes anything. mates are the pairs to which the caps belong.
  const mates = new Map();
  function join(pair) {
    const [a, b] = pair, m = middle(a, b), [h, g] = pair.map(at), [p, q] = [aside(a, h, m), aside(b, g, m)];
    if (a.n === b.n) return false;
    // near the ground both lean with the same land, so a tie is enough.
    if (free(a) && free(b) && p === h && q === g && tie(pair)) return true;
    // the place that is nearer to the ground keeps its height, and the other one comes to it.
    const [still, other] = pair.map(({ n }) => n == null || fixed.has(n));
    if (still && other) return false;
    const [keeps, comes] = still || (!other && Math.abs(p) < Math.abs(q)) ? [a, b] : [b, a], goal = p * q > 0 ? (keeps === a ? p : q) : 0;
    let value = goal, news = false;
    for (let i = 0; i < 9 && goal; i++) value += goal - aside(comes, value, m);
    if (Math.abs(value) > Math.abs(at(comes)) + step) return false;
    for (const [{ n }, h] of [[keeps, goal && at(keeps)], [comes, value]]) {
      if (n == null || fixed.has(n)) continue;
      for (const [side, way] of [[0, -1], [1, 1]]) {
        if (way * h < 0 || way * (caps[side].get(n) ?? way * Infinity) <= way * h + 0.01) continue;
        caps[side].set(n, h);
        mates.set(n, pair);
        news = true;
      }
    }
    return news;
  }
  // the last pair on the way to a limit of a place, if one is there.
  function pullOf(n, side) {
    for (let from = causes[side][n]; n != null; n = from, from = causes[side][n]) {
      if (from < -1) return [{ n }, { n: -2 - from }];
      if (from === -1) return caps[side].has(n) ? mates.get(n) : null;
    }
    return null;
  }
  function giveWay(pair) {
    const [a, b] = pair.map(({ n }) => n);
    gone.add(keyOf(pair));
    for (const [one, other] of [[a, b], [b, a]]) {
      if (one == null) continue;
      if (mates.get(one) === pair) for (const cap of caps) cap.delete(one);
      if (other != null && tiedTo(one, other) >= 0) ties[one].splice(tiedTo(one, other), 3);
    }
  }
  // a bridge without room comes down.
  function comeDown(one) {
    crossings.splice(crossings.indexOf(one), 1);
    one.joined = true;
    for (const pair of [[one.over, one.under], ...one.around]) {
      sides.push(pair);
      if (pair.every(free) && !gone.has(keyOf(pair))) tie(pair);
    }
  }

  // a long bridge stays off the ground wherever it could be so high without its neighbours, and a long tunnel stays below it.
  limits();
  const far = ({ n, way }) => way * (way > 0 ? high : low)[n], long = whole.filter(({ long }) => long > lasting), lasts = new Set(long.flatMap(({ ways }) => ways.map(([r]) => r)));
  const kept = long
    .flatMap(({ ways, way }) => [...new Set(ways.flatMap(([r]) => lines[r].map(({ n }) => n)))].map((n) => ({ n, way, most: least })))
    .filter((one) => far(one) > least + 1);
  for (const list of forks) {
    // here the tie holds as long as the ways of two such bridges beside the ground are the same.
    const lift = ({ r, n }) => straights.get(r)?.get(n)?.[0] ?? 0;
    let more = 0, was;
    for (const pair of list) {
      const [a, b] = pair;
      if (was) more += (was[0].r === a.r ? lift(a) - lift(was[0]) : 0) - (was[1].r === b.r ? lift(b) - lift(was[1]) : 0);
      was = pair;
      if (a.n == null || b.n == null || a.n === b.n) continue;
      if (Math.abs(more) > together) break;
      tie(pair);
    }
  }
  // the limits, after everything has given way that takes the room of a long bridge. another one without room comes down.
  function open() {
    for (let more = true; more; ) {
      limits();
      const pulls = [], none = [];
      for (const one of crossings) {
        const { over, under } = one;
        if ((over.n == null ? at(over) : high[over.n]) - (under.n == null ? at(under) : low[under.n]) >= least) continue;
        const pull = lasts.has(over.r) || lasts.has(under.r) ? [pullOf(over.n, 1), pullOf(under.n, 0)].filter(Boolean) : [];
        if (pull.length) pulls.push(...pull);
        else none.push(one);
      }
      for (const one of kept) {
        if (far(one) >= one.most) continue;
        const pull = pullOf(one.n, one.way > 0 ? 1 : 0);
        if (pull) pulls.push(pull);
        else one.most = far(one);
      }
      pulls.forEach(giveWay);
      if (!pulls.length) none.forEach(comeDown);
      more = pulls.length + none.length > 0;
    }
  }
  for (let round = 0, more = true; more && round < rounds; round++) {
    open();
    solve();
    // the decks of one bridge stay above each other, even where they have too little room.
    const none = crossings.filter((one) => !one.stacked && at(one.over) - at(one.under) < least);
    none.forEach(comeDown);
    more = none.length > 0;
    for (const pair of sides) if (wall(pair) && !gone.has(keyOf(pair)) && join(pair)) more = true;
  }

  return roads.map((road, r) => {
    const [name, width, layer, one, p, up] = road, line = lines[r];
    // the map brings the heights of some roads in the country, on banks of earth.
    if (up) return [...road, true];
    if (locked(r) || !line.some(({ n }) => Math.abs(height(n)) > 0.02)) return road;
    // the points of the map stay, and between them one stands wherever the slope changes.
    const now = [], bends = straights.has(r) ? () => [] : humps;
    line.forEach(({ k, n }, i) => {
      const [x, z] = places[n], here = [x, z, height(n), line[i - 1]?.k !== k];
      if (i) now.push(...bends(now.at(-1), here, layer));
      now.push(here);
    });
    const kept = needed(now);
    return [name, width, layer, one, kept.flatMap(alone), kept.map(([, , h]) => Math.round(100 * h))];
  });

  // two roads meet where they share a point. so a new point moves on a little if there is one already.
  function alone([x, z, , own], i, line) {
    if (own) return [x, z];
    const [u, v] = line[i + 1], long = Math.hypot(u - x, v - z);
    let [a, b] = [x, z];
    for (let on = 0.2; known.has(spot(a, b)) && on < long; on += 0.2) [a, b] = [tenth(x + (on / long) * (u - x)), tenth(z + (on / long) * (v - z))];
    known.set(spot(a, b));
    return [a, b];
  }
}

// the places between two points of a road where its slope changes. a bridge leaves the ground as soon as it can and comes down
// as late as it can. a road on the ground does the opposite.
function humps([x, z, a], [u, v, b], layer) {
  const long = Math.hypot(u - x, v - z), climb = grade * long, side = Math.sign(layer || a + b), [from, to] = [side * a, side * b], found = [];
  const put = (t, h) => t * long > 1 && (1 - t) * long > 1 && found.push([tenth(x + t * (u - x)), tenth(z + t * (v - z)), side * h]);
  // a short piece stays straight, or the ends of two roads side by side would differ.
  if (long < 16 || Math.abs(a - b) > climb - 0.02 || (!a && !b && !layer)) return found;
  if (layer) {
    const most = Math.min(Math.max(level, from, to), (from + to + climb) / 2);
    if (most - from > 0.02) put((most - from) / climb, most);
    if (most - to > 0.02 && most < (from + to + climb) / 2 - 0.02) put(1 - (most - to) / climb, most);
  } else if (from >= 0 && to >= 0 && from + to + 2 * spare < climb) {
    if (from) put(from / climb, 0);
    if (to) put(1 - to / climb, 0);
  }
  return found;
}

// a new point is only good for something if the road is not straight there, in its height. the points of the map stay.
function needed(line) {
  const kept = [line[0]];
  let left = [];
  for (let i = 1; i < line.length; i++) {
    const here = line[i], [x, z, a] = kept.at(-1), long = Math.hypot(here[0] - x, here[1] - z);
    // the last one that was left out comes back if the way to here would miss one of them.
    if (left.some(([u, v, h]) => Math.abs(a + ((here[2] - a) * Math.hypot(u - x, v - z)) / long - h) > 0.02)) {
      kept.push(left.at(-1));
      left = [];
    }
    if (here[3] || i === line.length - 1) {
      kept.push(here);
      left = [];
    } else left.push(here);
  }
  return kept;
}
