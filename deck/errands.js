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
  p.x = x + Math.cos(bearing) * offset + p.offX;
  p.z = z - Math.sin(bearing) * offset + p.offZ;
  p.yaw = bearing + (before > 0 ? 0 : Math.PI) + Math.PI * pivot;
  p.moving = way !== 0;
  p.s = s;
}

function person(r, trip) {
  const p = {
    leg: 0,
    abreast: 0,
    dodge: 0,
    offX: 0,
    offZ: 0,
    alarm: 0,
    turned: 0,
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

// someone who stays at one place and looks along a direction.
const stay = [{ since: 0, until: Infinity, from: 0, to: 0, way: 0, before: 1, next: 1 }];
export function bystander(x, z, dx, dz, style, r = random(style)) {
  const path = route([[x, z], [x + 0.01 * dx, z + 0.01 * dz]]);
  return person(r, { path, legs: stay, cycle: Infinity, phase: 0, threshold: 0, lane: 0, speed: 1.3, style });
}

// people who have met and talk, beside the way of the others where the pavement has room.
export function meetings({ path, density, seed }, room) {
  const r = random(~seed), n = Math.floor((path.length * density) / 60 + r()), people = [];
  for (let i = 0; i < n; i++) {
    const s = (path.length * (i + 0.2 + 0.6 * r())) / n, away = 1.35 + 0.5 * r(), size = 2 + Math.floor(3 * r() * r());
    const [x, z] = point(path, s), [x1, z1] = point(path, s + 0.5), [x0, z0] = point(path, s - 0.5);
    const long = Math.hypot(x1 - x0, z1 - z0) || 1, dx = (x1 - x0) / long, dz = (z1 - z0) / long, first = r() < 0.5 ? 1 : -1;
    const side = [first, -first].find((side) => {
      const u = -side * dz, v = side * dx, at = [x + away * u, z + away * v];
      return room(x, z, u, v, away + 0.7) && room(...at, dx, dz, 0.8) && room(...at, -dx, -dz, 0.8);
    });
    const talk = { size, seed: Math.floor(99 * r()) }, start = 2 * Math.PI * r(), threshold = r();
    for (let k = 0; side && k < size; k++) {
      const a = start + (2 * Math.PI * k) / size + 0.4 * (r() - 0.5), far = 0.3 + 0.09 * size, face = a + 0.5 * (r() - 0.5);
      const p = bystander(x - away * side * dz + far * Math.sin(a), z + away * side * dx + far * Math.cos(a),
        -Math.sin(face), -Math.cos(face), Math.floor(r() * 0xffffffff), r);
      people.push(Object.assign(p, { threshold, talk, place: k }));
    }
  }
  return people;
}

// along the pavement and back, alone or in pairs, everybody at a speed of their own.
function strollers({ path, density, seed }, clock) {
  const { length } = path, r = random(seed);
  const n = Math.max(1, Math.round((length * density) / 18));
  const people = [];
  for (let i = 0; i < n; i++) {
    const speed = 1.15 + r() * 0.45, walk = length / speed, wait = 1.5 + 3 * r();
    const cycle = 2 * (walk + wait), phase = (clock + (cycle * (i + r())) / n) % cycle;
    const legs = timetable([[0, 0], [walk, length], [walk + wait, length], [2 * walk + wait, 0], [cycle, 0]]);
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
function arms(life, [x, z]) {
  let best = 2.5 ** 2, found = [[]];
  for (const { paths } of life.over(x - 90, z - 90, x + 90, z + 90))
    for (let i = 0; i < (paths?.count ?? 0); i++) {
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
function lightAt(life, x, z, [[x0, z0], [x1, z1]]) {
  const length = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / length, dz = (z1 - z0) / length;
  let best = 32 ** 2, light = null;
  life.near("signals", x, z, x, z, (heads, i) => {
    const gap = (heads.x[i] - x) ** 2 + (heads.z[i] - z) ** 2;
    if (gap >= best || Math.abs(heads.dx[i] * dx + heads.dz[i] * dz) > 0.35) return;
    best = gap;
    light = heads.delay[i];
  });
  return light;
}

// the clock that somebody lives by. it says zero when the light stops the cars for them.
export const clockOf = ({ light, due }, { clock, seconds }) => (light === null ? clock : seconds + light - held) - due;

// over the street, along the pavement, and back for the next light but one. so one group leaves
// each kerb with every light, while another one is on its way there.
const abreast = [0.1, 0.85, -0.6, 1.55, -1.25];
function crossers({ path: street, x, z, density, seed }, times, life) {
  const { points, crossing: [from, to] } = street, r = random(seed), half = 2 * turn, people = [];
  const light = lightAt(life, x, z, points), near = arms(life, points[0]), far = arms(life, points.at(-1));
  const ways = near.flatMap((a) => far.map((b) => {
    const { length } = route([points[0], ...a]);
    return route([...a.toReversed(), ...points, ...b], [length + from, length + to]);
  }));
  const n = Math.max(1, Math.round((light === null ? 1.2 : 10) * density));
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
      threshold: (i + r()) / n, lane: 0.32 + 0.16 * r(), abreast: abreast[place % abreast.length] + 0.2 * (r() - 0.5), speed };
    people.push(person(r, { ...p, phase: after(clockOf(p, times), p.cycle) }));
  }
  return people;
}

// who is on a section of a pavement or on a crossing.
export const crowd = (section, times, life) =>
  section.path.crossing ? crossers(section, times, life) : strollers(section, times.clock);

// a section of a pavement or a crossing. its place says who walks there, so the same people
// are back when its street is.
export function section(paths, i) {
  const points = line(paths, i);
  const path = route(points, paths.to[i] ? [paths.from[i], paths.to[i]] : null);
  const [x, z] = point(path, path.length / 2);
  const seed = [points[0], points.at(-1)].flat()
    .reduce((sum, metres, k) => sum ^ Math.imul(Math.round(metres * 100), [73856093, 19349663, 83492791, 50331653][k]), 7);
  return { path, x, z, seed, density: paths.density[i] };
}
