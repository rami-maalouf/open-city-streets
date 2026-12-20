// the player's car, rather than the scripted opponents, sets the limits.
// keep these coefficients in sync with logic/src/{physics,powertrain}.rs.
import { courseEdges } from "./rival-drivers.js";

const tunes = {
  gt: { brakes: 1.09, grip: 1.07, response: 1.06, torque: 1.24, gearing: 1.14 },
  track: { brakes: 1.16, grip: 1.14, response: 1.11, torque: 1.39, gearing: 1.24 },
  sedan: { brakes: 1, grip: 1, response: 1, torque: 1, gearing: 1 },
  trail: { brakes: 0.91, grip: 0.94, response: 0.87, torque: 0.87, gearing: 0.92 },
};
const gears = [[13, 8.1], [21, 7.6], [29, 7.1], [37, 6.5], [45, 6], [54, 5.5]];
const mix = (a, b, f) => a + (b - a) * f;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

function pathFor(route, edges) {
  const n = Math.max(2, Math.ceil(route.length / 3));
  const step = route.length / n;
  const path = Array.from({ length: n + 1 }, (_, i) => {
    const s = step * i;
    const [x, z] = route.at(s);
    const h = route.heading(s);
    return { x, z, x0: x, z0: z, nx: Math.cos(h), nz: Math.sin(h), ...edges(x, z, h) };
  });
  // relax squared second differences, projecting each edit back into the road
  // corridor. this opens the entrance, rounds the apex and straightens the exit.
  for (let pass = 0; pass < 96; pass++) {
    for (let k = 1; k < n; k++) {
      const i = pass % 2 ? k : n - k;
      const p = path[i], a = path[i - 1], b = path[i + 1];
      const c = path[i - 2], d = path[i + 2];
      const x = c && d ? (4 * (a.x + b.x) - c.x - d.x) / 6 : (a.x + b.x) / 2;
      const z = c && d ? (4 * (a.z + b.z) - c.z - d.z) / 6 : (a.z + b.z) / 2;
      const dx = x - p.x0, dz = z - p.z0;
      const reach = dx * p.nx + dz * p.nz > 0 ? p.right : -p.left;
      const weight = Math.min(1, reach / Math.max(.001, Math.hypot(dx, dz)));
      p.x = p.x0 + weight * dx;
      p.z = p.z0 + weight * dz;
    }
  }
  let arc = 0;
  for (let i = 0; i <= n; i++) {
    const p = path[i], a = path[Math.max(0, i - 1)], b = path[Math.min(n, i + 1)];
    p.heading = Math.atan2(b.x - a.x, a.z - b.z);
    arc += Math.hypot(p.x - a.x, p.z - a.z);
    p.arc = arc;
  }
  for (let i = 0; i <= n; i++) {
    const a = path[Math.max(0, i - 2)], b = path[Math.min(n, i + 2)];
    path[i].bend = Math.abs(wrap(b.heading - a.heading)) / Math.max(.01, b.arc - a.arc);
  }
  return { path, step, n };
}

export function planRacingLine(route, district, { vehicle = "gt", weather = "clear", parking = [] } = {}) {
  const { path, step, n } = pathFor(route, courseEdges(district, parking));
  const car = tunes[vehicle] ?? tunes.gt;
  const traction = weather === "snow" ? .52 : weather === "rain" ? .82 : 1;
  // leave some steering and grip for corrections, especially when trail braking.
  const brake = 13.6 * car.brakes * traction * .82;
  const lateral = 18.5 * car.grip * traction * .78;
  const steer = .235 * car.response * (1 - .38 * (1 - traction)) * .9;
  for (let i = n; i >= 0; i--) {
    const p = path[i], next = path[i + 1];
    const radius = 1 / Math.max(.0001, p.bend);
    const steeringLimit = Math.sqrt(Math.max(0, (steer * radius - 1) / .014));
    p.corner = Math.min(54 * car.gearing, Math.sqrt(lateral * radius), Math.max(3, steeringLimit));
    const reachable = next ? Math.sqrt(next.limit ** 2 + 2 * brake * (next.arc - p.arc)) : Infinity;
    p.limit = Math.min(p.corner, reachable);
  }
  // an upper braking bound is not a launch target. propagate attainable speed
  // from rest with the current gearbox, drag and available lateral traction.
  function acceleration(speed, bend = 0) {
    const [, force] = gears.find(([redline]) => speed < .95 * redline * car.gearing) ?? gears.at(-1);
    const drive = Math.min(force, 8.1 * traction) * car.torque;
    const lateralShare = Math.min(1, speed ** 2 * bend / lateral);
    return Math.max(0, drive - 1.05 - .0017 * speed ** 2) * Math.sqrt(1 - lateralShare ** 2);
  }
  path[0].speed = 0;
  for (let i = 1; i <= n; i++) {
    const p = path[i], a = path[i - 1];
    const accel = acceleration(a.speed, a.bend);
    p.speed = Math.min(p.limit, Math.sqrt(a.speed ** 2 + 2 * accel * (p.arc - a.arc)));
  }

  function sample(along) {
    const s = clamp(along / step, 0, n), i = Math.min(n - 1, Math.floor(s)), f = s - i;
    const a = path[i], b = path[i + 1];
    return {
      x: mix(a.x, b.x, f),
      z: mix(a.z, b.z, f),
      heading: a.heading + wrap(b.heading - a.heading) * f,
      speed: mix(a.speed, b.speed, f),
      limit: mix(a.limit, b.limit, f),
      bend: mix(a.bend, b.bend, f),
    };
  }
  return { sample, limit: (along) => sample(along).limit, brake, acceleration };
}

// brake demand is expressed in metres of extra stopping distance. a short
// preview lets the driver react before reaching the last braking point.
export function guidance(plan, along, speed, poweredDistance = 0) {
  const point = plan.sample(along);
  const ahead = plan.limit(along + 5);
  const braking = ahead < point.limit - .25;
  // if the driver stays on the gas, anticipate the attainable speed at the
  // marker. releasing the throttle immediately restores the current speed.
  const expected = Math.min(point.speed ** 2, speed ** 2 + 2 * plan.acceleration(speed) * poweredDistance);
  const extra = (Math.max(speed ** 2, expected) - point.limit ** 2) / (2 * plan.brake);
  const preview = Math.max(2, speed * .34);
  const effort = clamp((extra + (braking ? preview : 0)) / preview, 0, 1);
  const hold = point.bend > .018 && speed > point.limit * .8;
  const strength = Math.max(hold ? .35 : 0, effort);
  return { ...point, strength, corner: (braking && extra > -18) || point.bend > .012 || strength > 0 };
}
