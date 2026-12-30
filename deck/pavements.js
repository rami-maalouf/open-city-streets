// the pavements of a neighborhood: a kerb and a top that follow the ground, and round
// corners where streets meet. the shader draws their flags, their paint and their ramps, see
// walkOn in deck/street-look.js. only turns and changes in width need extra samples.
import { corner, extraWidth, reachOf, straight, taper, taperCuts } from "./street-map.js";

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
  const continues = Math.cos(angle) < -straight;
  if (angle > Math.PI || continues || next.r === arm.r) {
    const lean = Math.max(-1, Math.tan((Math.PI - angle) / 2));
    // two continuing kerbs must meet on the same bisector, even when a lane begins.
    const half = continues && !next.raised ? Math.max(arm.half, next.half) : arm.half;
    return { kerb: half * lean, back: (half + depth) * lean, extra: half - arm.half };
  }
  const meet = (beside) => (next.half + beside + (arm.half + beside) * Math.cos(angle)) / Math.sin(angle);
  const reach = corner / Math.sin(angle);
  return { kerb: meet(0) + reach, back: meet(depth), next, reach };
}

// a single description of the two joints for the pavement, the road and the wheels.
export function pavementPlan(armsAt, [r, k], [a, b, c, d]) {
  const ends = [[a, b], [c, d]].map(([x, z], n) => {
    const arms = armsAt(x, z), arm = arms.find((arm) => arm.r === r && arm.k === k), way = n ? -1 : 1;
    const left = startOf(arms, arm, -way), right = startOf(arms, arm, way);
    // where a turn opens a gap between strips, the widest arm lays one apron.
    const turns = arms.length > 2 || Math.min(left.kerb, right.kerb) < -0.35;
    const cap = turns && arms.reduce((best, a) => a.paved && (!best || a.half > best.half) ? a : best, null) === arm;
    return { x, z, arm, way, left, right, cap };
  });
  // on a short block the opposite corner can take up much of the straight run.
  const length = Math.hypot(c - a, d - b);
  const extra = ["left", "right"].map((side) => {
    const [from, to] = ends.map((end) => end[side]);
    const room = length - (from.next ? from.kerb : 0) - (to.next ? to.kerb : 0);
    return taper(from.extra ?? 0, to.extra ?? 0, room);
  });
  const reach = Math.max(reachOf(extra[0]), reachOf(extra[1]));
  return { ends, extra, reach };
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
  return function pave(piece, line, half, face, plan = pavementPlan(armsAt, piece, line)) {
    const [a, b, c, d] = line;
    const { ends, extra } = plan;
    const length = Math.hypot(c - a, d - b), u = (c - a) / length, v = (d - b) / length, count = Math.ceil(length / 10), step = length / count;
    // the road is straight between two of its points, and its kerb must be so too.
    function beside(s, q) {
      const from = Math.min(Math.max(Math.floor(s / step), 0), count - 1) * step, part = (s - from) / step;
      const ground = (at) => height(a + u * at - v * q, b + v * at + u * q);
      const level = ground(from) * (1 - part) + ground(from + step) * part;
      return (up) => [a + u * s - v * q, level + up, b + v * s + u * q, up - road];
    }
    const inset = [0, 0];
    for (const side of [-1, 1]) {
      if (plan.median?.has(side)) continue;
      const [from, to] = ends.map(({ x, z, arm, way, left, right }, n) => {
        const start = side < 0 ? left : right;
        inset[n] = Math.max(inset[n], start.kerb);
        // a corner belongs to the street on its right, or to the only one with a pavement.
        if (start.next && (side * way > 0 || !start.next.paved)) round(x, z, arm, side * way, start, face);
        return start;
      });
      if (from.kerb + to.kerb >= length) continue;
      const code = extra[+(side > 0)], inner = Array.from({ length: count + 1 }, (_, n) => n * step);
      // the curved part needs closer samples than a straight kerb on the same ground.
      if (code) {
        inner.push(...taperCuts(code, length));
        inner.sort((a, b) => a - b);
      }
      const within = inner.filter((s, i) => s > Math.max(from.kerb, from.back) + 0.5 && s < length - Math.max(to.kerb, to.back) - 0.5 &&
        (!i || s - inner[i - 1] > 0.05));
      const cuts = [[from.kerb, from.back, from.extra ?? 0],
        ...within.map((s) => [s, s, extraWidth(code, s, length)]),
        [length - to.kerb, length - to.back, to.extra ?? 0]];
      let last = null;
      for (const [s, t, extra] of cuts) {
        const kerb = beside(s, side * (half + extra)), line = [kerb(foot), kerb(top), beside(t, side * (half + extra + depth))(back)];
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
