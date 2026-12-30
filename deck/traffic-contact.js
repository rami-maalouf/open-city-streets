import { chassis } from "./vehicle-data.js";

// distance from the centre to the edge of a projection on the given axis.
function extent(spec, dx, dz, u, v) {
  return spec.halfLength * Math.abs(dx * u + dz * v) + spec.halfWidth * Math.abs(dx * v - dz * u);
}

// project both car footprints onto their longitudinal and lateral axes.
// the smallest overlap gives a stable normal even in a glancing collision.
export function contact(p, car) {
  const x = car.x - p.carX,
    z = car.z - p.carZ;
  if (p.walking || p.spectating || p.carriageway || !(x * x + z * z <= 32)) return;
  if (p.roadY != null && (car.roadY == null || Math.abs(p.roadY - car.roadY) > 1)) return;
  const dx = Math.sin(p.carHeading),
    dz = -Math.cos(p.carHeading);
  const angle = car.recovery?.angle ?? 0;
  const spin = car.recovery?.spin ?? 0;
  const sn = Math.sin(angle),
    cs = Math.cos(angle);
  const a = car.dx * cs - car.dz * sn,
    b = car.dz * cs + car.dx * sn;
  const player = chassis[p.track ? "track" : p.vehicle] ?? chassis.gt;
  const suv = car.style % 4 === 3;
  const other = suv ? chassis.trail : chassis.sedan;
  let depth = Infinity,
    nx,
    nz;
  for (const [u, v] of [
    [dx, dz],
    [-dz, dx],
    [a, b],
    [-b, a],
  ]) {
    const span = extent(player, dx, dz, u, v) + extent(other, a, b, u, v);
    const offset = x * u + z * v;
    const penetration = span - Math.abs(offset);
    if (penetration <= 0) return;
    if (penetration < depth) {
      depth = penetration;
      nx = offset < 0 ? -u : u;
      nz = offset < 0 ? -v : v;
    }
  }
  // centre the impulse on the overlapping section of the two contact faces.
  // the signed lever is zero in a square hit and grows on a corner strike.
  const near = extent(player, dx, dz, nz, -nx);
  const far = extent(other, a, b, nz, -nx);
  const offset = x * nz - z * nx;
  const lever = (Math.max(-near, offset - far) + Math.min(near, offset + far)) / 2;
  const otherArm = lever - offset;
  // the velocity of each contact patch includes rotation about its own centre.
  // the route advances in the direction of travel even when the body is yawed.
  const vx = car.dx * car.speed + (car.recovery?.vx ?? 0);
  const vz = car.dz * car.speed + (car.recovery?.vz ?? 0);
  const closing =
    ((p.velocityX ?? dx * p.speed) - vx) * nx +
    ((p.velocityZ ?? dz * p.speed) - vz) * nz +
    lever * (p.yaw ?? 0) -
    otherArm * spin;
  const inverse =
    1 / player.mass + 1 / other.mass + lever ** 2 / player.inertia + otherArm ** 2 / other.inertia;
  const impulse = Math.min((1.12 * closing) / inverse, 40 * player.mass);
  return {
    depth,
    nx,
    nz,
    vx,
    vz,
    closing,
    lever,
    otherArm,
    spin,
    suv,
    push: impulse / other.mass,
    kick: (impulse * otherArm) / other.inertia,
  };
}

// solve a pair of decaying exponentials from displacement and velocity.
function settle(state, position, velocity, slow, fast, dt) {
  const x = state[position],
    v = state[velocity];
  const a = ((v + fast * x) / (fast - slow)) * Math.exp(-slow * dt);
  const b = (-(v + slow * x) / (fast - slow)) * Math.exp(-fast * dt);
  state[position] = a + b;
  state[velocity] = -slow * a - fast * b;
}

// add the equal and opposite reaction to the lane simulation. longitudinal
// speed stays on the route and a damped offset lets a struck car regain its lane.
export function transfer(pose, fleet, dt, report, topSpeed = 22) {
  let hardest = 0,
    hit;
  for (const car of fleet) {
    if (car.finishTicks != null) continue;
    const s = car.recovery;
    if (s) {
      s.cooldown = Math.max(0, s.cooldown - dt);
      // integrate the damped return to lane and steering exactly for this frame.
      settle(s, "x", "vx", 1, 2.7, dt);
      settle(s, "z", "vz", 1, 2.7, dt);
      settle(s, "angle", "spin", 2, 4, dt);
      car.x += s.x;
      car.z += s.z;
      if (!s.cooldown && Math.hypot(s.x, s.z, s.vx, s.vz, 2 * s.angle, s.spin) < 0.025) delete car.recovery;
    }
    const c = pose && contact(pose, car);
    if (!c) continue;
    // the impulse only changes velocity. separate the current overlap
    // even while the cooldown prevents a second impact on the same tick.
    // keep the correction in the rendered offset, out of the race clock.
    const shift = (car.recovery ??= { x: 0, z: 0, vx: 0, vz: 0, angle: 0, spin: 0, cooldown: 0 });
    const dx = c.nx * (c.depth + 0.003);
    const dz = c.nz * (c.depth + 0.003);
    shift.x += dx;
    shift.z += dz;
    car.x += dx;
    car.z += dz;
    if (!shift.cooldown && c.closing > 0.2 && c.closing > hardest) {
      hardest = c.closing;
      hit = { car, c };
    }
  }
  if (!hit) return;
  const {
    car,
    c: { nx, nz, vx, vz, push, lever, otherArm, spin, kick, suv },
  } = hit;
  const along = nx * car.dx + nz * car.dz;
  const change = Math.min(topSpeed - car.speed, Math.max(-car.speed, along * push));
  car.speed += change;
  const state = car.recovery;
  state.vx = Math.max(-9, Math.min(9, state.vx + nx * push - change * car.dx));
  state.vz = Math.max(-9, Math.min(9, state.vz + nz * push - change * car.dz));
  state.spin = Math.max(-2, Math.min(2, spin + kick));
  state.cooldown = 0.18;
  report([car.x, car.z, nx, nz, vx, vz, Number(suv), lever, otherArm, spin]);
}
