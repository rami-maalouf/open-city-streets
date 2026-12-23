// an open umbrella, made like a body of which every point hangs on the hand that holds it.
import * as T from "./three.js";
import { moves } from "./people/cast.js";
import { begin, bone, bones, jointAt, mix, write } from "./pose.js";

const panels = 8, rings = 3, round = 0.62;
// from the fist to the top, over the head of whoever holds it.
const shaft = new T.Vector3(-0.15, 0.9, -0.08), up = new T.Vector3(0, 1, 0);

// the points of an umbrella in the hand of a skeleton, in the numbers of a body. unit is one
// step of a place.
export function umbrella(kind, unit) {
  const lean = new T.Quaternion().setFromUnitVectors(up, shaft.clone().normalize()), top = shaft.length();
  const points = [], index = [];
  // a strip of quads between rows of points. share is how much of the colour of the cloth it takes.
  function strip(rows, shade, share) {
    for (const [j, row] of rows.entries()) for (const [i, [place, faces]] of row.entries()) {
      if (i && j) index.push(...[-1, 0, -row.length, -row.length, -row.length - 1, -1].map((k) => points.length + k));
      points.push({ place, faces, shade, share });
    }
  }
  const spot = (around, down, r = round) => new T.Vector3(r * Math.sin(down) * Math.cos(around), r * Math.cos(down), r * Math.sin(down) * Math.sin(around));
  const step = (2 * Math.PI) / panels;
  // each panel is stretched between two ribs, so it is round one way and flat the other way.
  for (let i = 0; i < panels; i++) strip(Array.from({ length: rings + 1 }, (_, j) => [0, 1].map((side) => {
    const down = (0.98 * j) / rings;
    return [spot((i + side) * step, down).add({ x: 0, y: top - round, z: 0 }), spot((i + 0.5) * step, down, 1)];
  })), 255, 255);
  for (const [r, from, to, shade] of [[0.007, 0, top + 0.05, 90], [0.015, -0.13, 0.05, 40]])
    strip([from, to].map((y) => [0, 1, 2, 3, 4].map((i) => [spot(i * Math.PI / 2, Math.PI / 2, r).setY(y), spot(i * Math.PI / 2, Math.PI / 2, 1)])), shade, 0);

  // where the hand holds it, seen from the body with its arms out.
  const out = new Float32Array(8 * bones), hand = 8 * bone.leftHand;
  begin();
  mix(moves.walkUmbrella[kind][0], 1);
  write(kind, out, 0);
  const turned = new T.Quaternion().fromArray(out, hand).normalize().invert(), moved = new T.Vector3().fromArray(out, hand + 4);
  const fist = new T.Vector3(...jointAt(bone.leftHand)).lerp(new T.Vector3(...jointAt(bone.leftFingers)), 0.6);
  return {
    points: points.length, index,
    spot: points.flatMap(({ place }) => [...place.applyQuaternion(lean).add(fist).sub(moved).applyQuaternion(turned).toArray().map((v) => Math.round(v / unit)), 9]),
    normal: points.flatMap(({ faces }) => [...faces.applyQuaternion(lean).applyQuaternion(turned).toArray().map((v) => Math.round(127 * v)), 0]),
    // the colour is in the points, like that of people down the avenue.
    uv: points.flatMap(({ shade, share }) => [257 * shade, shade + 256 * share]),
    bones: points.flatMap(() => [bone.leftHand, 0, 0, 0]),
    hold: points.flatMap(() => [255, 0, 0, 0]),
  };
}
