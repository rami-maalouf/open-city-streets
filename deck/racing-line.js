// torque, gearing, dimensions and limits come from the car being driven.
import { lanes } from "./rival-drivers.js";
import { driveGrip, pull, rolling as resistance, usableGrip, vehicleTune } from "./car-envelope.js";

const mix = (a, b, f) => a + (b - a) * f;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

// half the width of the car that a course leaves room for.
const body = 0.94;

function pathFor(route, car) {
  const { free } = route, n = free.left.length - 1;
  const step = route.length / n;
  const path = Array.from({ length: n + 1 }, (_, i) => {
    const s = step * i;
    const [x, z] = route.at(s);
    const h = route.heading(s);
    return {
      x, z, x0: x, z0: z, nx: Math.cos(h), nz: Math.sin(h), altitude: free.rise[i],
      ...lanes(free, i, car.halfWidth - body),
    };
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

export function planRacingLine(route, { vehicle = "gt", weather = "clear", damage = 0 } = {}) {
  const car = vehicleTune(vehicle);
  const { path, step, n } = pathFor(route, car);
  const traction = weather === "snow" ? .52 : weather === "rain" ? .82 : 1;
  const top = car.top / 3.6;
  const rolling = speed => resistance(car, speed);
  const grip = speed => (car.grip + car.aero * speed ** 2) * traction;
  const usable = usableGrip(car, traction);
  const brake = .925 * Math.min(car.brake, .98 * grip(0));
  function braking(speed, bend = 0, grade = 0) {
    const force = grip(speed);
    const corner = Math.min(1, speed ** 2 * bend / force);
    return Math.max(0, .925 * Math.min(car.brake, .98 * force * Math.sqrt(1 - corner ** 2)) +
      rolling(speed) + grade);
  }
  function acceleration(speed, bend = 0, grade = 0) {
    const force = grip(speed);
    const share = Math.min(1, speed ** 2 * bend / force);
    const available = force * Math.sqrt(1 - share ** 2);
    const engine = pull(car, speed) * (1 - .28 * damage);
    return Math.max(0, Math.min(engine, driveGrip(car, available)) - rolling(speed) - grade);
  }
  // solve v^2 * curvature = usable lateral force, including aero. walk
  // backwards through the corner and reserve tyre force for turning.
  for (let i = n; i >= 0; i--) {
    const p = path[i], next = path[i + 1];
    const curve = p.bend - usable * traction * car.aero;
    const corner = curve > 0 ? Math.min(top, Math.sqrt(usable * traction * car.grip / curve)) : top;
    p.limit = corner;
    if (!next) continue;
    const ds = next.arc - p.arc;
    p.grade = 9.81 * clamp((next.altitude - p.altitude) / Math.max(.01,ds), -.26, .26);
    if (next.limit >= corner) continue;
    // solve at segment midpoint to avoid overestimating grip entering a turn.
    let lo = next.limit;
    let hi = Math.min(corner, Math.sqrt(lo * lo + 2 * (car.brake + 7) * ds));
    for (let j = 0; j < 12; j++) {
      const v = (lo + hi) / 2;
      const force = braking((v + next.limit) / 2, (p.bend + next.bend) / 2, p.grade);
      if (v * v <= next.limit ** 2 + 2 * force * ds) lo = v;
      else hi = v;
    }
    p.limit = lo;
  }
  path[0].speed = 0;
  for (let i = 1; i <= n; i++) {
    const p = path[i], a = path[i - 1];
    const ds = p.arc - a.arc;
    const mid = Math.sqrt(a.speed ** 2 + ds * acceleration(a.speed, a.bend, a.grade));
    const accel = acceleration(mid, (p.bend + a.bend) / 2, a.grade);
    p.speed = Math.min(p.limit, Math.sqrt(a.speed ** 2 + 2 * accel * ds));
  }

  function sample(along) {
    const s = clamp(along / step, 0, n), i = Math.min(n - 1, Math.floor(s)), f = s - i;
    const a = path[i], b = path[i + 1];
    return {
      grade: a.grade,
      x: mix(a.x, b.x, f),
      z: mix(a.z, b.z, f),
      heading: a.heading + wrap(b.heading - a.heading) * f,
      speed: mix(a.speed, b.speed, f),
      limit: mix(a.limit, b.limit, f),
      bend: mix(a.bend, b.bend, f),
    };
  }
  return { sample, limit: (along) => sample(along).limit, brake, braking, acceleration };
}

// brake demand is expressed in metres of extra stopping distance. a short
// preview lets the driver react before reaching the last braking point.
export function guidance(plan, along, speed, poweredDistance = 0) {
  const point = plan.sample(along);
  const ahead = plan.limit(along + 5);
  const braking = ahead < point.limit - .25;
  // if the driver stays on the gas, anticipate the attainable speed at the
  // marker. releasing the throttle immediately restores the current speed.
  const expected = Math.min(point.speed ** 2, speed ** 2 + 2 * plan.acceleration(speed, point.bend, point.grade) * poweredDistance);
  const extra = (Math.max(speed ** 2, expected) - point.limit ** 2) / (2 * Math.max(1, plan.braking(speed, point.bend, point.grade)));
  const preview = Math.max(2, speed * .34);
  const effort = clamp((extra + (braking ? preview : 0)) / preview, 0, 1);
  const hold = point.bend > .018 && speed > point.limit * .8;
  const strength = Math.max(hold ? .35 : 0, effort);
  return { ...point, strength, corner: (braking && extra > -18) || point.bend > .012 || strength > 0 };
}
