export const gravity = 9.81;
export const tick = 1 / 120;
const tau = Math.PI * 2;
const clamp = (n) => Math.max(0, Math.min(1, n));
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function smooth(n) {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
}

// sweep the same three discs as the driver in physics.rs. use actual travel
// for the impact direction, including reverse and sideways drift.
export function carSweep(last, car, dt) {
  if (!last || !car || dt <= 0) return;
  const speed = Math.max(Math.abs(car.speed), Math.abs(last.speed));
  const dx = car.carX - last.carX, dz = car.carZ - last.carZ;
  const travel = Math.hypot(dx, dz);
  // discontinuities from restarting or travelling to a new grid aren't hits.
  if (speed < 2 || !travel || travel > speed * Math.max(dt, 0.1) + 0.3) return;
  const x = Math.sin(last.carHeading), z = -Math.cos(last.carHeading);
  const sx = Math.sin(car.carHeading) - x, sz = -Math.cos(car.carHeading) - z;
  return {
    x: last.carX, z: last.carZ, reach: travel + 3,
    vx: speed * dx / travel, vz: speed * dz / travel,
    discs: [-1.26, 0, 1.26].map((offset) => ({
      x: last.carX + offset * x, z: last.carZ + offset * z,
      dx: dx + offset * sx, dz: dz + offset * sz,
    })),
  };
}

export function sweepImpact(p, x, z, sweep, bodyRadius) {
  if (!sweep || Math.abs(x - sweep.x) > sweep.reach || Math.abs(z - sweep.z) > sweep.reach) return;
  const radius = 0.98 + bodyRadius * p.scale;
  let first = Infinity, nx, nz;
  for (const disc of sweep.discs) {
    const u = x - disc.x, v = z - disc.z;
    const dx = disc.dx - (p.x - x), dz = disc.dz - (p.z - z);
    const toward = dx * u + dz * v;
    if (toward <= 0) continue;
    const length2 = dx * dx + dz * dz;
    const chord = length2 * radius * radius - (dx * v - dz * u) ** 2;
    if (chord < 0) continue;
    const t = Math.max(0, (toward - Math.sqrt(chord)) / length2);
    if (t > 1 || t >= first) continue;
    first = t;
    const length = Math.hypot(u - dx * t, v - dz * t);
    nx = (u - dx * t) / length;
    nz = (v - dz * t) / length;
  }
  if (first === Infinity) return;
  const closing = sweep.vx * nx + sweep.vz * nz;
  if (closing < 1.6) return;
  return { nx, nz, closing };
}

export function strike(p, x, z, sweep) {
  const impact = sweepImpact(p, x, z, sweep, 0.28);
  if (!impact) return;
  const { nx, nz, closing } = impact;
  const force = clamp((closing - 2) / 24);
  const vx = 0.24 * sweep.vx + 0.54 * closing * nx;
  const vz = 0.24 * sweep.vz + 0.54 * closing * nz;
  const limit = Math.min(1, 17 / Math.hypot(vx, vz));
  const vy = 1.15 + force * 5.2;
  const yaw = Math.atan2(-vx, -vz);
  const side = Math.sign(sweep.vx * nz - sweep.vz * nx) || 1;
  p.returnTo ??= { x: p.x, z: p.z, yaw: p.yaw, via: [] };
  p.fall = {
    vx: vx * limit, vz: vz * limit, vy,
    height: 0.9 * p.scale, pitch: 0, roll: 0, yaw: p.yaw,
    turn: angle(yaw - p.yaw), side, force, age: 0, rise: 0, still: 0, grounded: false, remainder: 0,
    normal: { x: 0, z: 0 },
    airtime: (vy + Math.sqrt(vy * vy + 2 * gravity * 0.73 * p.scale)) / gravity,
  };
  p.walking = p.pace = p.look = 0;
  p.moving = false;
}

// a car can catch up to a walker before they land. support the body on the
// hood or roof and let it roll off the nearest side instead of falling inside.
function carContact(p, f, car, dt) {
  if (!car || f.height > 1.7 || f.grounded) return;
  const x = p.x - car.carX, z = p.z - car.carZ;
  if (x * x + z * z > 6) return;
  const sin = Math.sin(car.carHeading), cos = Math.cos(car.carHeading);
  const along = Math.abs(x * sin - z * cos), across = x * cos + z * sin;
  if (along > 2.22 || Math.abs(across) > 1.04) return;
  const top = 0.92 + 0.63 * smooth((2.22 - along) / 1.5);
  if (f.height > top) return;
  // a small body rolls up from bumper height over several steps.
  f.height = Math.min(top, f.height + (f.maxLift ?? Infinity) * dt);
  f.vy = Math.max(f.vy, 0);
  const push = 5 * dt * (Math.sign(across) || f.side);
  f.vx += cos * push;
  f.vz += sin * push;
}

// share the ballistic step between pedestrians and wildlife. only walkers
// record wall contacts to retrace on the way back to a sidewalk.
export function advanceImpact(p, ground, clearance, car, rest, route) {
  const f = p.fall, dt = tick;
  const speed = Math.hypot(f.vx, f.vz);
  if (speed > 0) {
    const dx = f.vx / speed, dz = f.vz / speed;
    const travel = speed * dt;
    const distance = clearance ? clearance(p.x, p.z, dx, dz, travel, f.normal) : travel;
    p.x += dx * distance;
    p.z += dz * distance;
    if (distance < travel) {
      const { x, z } = f.normal;
      const impulse = 1.22 * Math.min(0, f.vx * x + f.vz * z);
      f.vx -= impulse * x;
      f.vz -= impulse * z;
      if (route) {
        const last = route.via.at(-1) ?? route;
        if (Math.hypot(p.x - last.x, p.z - last.z) > 0.3)
          route.via.push({ x: p.x, z: p.z });
      }
    }
  }
  const floor = ground(p.x, p.z);
  f.height += p.y - floor + (f.vy - 0.5 * gravity * dt) * dt;
  p.y = floor;
  f.vy -= gravity * dt;
  carContact(p, f, car, dt);
  if (f.height <= rest && f.vy < 0) {
    f.height = rest;
    const bounce = f.vy < -1.5 ? -0.16 * f.vy : 0;
    const drag = Math.max(0, 1 - (bounce - f.vy) * 0.72 / (speed || 1));
    f.vx *= drag;
    f.vz *= drag;
    f.vy = bounce;
    f.grounded = !bounce;
  } else {
    f.grounded = false;
  }
}

function fly(p, f, dt, ground, clearance, car) {
  advanceImpact(p, ground, clearance, car, 0.17 * p.scale, p.returnTo);
  // rotate about the hips in flight. stronger impulses carry enough angular
  // momentum for a full tumble. settle on the back before starting to rise.
  const t = clamp(f.age / f.airtime);
  const spin = f.force > 0.75 ? tau : 0;
  f.pitch = t === 1 ? -Math.PI / 2 : -(Math.PI / 2 + spin) * t;
  f.roll = f.side * Math.sin(Math.PI * t) * (0.35 + f.force * 0.8);
  f.yaw = p.yaw + f.turn * smooth(t * 1.6);
  if (f.grounded && !f.vx && !f.vz && t === 1) f.still += dt;
}

export function tumble(p, dt, ground, clearance, car) {
  const f = p.fall;
  f.remainder += dt;
  while (f.remainder >= tick) {
    f.remainder -= tick;
    f.age += tick;
    if (f.still <= 0.55 + f.force * 0.65) fly(p, f, tick, ground, clearance, car);
    else f.rise = clamp(f.rise + tick / 1.1);
  }
  if (!f.rise) return;
  const { x, z } = p.returnTo.via.at(-1) ?? p.returnTo;
  const { yaw } = p.returnTo;
  const facing = Math.hypot(x - p.x, z - p.z) < 0.1 ? yaw : Math.atan2(x - p.x, z - p.z);
  const down = p.yaw + f.turn;
  f.yaw = down + angle(facing - down) * smooth((f.rise - 0.25) / 0.75);
  f.pitch = -Math.PI / 2 * (1 - smooth(f.rise / 0.65));
  f.height = (0.17 + 0.754 * smooth((f.rise - 0.32) / 0.68)) * p.scale;
  if (f.rise === 1) {
    p.yaw = facing;
    p.fall = null;
  }
}

// resume the interrupted trip on foot from the landing point, never by
// snapping back to the sidewalk. wait if the car is still in the way.
export function rejoin(p, car, dt, ground) {
  const goal = p.returnTo.via.at(-1) ?? p.returnTo;
  const dx = goal.x - p.x, dz = goal.z - p.z;
  const distance = Math.hypot(dx, dz);
  const blocked = car && Math.hypot(p.x - car.carX, p.z - car.carZ) < 2.8 &&
    (car.carX - p.x) * dx + (car.carZ - p.z) * dz > 0;
  if (distance <= 0.03 && p.returnTo.via.length) {
    p.returnTo.via.pop();
    return;
  }
  const target = distance > 0.03 ? Math.atan2(dx, dz) : goal.yaw;
  p.yaw += angle(target - p.yaw) * Math.min(1, dt * 9);
  p.moving = !blocked && distance > 0.03;
  p.walking += ((p.moving ? 1 : 0) - p.walking) * Math.min(1, dt * 10);
  if (p.moving) {
    const step = Math.min(distance, p.speed * p.walking * dt);
    p.x += dx * step / distance;
    p.z += dz * step / distance;
    p.y = ground(p.x, p.z);
  } else if (distance <= 0.03 && Math.abs(angle(p.yaw - goal.yaw)) < 0.05) {
    p.returnTo = null;
  }
}
