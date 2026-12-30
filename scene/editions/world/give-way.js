// a car knows its height y, and rise is how far its road is from the ground there. on a steep street the one ahead is far above,
// and on a bridge over a valley the ground falls away. only on another deck both numbers are different.
const apart = (a, b) => Math.min(Math.abs(a.y - b.y), Math.abs(a.rise - b.rise));

// so many metres a driver looks ahead. a car that brakes with 5 m/s2 stands before their end.
export const sight = (speed, open) => Math.max(open ? 72 : 32, 9 + speed ** 2 / 10);

// what a driver sees up to there: the own piece of road, and each of the next ones as if the car already drove on it. near a
// junction it also minds those who come to the same place, and farther away only those who are already on that piece.
export function views(car, far, next, point) {
  const all = [{ view: car, from: 0 }];
  for (let { lane } = car, rest = lane.s.length - car.d; rest < far && (lane = next(lane)); rest += lane.s.length)
    all.push({ view: { ...point(lane, -rest, car.id), y: car.y, rise: car.rise, lane }, from: all.length < 2 && rest < 32 ? 0 : rest });
  return all;
}

// how fast a car may drive when another one is ahead in its lane. on a highway in open country it keeps more room.
// the one ahead may be slow or stand, and then the car brakes as early as its speed needs. it looks from so many metres on.
export function follow(car, other, open, from = 0) {
  const { x, z, lane: { dx, dz } } = car, a = other.x - x, b = other.z - z, gap = a * dx + b * dz;
  // the two decks of a bridge are less than five metres apart.
  if (gap <= from || Math.abs(b * dx - a * dz) >= 2.3 || apart(car, other) > Math.min(4.7, 2.5 + 0.07 * gap)) return Infinity;
  const room = Math.max(0, gap - (open ? 9 : 6)), pace = Math.max(0, other.speed * (other.lane.dx * dx + other.lane.dz * dz));
  return Math.min(room * (open ? 0.52 : 0.8), Math.sqrt(pace ** 2 + 10 * room));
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
