// a bridge for animals: earth, grass and spruces on two arches of concrete over the highway, see region/crossings.py.
import { mobile } from "./mobile.js";
import * as T from "./three.js";

const far = mobile ? 2600 : 5000;
const linear = (hex) => new T.Color(hex).toArray().map((v) => Math.round(255 * v));
const concrete = linear(0xb3aca0), shade = linear(0x8d877d), coping = linear(0xc9c3b6), wood = linear(0x7f7565), wire = linear(0x5d6265), bark = linear(0x5b4a3c);
const grass = [0x6d7247, 0x646b42, 0x777a50].map(linear), needles = [0x2f4434, 0x364b38, 0x2a3d30, 0x3d523c].map(linear);
const ease = (t) => ((t = Math.max(0, Math.min(1, t))), t * t * (3 - 2 * t));

export function crossing({ at: [x, z], way: [dx, dz], long, arches, half, high, foot }, { scene, height, shape, material }) {
  let group, steps;
  const crest = Math.max(...arches.map(Math.abs)) + half + 5, rise = 7.5;
  // along is how far to the west, right is how far to the north side of somebody who drives there.
  const spot = (along, right) => [x + dx * along - dz * right, z + dz * along + dx * right];
  // the earth lies level over the arches and comes down to the forest on both sides.
  const lift = (right) => high * (1 - ease((Math.abs(right) - crest) / (foot - crest)));
  // the inner height of an arch, or nothing where concrete stands on the ground.
  const under = (right) => {
    const t = Math.min(...arches.map((middle) => Math.abs(right - middle))) / half;
    return t < 1 ? rise * (1 - t ** 3.2) ** (1 / 2.4) : 0;
  };
  function* build() {
    const to = shape(), base = height(x, z), end = long / 2;
    const place = (along, right, y) => {
      const [u, v] = spot(along, right);
      return [u, y, v];
    };
    const top = (along, right) => {
      const [u, v] = spot(along, right), ground = height(u, v), high = lift(right);
      // where the earth is thin it hides below the ground around it.
      return high < 0.05 ? ground - 0.4 : Math.max(ground, base) + high;
    };
    // the profile from side to side. it has many points where an arch bends.
    const line = [];
    for (let s = -foot; s <= foot + 0.01; s += 4) line.push(s);
    for (const middle of arches) for (let k = 0; k <= 24; k++) line.push(middle - half * Math.cos((Math.PI * k) / 24));
    line.sort((a, b) => a - b);
    for (const [n, a] of line.entries()) {
      const b = line[n + 1];
      if (b === undefined || b - a < 0.02) continue;
      // the earth, in four strips so that it does not look like a table.
      for (let k = 0; k < 4; k++) {
        const [p, q] = [-end + (k * long) / 4, -end + ((k + 1) * long) / 4];
        to.quad(place(p, a, top(p, a)), place(q, a, top(q, a)), place(q, b, top(q, b)), place(p, b, top(p, b)), grass[(n * 5 + k * 3) % 3]);
      }
      const middle = (a + b) / 2, open = arches.some((m) => Math.abs(middle - m) < half);
      const low = (s) => (open ? base + under(s) : base - 3);
      if (lift(middle) > 0.3)
        for (const side of [-1, 1]) {
          const p = side * end, face = (s, y) => place(p, s, y), out = (s, y) => place(p + side * 0.25, s, y);
          to.quad(face(a, low(a)), face(a, top(p, a) + 0.1), face(b, top(p, b) + 0.1), face(b, low(b)), concrete);
          // a coping on the edge, and a ring of paler concrete around the arch.
          to.quad(out(a, top(p, a) - 0.35), out(a, top(p, a) + 0.25), out(b, top(p, b) + 0.25), out(b, top(p, b) - 0.35), coping);
          to.quad(face(a, top(p, a) + 0.25), out(a, top(p, a) + 0.25), out(b, top(p, b) + 0.25), face(b, top(p, b) + 0.25), coping);
          if (open) to.quad(out(a, low(a)), out(a, low(a) + 0.7), out(b, low(b) + 0.7), out(b, low(b)), coping);
        }
      if (open) to.quad(place(-end, a, low(a)), place(end, a, low(a)), place(end, b, low(b)), place(-end, b, low(b)), shade);
      if (n % 12 === 11) yield;
    }
    // the feet of the arches go down to the road.
    for (const middle of arches)
      for (const side of [-1, 1]) to.quad(place(-end, middle + side * half, base - 1), place(end, middle + side * half, base - 1), place(end, middle + side * half, base + 0.4), place(-end, middle + side * half, base + 0.4), shade);
    yield;
    // the high fence along both edges.
    for (const side of [-1, 1])
      for (let s = -foot + 6; s < foot - 6; s += 4) {
        const p = side * (end - 0.6), [a, b] = [spot(p, s), spot(p, s + 4)], y = top(p, s), on = top(p, s + 4);
        to.box(a, [dx, dz], 0.06, 0.06, y - 0.2, y + 2.4, wood);
        if (!mobile) for (const h of [0.4, 0.9, 1.4, 1.9, 2.35]) to.quad([a[0], y + h - 0.012, a[1]], [a[0], y + h + 0.012, a[1]], [b[0], on + h + 0.012, b[1]], [b[0], on + h - 0.012, b[1]], wire);
      }
    yield;
    // spruces. every tree has its own place, size and tone, and the same one on every visit.
    for (let k = 0; k < 64; k++) {
      const luck = (n) => Math.abs(Math.sin(k * 12.9898 + n * 78.233 + long) * 43758.5453) % 1;
      const s = -foot + 8 + (2 * foot - 16) * luck(1), p = (luck(2) - 0.5) * (long - 7), tall = 3.4 + 6.4 * luck(3) ** 1.5, y = top(p, s), here = spot(p, s), tone = needles[Math.floor(4 * luck(4))];
      to.round(here, y - 0.2, y + 0.24 * tall, 0.1 + 0.012 * tall, 0.09, bark, 5);
      for (const [from, till, wide] of [[0.12, 0.5, 0.2], [0.32, 0.74, 0.15], [0.56, 1, 0.1]]) to.round(here, y + from * tall, y + till * tall, wide * tall, 0.02, tone, 7);
      if (k % 16 === 15) yield;
    }
    group = to.mesh(material);
    group.castShadow = group.receiveShadow = true;
    group.name = "animal bridge";
  }
  function dispose() {
    group?.removeFromParent();
    group?.geometry.dispose();
    group = steps = undefined;
  }
  return {
    busy: () => !!steps,
    dispose,
    update(p, hour, deadline) {
      const away = Math.hypot(p.x - x, p.z - z);
      if (away > far + 300) return dispose();
      if (group || away > far) return;
      steps ??= build();
      while (performance.now() < deadline) if (steps.next().done) break;
      if (!group) return;
      steps = undefined;
      scene.add(group);
    },
  };
}
