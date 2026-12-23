// what the people of a street are up to: along the pavement and back, over the street with the
// light, or together at one place, talking.
//
// everybody has a timetable: moments and places on their way, which start again after the last
// one. so the clock alone says where somebody is, also on a street that has just come into
// sight. foot-traffic.js walks them, and lets them react to what is around them.
import { line } from "./life-file.js";
import { held, turn } from "./traffic-flow.js";

export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const ramp = (x) => clamp(x, 0, 1);
export const mix = (a, b, t) => a + (b - a) * t;
export const after = (n, period) => ((n % period) + period) % period;
function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

function route(points, crossing) {
  const spans = [0];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i],
      [a, b] = points[i - 1];
    length += Math.hypot(x - a, z - b);
    spans.push(length);
  }
  return { points, spans, length, crossing };
}

function point(path, s) {
  let left = 0,
    right = path.spans.length - 1;
  while (right - left > 1) {
    const m = (left + right) >> 1;
    if (path.spans[m] < s) left = m;
    else right = m;
  }
  const t = ramp((s - path.spans[left]) / Math.max(0.001, path.spans[right] - path.spans[left]));
  const [x, z] = path.points[left],
    [a, b] = path.points[right];
  return [mix(x, a, t), mix(z, b, t)];
}

// stops are pairs of a moment and a place. between two of them somebody walks one way, or
// stands. before and next are the ways that they came and will go, and street says that this
// leads them over a crossing.
function timetable(stops, [a, b] = []) {
  const legs = stops.slice(1).map(([until, to], i) => {
    const [since, from] = stops[i];
    return { since, until, from, to, way: Math.sign(to - from), street: (from - a) * (to - b) < 0 };
  });
  const walk = (i, step) => legs.map((_, k) => legs[after(i + step * k, legs.length)]).find((leg) => leg.way);
  return legs.map((leg, i) => ({ ...leg, before: walk(i, -1).way, next: walk(i, 1).way, street: walk(i, 1).street }));
}

// where somebody is now. they keep a lane, spread out on a crossing, and turn around as soon as
// they stand at the end of their way.
export function sample(p) {
  const { path, legs, phase } = p;
  if (phase < legs[p.leg].since) p.leg = 0;
  while (p.leg < legs.length - 1 && phase >= legs[p.leg].until) p.leg++;
  const { since, until, from, to, way, before, next } = legs[p.leg];
  const s = mix(from, to, ramp((phase - since) / (until - since)));
  const [x, z] = point(path, s),
    [x0, z0] = point(path, s - 0.55),
    [x1, z1] = point(path, s + 0.55);
  const bearing = Math.atan2(x1 - x0, z1 - z0);
  const pivot = before === next ? 0 : ramp((phase - since - 0.12) / 0.62);
  let lane = p.lane;
  p.y = 0.147;
  if (path.crossing) {
    const [a, b] = path.crossing, off = Math.max(a - s, s - b);
    p.y = 0.022 + 0.125 * ramp((off + 0.09) / 0.18);
    lane = mix(p.abreast, lane, ramp((off - 1) / 1.6));
  }
  p.aside = before * lane * Math.cos(pivot * Math.PI);
  const offset = p.aside + p.dodge;
  p.x = x + Math.cos(bearing) * offset;
  p.z = z - Math.sin(bearing) * offset;
  p.yaw = bearing + (before > 0 ? 0 : Math.PI) + Math.PI * pivot;
  p.moving = way !== 0;
  p.s = s;
}

function person(r, trip) {
  const p = {
    leg: 0,
    abreast: 0,
    dodge: 0,
    walking: 1,
    pace: 1,
    style: Math.floor(r() * 0xffffffff),
    gait: r() * 2 * Math.PI,
    scale: 0.925 + r() * 0.14,
    ...trip,
  };
  sample(p);
  return p;
}

// along the pavement and back, alone or in pairs.
function strollers({ path, density, seed }, clock) {
  const { length } = path, r = random(seed);
  const n = Math.max(1, Math.round((length * density) / 14));
  const speed = 1.15 + r() * 0.45,
    duration = length / speed;
  const wait = 1.5 + 3 * r();
  const cycle = 2 * (duration + wait);
  const phase0 = clock + r() * cycle;
  const legs = timetable([[0, 0], [duration, length], [duration + wait, length], [2 * duration + wait, 0], [cycle, 0]]);
  const people = [];
  for (let i = 0; i < n; i++) {
    const phase = (phase0 + (cycle * (i + 0.22 * r())) / n) % cycle;
    const pair = r() < 0.22;
    const threshold = r();
    for (let j = 0; j <= (pair ? 1 : 0); j++) {
      const lane = pair ? (j === 0 ? 0.49 : -0.21) : 0.32 + 0.16 * r();
      people.push(person(r, { path, legs, cycle, phase, threshold, lane, speed }));
    }
  }
  return people;
}

// both ways along the pavement on which a crossing ends, from there.
function arms(paths, [x, z]) {
  let best = 2.5 ** 2, found = [[]];
  for (let i = 0; i < paths.count; i++) {
    const [x0, z0, x1, z1] = paths.box.subarray(4 * i, 4 * i + 4);
    if (paths.to[i] || Math.max(x0 - x, x - x1, z0 - z, z - z1) > 2.5) continue;
    const points = line(paths, i);
    for (let k = 1; k < points.length; k++) {
      const [a, b] = points[k - 1], dx = points[k][0] - a, dz = points[k][1] - b;
      const t = ramp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)), at = [a + t * dx, b + t * dz];
      const gap = (at[0] - x) ** 2 + (at[1] - z) ** 2;
      if (gap >= best) continue;
      best = gap;
      found = [[at, ...points.slice(k)], [at, ...points.slice(0, k).reverse()]];
    }
  }
  return found;
}

// the light that stops the cars on the street that a crossing leads over.
function lightAt(signals, x, z, [[x0, z0], [x1, z1]]) {
  const length = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / length, dz = (z1 - z0) / length;
  let best = 32 ** 2, light = null;
  for (let i = 0; i < (signals?.count ?? 0); i++) {
    const gap = (signals.x[i] - x) ** 2 + (signals.z[i] - z) ** 2;
    if (gap >= best || Math.abs(signals.dx[i] * dx + signals.dz[i] * dz) > 0.35) continue;
    best = gap;
    light = signals.delay[i];
  }
  return light;
}

// the clock that somebody lives by. it says zero when the light stops the cars for them.
export const clockOf = ({ light, due }, { clock, seconds }) => (light === null ? clock : seconds + light - held) - due;

// over the street, along the pavement, and back for the next light but one. so one group leaves
// each kerb with every light, while another one is on its way there.
const abreast = [0.1, 0.85, -0.6, 1.55, -1.25];
function crossers({ path: street, x, z, density, seed, cell: { paths, signals } }, times) {
  const { points, crossing: [from, to] } = street, r = random(seed), half = 2 * turn, people = [];
  const light = lightAt(signals, x, z, points), near = arms(paths, points[0]), far = arms(paths, points.at(-1));
  const ways = near.flatMap((a) => far.map((b) => {
    const { length } = route([...a, points[0]]);
    return route([...a.toReversed(), ...points, ...b], [length + from, length + to]);
  }));
  const n = Math.max(1, Math.round((light === null ? 1.2 : 8) * density));
  for (let i = 0; i < n; i++) {
    const path = ways[Math.floor(r() * ways.length)], [a, b] = path.crossing;
    const place = i >> 2, row = Math.floor(place / abreast.length), speed = 1.15 + 0.4 * r();
    const back = 0.35 + 0.75 * row + 0.2 * r(), over = (b - a + 2 * back) / speed;
    // one in four comes while the others go, and does not have to stop.
    const late = light !== null && r() < 0.25, wait = late ? 0 : 5 + 17 * r();
    const start = late ? 2 + r() * Math.max(0, turn - held - over - 4) : 0.3 + 0.8 * row + 1.3 * r();
    // out along the pavement, a rest there, and back to the kerb in time.
    const trip = (since, kerb, end) => {
      const away = Math.min(Math.abs(end - kerb), speed * (0.4 + 0.6 * r()) * (half - over - wait - 3) / 2);
      const place = kerb + Math.sign(end - kerb) * away, walk = away / speed;
      return [[since + over, kerb], [since + over + walk, place], [since + half - wait - walk, place], [since + half - wait, kerb], [since + half, kerb]];
    };
    const legs = timetable([[0, a - back], ...trip(0, b + back, path.length), ...trip(half, a - back, 0)], [a, b]);
    const p = { path, legs, light, due: start + turn * (i % 4) + (light === null ? r() * half : 0), cycle: 2 * half,
      threshold: (i + r()) / n, lane: 0.32 + 0.16 * r(), abreast: abreast[place % abreast.length] + 0.3 * (r() - 0.5), speed };
    people.push(person(r, { ...p, phase: after(clockOf(p, times), p.cycle) }));
  }
  return people;
}

// who is on a section of a pavement or on a crossing.
export const crowd = (section, times) =>
  section.path.crossing ? crossers(section, times) : strollers(section, times.clock);

// a section of a pavement or a crossing. its place says who walks there, so the same people
// are back when its street is.
export function section(cell, i) {
  const { paths } = cell, points = line(paths, i);
  const path = route(points, paths.to[i] ? [paths.from[i], paths.to[i]] : null);
  const [x, z] = point(path, path.length / 2);
  const seed = [points[0], points.at(-1)].flat()
    .reduce((sum, metres, k) => sum ^ Math.imul(Math.round(metres * 100), [73856093, 19349663, 83492791, 50331653][k]), 7);
  return { path, x, z, seed, density: paths.density[i], cell };
}
