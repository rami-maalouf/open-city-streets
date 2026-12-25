// a car knows its height y, and rise is how far its road is from the ground there. on a steep street the one ahead is far above,
// and on a bridge over a valley the ground falls away. only on another deck both numbers are different.
const apart = (a, b) => Math.min(Math.abs(a.y - b.y), Math.abs(a.rise - b.rise));

// how fast a car may drive when another one is ahead in its lane. on a highway in open country it keeps more room.
export function follow(car, other, open) {
  const { x, z, lane: { dx, dz } } = car, a = other.x - x, b = other.z - z, gap = a * dx + b * dz;
  if (gap <= 0 || gap >= (open ? 72 : 32) || Math.abs(b * dx - a * dz) >= 2.3 || apart(car, other) > 2.5 + 0.07 * gap) return Infinity;
  return Math.max(0, open ? (gap - 9) * 0.52 : (gap - 6) * 0.8);
}

// where two roads meet, the car that came later lets the other one pass. this is how fast it may still drive: it stops a
// little before the place where the two ways cross.
export function giveWay(car, other) {
  const { dx, dz } = car.lane, { dx: a, dz: b } = other.lane, turn = dx * b - dz * a;
  // the same way or the opposite one.
  if (Math.abs(turn) < 0.35) return Infinity;
  const x = other.x - car.x, z = other.z - car.z;
  // so far both still are from that place.
  const mine = (x * b - z * a) / turn, its = (x * dz - z * dx) / turn;
  // one of the two ways goes over the other one.
  const over = car.y + mine * Math.tan(car.pitch) - other.y - its * Math.tan(other.pitch);
  if (Math.abs(over) > 3 + 0.05 * (Math.abs(mine) + Math.abs(its))) return Infinity;
  // nobody stops in the middle of a junction, and nobody waits for a car that stands somewhere else.
  const free = mine < 4 || mine > 32 || its < -6 || its > 5 + 2.5 * other.speed;
  return free ? Infinity : Math.max(0, (mine - 7) * 0.8);
}
