// what stands beside the highway to the mountains: rails, fences, signs and the masts of the power lines. the map
// gives all of it in squares, see region/roadside.py, and every post has its place on its line. so a driver who
// comes back finds the same things. only the squares around the eye are built, and each of them is one mesh.
import * as T from "./three.js";
import { runLike } from "./layers.js";
import { mobile } from "./mobile.js";
import { sunlight } from "./time.js";
import { board } from "./highway-signs.js";

const cell = 1152;
// masts stand against the sky, so they reach further than what stands at the road.
const layers = [
  { names: ["rails", "fences", "signs"], reach: mobile ? 700 : 1300, high: 400 },
  { names: ["masts"], reach: mobile ? 1800 : 3600, high: 1200 },
];
const linear = (hex) => new T.Color(hex).toArray().map((v) => Math.round(255 * v));
const steel = linear(0xb4b9ba), post = linear(0x8a7c69), cap = linear(0xf3efe0), concrete = linear(0xb1aca1), wood = linear(0x7f7565),
  pole = linear(0x7a6551), wire = linear(0x5d6265), glass = linear(0x4c3b34), amber = linear(0xe0a21b), dark = linear(0x1c1d1e);

// the corners of two triangles for each flat piece. every mesh counts them in the same way.
let order = new Uint32Array(0);
function triangles(count) {
  if (order.length < 6 * count) {
    order = new Uint32Array(12 * count);
    for (let i = 0, k = 0; i < order.length; i += 6, k += 4) {
      order[i] = order[i + 3] = k;
      order[i + 1] = k + 1;
      order[i + 2] = order[i + 4] = k + 2;
      order[i + 5] = k + 3;
    }
  }
  return order.slice(0, 6 * count);
}

// flat pieces with one colour each, in one mesh. the lists grow while the pieces come, so the end costs no time.
function shape() {
  let count = 0, room = 512, points = new Float32Array(12 * room), normals = new Int8Array(16 * room), tones = new Uint8Array(16 * room);
  function longer(list) {
    const next = new list.constructor(2 * list.length);
    next.set(list);
    return next;
  }
  function quad(a, b, c, d, tone) {
    if (count === room) {
      [points, normals, tones] = [points, normals, tones].map(longer);
      room *= 2;
    }
    const p = c[0] - a[0], q = c[1] - a[1], r = c[2] - a[2], u = d[0] - b[0], v = d[1] - b[1], w = d[2] - b[2];
    const x = q * w - r * v, y = r * u - p * w, z = p * v - q * u, size = 127 / (Math.hypot(x, y, z) || 1);
    points.set(a, 12 * count);
    points.set(b, 12 * count + 3);
    points.set(c, 12 * count + 6);
    points.set(d, 12 * count + 9);
    for (let k = 16 * count, end = k + 16; k < end; k += 4) {
      normals[k] = x * size;
      normals[k + 1] = y * size;
      normals[k + 2] = z * size;
      tones[k] = tone[0];
      tones[k + 1] = tone[1];
      tones[k + 2] = tone[2];
      tones[k + 3] = 255;
    }
    count++;
  }
  // a post with four sides: its place, half its size along a line and across it, and its two ends.
  function box([x, z], [dx, dz], long, wide, low, top, tone) {
    const corner = (a, b, y) => [x + a * long * dx - b * wide * dz, y, z + a * long * dz + b * wide * dx];
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    ring.forEach(([a, b], k) => {
      const [c, d] = ring[(k + 1) % 4];
      quad(corner(a, b, low), corner(a, b, top), corner(c, d, top), corner(c, d, low), tone);
    });
    quad(...ring.map(([a, b]) => corner(a, b, top)), tone);
  }
  // a round pole that gets thinner.
  function round([x, z], low, top, thick, thin, tone, sides = 7) {
    const at = (k, r, y) => [x + r * Math.cos((k / sides) * 6.2832), y, z + r * Math.sin((k / sides) * 6.2832)];
    for (let k = 0; k < sides; k++) quad(at(k, thick, low), at(k, thin, top), at(k + 1, thin, top), at(k + 1, thick, low), tone);
  }
  function mesh(material) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.BufferAttribute(points.slice(0, 12 * count), 3));
    geometry.setAttribute("normal", new T.BufferAttribute(normals.slice(0, 16 * count), 4, true));
    geometry.setAttribute("color", new T.BufferAttribute(tones.slice(0, 16 * count), 4, true));
    geometry.setIndex(new T.BufferAttribute(triangles(count), 1));
    return new T.Mesh(geometry, material);
  }
  return { quad, box, round, mesh, get empty() { return !count; } };
}

// a line of the map in even steps: each place with the way that the line goes there.
function walk(line, step) {
  const spots = [];
  let rest = 0;
  for (let k = 1; k + 5 < line.length; k += 3) {
    const [x, z, up, u, v, on] = line.slice(k, k + 6), long = Math.hypot(u - x, v - z) || 1, way = [(u - x) / long, (v - z) / long];
    for (; rest < long; rest += step) spots.push({ x: x + rest * way[0], z: z + rest * way[1], up: (up + (rest / long) * (on - up)) / 100, way });
    rest -= long;
  }
  const [x, z, up] = line.slice(-3), end = spots.at(-1);
  if (end && Math.hypot(x - end.x, z - end.z) > 0.3) spots.push({ x, z, up: up / 100, way: end.way });
  return spots;
}

// the profile of a steel rail, from its lower edge up. the traffic drives on its left.
const beam = [[0, 0.43], [0.08, 0.49], [0.08, 0.53], [0, 0.585], [0.08, 0.64], [0.08, 0.68], [0, 0.74]];
const wall = [[0.29, 0], [0.29, 0.08], [0.13, 0.33], [0.08, 0.81], [-0.08, 0.81], [-0.13, 0.33], [-0.29, 0.08], [-0.29, 0]];

export function highways({ scene, data, height, roads, trees, signal, edge = 25152, sign = board }) {
  const known = new Map(), built = new Map(), group = new T.Group();
  group.name = "roadside";
  scene.add(group);
  // snow lies on what has this name. see weather.js.
  const material = new T.MeshStandardMaterial({ name: "concrete", vertexColors: true, side: T.DoubleSide, roughness: 0.62, metalness: 0.05 });
  // a big wall in the sun would show the grid of its own shadow. the sides that look away from the sun throw it.
  const walls = Object.assign(material.clone(), { shadowSide: T.BackSide });
  const boards = new Set();
  let glow = 0.05;
  // the picture of a board, and the rectangle on which it stands.
  function picture(canvas) {
    return Object.assign(new T.CanvasTexture(canvas), { colorSpace: T.SRGBColorSpace, anisotropy: 8 });
  }
  function pane(own, corners, normal) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(corners.flat(), 3));
    geometry.setAttribute("normal", new T.Float32BufferAttribute(corners.flatMap(() => normal), 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return Object.assign(new T.Mesh(geometry, own), { receiveShadow: true });
  }
  // one of each surface is there from the start and never shows. so the card has the shaders before the first rail
  // and the first sign come, and keeps them when the last one is gone.
  const blank = picture(new OffscreenCanvas(1, 1));
  const pattern = new T.MeshStandardMaterial({ map: blank, emissiveMap: blank, emissive: 0xffffff, roughness: 0.5, alphaTest: 0.5 });
  const samples = [shape().mesh(material), shape().mesh(walls), pane(pattern, Array(4).fill([0, 0, 0]), [0, 1, 0])];
  for (const sample of samples.slice(0, 2)) sample.castShadow = sample.receiveShadow = true;
  for (const sample of samples) sample.visible = false;
  group.add(...samples);
  // every board has a picture of its own, and takes the shader of the sample. what stands there before the region
  // comes into view is prepared together with the sample, see surroundings.js.
  function printed(map, light = map) {
    const own = Object.assign(pattern.clone(), { map, emissiveMap: light, emissiveIntensity: glow });
    return scene.early ? own : runLike(own, pattern);
  }

  // a profile that follows a line, piece by piece.
  function* sweep(to, spots, profile, tone, out = () => 0) {
    let last;
    for (const [n, { x, z, up, way: [dx, dz] }] of spots.entries()) {
      const y = height(x, z) + up, away = out(n);
      const row = profile.map(([left, high]) => [x + dz * (left - away), y + high, z - dx * (left - away)]);
      if (last) for (let k = 1; k < row.length; k++) to.quad(last[k - 1], row[k - 1], row[k], last[k], tone);
      last = row;
      if (n % 60 === 59) yield;
    }
  }
  const ribbon = (high, thick) => [[0, high - thick], [0, high + thick]];

  const make = {
    *rails(to, line) {
      const kind = line[0] & 3, first = line[0] & 4, last = line[0] & 8;
      if (kind === 0) {
        const spots = walk(line, 3.81), end = spots.length - 1;
        // at its ends a rail turns away from the road, and shows a striped plate to who comes near.
        const out = (n) => 0.7 * Math.max(0, first ? 1 - n / 3 : 0, last ? 1 - (end - n) / 3 : 0) ** 2;
        yield* sweep(to, spots, beam, steel, out);
        for (const [n, { x, z, up, way }] of spots.entries()) {
          const [dx, dz] = way, away = out(n) + 0.12;
          for (const on of n < end ? [0, 1.905] : [0]) {
            const at = [x + on * dx - dz * away, z + on * dz + dx * away], y = height(...at) + up;
            to.box(at, way, 0.075, 0.1, y - 0.3, y + 0.78, post);
          }
          if ((n === 0 && first) || (n === end && last)) {
            const y = height(x, z) + up, across = (a, h) => [x - dz * (away - 0.12 + a), y + h, z + dx * (away - 0.12 + a)];
            to.quad(across(-0.2, 0.1), across(-0.2, 0.85), across(0.22, 0.85), across(0.22, 0.1), amber);
            for (const h of [0.16, 0.4, 0.64]) to.quad(...[[-0.2, h], [-0.2, h + 0.1], [0.22, h + 0.2], [0.22, h + 0.1]].map(([a, b]) => across(a, b).map((v, k) => v + (k === 1 ? 0 : (n ? 1 : -1) * 0.012 * way[k / 2]))), dark);
          }
        }
      } else if (kind === 1) {
        const spots = walk(line, 3);
        for (const high of [0.53, 0.65, 0.77, 0.87]) yield* sweep(to, spots, ribbon(high, 0.011), steel);
        for (const { x, z, up, way } of spots) {
          const y = height(x, z) + up;
          to.box([x, z], way, 0.05, 0.03, y - 0.2, y + 0.9, steel);
          to.box([x, z], way, 0.056, 0.036, y + 0.9, y + 0.98, cap);
        }
      } else yield* sweep(to, walk(line, 6), wall, concrete);
    },
    *fences(to, line) {
      // a fence has no level of its own.
      const flat = [0, ...line.slice(1).flatMap((v, k) => (k % 2 ? [v, 0] : [v]))], spots = walk(flat, 5);
      // in the national park it is twice as high, so that no elk jumps over it.
      const tall = line[0] & 1;
      if (!mobile) for (const high of tall ? [0.25, 0.6, 0.95, 1.3, 1.65, 2, 2.36] : [0.3, 0.56, 0.82, 1.08]) yield* sweep(to, spots, ribbon(high, 0.006), wire);
      for (const [n, { x, z, way }] of spots.entries()) {
        const y = height(x, z), strong = n % 9 === 0 ? 0.085 : tall ? 0.07 : 0.05;
        to.box([x, z], way, strong, strong, y - 0.2, y + (tall ? 2.45 : strong > 0.06 ? 1.42 : 1.24), wood);
      }
    },
    *masts(to, line) {
      const large = !(line[0] & 3), high = large ? 17 : 10.6, arms = large ? [-4.1, 0, 4.1] : [-1.1, 0.25, 1.1];
      const spots = [];
      for (let k = 1; k < line.length; k += 3) spots.push([line[k], line[k + 1], line[k + 2]]);
      let before;
      for (const [n, [x, z, stands]] of spots.entries()) {
        const [a, b] = [spots[Math.max(0, n - 1)], spots[Math.min(spots.length - 1, n + 1)]], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        // the arm lies across the line, and halfway between two directions where it turns.
        const way = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], y = height(x, z), side = (a) => [x - way[1] * a, z + way[0] * a];
        // the next piece of the line begins with the mast on which this one ends.
        if (stands && (n < spots.length - 1 || line[0] & 8)) {
          for (const leg of large ? [-2.1, 2.1] : [0]) to.round(side(leg), y - 0.5, y + high, large ? 0.21 : 0.17, large ? 0.13 : 0.11, pole);
          to.box([x, z], way, 0.09, arms.at(-1) + 0.3, y + high - 1.9, y + high - 1.62, pole);
          for (const arm of arms) to.round(side(arm), y + high - (large ? 3.1 : 1.62), y + high - (large ? 1.9 : 1.3), 0.07, 0.07, glass, 5);
          if (large) for (const [p, q] of [[-2.1, 2.1], [2.1, -2.1]]) {
            const low = y + 9, top = y + 13.4;
            to.quad([side(p)[0], low - 0.09, side(p)[1]], [side(p)[0], low + 0.09, side(p)[1]], [side(q)[0], top + 0.09, side(q)[1]], [side(q)[0], top - 0.09, side(q)[1]], pole);
          }
        }
        // three wires below the arm, and two above the poles that catch the lightning.
        const ends = [...arms.map((arm) => [...side(arm), y + high - (large ? 3.1 : 1.3)]), ...(large ? [-2.1, 2.1].map((arm) => [...side(arm), y + high]) : [])];
        if (before) for (const [k, [u, v, top]] of ends.entries()) {
          const [p, q, from] = before[k], span = Math.hypot(u - p, v - q), sag = (span * span) / (k > 2 ? 11000 : 7600), pieces = Math.max(3, Math.ceil(span / 18));
          const at = (t, lift, wide) => [p + t * (u - p) - way[1] * wide, from + t * (top - from) - 4 * sag * t * (1 - t) + lift, q + t * (v - q) + way[0] * wide];
          for (let m = 0; m < pieces; m++) {
            const [s, t] = [m / pieces, (m + 1) / pieces];
            to.quad(at(s, -0.016, 0), at(s, 0.016, 0), at(t, 0.016, 0), at(t, -0.016, 0), wire);
            to.quad(at(s, 0, -0.016), at(s, 0, 0.016), at(t, 0, 0.016), at(t, 0, -0.016), wire);
          }
        }
        before = ends;
        yield;
      }
    },
    *signs(to, [x, z, heading, ...what], squares) {
      yield;
      const { canvas, wide, high, base } = sign(...what), [dx, dz] = [Math.sin(heading), -Math.cos(heading)];
      const y = height(x, z) + (roads.nearest(x, z).rise || 0) + base, half = wide / 2;
      const at = (right, up, back) => [x - dz * right + dx * back, y + up, z + dx * right + dz * back];
      const corners = [[-half, 0], [half, 0], [half, high], [-half, high]].map(([a, b]) => at(a, b, 0));
      squares.push(pane(printed(picture(canvas)), corners, [-dx, 0, -dz]));
      // the back of the board is bare metal, below the number of an exit.
      const top = (what[0] === "ahead" || what[0] === "exit") && what[1] !== "-" ? high - 0.64 : high;
      to.quad(at(-half, 0, 0.02), at(-half, top, 0.02), at(half, top, 0.02), at(half, 0, 0.02), steel);
      for (const leg of wide > 2.2 ? [-0.3 * wide, 0.3 * wide] : [0]) {
        const foot = at(leg, 0, 0.1), size = wide > 2.2 ? 0.09 : 0.055;
        to.box([foot[0], foot[2]], [dx, dz], size, size, height(foot[0], foot[2]) - 0.3, y + top - 0.1, wide > 2.2 ? steel : post);
      }
    },
  };

  function* build(id, names, into) {
    const to = shape(), faces = [];
    for (const name of names)
      for (const line of known.get(id)[name] ?? []) {
        yield* make[name](to, line, faces);
        yield;
      }
    if (!to.empty) faces.push(to.mesh(material));
    for (const face of faces) {
      if (face.material !== material) boards.add(face.material);
      else face.castShadow = face.receiveShadow = true;
      into.add(face);
      yield;
    }
  }
  function drop(id) {
    const { squares } = built.get(id);
    built.delete(id);
    squares.removeFromParent();
    for (const { geometry, material: own } of squares.children) {
      geometry.dispose();
      if (own === material) continue;
      boards.delete(own);
      own.map.dispose();
      own.dispose();
    }
  }

  // some squares hold a single thing, like a hotel or a bridge for animals. the file with its name draws it.
  const models = [];
  async function model(name, about) {
    const { [name]: build } = await import(`./${name}.js`);
    if (!signal?.aborted) models.push(build(about, { scene, height, shape, material: walls, printed, trees }));
  }
  function learn(squares) {
    for (const [name, square] of Object.entries(squares)) {
      known.set(name, square);
      for (const [file, about] of square.models ?? []) model(file, about);
    }
  }
  learn(data.roadside ?? {});

  let queue = [], work, was;
  // which squares are wanted around a place, the nearest first.
  function plan({ x, z }, above) {
    const wanted = new Map();
    layers.forEach(({ reach, high }, layer) => {
      if (above > high) return;
      const span = Math.ceil(reach / cell), [i, j] = [Math.floor(x / cell), Math.floor((z - edge) / cell)];
      for (let a = i - span; a <= i + span; a++)
        for (let b = j - span; b <= j + span; b++) {
          const name = a + "," + b, square = known.get(name);
          if (!square || !layers[layer].names.some((n) => square[n])) continue;
          const away = Math.hypot(Math.max(a * cell - x, 0, x - (a + 1) * cell), Math.max(edge + b * cell - z, 0, z - edge - (b + 1) * cell));
          if (away < reach) wanted.set(layer + ":" + name, { layer, name, away });
        }
    });
    for (const id of built.keys()) if (!wanted.has(id)) drop(id);
    queue = [...wanted].filter(([id]) => !built.has(id)).sort((a, b) => a[1].away - b[1].away);
    if (work && !built.has(work.id)) work = null;
  }
  function update(p, flight, weather, hour) {
    const above = flight ? flight.y - height(p.x, p.z) : 0;
    const here = [p.x / 96, p.z / 96].map(Math.floor) + layers.map(({ high }) => above > high) + known.size;
    if (here !== was) {
      was = here;
      plan(p, above);
    }
    const shine = 0.05 + 0.32 * sunlight(hour).lights;
    if (Math.abs(shine - glow) > 0.01) {
      glow = shine;
      for (const own of boards) own.emissiveIntensity = glow;
    }
    const deadline = performance.now() + 1.5;
    for (const each of models) each.update(p, hour, deadline);
    while ((work || queue.length) && performance.now() < deadline) {
      if (!work) {
        const [id, { layer, name }] = queue.shift(), squares = new T.Group();
        built.set(id, { squares });
        work = { id, steps: build(name, layers[layer].names, squares), squares };
      }
      if (!work.steps.next().done) continue;
      group.add(work.squares);
      work = null;
    }
  }
  function dispose() {
    for (const id of [...built.keys()]) drop(id);
    for (const each of models) each.dispose();
    for (const { geometry } of samples) geometry.dispose();
    for (const own of [material, walls, pattern, blank]) own.dispose();
    group.removeFromParent();
  }
  signal?.addEventListener("abort", dispose, { once: true });
  // busy says that something around the player is on its way.
  return {
    update,
    dispose,
    busy: () => !!work || queue.length > 0 || models.some((each) => each.busy()),
    join: ({ roadside = {} }) => learn(roadside),
  };
}
