// how fast a car may drive when another one is ahead in its lane. on a highway in open country it keeps more room.
export function follow({ x, z, lane: { dx, dz } }, other, open) {
  const a = other.x - x, b = other.z - z, gap = a * dx + b * dz;
  if (gap <= 0 || gap >= (open ? 72 : 32) || Math.abs(b * dx - a * dz) >= 2.3) return Infinity;
  return Math.max(0, open ? (gap - 9) * 0.52 : (gap - 6) * 0.8);
}

// where two roads meet, the car that came later lets the other one pass. this is how fast it may still drive: it stops a
// little before the place where the two ways cross.
export function giveWay(car, other) {
  const { dx, dz, s } = car.lane, { dx: a, dz: b, s: across } = other.lane, turn = dx * b - dz * a;
  // the same way or the opposite one, or a bridge.
  if (Math.abs(turn) < 0.35 || s.layer !== across.layer) return Infinity;
  const x = other.x - car.x, z = other.z - car.z;
  // so far both still are from that place.
  const mine = (x * b - z * a) / turn, its = (x * dz - z * dx) / turn;
  // nobody stops in the middle of a junction, and nobody waits for a car that stands somewhere else.
  const free = mine < 4 || mine > 32 || its < -6 || its > 5 + 2.5 * other.speed;
  return free ? Infinity : Math.max(0, (mine - 7) * 0.8);
}
