// draw the pictures that a tree wears: two sprays of leaves and a tile of bark for
// every species. they are small models, painted once into one texture array when the
// city starts, so nothing has to be downloaded and every size of screen gets its own.
//
// a texel holds the direction of the surface in r and g, its tone in b and how much
// of the texel is covered in a. all four are multiplied by that cover, so a smaller
// copy of the picture stays right.
import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { randomStream } from "./surfaces.js";

// the right half of a leaf, from its foot at the origin to its tip at (0, 1).
const oval = (wide, high, toothed = 0) =>
  Array.from({ length: 9 }, (_, i) => {
    const y = (i + 1) / 10;
    const x = Math.sin(Math.PI * y ** (Math.log(0.5) / Math.log(high))) ** 0.8;
    return [wide * x * (1 + (i % 2 ? toothed : -toothed)), y];
  });
const outlines = {
  // five pointed lobes with a few long teeth, a little wider than long.
  maple: [[0.1, -0.05], [0.28, -0.03], [0.45, 0.04], [0.4, 0.13], [0.55, 0.29], [0.52, 0.35], [0.68, 0.55], [0.5, 0.54], [0.44, 0.6], [0.22, 0.5], [0.29, 0.7], [0.2, 0.72], [0.15, 0.82]],
  // the same hand with cuts that reach almost to its palm.
  silver: [[0.08, 0], [0.3, 0], [0.44, 0.06], [0.28, 0.14], [0.17, 0.2], [0.4, 0.33], [0.6, 0.5], [0.66, 0.68], [0.46, 0.6], [0.34, 0.58], [0.1, 0.34], [0.14, 0.56], [0.31, 0.74], [0.16, 0.74], [0.1, 0.86]],
  // broad shallow lobes.
  plane: [[0.14, -0.03], [0.36, 0], [0.5, 0.1], [0.46, 0.2], [0.66, 0.46], [0.47, 0.5], [0.3, 0.52], [0.31, 0.68], [0.17, 0.82]],
  // long, with bristly lobes on both sides.
  oak: [[0.06, 0.1], [0.2, 0.16], [0.12, 0.27], [0.34, 0.4], [0.3, 0.46], [0.14, 0.44], [0.38, 0.62], [0.32, 0.68], [0.13, 0.63], [0.24, 0.82], [0.1, 0.8]],
  // a fan with a notch.
  ginkgo: [[0.05, 0.2], [0.22, 0.45], [0.48, 0.66], [0.6, 0.78], [0.5, 0.9], [0.3, 0.98], [0.1, 1], [0.02, 0.8]],
  heart: [[0.12, -0.06], [0.32, -0.02], [0.45, 0.14], [0.46, 0.32], [0.37, 0.54], [0.22, 0.74], [0.09, 0.9]],
  oval: oval(0.27, 0.45),
  elm: oval(0.29, 0.42, 0.06),
  round: oval(0.44, 0.45),
  leaflet: oval(0.2, 0.45),
  blade: oval(0.09, 0.3),
  needle: [[0.05, 0.1], [0.05, 0.8]],
};

// a small model made of loose triangles. the picture is one unit wide and high, with
// the foot of the spray in the middle of its lower edge.
class Model {
  position = [];
  extra = [];
  #shapes = new Map();

  // tone, and the place on a leaf that the painter needs for its ribs.
  corner([x, y, z], tone, u = 0, v = 0) {
    this.position.push(x, y, z);
    this.extra.push(tone, u, v);
  }

  // the corners of an outline and the triangles between them, for both halves.
  shape(name) {
    if (!this.#shapes.has(name)) {
      const half = [[0, 0], ...outlines[name], [0, 1]];
      const faces = T.ShapeUtils.triangulateShape(half.map(([x, y]) => new T.Vector2(x, y)), []);
      this.#shapes.set(name, { half, faces });
    }
    return this.#shapes.get(name);
  }

  // one leaf from its foot along an angle, rolled around its rib and bent at its tip.
  leaf(name, { at, angle, long, wide = 1, roll = 0, pitch = 0, fold = 0.14, curl = 0.2, tone }) {
    const { half, faces } = this.shape(name);
    const c = Math.cos(angle), s = Math.sin(angle), cr = Math.cos(roll), sr = Math.sin(roll);
    const put = ([x, y], side) => {
      const lift = fold * x - curl * y * y + pitch * y;
      const across = side * x * wide * cr - lift * sr, high = side * x * wide * sr + lift * cr;
      return [at[0] + (y * c - across * s) * long, at[1] + (y * s + across * c) * long, (at[2] ?? 0) + high * long];
    };
    for (const side of [1, -1]) {
      for (const face of faces) for (const k of face) this.corner(put(half[k], side), tone, half[k][0] * side, half[k][1]);
    }
  }

  // a twig as a strip that gets thinner.
  twig(points, wide, tone = 0.12) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / long, ny = (b[0] - a[0]) / long;
      const w = [wide * (1 - (0.7 * (i - 1)) / points.length), wide * (1 - (0.7 * i) / points.length)];
      const p = [[a, w[0], 1], [a, w[0], -1], [b, w[1], 1], [b, w[1], 1], [a, w[0], -1], [b, w[1], -1]];
      for (const [q, width, side] of p) this.corner([q[0] + nx * width * side, q[1] + ny * width * side, (q[2] ?? 0) - 0.004], tone, side);
    }
  }
}

const bend = (from, angle, long, sag, steps = 5) => {
  const points = [from];
  let [x, y, z = 0] = from;
  for (let i = 0; i < steps; i++) {
    angle += sag / steps;
    x += (Math.cos(angle) * long) / steps;
    y += (Math.sin(angle) * long) / steps;
    points.push([x, y, z]);
  }
  return points;
};
const between = (points, t) => {
  const k = Math.min(points.length - 2, Math.floor(t * (points.length - 1))), f = t * (points.length - 1) - k;
  const [a, b] = [points[k], points[k + 1]];
  return { at: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] ?? 0], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
};

// the skeleton of a flat spray: one shoot up the middle and side shoots left and right.
// some lie above the others, so the lower ones are seen in their shade.
function shoots(model, { sides, reach = 0.5, open = 0.95, wood = 0.006 }, random) {
  const lean = (random() - 0.5) * 0.3;
  const main = bend([0, 0], Math.PI / 2 + lean, 0.86, -lean * 1.6);
  model.twig(main, wood);
  const list = [main];
  for (let i = 0; i < sides; i++) {
    const t = 0.04 + (0.7 * (i + random() * 0.6)) / sides, { at, angle } = between(main, t);
    const side = i % 2 ? 1 : -1;
    const shoot = bend([at[0], at[1], (random() - 0.5) * 0.3], angle + side * (open + (random() - 0.5) * 0.3), reach * (1.1 - 0.55 * t), -side * 0.5);
    model.twig(shoot, wood * 0.7);
    list.push(shoot);
  }
  return list.map((points) => Object.assign(points, { long: points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0) }));
}

const spread = (random, amount) => (random() - 0.5) * 2 * amount;

// each way to grow leaves along a spray. `apart` is the way from one leaf to the next.
const sprays = {
  // single leaves on short stalks, in pairs or in turns.
  simple(model, { leaf, long, apart, stalk = 0.35, opposite, spray = 0.95, ...shape }, random) {
    for (const shoot of shoots(model, shape, random)) {
      const count = Math.max(2, Math.round(shoot.long / apart));
      for (let i = 0; i <= count; i++) {
        const t = 0.08 + (0.92 * i) / count;
        for (const side of i === count ? [0] : opposite ? [1, -1] : [i % 2 ? 1 : -1]) {
          const { at, angle } = between(shoot, Math.min(0.999, t));
          const size = long * (0.7 + 0.5 * random()), way = angle + side * (spray + spread(random, 0.4));
          const foot = [at[0] + Math.cos(way) * size * stalk, at[1] + Math.sin(way) * size * stalk, at[2] + spread(random, 0.08)];
          model.twig([at, foot], shape.wood * 0.4, 0.2);
          model.leaf(leaf, { at: foot, angle: way + spread(random, 0.35), long: size, roll: spread(random, 0.75), pitch: spread(random, 0.55), curl: 0.1 + random() * 0.4, tone: 0.7 + spread(random, 0.3) });
        }
      }
    }
  },
  // feathers: many small leaflets along one stalk.
  feather(model, { long, pairs, frond, apart, spray = 1.05, sag = 0.5, ...shape }, random) {
    for (const shoot of shoots(model, shape, random)) {
      const count = Math.max(2, Math.round(shoot.long / apart));
      for (let i = 0; i <= count; i++) {
        const { at, angle } = between(shoot, Math.min(0.999, 0.1 + (0.9 * i) / count));
        const side = i === count ? 0 : i % 2 ? 1 : -1;
        const size = frond * (0.75 + 0.4 * random()), way = angle + side * (0.8 + spread(random, 0.3));
        const rib = bend([at[0], at[1], at[2] + spread(random, 0.08)], way, size, spread(random, sag), 4);
        model.twig(rib, shape.wood * 0.35, 0.22);
        const tone = 0.8 + spread(random, 0.18), roll = spread(random, 0.7);
        for (let k = 0; k <= pairs; k++) {
          const place = between(rib, Math.min(0.999, 0.12 + (0.88 * k) / pairs));
          const wide = Math.sin(Math.PI * (0.18 + (0.7 * k) / pairs)) ** 0.6;
          for (const s of k === pairs ? [0] : [1, -1]) {
            model.leaf("leaflet", { at: place.at, angle: place.angle + s * (spray + spread(random, 0.12)), long: long * wide, roll: roll + spread(random, 0.3), tone: tone + spread(random, 0.08), fold: 0.1, curl: 0.1 });
          }
        }
      }
    }
  },
  // clusters of small round flowers.
  bloom(model, { long, bunch, clusters, wide, ...shape }, random) {
    for (const shoot of shoots(model, shape, random)) {
      for (let i = 0; i < clusters; i++) {
        const { at } = between(shoot, Math.min(0.999, 0.25 + (0.75 * (i + random())) / clusters));
        for (let k = 0; k < bunch; k++) {
          const a = random() * 6.28, r = wide * Math.sqrt(random());
          model.leaf("round", { at: [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, at[2] + spread(random, 0.12)], angle: random() * 6.28, long: long * (0.7 + 0.6 * random()), roll: spread(random, 0.7), pitch: spread(random, 0.5), tone: 0.75 + spread(random, 0.25) });
        }
      }
    }
  },
  // bunches of leaves on short spurs along bare wood.
  spur(model, { leaf, long, bunch, apart, stalk = 0.6, ...shape }, random) {
    for (const shoot of shoots(model, shape, random)) {
      const count = Math.max(2, Math.round(shoot.long / apart));
      for (let i = 0; i < count; i++) {
        const { at, angle } = between(shoot, Math.min(0.999, (i + 0.5 + random() * 0.4) / count));
        const turn = random() * 6;
        for (let k = 0; k < bunch; k++) {
          const way = angle + spread(random, 0.4) + (k / bunch - 0.5) * 4.2 + Math.sin(turn) * 0.4, size = long * (0.75 + 0.4 * random());
          const foot = [at[0] + Math.cos(way) * size * stalk, at[1] + Math.sin(way) * size * stalk, at[2] + spread(random, 0.1)];
          model.twig([at, foot], shape.wood * 0.35, 0.24);
          model.leaf(leaf, { at: foot, angle: way + spread(random, 0.3), long: size, roll: spread(random, 0.75), pitch: spread(random, 0.5), tone: 0.8 + spread(random, 0.2) });
        }
      }
    }
  },
  // needles around every shoot.
  needle(model, { long, density, spray = 0.8, thick = 1, ...shape }, random) {
    for (const shoot of shoots(model, shape, random)) {
      const count = Math.round(density * shoot.long);
      for (let i = 0; i < count; i++) {
        const t = i / count, { at, angle } = between(shoot, Math.min(0.999, t)), side = i % 3 ? (i % 2 ? 1 : -1) : spread(random, 0.6);
        model.leaf("needle", { at: [at[0], at[1], at[2] + spread(random, 0.03)], angle: angle + side * (spray + spread(random, 0.2)) * (1 - 0.5 * t ** 4), long: long * (0.8 + 0.3 * random()), wide: thick, roll: spread(random, 0.7), tone: 0.75 + spread(random, 0.25), fold: 0.6, curl: 0 });
      }
    }
  },
  // one long feather for the whole picture: the frond of a date palm.
  frond(model, { pairs, blade, spray = 0.75, wood }, random) {
    const rib = bend([0, 0], Math.PI / 2, 0.93, 0);
    model.twig(rib, wood * 2, 0.24);
    for (let i = 0; i < pairs; i++) {
      const t = 0.1 + (0.9 * i) / pairs, wide = Math.min(1, 0.35 + t * 3) * (1 - 0.62 * t ** 3);
      for (const side of [1, -1]) {
        const { at } = between(rib, Math.min(0.999, t + side * 0.004));
        model.leaf("blade", { at: [at[0], at[1], spread(random, 0.06)], angle: Math.PI / 2 + side * (spray * (1 - 0.45 * t) + spread(random, 0.1)), long: blade * wide * (0.9 + 0.2 * random()), roll: side * 0.6 + spread(random, 0.4), tone: 0.8 + spread(random, 0.2), fold: 0.5, curl: 0.25, wide: 0.55 });
      }
    }
  },
  // a hand of long pleats on a stalk: the leaf of a fan palm.
  fan(model, { rays = 40, stalk = 0.42, wood }, random) {
    model.twig([[0, 0], [0, stalk * 0.5], [0, stalk + 0.03]], wood * 2, 0.23);
    for (let i = 0; i < rays; i++) {
      const a = ((i + 0.5) / rays - 0.5) * 4.6, long = 0.54 * (1 - 0.1 * Math.abs(a)) * (0.92 + 0.12 * random());
      model.leaf("blade", { at: [0, stalk, spread(random, 0.02)], angle: Math.PI / 2 + a, long, roll: i % 2 ? 0.5 : -0.5, tone: 0.8 + spread(random, 0.12) + (i % 2 ? 0.1 : -0.06), fold: 0.5, curl: 0.3 * random(), wide: 0.62 });
    }
  },
  // long needles in a brush at the end of every shoot.
  brush(model, { long, bunch, brushes = 3, ...shape }, random) {
    for (const shoot of shoots(model, shape, random)) {
      for (let b = 0; b < brushes; b++) {
        const { at, angle } = between(shoot, 0.999 - b * 0.17);
        for (let i = 0; i < bunch; i++) {
          const way = angle + spread(random, 1.35) * (b ? 1.1 : 1);
          model.leaf("needle", { at: [at[0], at[1], at[2] + spread(random, 0.08)], angle: way, long: long * (0.7 + 0.4 * random()), roll: spread(random, 1), tone: 0.75 + spread(random, 0.25), fold: 1, curl: 0.1 });
        }
      }
    }
  },
};

// size is the width of the picture in metres, and so are the lengths in the table.
export function sprayModel({ way, ...shape }, size, random) {
  const model = new Model();
  shape = { wood: 0.005, ...shape };
  for (const key of ["long", "apart", "frond", "wide", "wood"]) if (shape[key]) shape[key] /= size;
  sprays[way](model, shape, random);
  const { position, extra } = model;
  // keep everything inside the picture, with a margin that its smaller copies need.
  let wide = 0.47, high = 0.96, low = 0, top = 0.01;
  for (let i = 0; i < position.length; i += 3) {
    wide = Math.max(wide, Math.abs(position[i]));
    high = Math.max(high, position[i + 1]);
    low = Math.min(low, position[i + 2]);
    top = Math.max(top, position[i + 2]);
  }
  for (let i = 0; i < position.length; i += 3) {
    position[i] *= 0.47 / wide;
    position[i + 1] = 0.02 + Math.max(-0.01, position[i + 1]) * (0.94 / high);
    // a leaf that lies under others gets less light.
    if (extra[i] > 0.25) extra[i] = 0.3 + 0.7 * Math.min(1, extra[i] * ((position[i + 2] - low) / (top - low)) * 1.15);
  }
  return model;
}

// where everything lies on the page of a species, as shares of it. eight views of the
// tree from the side, seven from half way up and one from above, then the near pictures.
export const portraits = { around: 8, above: 7, high: ["0.03", "0.7", "1.5"], split: 213 / 768 };
const inset = 3 / 1024;
const tile = (x, y, w, h) => ({ x: x + inset, y: y + inset, w: w - 2 * inset, h: h - 2 * inset });
const bark = tile(0.75, 0.5, 0.25, 0.5), rim = 0.02;
export const tiles = {
  sprays: [tile(0, 0.5, 0.375, 0.5), tile(0.375, 0.5, 0.375, 0.5)],
  // trees wear the middle of the bark. in a small copy its rim holds a part of the leaves.
  bark: { x: bark.x + rim, y: bark.y + rim, w: bark.w - 2 * rim, h: bark.h - 2 * rim, wide: 0.8, high: 1.2 },
};

// every pixel of a picture is the average of nine that were painted.
const fine = 3;

const paint = {
  // leaves lean in every direction. the sun finds that in the slope of each triangle.
  leaves: {
    vertexShader: `
      attribute vec3 extra;
      varying vec3 at, leaf;
      void main() {
        at = position;
        leaf = extra;
        gl_Position = vec4(position.x * 2., position.y * 2. - 1., -position.z, 1.);
      }`,
    fragmentShader: `
      varying vec3 at, leaf;
      void main() {
        vec3 n = normalize(cross(dFdx(at), dFdy(at)));
        n *= n.z < 0. ? -1. : 1.;
        float tone = leaf.x;
        if (tone > .25) {
          float rib = 1. - smoothstep(.0, .035, abs(leaf.y));
          float side = abs(fract((leaf.z - abs(leaf.y) * .8) * 6.) - .5);
          tone = clamp(tone + .08 * rib - .04 * smoothstep(.34, .5, side), .27, 1.);
        } else {
          n = normalize(vec3(n.xy + vec2(leaf.y * .7, 0.), n.z));
        }
        gl_FragColor = vec4(n.xy * .5 + .5, tone, 1.);
      }`,
  },
  // bark as a height field. every species mixes its own ridges, plates, patches and rings.
  bark: {
    uniforms: { mix4: { value: null }, grain: { value: new T.Vector2() }, deep: { value: 1 } },
    vertexShader: `
      varying vec2 at;
      void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
      varying vec2 at;
      uniform vec4 mix4;
      uniform vec2 grain;
      uniform float deep;
      float hash(vec2 p) { p = fract(p * vec2(.1031, .11369)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x * 43.7); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f *= f * (3. - 2. * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float cloud(vec2 p) { return .5 * noise(p) + .27 * noise(p * 2.1 + 7.) + .15 * noise(p * 4.3 + 3.) + .08 * noise(p * 8.7); }
      // the distance to the nearest crack between plates, and the number of the plate.
      vec2 plate(vec2 p) {
        vec2 i = floor(p), f = fract(p), best = vec2(9.);
        float id = 0.;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(x, y), o = g + vec2(hash(i + g), hash(i + g + 31.7)) - f;
          float d = dot(o, o);
          if (d < best.x) { best = vec2(d, best.x); id = hash(i + g + 11.3); } else if (d < best.y) best.y = d;
        }
        return vec2(sqrt(best.y) - sqrt(best.x), id);
      }
      vec2 surface(vec2 p) {
        vec2 q = p * grain;
        q.x += 1.6 * (cloud(vec2(p.x * 3., p.y * 5.)) - .5) + .9 * (cloud(q * vec2(.35, .8)) - .5);
        float ridge = 1. - abs(2. * fract(q.x + .35 * sin(q.y * 1.7 + 6. * hash(vec2(floor(q.x), 1.)))) - 1.);
        ridge = smoothstep(.12, .75, ridge * (.7 + .6 * cloud(q * vec2(1.3, 1.))));
        vec2 scale = plate(p * grain * .55 + .5 * cloud(p * 9.));
        float plates = smoothstep(.02, .3, scale.x) * (.75 + .25 * scale.y);
        vec2 patches = plate(p * vec2(4.5, 3.2) + 1.1 * cloud(p * 7.));
        float ring = smoothstep(0., .35, abs(fract(p.y * grain.y + .18 * cloud(p * 8.)) - .5) * 2.);
        float fine = cloud(p * vec2(60., 22.));
        vec4 high = vec4(ridge, plates, .12 * smoothstep(0., .08, patches.x) + .5 * patches.y, ring);
        float h = dot(high, mix4) + .16 * fine;
        float tone = dot(vec4(.15 + .75 * ridge, .2 + .7 * plates, .1 + .9 * patches.y, .2 + .65 * ring), mix4) * (.72 + .5 * fine);
        return vec2(h, tone);
      }
      void main() {
        vec2 p = at * vec2(${tiles.bark.wide}, ${tiles.bark.high}), s = surface(p);
        const float step_ = .003;
        vec2 slope = vec2(surface(p + vec2(step_, 0.)).x - s.x, surface(p + vec2(0., step_)).x - s.x) / step_;
        vec3 n = normalize(vec3(-slope * .02 * deep, 1.));
        gl_FragColor = vec4(n.xy * .5 + .5, clamp(s.y, 0., 1.) * .23, 1.);
      }`,
  },
  // average the large drawing down into its place on the page.
  reduce: {
    vertexShader: `void main() { gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: `
      uniform sampler2D big;
      uniform ivec2 corner;
      void main() {
        ivec2 at = (ivec2(gl_FragCoord.xy) - corner) * ${fine};
        vec4 sum = vec4(0.);
        for (int y = 0; y < ${fine}; y++) for (int x = 0; x < ${fine}; x++) sum += texelFetch(big, at + ivec2(x, y), 0);
        gl_FragColor = sum / ${fine * fine}.;
      }`,
  },
};

// one page for every species of the city.
export function createPictures(count) {
  const wide = mobile ? 512 : 1024;
  const pictures = new T.WebGLArrayRenderTarget(wide, (wide * 3) / 4, count, {
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  pictures.texture.anisotropy = 4;
  return pictures;
}

// paint all pages: first the sprays and the bark, then the grown trees that wear them.
// trees is a list of { kind, mesh, wide, high }. pause() lets the page breathe.
export async function paintPictures(renderer, pictures, trees, pause) {
  const { width: wide, height: high } = pictures;
  // one half of a page at a time, larger than it will be.
  const big = new T.WebGLRenderTarget(wide * fine, (high / 2) * fine);
  const material = ({ uniforms = {}, ...shaders }) => new T.ShaderMaterial({ uniforms, side: T.DoubleSide, ...shaders });
  const inks = { leaves: material(paint.leaves), bark: material(paint.bark), reduce: material(paint.reduce) };
  inks.reduce.uniforms = { big: { value: big.texture }, corner: { value: new T.Vector2() } };
  const scene = new T.Scene(), eye = new T.OrthographicCamera(), camera = new T.OrthographicCamera();
  const sheet = new T.Mesh(new T.PlaneGeometry(2, 2));
  sheet.frustumCulled = false;

  // keep what the game was drawing with, and give it back afterwards.
  function borrow(work) {
    const { autoClear } = renderer, target = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    renderer.getClearColor(kept);
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    const result = work();
    renderer.setRenderTarget(target);
    renderer.setClearColor(kept, alpha);
    renderer.autoClear = autoClear;
    return result;
  }
  function show(mesh, ink) {
    if (ink) mesh.material = ink;
    scene.clear();
    scene.add(mesh);
  }
  // draw into a part of the large sheet. x, y, w and h are shares of the whole page.
  function draw(view, { x, y, w, h }) {
    const s = wide * fine, t = high * fine;
    big.viewport.set(Math.round(x * s), Math.round((y % 0.5) * t), Math.round(w * s), Math.round(h * t));
    renderer.setRenderTarget(big);
    renderer.render(scene, view);
  }
  function half(layer, y, work) {
    borrow(() => {
      big.viewport.set(0, 0, big.width, big.height);
      renderer.setRenderTarget(big);
      renderer.clear();
      work();
      inks.reduce.uniforms.corner.value.set(0, y * high);
      pictures.viewport.set(0, y * high, wide, high / 2);
      // smaller copies come from the last drawing, all pages at once.
      pictures.texture.generateMipmaps = layer === trees.length - 1;
      renderer.setRenderTarget(pictures, layer);
      show(sheet, inks.reduce);
      renderer.render(scene, eye);
      pictures.texture.generateMipmaps = false;
    });
  }

  // compile all shaders side by side before the first one is needed.
  await borrow(() => {
    renderer.setRenderTarget(big);
    scene.add(...Object.values(inks).map((ink) => new T.Mesh(sheet.geometry, ink)), trees[0].mesh);
    return renderer.compileAsync(scene, eye);
  });
  for (const [layer, { kind }] of trees.entries()) {
    await pause();
    const random = randomStream(327);
    half(layer, 0.5, () => {
      for (const place of tiles.sprays) {
        const { position, extra } = sprayModel(kind.spray, kind.leaves.size, random);
        const shape = new T.BufferGeometry();
        shape.setAttribute("position", new T.Float32BufferAttribute(position, 3));
        shape.setAttribute("extra", new T.Float32BufferAttribute(extra, 3));
        const mesh = new T.Mesh(shape, inks.leaves);
        mesh.frustumCulled = false;
        show(mesh);
        draw(eye, place);
        shape.dispose();
      }
      const { mix4, grain, deep } = inks.bark.uniforms;
      mix4.value = kind.bark.mix;
      grain.value.set(...kind.bark.grain);
      deep.value = kind.bark.deep;
      show(sheet, inks.bark);
      draw(eye, bark);
    });
  }
  const { around, above, high: tilts, split } = portraits;
  for (const [layer, { mesh, wide: radius, high: top }] of trees.entries()) {
    await pause();
    half(layer, 0, () => {
      show(mesh);
      for (let i = 0; i <= around + above; i++) {
        const row = i < around ? 0 : i < around + above ? 1 : 2, column = row ? i - around : i;
        const angle = row === 2 ? 0 : (column / (row ? above : around)) * Math.PI * 2, tilt = +tilts[row];
        const tall = 0.5 * top * Math.cos(tilt) + radius * Math.sin(tilt);
        Object.assign(camera, { left: -radius, right: radius, top: tall, bottom: -tall, near: 1, far: 200 });
        camera.updateProjectionMatrix();
        camera.position.set(Math.cos(tilt) * Math.cos(angle), Math.sin(tilt), Math.cos(tilt) * Math.sin(angle)).multiplyScalar(100);
        camera.position.y += top / 2;
        camera.lookAt(0, top / 2, 0);
        draw(camera, { x: column / around, y: row ? split : 0, w: 1 / around, h: row ? 0.5 - split : split });
      }
    });
  }
  for (const used of [big, sheet.geometry, ...Object.values(inks)]) used.dispose();
}
const kept = new T.Color();
