// the way along the streets from one place to another.
//
// all distances are metres. local x points south, and local z points west. nothing here knows
// the city: deck/directions-worker.js and scene/pack/courses.mjs give it the streets.
import { spatialGrid } from "./spatial.js";

export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const shortName = (name) =>
  name
    .replace("Boulevard", "Blvd")
    .replace("Street", "St")
    .replace("Avenue", "Ave")
    .replace("Crescent", "Cres")
    .replace("Court", "Ct")
    .replace(" West", " W")
    .replace(" East", " E");
export const metres = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + " km" : Math.round(n) + " m");
const angle = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]);
const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function projection(a, b, point) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz)));
  return { t, d: Math.hypot(a[0] + dx * t - point[0], a[1] + dz * t - point[1]) };
}

// the next stop to look at. of two equally good ones the older goes first.
function queue() {
  const heap = [];
  let turn = 0;
  const before = (a, b) => a.guess < b.guess || (a.guess === b.guess && a.turn < b.turn);
  return {
    push(stop, score, guess) {
      const item = { stop, score, guess, turn: turn++ };
      let i = heap.length;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (!before(item, heap[up])) break;
        heap[i] = heap[up];
        i = up;
      }
      heap[i] = item;
    },
    pop() {
      const first = heap[0], item = heap.pop();
      if (!heap.length) return first;
      for (let i = 0; ; ) {
        let next = 2 * i + 1;
        if (next + 1 < heap.length && before(heap[next + 1], heap[next])) next++;
        if (next >= heap.length || !before(heap[next], item)) {
          heap[i] = item;
          return first;
        }
        heap[i] = heap[next];
        i = next;
      }
    },
    get length() { return heap.length; },
  };
}

// the streets as stops and the steps between them, a stop every sixteen metres at least. the
// answer is a line of { point, name }, with the street that leads to each point.
export function streetSearch(roads) {
  const xs = [], zs = [], grid = spatialGrid(64), names = [], known = new Map();
  // streets connect where they share a point. two points that lie close stay apart.
  function stop([x, z]) {
    for (const n of grid.at(x, z)) if (xs[n] === x && zs[n] === z) return n;
    const n = xs.push(x) - 1;
    zs.push(z);
    grid.add(x, z, x, z, n);
    return n;
  }
  const steps = [];
  for (const { points, name, one } of roads) {
    if (!known.has(name)) known.set(name, names.push(name) - 1);
    const street = known.get(name);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      let from = stop(a);
      const count = Math.ceil(distance(a, b) / 16);
      for (let j = 1; j <= count; j++) {
        const to = stop(j === count ? b : between(a, b, j / count));
        const length = Math.hypot(xs[to] - xs[from], zs[to] - zs[from]);
        if (length > 0.01) {
          steps.push(from, to, street, length);
          if (!one) steps.push(to, from, street, length);
        }
        from = to;
      }
    }
  }
  // sort the steps by the stop that they leave, in the order of the streets.
  const total = xs.length, first = new Uint32Array(total + 1), size = steps.length / 4;
  for (let i = 0; i < steps.length; i += 4) first[steps[i] + 1]++;
  for (let n = 0; n < total; n++) first[n + 1] += first[n];
  const place = first.slice(), leaves = new Uint32Array(size), reaches = new Uint32Array(size);
  const along = new Uint32Array(size), lengths = new Float64Array(size);
  for (let i = 0; i < steps.length; i += 4) {
    const at = place[steps[i]]++;
    leaves[at] = steps[i];
    reaches[at] = steps[i + 1];
    along[at] = steps[i + 2];
    lengths[at] = steps[i + 3];
  }

  function nearest([x, z]) {
    let best = -1, limit = Infinity;
    const check = (n) => {
      const d = Math.hypot(xs[n] - x, zs[n] - z);
      if (d < limit || (d === limit && n < best)) {
        best = n;
        limit = d;
      }
    };
    for (const n of grid.overlap(x - 64, z - 64, x + 64, z + 64)) check(n);
    // beyond this radius a tile that was not visited could have a closer stop.
    if (limit > 64) for (let n = 0; n < total; n++) check(n);
    return best;
  }

  function leg(a, b) {
    const source = nearest(a), end = nearest(b);
    if (source < 0 || end < 0) return null;
    const cost = new Float64Array(total).fill(Infinity), previous = new Int32Array(total).fill(-1), open = queue();
    cost[source] = 0;
    open.push(source, 0, 0);
    // a* with the straight line to the end, which no way along the streets can beat.
    while (open.length) {
      const { stop, score } = open.pop();
      if (stop === end) break;
      if (cost[stop] !== score) continue;
      for (let i = first[stop]; i < first[stop + 1]; i++) {
        const next = reaches[i], candidate = score + lengths[i];
        if (candidate >= cost[next]) continue;
        cost[next] = candidate;
        previous[next] = i;
        open.push(next, candidate, candidate + Math.hypot(xs[next] - xs[end], zs[next] - zs[end]));
      }
    }
    if (cost[end] === Infinity) return null;
    const line = [], point = (n) => [xs[n], zs[n]];
    for (let stop = end; stop !== source; stop = leaves[previous[stop]])
      line.push({ point: point(stop), name: names[along[previous[stop]]] });
    const start = first[source] < first[source + 1] ? names[along[first[source]]] : "";
    line.push({ point: point(source), name: line.at(-1)?.name || start || "Destination" });
    return line.reverse();
  }

  return (...stops) => {
    const line = [];
    for (let i = 1; i < stops.length; i++) {
      const section = leg(stops[i - 1], stops[i]);
      if (!section) return null;
      line.push(...section.slice(i === 1 ? 0 : 1));
    }
    return line;
  };
}

// the same with everything that a driver wants to know about the way.
export function streetGraph(roads) {
  const search = streetSearch(roads);
  return (...stops) => {
    const line = search(...stops);
    return line && route(line);
  };
}

export function route(line) {
  if (line.length < 2) return null;
  const points = line.map((p) => p.point);
  const lengths = [0];
  for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]));
  const length = lengths.at(-1);
  function at(m) {
    if (m <= 0) return points[0];
    if (m >= length) return points.at(-1);
    let lo = 0,
      hi = points.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (lengths[mid] < m) lo = mid;
      else hi = mid;
    }
    return between(points[lo], points[hi], (m - lengths[lo]) / (lengths[hi] - lengths[lo]));
  }
  function closest(position, from = 0, to = length) {
    let d = Infinity,
      along = 0;
    for (let i = 1; i < points.length; i++) {
      if (lengths[i] < from || lengths[i - 1] > to) continue;
      const p = projection(points[i - 1], points[i], position);
      if (p.d < d) {
        d = p.d;
        along = lengths[i - 1] + p.t * (lengths[i] - lengths[i - 1]);
      }
    }
    return { along, d };
  }
  const turns = [];
  for (let i = 1; i < line.length - 1; i++) {
    const m = lengths[i];
    if (m < 8 || length - m < 10) continue;
    // a wider sample catches the sweeping turn on blue jays way before navy wharf.
    const before = angle(at(m - 26), at(m)),
      after = angle(at(m), at(m + 26));
    const bend = Math.atan2(Math.sin(after - before), Math.cos(after - before));
    if (Math.abs(bend) < 0.65) continue;
    const prev = turns.at(-1);
    if (prev && m - prev.m < 26) {
      if (Math.abs(prev.bend) > Math.abs(bend)) continue;
      turns.pop();
    }
    const next = line.findIndex((_, j) => j > i && lengths[j] > m + 12);
    turns.push({ m, bend, name: shortName(line[next < 0 ? i + 1 : next].name) });
  }
  const gates = [];
  for (let m = 95; m < length - 48; m += 95) gates.push(m);
  gates.push(length);
  return { points, lengths, turns, gates, length, at, closest, heading: (m) => angle(at(m - 4), at(m + 4)) };
}
