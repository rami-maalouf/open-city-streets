// the metal of a car gives way at the place of the hit, and only there.
// every place is in metres in the frame of the chassis: x to the left, y up and z to the front.

// half the width and half the length of a body, the lever of a turn, the deepest dent, and how many of them a car keeps.
const wide = 0.93, long = 2.22, swing = 1.6, deepest = 0.34, most = 5;
const within = (v, limit) => Math.max(-limit, Math.min(limit, v));
// bent metal has straight sides and sharp folds, and no regular wave.
const fold = (a) => 4 * Math.abs(a - Math.floor(a) - 0.5) - 1;

// the push that stopped the car shows from where it came, and the turn that it left shows how far beside the middle.
export function hitOf(pose, past) {
  const sin = Math.sin(pose.carHeading), cos = Math.cos(pose.carHeading);
  const x = (pose.velocityX ?? 0) - (past.velocityX ?? 0), z = (pose.velocityZ ?? 0) - (past.velocityZ ?? 0);
  let nx = -x * cos - z * sin, nz = x * sin - z * cos;
  const push = Math.hypot(nx, nz);
  // a saved game knows the damage, but not the push. then something stood in the way of the car.
  if (push > 0.4) [nx, nz] = [nx / push, nz / push];
  else [nx, nz] = [0, pose.speed < 0 ? 1 : -1];
  const lever = push > 0.4 ? (swing * ((pose.yaw ?? 0) - (past.yaw ?? 0))) / push : 0;
  const fromX = within(lever * nz, 0.8 * wide), fromZ = within(-lever * nx, 0.9 * long);
  // from there, go against the push to the outline of the body.
  const way = Math.min(
    nx ? (wide + Math.sign(nx) * fromX) / Math.abs(nx) : Infinity,
    nz ? (long + Math.sign(nz) * fromZ) / Math.abs(nz) : Infinity,
  );
  return { x: fromX - nx * way, z: fromZ - nz * way, nx, nz };
}

// how far a dent moves this point of the body.
function give(dent, x, y, z) {
  const behind = (x - dent.x) * dent.nx + (z - dent.z) * dent.nz, beside = (x - dent.x) * dent.nz - (z - dent.z) * dent.nx;
  // what lies behind the skin moves less, so lamps, glass and paint keep their order.
  const deep = 1 - behind / dent.soft, near = 1 - (beside / dent.reach) ** 2, high = 1 - ((y - 0.55) / 0.6) ** 2;
  if (deep <= 0 || near <= 0 || high <= 0) return 0;
  const folds = 0.6 * fold(beside * 1.45 + y * 0.8 + dent.seed) + 0.4 * fold(y * 1.9 - beside * 0.95 + 2 * dent.seed);
  return dent.depth * Math.min(1, deep) * near * Math.min(1, 2 * high) * (1 + 0.5 * folds);
}

export function createDents() {
  const list = [], past = {};
  let damage = 0;
  function add(hit, amount) {
    // a door is stiffer than a bumper.
    const stiff = 0.5 + 0.5 * Math.abs(hit.nz), depth = 0.6 * amount * stiff, far = (d) => Math.hypot(d.x - hit.x, d.z - hit.z);
    const nearest = list.reduce((a, b) => (a && far(a) <= far(b) ? a : b), null);
    if (nearest && (far(nearest) < 0.5 || list.length === most)) nearest.depth += depth;
    else list.push({ ...hit, depth: 0.03 + depth, soft: 0.45 + 0.5 * Math.abs(hit.nz), seed: hit.x * 3.1 + hit.z * 1.7 });
    for (const d of list) {
      d.depth = Math.min(d.depth, deepest * (0.5 + 0.5 * Math.abs(d.nz)));
      d.reach = 0.55 + 1.7 * d.depth;
    }
  }
  const dents = {
    // a model compares this number with the state that it shows.
    version: 0,
    read(pose) {
      const next = pose.damage || 0;
      if (next !== damage) dents.version++;
      if (next < damage) damage = list.length = 0;
      if (next > damage) add(hitOf(pose, past), next - damage);
      damage = next;
      past.velocityX = pose.velocityX;
      past.velocityZ = pose.velocityZ;
      past.yaw = pose.yaw;
    },
    touch: (x, y, z) => list.some((d) => give(d, x, y, z) > 0),
    move(out, x, y, z) {
      out.set(x, y, z);
      for (const d of list) {
        const g = give(d, x, y, z);
        out.x += d.nx * g;
        out.z += d.nz * g;
      }
      return out;
    },
    // the surface leans where the depth changes, so the light shows the folds.
    lean(out, x, y, z) {
      for (const d of list) {
        const g = give(d, x, y, z);
        if (!g) continue;
        const step = 0.01, gx = (give(d, x + step, y, z) - g) / step, gy = (give(d, x, y + step, z) - g) / step, gz = (give(d, x, y, z + step) - g) / step;
        const by = (out.x * d.nx + out.z * d.nz) / (1 + gx * d.nx + gz * d.nz);
        out.set(out.x - gx * by, out.y - gy * by, out.z - gz * by);
      }
      return out.normalize();
    },
  };
  return dents;
}
