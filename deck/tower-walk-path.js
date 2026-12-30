// the walk around the rim of the cn tower, without a picture. x points south and z west, and a heading of nought
// looks east, as everywhere in the city. an angle on the rim is the heading that looks straight away from the tower.
export const axis = [-209, -357];
// the floor hangs outside the roof of the pod: a solid kerb, then a grate that ends in the air.
export const ledge = { floor: 355.95, wall: 19.6, kerb: 20.3, grate: 21.45, lip: 23.35, rail: 22.9, railHeight: 359.1 };
export const deck = 356;
const stands = 22.35, eyes = 1.66, pace = 4.42, hurry = 8.84;
// how far a walker leans out, and how far the feet then go towards the lip.
const tilt = 0.62, forward = 0.62;

export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const damp = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);
export const turn = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

// the walk starts above the towers of the financial district.
export const start = Math.atan2(-895 - axis[0], -(-791 - axis[1]));

export function arrive(angle = start) {
  const p = {
    kind: "tower", angle: turn(angle), look: 0, pitch: -0.2, wide: 1, way: 0, lean: 0, body: 0,
    stride: 0, trod: 0, steps: 0, walked: 0, round: 0, laps: 0, time: 0, speed: 0, throttle: 0, cruise: false, docked: false,
    x: 0, z: 0, heading: 0, feet: stands, eye: [0, 0, 0],
  };
  place(p);
  return p;
}

// a place on the rim, so many metres from the middle of the tower.
export const around = (angle, radius) => [axis[0] + Math.sin(angle) * radius, axis[1] - Math.cos(angle) * radius];

export const leaning = (p) => p.lean * p.lean * (3 - 2 * p.lean);
export const slope = (p) => leaning(p) * tilt;

function place(p) {
  const lean = slope(p);
  p.feet = stands + leaning(p) * forward;
  [p.x, p.z] = around(p.angle, p.feet);
  const [x, z] = around(p.angle, p.feet + Math.sin(lean) * eyes);
  p.eye[0] = x;
  p.eye[1] = ledge.floor + Math.cos(lean) * eyes;
  p.eye[2] = z;
  p.heading = turn(p.angle + p.look);
}

// where the eyes look up or down. who leans out sees the ground without a hand on the mouse.
export const sightline = (p) => clamp(p.pitch - leaning(p) * 0.62, -1.5, 1.1);

export function glance(p, dx, dy) {
  // a long lens turns more slowly.
  const fine = 0.35 + 0.65 * p.wide;
  p.look = turn(p.look + dx * 0.0042 * fine);
  p.pitch = clamp(p.pitch - dy * 0.0036 * fine, -1.5 + leaning(p) * 0.62, 1.1);
}

// one is the eye itself, and a smaller part of it is a lens.
export function zoom(p, factor) {
  p.wide = clamp(p.wide * factor, 0.24, 1);
}

export function advance(p, { walk = 0, lean = false, fast = false }, dt) {
  p.time += dt;
  p.lean = clamp(p.lean + (lean ? dt / 0.6 : -dt / 0.5), 0, 1);
  // a walker who hangs over the edge stands still.
  const goal = clamp(walk, -1, 1) * (fast ? hurry : pace) * (1 - clamp(p.lean * 3, 0, 1));
  const before = p.way;
  p.way = damp(p.way, goal, goal ? 9 : 20, dt);
  if (!goal && Math.abs(p.way) < 0.01) p.way = 0;
  // the mean of both ends gives the same way at any number of frames.
  const step = (before + p.way) * 0.5 * dt;
  p.angle = turn(p.angle + step / stands);
  p.walked += Math.abs(step);
  // a lap counts in one direction, so a walk back takes it away again.
  p.round += step / stands;
  if (Math.abs(p.round) >= 2 * Math.PI) {
    p.laps++;
    p.round = 0;
  }
  p.speed = Math.abs(p.way);
  p.throttle = p.speed / hurry;
  // whoever goes faster takes longer steps. each foot that lands counts once.
  const pair = 1.2 + 0.38 * p.speed, phase = (step / pair) * 2 * Math.PI;
  p.stride += phase;
  p.trod += Math.abs(phase);
  p.steps = Math.floor(p.trod / Math.PI);
  // the body turns to the way it goes, and otherwise to where the eyes look, but never into the wall.
  const aim = p.speed > 0.15 ? Math.sign(p.way) * 1.15 : clamp(p.look, -0.9, 0.9) * (1 - leaning(p));
  p.body = damp(p.body, aim, 9, dt);
  place(p);
  return p;
}

const points = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
// heading nought is east.
export const bearing = (heading) => (((heading * 180) / Math.PI + 90) % 360 + 360) % 360;
export const compass = (heading) => points[Math.round(bearing(heading) / 45) % 8];

export const metres = (length) => length < 995 ? Math.round(length / 5) * 5 + " m" : (length / 1000).toFixed(length < 9950 ? 1 : 0) + " km";

// the sight that is closest to the middle of the view. held is the one that shows now: it stays until another
// one is clearly closer, so a label never flickers between two towers.
export function sighted(sights, p, heading, pitch, cone, held) {
  let best = null, least = cone;
  const [x, y, z] = p.eye;
  for (const sight of sights) {
    const dx = sight.x - x, dz = sight.z - z, far = Math.hypot(dx, dz);
    const way = Math.atan2(dx, -dz);
    // the tower itself stands behind the walker.
    if (Math.abs(turn(way - p.angle)) > 1.5) continue;
    const up = Math.atan2(sight.y - y, far);
    // a step to the side is shorter when the eyes look down.
    let off = Math.hypot(turn(way - heading) * Math.cos((up + pitch) / 2), up - pitch);
    if (sight === held) off *= 0.72;
    if (off < least) {
      least = off;
      best = sight;
    }
  }
  return best;
}
