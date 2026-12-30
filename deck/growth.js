// grow one tree from the numbers of its species: a trunk with limbs, clumps of leaves on
// branches of their own, and bark around all of it. y is up, lengths are metres, the foot
// of the trunk stands at the origin. the same numbers always grow the same tree.

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const times = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => times(a, 1 / (Math.hypot(...a) || 1));
const mix = (a, b, t) => a + (b - a) * t;
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const golden = 2.39996;
const up = [0, 1, 0];

// two directions that stand square to a third.
function frame(way) {
  const side = unit(cross(Math.abs(way[1]) > 0.94 ? [1, 0, 0] : up, way));
  return [side, cross(way, side)];
}

// read a list of [place, value] pairs like a curve.
function along(curve, t) {
  for (let i = 1; i < curve.length; i++) {
    const [a, u] = curve[i - 1], [b, v] = curve[i];
    if (t <= b) return mix(u, v, Math.max(0, (t - a) / (b - a)));
  }
  return curve.at(-1)[1];
}

// a limb is a bent line that gets thinner. rise turns it towards the light, or down.
function limb(from, way, length, thick, { steps, wander, rise = 0, thin = 0.16 }, random) {
  const points = [from], widths = [thick];
  let at = from;
  for (let i = 1; i <= steps; i++) {
    way = unit([
      way[0] + (random() - 0.5) * wander,
      way[1] + (random() - 0.5) * wander + rise / steps,
      way[2] + (random() - 0.5) * wander,
    ]);
    at = add(at, way, length / steps);
    points.push(at);
    widths.push(thick * mix(1, thin, (i / steps) ** 0.8));
  }
  const place = (t) => {
    const k = Math.min(steps - 1, Math.floor(t * steps)), f = t * steps - k;
    return { at: blend(points[k], points[k + 1], f), way: unit(add(points[k + 1], points[k], -1)), thick: mix(widths[k], widths[k + 1], f) };
  };
  return { points, widths, length, place };
}

// the outline of the crown, with the hollows and shoulders that every real one has.
function outline({ height, crown: { base, radius, shape, uneven = 1 } }, random) {
  const phase = Array.from({ length: 3 }, () => random() * 7);
  const wide = (y, a) => {
    const t = (y - base) / (height - base);
    if (t < 0 || t > 1) return 0;
    const lobes = 0.1 * Math.sin(2 * a + phase[0] + 4 * t) + 0.09 * Math.sin(3 * a + phase[1] - 5 * t) + 0.07 * Math.sin(5 * a + phase[2] + 9 * t);
    return radius * along(shape, t) * (1 + lobes * uneven);
  };
  // how far a straight line runs from a place inside before it leaves the crown.
  const reach = (from, way) => {
    const pace = radius / 12;
    let far = 0;
    for (let i = 1; i < 60; i++) {
      const p = add(from, way, i * pace);
      if (p[1] > height || Math.hypot(p[0], p[2]) > wide(Math.max(base, p[1]), Math.atan2(p[2], p[0]))) break;
      far = i * pace;
    }
    return far;
  };
  return { wide, reach };
}

function stem({ length, thick, lean, wander, thin }, random) {
  const way = unit([(random() - 0.5) * lean, 1, (random() - 0.5) * lean]);
  return limb([0, -0.25, 0], way, length + 0.25, thick, { steps: 7, wander, rise: 0.5, thin }, random);
}

// a tree with a leader keeps one stem to the top. without one the stem dissolves into its
// highest limbs.
function branching(kind, random) {
  const { trunk, limbs, crown } = kind;
  const { wide, reach } = outline(kind, random), middle = stem(trunk, random);
  const arms = [], turn = random() * 7;
  for (let i = 0; i < limbs.count; i++) {
    const t = i / (limbs.count - 1);
    const start = middle.place(mix(limbs.from, limbs.to, t ** (limbs.crowding ?? 1)));
    const a = turn + i * golden + (random() - 0.5) * 0.7;
    const lean = mix(limbs.low, limbs.high, t) + (random() - 0.5) * 0.24;
    const way = [Math.sin(lean) * Math.cos(a), Math.cos(lean), Math.sin(lean) * Math.sin(a)];
    // aim a little higher than the outline when the limb will bend down again.
    const free = reach(start.at, unit([way[0], way[1] + limbs.rise * 0.5, way[2]]));
    const length = Math.max(crown.radius * 0.16, free * (limbs.length ?? 0.88) * (0.9 + random() * 0.2));
    const thick = Math.min(start.thick * 0.72, trunk.thick * 0.55 * (length / crown.radius) ** 0.7);
    arms.push(limb(add(start.at, way, -start.thick * 0.4), way, length, thick, { steps: 5, ...limbs }, random));
  }
  const wood = [{ ...middle, level: 0 }, ...arms.map((arm) => ({ ...arm, level: 1 }))];
  return { wood, sprays: kind.clumps ? clumps(kind, middle, arms, wood, wide, random) : garland(kind, arms, random) };
}

// turn the face of a spray to the sky and outwards, never exactly.
function facing({ sky, wild }, out, away, random) {
  const wish = add(add(away, up, sky), [random() - 0.5, random() - 0.5, random() - 0.5], 2 * wild);
  return unit(add(wish, out, -dot(wish, out)));
}
const heart = ({ crown, height }) => [0, mix(crown.base, height, 0.4), 0];

// leaves live in clumps, most of them at the outline of the crown where the light is, with
// air between them. each clump gets a branch from the nearest older wood, and the sprays
// lie on it like shingles.
function clumps(kind, middle, arms, wood, wide, random) {
  const { crown, height, leaves, clumps: { count, size, flat, deep = 0.25, apart = 0.62 } } = kind;
  const list = [], sprays = [], centre = heart(kind);
  for (let tries = 0; list.length < count && tries < 6000; tries++) {
    const y = mix(crown.base + size * flat * 0.6, height - size * flat, random()), a = random() * Math.PI * 2;
    const big = size * (0.7 + 0.6 * random()), edge = wide(y, a) - big * 0.7 - leaves.size * 0.35, r = crown.radius * Math.sqrt(random());
    if (r > Math.max(edge, size * 0.3) || (r < 0.6 * Math.min(edge, wide(y + size, a)) && random() > deep)) continue;
    const at = [r * Math.cos(a), y, r * Math.sin(a)];
    if (list.every((c) => Math.hypot(c.at[0] - at[0], (c.at[1] - y) / flat, c.at[2] - at[2]) > (c.big + big) * apart)) list.push({ at, big });
  }
  const nodes = [[middle, 0.55], ...arms.map((arm) => [arm, 0.25])].flatMap(([piece, from]) => {
    const n = Math.max(2, Math.ceil(piece.length / 0.4));
    return Array.from({ length: n }, (_, i) => piece.place(mix(from, 1, (i + 0.5) / n)));
  });
  const far = ({ at }) => Math.hypot(...add(at, centre, -1));
  list.sort((a, b) => far(a) - far(b));
  const total = list.reduce((sum, { big }) => sum + big * big, 0);
  for (const { at, big } of list) {
    let from = nodes[0], least = Infinity;
    for (const node of nodes) {
      const way = add(at, node.at, -1), long = Math.hypot(...way);
      // wood does not grow back towards the trunk, and seldom downwards.
      const cost = long * (1.5 - 0.5 * (dot(way, node.way) / (long || 1))) + 0.5 * Math.max(0, -way[1]);
      if (cost < least) [from, least] = [node, cost];
    }
    const way = add(at, from.at, -1), long = Math.hypot(...way), knee = add(add(from.at, from.way, long * 0.4), up, long * 0.1);
    const thick = Math.min(from.thick * 0.8, 0.012 + 0.014 * long), points = [0, 0.35, 0.7, 1].map((t) => blend(blend(from.at, knee, t), blend(knee, at, t), t));
    const branch = { points, widths: [1, 0.75, 0.5, 0.25].map((w) => w * thick), level: 2 };
    wood.push(branch);
    for (let i = 1; i < 4; i++) nodes.push({ at: points[i], way: unit(add(points[i], points[i - 1], -1)), thick: branch.widths[i] });

    const n = Math.round((leaves.count * big * big) / total), spin = random() * 7, away = unit(add(at, centre, -1));
    for (let i = 0; i < n; i++) {
      const high = 1 - 1.6 * ((i + random()) / n), a = spin + i * golden, round = Math.sqrt(Math.max(0, 1 - high * high));
      const side = [round * Math.cos(a), high, round * Math.sin(a)];
      // those inside the clump lie in the shade of the others.
      const outer = random() ** 0.7, p = add(at, [side[0], side[1] * flat, side[2]], big * (0.35 + 0.55 * outer));
      const skin = unit([side[0], side[1] / flat, side[2]]), long = leaves.size * (0.75 + 0.5 * random());
      // a spray lies along the skin of the clump, away from the trunk and a little down.
      let out = add(add([side[0], 0, side[2]], away, 0.6), [random() - 0.5, random() - 0.5 - leaves.droop, random() - 0.5], 0.9);
      out = unit(add(add(out, skin, -dot(out, skin)), skin, 0.3 + 0.3 * random()));
      sprays.push({ at: add(p, out, -0.5 * long), out, face: facing(leaves, out, skin, random), size: long, lit: 0.35 + 0.65 * outer });
    }
  }
  return sprays;
}

// leaves sit in rows along the limbs, so every arm stays a shape of its own.
function garland(kind, arms, random) {
  const { leaves } = kind, sprays = [], middle = heart(kind), bare = leaves.bare ?? 0.1;
  const total = arms.reduce((sum, arm) => sum + arm.length, 0);
  for (const arm of arms) {
    const n = Math.floor((leaves.count * arm.length) / total + random()), spin = random() * 7;
    for (let i = 0; i < n; i++) {
      const { at, way } = arm.place(mix(bare, 1, 1 - ((i + random()) / n) ** 1.3)), [side, high] = frame(way);
      const a = spin + i * golden, tilt = i === 0 ? 0.15 : leaves.spread * (0.6 + 0.6 * random());
      const away = unit(add(at, middle, -1)), size = leaves.size * (0.72 + 0.56 * random());
      const out = unit(add(add(unit(add(add(way, side, Math.cos(a) * Math.tan(tilt)), high, Math.sin(a) * Math.tan(tilt))), away, 0.45), up, -leaves.droop));
      sprays.push({ at: add(at, out, -0.12 * size), out, face: facing(leaves, out, away, random), size });
    }
  }
  return sprays;
}

// one bare stem and a head of long fronds. the young ones stand up in the middle, the
// old ones hang down around them.
function palm(kind, random) {
  const { trunk, leaves } = kind, middle = stem(trunk, random), sprays = [];
  const top = middle.points.at(-1), turn = random() * 7;
  for (let i = 0; i < leaves.count; i++) {
    const t = (i + random() * 0.6) / leaves.count, a = turn + i * golden;
    const lean = mix(leaves.young, leaves.old, t ** 0.8) + (random() - 0.5) * 0.16;
    const out = [Math.sin(lean) * Math.cos(a), Math.cos(lean), Math.sin(lean) * Math.sin(a)];
    const side = unit(cross(up, [Math.cos(a), 0, Math.sin(a)]));
    // a frond is twisted a little, so that its leaves catch the light one by one.
    const face = unit(add(cross(side, out), side, (random() - 0.5) * leaves.wild));
    const size = leaves.size * (0.82 + 0.3 * random()) * (1 - 0.25 * t ** 3);
    const at = add(add(top, up, -leaves.head * t), [Math.cos(a), 0, Math.sin(a)], trunk.thick * trunk.thin * 0.8);
    sprays.push({ at, out, face: face[1] < 0 && lean < 1.4 ? times(face, -1) : face, size, dead: t > 1 - (leaves.dead ?? 0) });
  }
  return { wood: [{ ...middle, level: 0 }], sprays, fixed: true };
}

const forms = { branching, palm };

// how much light comes to a place inside the crown, and mostly from where. leaves are
// counted in boxes of half a metre. a ray towards the light loses its strength in them.
const rays = [], cell = 0.5;
for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) rays.push(unit([x, y, z]));
function shade({ height, crown: { radius }, leaves }, sprays) {
  const wide = 2 * Math.ceil((radius * 1.3) / cell) + 2, high = Math.ceil(height / cell) + 3;
  const boxes = new Float32Array(wide * wide * high);
  const box = (x, y, z) => {
    const i = Math.floor(x / cell + wide / 2), j = Math.floor(y / cell + 1), k = Math.floor(z / cell + wide / 2);
    return i < 0 || j < 0 || k < 0 || i >= wide || j >= high || k >= wide ? -1 : (j * wide + k) * wide + i;
  };
  for (const { at, out, size } of sprays) {
    // leaves cover about half of their picture. what they stop is half of that, less what
    // they pass on to each other.
    for (const t of [0.2, 0.5, 0.8]) {
      const b = box(...add(at, out, size * t));
      if (b >= 0) boxes[b] += (size * size * (leaves.wide ?? 1) * 0.1) / cell ** 3;
    }
  }
  return ([x, y, z]) => {
    let open = 0, from = [0, 0, 0];
    for (const ray of rays) {
      let thick = 0;
      for (let t = cell * 0.7; ; t += cell * 0.8) {
        const b = box(x + ray[0] * t, y + ray[1] * t, z + ray[2] * t);
        if (b < 0) break;
        thick += boxes[b] * cell * 0.8;
      }
      const light = Math.exp(-thick);
      open += light / rays.length;
      from = add(from, ray, light);
    }
    return { from: unit(from), open };
  };
}

// bark is a tube around each limb. its picture is mirrored at every ring and half way
// round, so one tile covers any length without a seam. the number of sides has to be even.
function bark(mesh, { points, widths, level }, tile, lit, { flare = 0, sides }) {
  const n = sides[level], start = mesh.vertices.length;
  let [side] = frame(unit(add(points[1], points[0], -1)));
  points.forEach((at, i) => {
    const way = unit(add(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)], -1));
    side = unit(add(side, way, -dot(side, way)));
    const high = cross(way, side), light = lit(at);
    const long = i ? Math.hypot(...add(at, points[i - 1], -1)) : 0;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const out = add(times(side, c), high, s), round = add(times(side, -s), high, c);
      // the foot widens into its roots.
      const root = level ? 0 : flare * Math.exp(-Math.max(0, at[1]) / 0.32) * (1 + 0.35 * Math.sin(a * 5 + 1));
      const span = Math.min(1, (Math.PI * widths[0]) / tile.wide), half = 1 - Math.abs((2 * k) / n - 1);
      mesh.vertex({
        at: add(at, out, widths[i] * (1 + root)), face: out, across: k * 2 < n ? round : times(round, -1),
        u: tile.x + tile.w * half * span, v: tile.y + tile.h * (i % 2 ? Math.min(1, long / tile.high) : 0),
        light, flex: level * 0.2 + (level ? (i / points.length) * 0.25 : 0), phase: 0,
      });
      if (i && k < n) {
        const b = start + (i - 1) * (n + 1) + k, d = b + n + 1;
        mesh.index.push(b, d, b + 1, b + 1, d, d + 1);
      }
    }
  });
}

// a spray is one picture on two halves, folded along its stem, so it never becomes a
// line when you look along it. a long one has several parts and hangs down in an arch.
function card(mesh, { at, out, face, size, dead, lit: share = 1 }, tile, lit, { fold, wide = 1, parts = 1, arch = 0 }, { rank, fixed }, random) {
  const start = mesh.vertices.length, turn = random() < 0.5 ? -1 : 1, flex = 0.55 + 0.45 * random(), phase = random();
  const side = cross(out, face);
  let reach = [0, 0, 0];
  for (let i = 0; i <= parts; i++) {
    const v = i / parts, light = lit(add(add(at, reach), out, parts > 1 ? 0 : size * 0.5));
    light.open *= share;
    for (const u of [-1, 0, 1]) {
      const lean = unit(add(face, side, u * fold));
      mesh.vertex({
        at, reach: add(add(reach, side, (u * size * wide) / 2), face, u ? -fold * size * wide * 0.5 : 0),
        face: lean, across: times(cross(out, lean), turn), u: tile.x + tile.w * (0.5 + (u * turn) / 2), v: tile.y + tile.h * v,
        light, rank, flex: parts > 1 ? 0.25 + v * v * 2 : flex, phase, leaf: dead ? 0.5 : 1, turn, fixed,
      });
    }
    reach = add(reach, out, size / parts);
    // gravity pulls more on what lies flat than on what stands or hangs.
    const pull = (arch / parts) * Math.hypot(out[0], out[2]) * (0.4 + 1.2 * v);
    out = unit(add(out, up, -pull));
    face = unit(add(face, out, -dot(face, out)));
  }
  for (let i = 0; i < parts; i++) for (const k of [0, 1]) {
    const a = start + i * 3 + k;
    mesh.index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
  }
}

// one mesh for the whole tree. the stem and the limbs come first, then the sprays in a
// random order, then the branches: a far tree draws only the beginning of the list. ends
// tells where each spray starts in it. a palm has too few fronds to leave any out. the
// same list again with every branch before the sprays (indexNew, endsNew) lets a close
// tree stop among its sprays and still carry all of its wood.
export function grow(kind, tiles, random) {
  const mesh = { vertices: [], index: [], ends: [], wide: 0, high: 0 };
  mesh.vertex = (vertex) => {
    vertex = { reach: [0, 0, 0], rank: 0, leaf: 0, turn: 1, fixed: false, ...vertex };
    const [x, y, z] = add(vertex.at, vertex.reach);
    mesh.wide = Math.max(mesh.wide, Math.hypot(x, z));
    mesh.high = Math.max(mesh.high, y);
    mesh.vertices.push(vertex);
  };
  const { wood, sprays, fixed } = forms[kind.form ?? "branching"](kind, random), lit = shade(kind, sprays);
  if (!fixed) for (let i = sprays.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [sprays[i], sprays[k]] = [sprays[k], sprays[i]];
  }
  const tubes = { flare: kind.trunk.flare, sides: [10, 6, 4] };
  for (const w of wood) if (w.level < 2) bark(mesh, w, tiles.bark, lit, tubes);
  const limbs = mesh.index.length;
  sprays.forEach((spray, i) => {
    if (!fixed) mesh.ends.push(mesh.index.length);
    card(mesh, spray, tiles.sprays[i % tiles.sprays.length], lit, kind.leaves, { rank: fixed ? 0 : i / sprays.length, fixed }, random);
  });
  const leaves = mesh.index.length;
  for (const w of wood) if (w.level === 2) bark(mesh, w, tiles.bark, lit, tubes);
  mesh.indexNew = [...mesh.index.slice(0, limbs), ...mesh.index.slice(leaves), ...mesh.index.slice(limbs, leaves)];
  mesh.endsNew = mesh.ends.map((end) => end + mesh.index.length - leaves);
  return mesh;
}
