// what the road does to the car. each wheel rolls over the map of the streets by itself,
// so the rear axle meets a seam one wheelbase after the front axle.
//
// one list of knocks moves the body and the driver's seat and makes the sound, so what
// you see, feel and hear is one event. the simulation knows nothing of it: the car
// drives as before.
import { ground, grounds, surfaceAt } from "./street-surface.js";

// metres between two looks at the road, short enough to find every crack.
const stride = 0.04;
// a tyre stands on this much road, so two edges that are closer make one knock.
const contact = 0.22;
// a tyre also feels the gap at an edge, in millimetres.
const gaps = { asphalt: 1, concrete: 4, setts: 3, brick: 3, patch: 2, seal: 3, iron: 4, steel: 8, grate: 7, flags: 3 };
// small stones shake the car all the time, in millimetres.
const shakes = { setts: 0.9, brick: 0.6 };
const gapOf = grounds.map((name) => gaps[name]), shakeOf = grounds.map((name) => shakes[name] ?? 0);
// the body follows its wheels a little more than a real one, so that it shows.
const body = { rate: 13, damping: 0.32, share: 1.7 }, seat = { rate: 74, damping: 0.2 };

// a damped spring after some seconds, worked out at once, so the size of a frame does
// not matter.
function settle(spring, to, { rate, damping }, seconds) {
  if (seconds <= 0) return;
  const a = damping * rate, w = rate * Math.sqrt(1 - damping * damping);
  const fade = Math.exp(-a * seconds), c = Math.cos(w * seconds), s = Math.sin(w * seconds);
  const x = spring.x - to, b = (spring.v + a * x) / w;
  spring.x = to + fade * (x * c + b * s);
  spring.v = fade * ((b * w - a * x) * c - (x * w + a * b) * s);
}

// level says how high the ground lies without its seams: the pavement, a park, a lot.
export function createRide(map, city, level = () => 0) {
  const spot = {}, here = {}, corners = Array.from({ length: 4 }, () => ({ ground: 0, piece: 0, high: 0, base: 0, far: 1, x: 0, v: 0, knock: null }));
  const shudder = { x: 0, v: 0 };
  const ride = { corners, knocks: [], heave: 0, pitch: 0, roll: 0, shake: 0, seat: 0, moving: false };
  let last = null;

  function look(x, z) {
    if (map.at(x, z, spot).row >= 0) return surfaceAt(city, map.rows, spot, here);
    here.ground = ground.asphalt;
    here.piece = -1;
    here.high = 0;
    return here;
  }
  const place = ({ x, z, heading }, { position }) => {
    const ahead = position.z, right = -position.x, sin = Math.sin(heading), cos = Math.cos(heading);
    return [x + sin * ahead + cos * right, z - cos * ahead + sin * right];
  };
  function reset() {
    last = null;
    shudder.x = shudder.v = ride.heave = ride.pitch = ride.roll = ride.shake = ride.seat = 0;
  }

  // roll from the last place of the car to this one. ticks are sixtieths of a second.
  function advance(car, wheels, dt) {
    ride.knocks = [];
    const jump = !last || car.ticks < last.ticks || Math.hypot(car.x - last.x, car.z - last.z) > 5;
    let shake = 0;
    wheels.forEach((wheel, i) => {
      const corner = corners[i], [x1, z1] = place(car, wheel);
      if (jump) {
        const { ground, piece, high } = look(x1, z1);
        Object.assign(corner, { ground, piece, high, base: level(x1, z1), far: 1, v: 0, knock: null });
        corner.x = corner.base + (body.share * high) / 1000;
        return;
      }
      const [x0, z0] = place(last, wheel), way = Math.hypot(x1 - x0, z1 - z0);
      const steps = Math.ceil(way / stride), front = wheel.position.z > 0, left = wheel.position.x > 0;
      let done = 0;
      const speed = dt > 0 ? way / dt : 0;
      for (let n = 1; n <= steps; n++) {
        const next = look(x0 + ((x1 - x0) * n) / steps, z0 + ((z1 - z0) * n) / steps);
        if (next.piece === corner.piece) continue;
        // find the edge between the last two looks.
        let from = (n - 1) / steps, to = n / steps;
        const { ground, piece, high } = next;
        for (let k = 0; k < 6; k++) {
          const t = (from + to) / 2;
          if (look(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t).piece === corner.piece) from = t;
          else to = t;
        }
        settle(corner, target(corner), body, (to - done) * dt);
        done = to;
        const step = high - corner.high, known = piece >= 0 && corner.piece >= 0;
        // the simulation already makes the blow of a kerb.
        const kerb = (ground === grounds.indexOf("flags")) !== (corner.ground === grounds.indexOf("flags"));
        corner.v += (2 * body.damping * body.rate * body.share * step) / 1000;
        if (known && !kerb) {
          const size = Math.abs(step) + Math.max(gapOf[ground], gapOf[corner.ground]);
          const force = Math.min(24, size) * Math.min(1.5, 0.2 + speed / 10);
          const metres = corner.far + way * to;
          if (corner.knock && metres < contact) corner.knock.force = Math.max(corner.knock.force, force);
          else {
            corner.knock = { at: last.ticks + (car.ticks - last.ticks) * to, wheel: i, front, left, force, speed, ground, from: corner.ground };
            corner.far = -way * to;
            ride.knocks.push(corner.knock);
          }
          shudder.v += (force * (front ? 1 : 0.6)) / 60;
        }
        Object.assign(corner, { ground, piece, high });
      }
      corner.far += way;
      corner.base = level(x1, z1);
      settle(corner, target(corner), body, (1 - done) * dt);
      shake = Math.max(shake, shakeOf[corner.ground] * Math.min(1, speed / 7));
    });
    settle(shudder, 0, seat, jump ? 0 : dt);
    ride.shake = shake;
    // two beats that do not meet, below what a picture can show.
    ride.seat = (shudder.x + shake * (Math.sin(car.ticks * 1.36) + 0.7 * Math.sin(car.ticks * 1.78 + 1))) / 1000;
    let front = 0, rear = 0, left = 0, right = 0, long = 0, wide = 0;
    wheels.forEach(({ position }, i) => {
      const { x } = corners[i];
      if (position.z > 0) front += x / 2; else rear += x / 2;
      if (position.x > 0) left += x / 2; else right += x / 2;
      long += Math.abs(position.z) / 2;
      wide += Math.abs(position.x) / 2;
    });
    ride.heave = (front + rear) / 2;
    // nose up and left side up are positive, as for the model.
    ride.pitch = (rear - front) / long;
    ride.roll = (left - right) / wide;
    ride.moving = shake > 0 || Math.abs(shudder.x) > 0.02 || corners.some((c) => Math.abs(c.x - target(c)) > 1e-4 || Math.abs(c.v) > 1e-3);
    last = { x: car.x, z: car.z, heading: car.heading, ticks: car.ticks };
    return ride;
  }
  const target = ({ base, high }) => base + (body.share * high) / 1000;
  return Object.assign(ride, { advance, reset });
}
