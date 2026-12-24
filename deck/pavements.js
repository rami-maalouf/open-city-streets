// the pavements of a neighborhood: a kerb and a top that follow the ground, and round
// corners where streets meet. the shader draws their flags, their paint and their ramps, see
// walkOn in deck/street-look.js, so they need no more points than the road beside them.
import { corner, straight } from "./street-map.js";

// how deep a pavement is, and how high its parts stand in metres above the ground. the foot
// of the kerb is hidden below the road.
export const depth = 4.4;
const road = 0.12, foot = -0.02, top = 0.285, back = 0.25;
export const topAt = (inside) => top + ((back - top) * inside) / depth;

// where the kerb and the back of one side of a street start, in metres from the point that
// the street leaves. arms are all the streets that leave this point, each with its angle and
// half its width.
export function startOf(arms, arm, side) {
  const turn = 2 * Math.PI;
  let next = null, angle = turn;
  for (const other of arms) {
    const between = ((((other.angle - arm.angle) * side) % turn) + turn) % turn;
    if (other !== arm && between < angle) [next, angle] = [other, between];
  }
  if (!next) return { kerb: 0, back: 0 };
  // a street that goes on or bends meets itself on the line between its two parts.
  if (angle > Math.PI || Math.cos(angle) < -straight || next.r === arm.r) {
    const lean = Math.max(-1, Math.tan((Math.PI - angle) / 2));
    return { kerb: arm.half * lean, back: (arm.half + depth) * lean };
  }
  const meet = (beside) => (next.half + beside + (arm.half + beside) * Math.cos(angle)) / Math.sin(angle);
  const reach = corner / Math.sin(angle);
  return { kerb: meet(0) + reach, back: meet(depth), next, reach };
}

// height(x, z) is the ground, and armsAt(x, z) names the streets that leave a point.
export function pavements(height, armsAt) {
  const on = ([x, z], up) => [x, height(x, z) + up, z, up - road];

  // the round corner between a street and the next one, on the curve that the map draws: it
  // comes as near to one kerb as it leaves the other.
  function round(x, z, arm, side, { next, reach, kerb, back: far }, face) {
    const [u, v, s, t] = [arm, next].flatMap(({ angle }) => [Math.cos(angle), Math.sin(angle)]);
    const spot = (along, aside) => [x + u * along - v * side * aside, z + v * along + u * side * aside];
    const [px, pz] = spot(kerb - reach, arm.half), rest = on(spot(far, arm.half + depth), back);
    const rim = [0, 1, 2, 3, 4].map((n) => {
      const a = reach * (1 - Math.sin((n * Math.PI) / 8)), b = reach * (1 - Math.cos((n * Math.PI) / 8));
      return [px + u * a + s * b, pz + v * a + t * b];
    });
    const edge = rim.map((point) => on(point, top));
    for (let i = 1; i < rim.length; i++) face(on(rim[i - 1], foot), on(rim[i], foot), edge[i], edge[i - 1]);
    face(edge[0], edge[1], edge[2], rest);
    face(edge[2], edge[3], edge[4], rest);
  }

  // the two sides of the piece k of road r. face(a, b, c, d) takes four points, each with
  // its metres above the road after its place. returns the metres at both ends of the piece
  // where a corner takes the place of its kerbs.
  return function pave([r, k], [a, b, c, d], half, face) {
    const length = Math.hypot(c - a, d - b), u = (c - a) / length, v = (d - b) / length, count = Math.ceil(length / 10), step = length / count;
    // the road is straight between two of its points, and its kerb must be so too.
    function beside(s, q) {
      const from = Math.min(Math.max(Math.floor(s / step), 0), count - 1) * step, part = (s - from) / step;
      const ground = (at) => height(a + u * at - v * q, b + v * at + u * q);
      const level = ground(from) * (1 - part) + ground(from + step) * part;
      return (up) => [a + u * s - v * q, level + up, b + v * s + u * q, up - road];
    }
    const ends = [[a, b], [c, d]].map(([x, z], n) => {
      const arms = armsAt(x, z);
      return { x, z, arms, arm: arms.find((arm) => arm.r === r && arm.k === k), way: n ? -1 : 1 };
    });
    const inset = [0, 0];
    for (const side of [-1, 1]) {
      const [from, to] = ends.map(({ x, z, arms, arm, way }, n) => {
        const start = startOf(arms, arm, side * way);
        inset[n] = Math.max(inset[n], start.kerb);
        // a corner belongs to the street on its right, or to the only one with a pavement.
        if (start.next && (side * way > 0 || !start.next.paved)) round(x, z, arm, side * way, start, face);
        return start;
      });
      const inner = Array.from({ length: count + 1 }, (_, n) => n * step)
        .filter((s) => s > Math.max(from.kerb, from.back) + 0.5 && s < length - Math.max(to.kerb, to.back) - 0.5);
      const cuts = [[from.kerb, from.back], ...inner.map((s) => [s, s]), [length - to.kerb, length - to.back]];
      if (cuts[0][0] >= cuts.at(-1)[0]) continue;
      let last = null;
      for (const [s, t] of cuts) {
        const kerb = beside(s, side * half), line = [kerb(foot), kerb(top), beside(t, side * (half + depth))(back)];
        if (last) {
          face(last[0], line[0], line[1], last[1]);
          face(last[1], line[1], line[2], last[2]);
        }
        last = line;
      }
    }
    return inset;
  };
}
