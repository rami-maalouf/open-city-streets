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

// lay a share of a pose over some bones, whatever they do.
export function over(row, share, list) {
  const from = Math.round(row) * wide;
  for (const b of list) {
    const [w, x, y, z] = [0, 1, 2, 3].map((k) => table[from + 4 * b + k] / 2047);
    settle(b);
    add(b, w, x, y, z, share);
  }
}
// make room for a share of something else.
function settle(b) {
  const i = 4 * b, size = 1 / (Math.hypot(turns[i], turns[i + 1], turns[i + 2], turns[i + 3]) || 1);
  for (let k = 0; k < 4; k++) turns[i + k] *= size;
}
function add(b, w, x, y, z, share) {
  const i = 4 * b, by = turns[i] * w + turns[i + 1] * x + turns[i + 2] * y + turns[i + 3] * z < 0 ? -share : share;
  const rest = 1 - share;
  turns[i] = rest * turns[i] + by * w;
  turns[i + 1] = rest * turns[i + 1] + by * x;
  turns[i + 2] = rest * turns[i + 2] + by * y;
  turns[i + 3] = rest * turns[i + 3] + by * z;
}

// the turn of a body that first banks to its side, then pitches back and then looks around.
function euler(pitch, yaw, bank) {
  const a = Math.cos(pitch / 2), b = Math.sin(pitch / 2), c = Math.cos(yaw / 2), d = Math.sin(yaw / 2);
  const e = Math.cos(bank / 2), f = Math.sin(bank / 2);
  return [a * c * e + b * d * f, b * c * e + a * d * f, a * d * e - b * c * f, a * c * f - b * d * e];
}
const times = ([a, b, c, d], [w, x, y, z]) => [
  a * w - b * x - c * y - d * z, a * x + b * w + c * z - d * y, a * y - b * z + c * w + d * x, a * z + b * y - c * x + d * w,
];

// turn the head, and the neck and the chest a little, on top of what they do. positive is to
// the left and up.
export function look(aside, up = 0) {
  for (const [b, share] of [[bone.chest, 0.12], [bone.neck, 0.5], [bone.head, 1]]) {
    const i = 4 * b;
    turns.set(times(euler(-up * share, aside * share, 0), turns.subarray(i, i + 4)), i);
  }
}

const side = (names, sign) => ({ sign, ...Object.fromEntries(names.map((name) => [name, bone[(sign > 0 ? "left" : "right") + name]])) });
const limbs = [1, -1].map((sign) => side(["Collar", "Arm", "Elbow", "Hand", "Fingers", "Thumb", "Thigh", "Knee", "Foot", "Toes"], sign));
// the arms of the resting body point out. this is how far, so that they can hang down.
const spread = 0.8;
const fade = (x) => Math.max(0, Math.min(1, x));

// a harmless fall. the hips fly and turn as the impact says, loose limbs lag behind them. on
// the ground the feet come in under the knees, and the weight goes from the hands to the feet.
export function tumble(kind, { height, pitch, roll, age, force, rise }, scale, seed) {
  const h = height / scale;
  const airborne = rise === 0 ? fade((h - 0.24) / 0.65) * fade(age * 10) : 0;
  const loose = airborne * (0.6 + 0.4 * force);
  const laidOut = fade(age * 10) * (1 - fade(rise / 0.78));
  const brace = Math.sin(Math.PI * rise), tilt = pitch + 0.48 * brace;
  const begun = fade(age * 3.3), share = begun * begun * (3 - 2 * begun) * fade((1 - rise) * 5);
  const root = euler(tilt, 0, roll);
  const set = (b, pitch, yaw = 0, bank = 0, rest) => {
    let q = times(root, euler(pitch, yaw, bank));
    if (rest) q = times(q, euler(0, 0, rest));
    settle(b);
    add(b, ...q, share);
  };
  const flies = fade(age * 10) * fade((1 - rise) * 5);
  hips[0] *= 1 - flies;
  hips[1] += (h - hips[1]) * flies;
  hips[2] *= 1 - flies;
  for (const b of [bone.hips, bone.spine, bone.back, bone.chest]) set(b, 0.039);
  for (const b of [bone.neck, bone.head]) set(b, 0.025, 0.28 * Math.sin(seed) * (1 - rise));
  for (const { sign, Collar, Arm, Elbow, Hand, Fingers, Thumb, Thigh, Knee, Foot, Toes } of limbs) {
    const wave = sign * Math.sin(seed + age * 6.3), bank = sign * (0.15 * laidOut + 0.28 * loose);
    const z = (0.785 + 0.033 * sign) * laidOut, down = (rise ? h : 0.9 - 0.73 * laidOut) - 0.087;
    const bend = Math.acos(fade(Math.hypot(z, down) / (0.848 * Math.cos(bank))));
    const angle = (rise ? -tilt : Math.PI * 0.5 * laidOut) - Math.atan2(z, down);
    const upper = (angle - bend) * (1 - airborne) + airborne * (-0.66 + 0.4 * wave);
    const lower = (angle + bend) * (1 - airborne) + airborne * (0.6 + 0.49 * wave);
    const foot = rise ? -tilt - Math.PI * 0.5 * (1 - fade(rise * 2.7)) : lower * airborne * 0.55;
    set(Thigh, upper, 0, bank);
    set(Knee, lower, 0, bank);
    set(Foot, foot);
    set(Toes, foot);
    const arm = 0.11 + loose * (0.86 * wave - 0.7) + 0.76 * brace;
    const elbow = arm - 0.31 - loose * (0.6 - 0.25 * wave);
    const splay = sign * (0.092 + 0.45 * (1 - rise) * (1 + brace) + loose * (0.62 + 0.2 * wave));
    set(Collar, 0.039);
    set(Arm, arm, 0, splay, -sign * spread);
    for (const b of [Elbow, Hand, Fingers, Thumb]) set(b, elbow, 0, splay * 0.56, -sign * spread);
  }
  // rest on whatever touches the ground first, the back or a shoe.
  place(kind);
  let low = 0;
  for (let b = 0; b < bones; b++) low = Math.min(low, places[3 * b + 1] - thick[b]);
  hips[1] -= low;
}
// how thick a body is around each joint.
const thick = [0.12, 0.12, 0.13, 0.13, 0.07, 0.1, ...Array(2).fill([0.06, 0.06, 0.05, 0.04, 0.03, 0.03]).flat(), ...Array(2).fill([0.09, 0.06, 0.07, 0.03]).flat()];

// the hips stand where the pose says, and every joint at the end of its parent.
function place(kind) {
  const joint = skeletons[kind];
  places.set(hips);
  settle(0);
  for (let b = 1; b < bones; b++) {
    settle(b);
    const p = parents[b], r = 4 * p, s = 3 * p, j = 3 * b;
    reach(turns[r], turns[r + 1], turns[r + 2], turns[r + 3], joint[j] - joint[s], joint[j + 1] - joint[s + 1], joint[j + 2] - joint[s + 2]);
    for (let k = 0; k < 3; k++) places[j + k] = places[s + k] + end[k];
  }
}
// where a joint of the finished pose is, in metres of the body.
export const jointAt = (b) => places.slice(3 * b, 3 * b + 3);

// put the finished pose into eight numbers for each bone: how it turns, and how far that
// moves it.
export function write(kind, out, to) {
  const joint = skeletons[kind];
  place(kind);
  for (let b = 0; b < bones; b++, to += 8) {
    const i = 4 * b, j = 3 * b;
    reach(turns[i], turns[i + 1], turns[i + 2], turns[i + 3], joint[j], joint[j + 1], joint[j + 2]);
    out[to] = turns[i + 1];
    out[to + 1] = turns[i + 2];
    out[to + 2] = turns[i + 3];
    out[to + 3] = turns[i];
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
