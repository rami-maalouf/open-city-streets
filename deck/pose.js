// bend a skeleton. the graphics card bends everybody who just walks or stands, from a table
// of poses that is made here once. people close by also look around, change from one move
// into the next, wave, stumble and stand on a kerb. they get a pose of their own each frame.
import { joints, poses } from "./people/cast.js";

export const bones = 26;
export const bone = Object.fromEntries(
  ("hips spine back chest neck head leftCollar leftArm leftElbow leftHand leftFingers leftThumb rightCollar rightArm " +
    "rightElbow rightHand rightFingers rightThumb leftThigh leftKnee leftFoot leftToes rightThigh rightKnee rightFoot rightToes")
    .split(" ").map((name, i) => [name, i]),
);
const parents = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 9, 9, 3, 12, 13, 14, 15, 15, 0, 18, 19, 20, 0, 22, 23, 24];
const skeletons = Object.fromEntries(Object.entries(joints).map(([kind, list]) => [kind, Float32Array.from(list.flat())]));

// a pose is a quaternion for each bone, how far it has turned since the body stood with its
// arms out, and then the place of the hips.
const wide = 4 * bones + 3;
let table;

// the file holds one channel after the other, each as its changes from pose to pose.
export function readPoses(bytes) {
  const half = poses * wide;
  table = new Int16Array(half);
  for (let c = 0; c < wide; c++)
    for (let i = 0, sum = 0; i < poses; i++) {
      const at = c * poses + i;
      sum += ((bytes[half + at] << 24) >> 16) | bytes[at];
      table[i * wide + c] = sum;
    }
}

// one pose is mixed at a time, in here.
const turns = new Float32Array(4 * bones), hips = new Float32Array(3), places = new Float32Array(3 * bones);

export function begin() {
  turns.fill(0);
  hips.fill(0);
}

// a share of the pose at a row of the table. rows between two poses are a mix of both.
export function mix(row, share) {
  const low = Math.floor(row), part = row - low;
  lay(low, share * (1 - part));
  if (part) lay(low + 1, share * part);
}

function lay(row, share) {
  const from = row * wide, step = share / 2047;
  for (let b = 0; b < 4 * bones; b += 4) {
    const w = table[from + b], x = table[from + b + 1], y = table[from + b + 2], z = table[from + b + 3];
    // the same turn can be written in two ways. mix the ones that agree.
    const by = turns[b] * w + turns[b + 1] * x + turns[b + 2] * y + turns[b + 3] * z < 0 ? -step : step;
    turns[b] += by * w;
    turns[b + 1] += by * x;
    turns[b + 2] += by * y;
    turns[b + 3] += by * z;
  }
  for (let k = 0; k < 3; k++) hips[k] += (table[from + 4 * bones + k] * share) / 1000;
}

// put the finished pose into eight numbers for each bone: how it turns, and how far that
// moves it. the hips stand where the pose says, and every joint at the end of its parent.
export function write(kind, out, to) {
  const joint = skeletons[kind];
  for (let b = 0; b < bones; b++, to += 8) {
    const i = 4 * b, j = 3 * b;
    const size = 1 / Math.hypot(turns[i], turns[i + 1], turns[i + 2], turns[i + 3]);
    const w = (turns[i] *= size), x = (turns[i + 1] *= size), y = (turns[i + 2] *= size), z = (turns[i + 3] *= size);
    if (b) {
      const p = parents[b], r = 4 * p, s = 3 * p;
      reach(turns[r], turns[r + 1], turns[r + 2], turns[r + 3], joint[j] - joint[s], joint[j + 1] - joint[s + 1], joint[j + 2] - joint[s + 2]);
      for (let k = 0; k < 3; k++) places[j + k] = places[s + k] + end[k];
    } else places.set(hips);
    reach(w, x, y, z, joint[j], joint[j + 1], joint[j + 2]);
    out[to] = x;
    out[to + 1] = y;
    out[to + 2] = z;
    out[to + 3] = w;
    for (let k = 0; k < 3; k++) out[to + 4 + k] = places[j + k] - end[k];
  }
}

const end = new Float32Array(3);
function reach(w, x, y, z, a, b, c) {
  const u = 2 * (y * c - z * b), v = 2 * (z * a - x * c), t = 2 * (x * b - y * a);
  end[0] = a + w * u + y * t - z * v;
  end[1] = b + w * v + z * u - x * t;
  end[2] = c + w * t + x * v - y * u;
}
