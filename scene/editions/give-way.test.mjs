import { expect, test } from "bun:test";
import { follow, giveWay, sight, views } from "./world/give-way.js";

const lane = (dx, dz) => ({ dx, dz });
// two cars drive to the place where their streets cross, and the second one came later. how near do they get?
function drive(first, second, seconds = 14) {
  let nearest = Infinity;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const wishes = [Math.min(first.pace, follow(first, second)), Math.min(second.pace, follow(second, first), giveWay(second, first))];
    for (const [k, car] of [first, second].entries()) {
      car.speed += Math.max(-7 / 60, Math.min(2.5 / 60, wishes[k] - car.speed));
      car.x += (car.lane.dx * car.speed) / 60;
      car.z += (car.lane.dz * car.speed) / 60;
    }
    nearest = Math.min(nearest, Math.hypot(first.x - second.x, first.z - second.z));
  }
  return nearest;
}
// it stands so high, so far from the ground, and its road climbs so much.
const car = (x, z, way, pace, { y = 0, rise = 0, climb = 0 } = {}) => ({ x, z, y, rise, pitch: Math.atan(climb), lane: way, speed: pace, pace });

test("two cars never stand inside each other where their streets cross", () => {
  for (const pace of [9, 13, 19])
    for (let late = -30; late <= 30; late += 2) {
      const second = car(0, -60, lane(0, 1), pace);
      expect(drive(car(-60 - late, 0, lane(1, 0), 13), second)).toBeGreaterThan(3.4);
      // and it goes on afterwards.
      expect(second.z).toBeGreaterThan(20);
    }
});

test("a car keeps its distance on its own deck, and nobody brakes for a car on another one", () => {
  const me = (at) => car(0, 0, lane(0, 1), 13, at), ahead = (at) => car(0, 16, lane(0, 1), 13, at);
  expect(follow(me(), ahead())).toBe(8);
  // on the bridge above this street, and in the tunnel below it.
  expect(follow(me(), ahead({ y: 6.4, rise: 6.4 }))).toBe(Infinity);
  expect(follow(me(), ahead({ y: -6.4, rise: -6.4 }))).toBe(Infinity);
  // the two decks of a bridge are less than five metres apart, and that counts all the way to the end of the look ahead.
  for (let far = 7; far < 130; far++) expect(follow(me({ y: 30, rise: 30 }), car(0, far, lane(0, 1), 13, { y: 34.8, rise: 34.8 }))).toBe(Infinity);
  // the steepest streets climb 31 metres on a hundred. on a bridge the ground can fall away below the car ahead.
  expect(follow(me(), ahead({ y: 5 }))).toBe(8);
  expect(follow(me({ y: 40, rise: 6 }), ahead({ y: 40.5, rise: 39 }))).toBe(8);
  // a ramp climbs from the street, and the car ahead is already high up.
  expect(follow(me(), ahead({ y: 1.3, rise: 1.3 }))).toBe(8);
});

test("nobody waits for a car that passes over the street or under it", () => {
  const across = (at) => car(-12, 0, lane(1, 0), 9, at), me = (z, at) => car(0, z, lane(0, 1), 9, at);
  expect(giveWay(me(-12), across())).toBe(4);
  expect(giveWay(me(-12), across({ y: 6.4, rise: 6.4 }))).toBe(Infinity);
  expect(giveWay(me(-12, { y: 6.4, rise: 6.4 }), across())).toBe(Infinity);
  // on the ramp in front of the bridge it is not above the street yet, but it will be.
  expect(giveWay(me(-30, { y: 4, rise: 4, climb: 0.078 }), across())).toBe(Infinity);
  // and on a hill two streets meet at one height, though the cars stand at different ones.
  expect(giveWay(me(-12, { y: -3.6, climb: 0.3 }), across())).toBe(4);
  expect(giveWay(me(-12, { y: -3.6, climb: 0.3 }), across({ y: 2.4, climb: -0.2 }))).toBe(4);
});

test("nobody waits for a car in the same street, or one that stands", () => {
  const me = car(0, -12, lane(0, 1), 9);
  expect(giveWay(me, car(3, 10, lane(0, -1), 9))).toBe(Infinity);
  expect(giveWay(me, car(-12, 0, lane(1, 0), 0))).toBe(Infinity);
  expect(giveWay(me, car(-12, 0, lane(1, 0), 9))).toBe(4);
});

// a car comes from far away on a road of short pieces, each of them turned a little, and somebody is on it so many metres ahead.
function meet({ pace, open = false, turn = 0, far = 150, ahead = 0, seconds = 40 }) {
  const long = 12, pieces = [];
  for (let k = 0, x = 0, z = 0; k < 90; k++) {
    const dx = Math.sin(k * turn), dz = -Math.cos(k * turn);
    pieces.push({ dx, dz, k, s: { x, z, length: long } });
    x += dx * long;
    z += dz * long;
  }
  const next = (lane) => pieces[lane.k + 1], point = ({ s, dx, dz }, d) => ({ x: s.x + d * dx, z: s.z + d * dz });
  const put = (car, along) => Object.assign(car, { lane: pieces[Math.floor(along / long)], d: along % long }, point(pieces[Math.floor(along / long)], along % long), { along });
  const me = put({ id: 1, y: 0, rise: 0, speed: pace }, 0), other = put({ y: 0, rise: 0, speed: ahead }, far);
  let nearest = Infinity;
  for (let t = 0; t < seconds; t += 1 / 60) {
    const wish = Math.min(pace, ...views(me, sight(me.speed, open), next, point).map(({ view, from }) => follow(view, other, open, from)));
    me.speed += Math.max(-7 / 60, Math.min(2.5 / 60, wish - me.speed));
    put(me, me.along + me.speed / 60);
    put(other, other.along + ahead / 60);
    nearest = Math.min(nearest, other.along - me.along);
  }
  return { nearest, last: other.along - me.along };
}

test("a car stops in time behind one that stands, however fast it comes", () => {
  for (const [open, room, paces] of [[false, 6, [5, 9, 13, 16, 18, 19, 20.5, 25]], [true, 9, [19, 27, 30, 34]]])
    for (const pace of paces)
      // the road is straight, or it bends as much as the ramp of a highway.
      for (const turn of [0, 0.03, 0.12]) {
        const { nearest, last } = meet({ pace, open, turn, far: 200 });
        expect(nearest).toBeGreaterThan(room - 0.6);
        expect(last).toBeLessThan(room + 1);
      }
});

test("a car that comes to a slower one keeps the room that its speed needs, and no more", () => {
  const { nearest, last } = meet({ pace: 19, ahead: 10 });
  expect(nearest).toBeGreaterThan(17);
  // at 10 m/s it is 18.5 metres from middle to middle.
  expect(last).toBeCloseTo(18.5, 0);
});

test("far away on a bend a car minds only those who are on its own road", () => {
  const lane = (x, z, dx, dz, length) => ({ dx, dz, s: { x, z, length } }), first = lane(0, 0, 0, 1, 40), second = lane(0, 40, 1, 0, 60);
  const point = ({ s, dx, dz }, d) => ({ x: s.x + d * dx, z: s.z + d * dz }), me = { ...car(0, 0, first, 19), d: 0 };
  const wish = (other) => Math.min(...views(me, sight(me.speed), (one) => (one === first ? second : undefined), point).map(({ view, from }) => follow(view, other, false, from)));
  // around the corner on the same road, and across the corner on another one.
  expect(wish(car(5, 40, second, 0))).toBeLessThan(20);
  expect(wish(car(-20, 40, second, 0))).toBe(Infinity);
});
