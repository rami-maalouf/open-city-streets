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
  // whether the thing has got another shape since the last frame.
  bent: new Uint8Array(capacity),
  // whose box it is, with its place in this frame, in the last one and in the one before that.
  things: [],
  // whether it is as wide and as long as a car.
  cars: new Uint8Array(capacity),
  // which of them is the own car, or less than nought when it stands.
  own: -1,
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

const box = new Matrix4(), before = new Matrix4(), inside = new Matrix4(), view = new Matrix4();
function put(at, { elements: e }, [x, y, z], [w, h, d]) {
  for (let i = 0; i < 3; i++) {
    moving.boxes[at + i] = e[i] * w;
    moving.boxes[at + 4 + i] = e[4 + i] * h;
    moving.boxes[at + 8 + i] = e[8 + i] * d;
    moving.boxes[at + 3 + 4 * i] = e[i] * x + e[4 + i] * y + e[8 + i] * z + e[12 + i];
  }
}
// matrix places the thing in the world, centre and half size are metres of its own. a thing that has just been bent
// does not look like itself in the last picture any more, so that one has nothing to say about it. a body on springs
// leans, but its box stands level on the road: the road behind a car that speeds up would lie in a box that leans, and
// move with the car. it gives back the number of the box, or less than nought when the thing stands.
export function follow(thing, matrix, centre, half, bent = false, stands = matrix) {
  if (moving.count === capacity) return -1;
  let seen = last.get(thing);
  if (!seen) last.set(thing, (seen = { frame: -9, now: new Matrix4(), before: new Matrix4(), older: new Matrix4() }));
  if (seen.frame !== moving.frame) {
    seen.older.copy(seen.before);
    seen.before.copy(seen.now);
  }
  seen.now.copy(matrix);
  if (seen.frame < moving.frame - 1) seen.older.copy(seen.before.copy(matrix));
  seen.frame = moving.frame;
  // what stands still moves like the street, and the picture knows that way already.
  if (!bent && seen.now.equals(seen.before)) return -1;
  moving.bent[moving.count] = bent;
  moving.things[moving.count] = seen;
  moving.cars[moving.count] = half[0] > 0.8 && half[2] > 1.5;
  const at = 24 * moving.count++;
  put(at, stands, centre, half);
  put(at + 12, stands === matrix ? seen.before : before.copy(matrix).invert().premultiply(seen.before).multiply(stands), centre, half);
  return moving.count - 1;
}

// the picture is cut into tiles, and each tile knows the nearest boxes that it may show, so
// that a pixel asks a few of them and not all. a second table says it of the last picture.
export const across = 48, down = 27, most = 4;

const read = (matrix, from) => {
  // the box before this one has left numbers in the last row.
  const { elements: e } = matrix.identity();
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 3; k++) e[4 * i + k] = moving.boxes[from + 4 * i + k];
    e[12 + i] = moving.boxes[from + 4 * i + 3];
  }
};

// a car makes the road around it dark. it reaches so many of its half sides to the left and right, up
// to this height, and to the front and back. what stands higher beside it, such as another car, does not look the same
// from one place to the next, as a road does. from this many metres on nobody sees how the darkness moves.
export const shade = [1.9, -0.7, 1.4];
const clear = 32, body = [1, -1, 1, 1], road = [shade[0], -1.4, shade[1], shade[2]];
// the eight corners of a box before the camera. two corners of an edge differ in one bit.
const corners = new Float64Array(24), closest = 0.05;
const nowhere = () => ({ left: Infinity, right: -Infinity, low: Infinity, high: -Infinity });
const shows = (piece) => piece.right >= 0 && piece.left <= 1 && piece.high >= 0 && piece.low <= 1;
function stretch(piece, x, y) {
  if (x < piece.left) piece.left = x;
  if (x > piece.right) piece.right = x;
  if (y < piece.low) piece.low = y;
  if (y > piece.high) piece.high = y;
}
// widen the piece of the screen that shows a box, which the matrix brings there. it goes this many half sides to the left
// and right, from there up to here, and to the front and back.
function widen(piece, { elements: e }, [wide, under, over, long]) {
  let behind = 0;
  for (let i = 0; i < 8; i++) {
    const a = i & 1 ? wide : -wide, c = i & 2 ? over : under, d = i & 4 ? long : -long;
    const x = e[0] * a + e[4] * c + e[8] * d + e[12], y = e[1] * a + e[5] * c + e[9] * d + e[13], w = e[3] * a + e[7] * c + e[11] * d + e[15];
    corners[3 * i] = x;
    corners[3 * i + 1] = y;
    corners[3 * i + 2] = w;
    if (w > closest) stretch(piece, x / w, y / w);
    else behind++;
  }
  // a thing that is fully behind shows nowhere. it must not take a place in the tiles, because each of them has only a
  // few. of one that is partly behind, the places count where an edge goes behind the eye.
  if (behind === 0 || behind === 8) return;
  for (let i = 0; i < 8; i++)
    for (let bit = 1; bit < 8; bit *= 2) {
      const from = 3 * i, to = 3 * (i ^ bit), v = corners[from + 2], w = corners[to + 2];
      if (v <= closest || w > closest) continue;
      const t = (v - closest) / (v - w), deep = v + (w - v) * t;
      stretch(piece, (corners[from] + (corners[to] - corners[from]) * t) / deep, (corners[from + 1] + (corners[to + 1] - corners[from + 1]) * t) / deep);
    }
}

// now and before are the lenses of this picture and of the last one: from the world to a
// place on the screen, all from nought to one. rides gets nine rows of four numbers for each
// box: three tell where a place on the screen lies in the box, three where that was in the
// last picture, and three where a place of the last picture lay in the box of that time.
// who gets the boxes of each tile of this picture, and then those of the last one: four times
// its number, one more when the thing makes the road around it dark, and two more when it has
// just been bent. it gives back the number of the nearest box, or less than nought for none.
export const rows = 9, nobody = 65535;
// the boxes of the last picture. it still shows a thing that the game has taken away since then, such as a car around the
// eye, and what stood behind that has no past. in the last picture such a thing was at another place than everything now.
const shown = Array.from({ length: capacity }, () => ({ thing: null, box: new Matrix4() }));
const elsewhere = new Matrix4().set(0, 0, 0, -9, 0, 0, 0, -9, 0, 0, 0, 0, 0, 0, 0, 1);
let showed = 0;
export function spread(now, past, rides, who) {
  who.fill(nobody);
  const seen = [];
  for (let i = 0, b = moving.count; i < showed && b < capacity; i++) {
    const { thing, box: stood } = shown[i], there = nowhere();
    if (thing.frame !== moving.frame - 1) continue;
    widen(there, view.multiplyMatrices(past.lens, stood), body);
    if (!shows(there)) continue;
    seen.push({ here: nowhere(), there, away: view.elements[15], name: 4 * b });
    keep(rides, b, 6, inside.copy(stood).invert().multiply(past.inverse), 2);
    keep(rides, b++, 3, elsewhere, 3);
  }
  showed = moving.count;
  for (let b = 0; b < moving.count; b++) {
    read(box, 24 * b);
    read(before, 24 * b + 12);
    shown[b].thing = moving.things[b];
    shown[b].box.copy(box);
    const here = nowhere(), there = nowhere();
    widen(here, view.multiplyMatrices(now.lens, box), body);
    // the own car comes first. the box of somebody who lies on the road behind it can be nearer.
    const away = b === moving.own ? 0 : view.elements[15], dark = away < clear && moving.cars[b];
    if (dark) widen(here, view, road);
    widen(there, view.multiplyMatrices(past.lens, before), body);
    if (!shows(here) && !shows(there)) continue;
    seen.push({ here, there, away, name: 4 * b + (dark ? 1 : 0) + (moving.bent[b] ? 2 : 0) });
    keep(rides, b, 6, inside.copy(before).invert().multiply(past.inverse), 2);
    keep(rides, b, 0, inside.copy(box).invert().multiply(now.inverse), 2);
    keep(rides, b, 3, before.multiplyMatrices(view, inside), 3);
  }
  seen.sort((a, b) => a.away - b.away);
  for (const { here, there, name } of seen) {
    fill(who, 0, here, name);
    fill(who, across * down, there, name);
  }
  return seen.length ? seen[0].name >> 2 : -1;
}
// three rows of a matrix: the first two, and the third or the last one.
function keep(rides, b, from, { elements: m }, last) {
  const at = 4 * (rows * b + from);
  for (let k = 0; k < 4; k++) {
    rides[at + k] = m[4 * k];
    rides[at + 4 + k] = m[4 * k + 1];
    rides[at + 8 + k] = m[4 * k + last];
  }
}
// the edge of a box may need the sample beside it.
const near = 0.004, tile = (v, n) => Math.min(n - 1, Math.max(0, Math.floor(v * n)));
function fill(who, table, piece, name) {
  if (!shows(piece)) return;
  const from = tile(piece.left - near, across), to = tile(piece.right + near, across), top = tile(piece.high + near, down);
  for (let y = tile(piece.low - near, down); y <= top; y++)
    for (let x = from; x <= to; x++) {
      // only in this tile. a search in the whole list goes on through all full tiles after it.
      const first = most * (table + y * across + x);
      let free = first;
      while (free < first + most && who[free] !== nobody) free++;
      if (free === first + most) continue;
      // the box of a car fits it well, and the box of somebody who has fallen is wide. a place in both is a part of the car.
      for (; name & 1 && free > first && !(who[free - 1] & 1); free--) who[free] = who[free - 1];
      who[free] = name;
    }
}
