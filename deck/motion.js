// the things that move by themselves: cars, planes, a person with the camera behind them.
//
// picture.js adds up a few frames and has to know where each point was in the frame before.
// for the street the camera alone tells it. everything else says here where its box stands.
import * as T from "./three.js";

export const capacity = 160;

const last = new WeakMap();
export const moving = {
  frame: 0,
  count: 0,
  // for each box twelve numbers for this frame and twelve for the last one: its three
  // half axes and, in every fourth place, its centre.
  boxes: new Float32Array(capacity * 24),
};

// the eye of the chase camera is where the next car in a queue stands. a body has no inside, so only the wheels
// would show from in there. nobody draws a vehicle around the eye.
export const eye = new T.Vector3();
// x, y and z are its middle on the road, dx and dz the way that it points, long and wide half of its size.
export function aroundEye(x, y, z, dx, dz, long, wide) {
  const u = eye.x - x, v = eye.z - z;
  return Math.abs(u * dx + v * dz) < long && Math.abs(u * dz - v * dx) < wide && Math.abs(eye.y - y) < 3.2;
}

// matrix places the thing in the world, centre and half size are metres of its own.
export function follow(thing, matrix, [x, y, z], [w, h, d]) {
  if (moving.count === capacity) return;
  let seen = last.get(thing);
  if (!seen) last.set(thing, (seen = { frame: -9, now: new Float32Array(12), before: new Float32Array(12) }));
  const { elements: e } = matrix;
  if (seen.frame !== moving.frame) seen.before.set(seen.now);
  for (let i = 0; i < 3; i++) {
    seen.now[i] = e[i] * w;
    seen.now[4 + i] = e[4 + i] * h;
    seen.now[8 + i] = e[8 + i] * d;
    seen.now[3 + 4 * i] = e[i] * x + e[4 + i] * y + e[8 + i] * z + e[12 + i];
  }
  if (seen.frame < moving.frame - 1) seen.before.set(seen.now);
  seen.frame = moving.frame;
  const at = 24 * moving.count++;
  moving.boxes.set(seen.now, at);
  moving.boxes.set(seen.before, at + 12);
}
