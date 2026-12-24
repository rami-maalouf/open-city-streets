// the things that move by themselves: cars, planes, a person with the camera behind them.
//
// picture.js adds up a few frames and has to know where each point was in the frame before.
// for the street the camera alone tells it. everything else says here where its box stands.
import { Matrix4, Vector3 } from "./three.js";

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
export const eye = new Vector3();
// x, y and z are its middle on the road, dx and dz the way that it points. long and wide are half of its size and a
// quarter of a metre more: a body that is closer than the near plane is cut open, and the wheels show again.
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
  // what stands still moves like the street, and the picture knows that way already.
  if (seen.now.every((v, i) => v === seen.before[i])) return;
  const at = 24 * moving.count++;
  moving.boxes.set(seen.now, at);
  moving.boxes.set(seen.before, at + 12);
}

// the picture is cut into tiles, and each tile knows the nearest boxes that it may show, so
// that a pixel asks a few of them and not all.
export const across = 24, down = 14, most = 4;

const box = new Matrix4(), before = new Matrix4(), inside = new Matrix4(), view = new Matrix4();
// the eight corners of a box on the screen. two corners of an edge differ in one bit, and nought is the corner itself.
const corners = new Float64Array(24), edges = [0, 1, 2, 4], closest = 0.05;
const read = (matrix, from) => {
  // the box before this one has left numbers in the last row.
  const { elements: e } = matrix.identity();
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) e[4 * i + k] = moving.boxes[from + 4 * i + k];
    e[12 + i] = moving.boxes[from + 4 * i + 3];
  }
};

// now and before are the lenses of this picture and of the last one: from the world to a
// place on the screen, all from nought to one. rides gets six rows of four numbers for each
// box: three tell where a place on the screen lies in the box, three where that was in the
// last picture. who gets the boxes of each tile.
export function spread(now, past, rides, who) {
  who.fill(-1);
  const seen = [];
  for (let b = 0; b < moving.count; b++) {
    read(box, 24 * b);
    read(before, 24 * b + 12);
    const { elements: e } = view.multiplyMatrices(now.lens, box);
    for (let i = 0; i < 8; i++) {
      const a = i & 1 ? 1 : -1, c = i & 2 ? 1 : -1, d = i & 4 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const row = k < 2 ? k : 3;
        corners[3 * i + k] = e[row] * a + e[4 + row] * c + e[8 + row] * d + e[12 + row];
      }
    }
    // the corners before the eye, and the places where an edge goes behind it. a thing that is fully behind shows
    // nowhere. it must not take a place in the tiles, because each of them has only a few.
    let left = Infinity, right = -Infinity, low = Infinity, high = -Infinity;
    for (let i = 0; i < 8; i++)
      for (const bit of edges) {
        const from = 3 * i, to = 3 * (i ^ bit), v = corners[from + 2], w = corners[to + 2];
        if (v <= closest || (bit && w > closest)) continue;
        const t = bit ? (v - closest) / (v - w) : 0, deep = v + (w - v) * t;
        const x = (corners[from] + (corners[to] - corners[from]) * t) / deep;
        const y = (corners[from + 1] + (corners[to + 1] - corners[from + 1]) * t) / deep;
        left = Math.min(left, x);
        right = Math.max(right, x);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
    if (right < 0 || left > 1 || high < 0 || low > 1) continue;
    seen.push({ b, left, right, low, high, away: e[15] });
    const rows = [inside.copy(box).invert().multiply(now.inverse).elements, before.premultiply(past.lens).multiply(inside).elements];
    [0, 1, 2, 0, 1, 3].forEach((row, i) => {
      for (let k = 0; k < 4; k++) rides[24 * b + 4 * i + k] = rows[i < 3 ? 0 : 1][4 * k + row];
    });
  }
  seen.sort((a, b) => a.away - b.away);
  // the edge of a box may need the sample beside it.
  const near = 0.004, tile = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
  for (const { b, left, right, low, high } of seen)
    for (let y = tile(low - near, down); y <= tile(high + near, down); y++)
      for (let x = tile(left - near, across); x <= tile(right + near, across); x++) {
        // only in this tile. a search in the whole list goes on through all full tiles after it.
        for (let free = most * (y * across + x), end = free + most; free < end; free++) if (who[free] < 0) { who[free] = b; break; }
      }
  return seen.length > 0;
}
