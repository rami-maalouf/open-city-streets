// what stands on the land close to the eye: grass, stones and crowns. the graphics card
// finds the ground and the colour under each blade by itself, so a frame costs the
// processor nothing. the crowns stand where the worker has painted them.
import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { light } from "./air.js";
import { side, rim, posts } from "./land-grid.js";
import { hillShade } from "./land-shade.js";

const full = side + 2 * rim;
const calm = matchMedia("(prefers-reduced-motion: reduce)");
// tufts stand on squares around the eye. each square is twice as wide as the one inside it.
const wide = mobile ? 36 : 60,
  rings = mobile ? 2 : 3,
  pitch = 0.5;
export const grassReach = Math.round(pitch * wide * 0.71 * 2 ** (rings - 1));
// how much light dry grass throws back.
export const straw = "0.4, 0.31, 0.15";
// how far the stones reach, and the distance between them where the land is full of them.
const stones = mobile ? 26 : 48,
  apart = 1.1;
// crowns with all their twigs near by, and with fewer and larger ones further off.
const bands = [
  { reach: 25, most: mobile ? 6 : 14, twigs: 480 },
  { reach: 80, most: mobile ? 24 : 70, twigs: 170 },
  { reach: 250, most: mobile ? 200 : 560, twigs: 22 },
];
const [{ twigs }] = bands,
  last = bands.at(-1);

const common = `
  #include <common>
  #include <light>
  ${hillShade}
  uniform float clock;
  varying vec3 tint;
  // four numbers for a place. the same place always gives the same ones.
  vec4 dice(ivec3 p) {
    uvec4 v = uvec4(uvec3(p), 7u) * 1664525u + 1013904223u;
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    v ^= v >> 16u;
    v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
    return vec4(v) / 4294967295.;
  }
  // a breeze that runs over the ground in waves.
  vec2 breeze(vec2 at, float own) {
    float wave = sin(dot(at, vec2(.11, .07)) - clock * 1.3) + .5 * sin(dot(at, vec2(-.23, .31)) - clock * 2.1);
    return vec2(.8, .6) * (.12 + .1 * wave + .06 * sin(clock * 5. + own * 6.3));
  }`;

const seek = `
  uniform sampler2DArray paint, shape, ground;
  uniform vec4 patches[4];
  uniform vec2 span, ahead;
  // the ground, the colour and the height of the grass at a place.
  bool stand(vec2 spot, out vec3 foot, out vec3 soil, out float grass, out float slope) {
    for (int k = 0; k < 4; k++) {
      vec2 at = vec2(spot.x - patches[k].x, patches[k].y - spot.y) / span;
      if (patches[k].w < 1. || at != clamp(at, 0., .9999)) continue;
      vec3 coord = vec3((${rim}. + ${side}. * at.yx) / ${full}., patches[k].z);
      vec2 cell = at * ${posts - 1}., f = fract(cell);
      ivec3 low = ivec3(cell.yx, int(patches[k].z));
      float a = texelFetch(ground, low, 0).g, b = texelFetch(ground, low + ivec3(0, 1, 0), 0).g,
        c = texelFetch(ground, low + ivec3(1, 0, 0), 0).g, d = texelFetch(ground, low + ivec3(1, 1, 0), 0).g;
      // the same two facets that the land draws.
      float y = f.x + f.y < 1. ? a + f.x * (b - a) + f.y * (c - a) : d + (1. - f.x) * (c - d) + (1. - f.y) * (b - d);
      foot = vec3(spot.x, y - .22, spot.y);
      vec4 below = textureLod(paint, coord, 0.);
      soil = below.rgb / 1.5;
      vec4 face = textureLod(shape, coord, 0.);
      // none grows on the pavement of a town.
      grass = face.a * 25.5 * step(below.a, .74);
      // the root of the slope, as the worker keeps it.
      slope = length(face.xy * 2. - 1.);
      slope *= slope;
      return true;
    }
    return false;
  }
  // most of what stands around the eye is beside or behind the picture.
  bool unseen(vec2 spot) {
    vec4 at = projectionMatrix * viewMatrix * vec4(spot.x, cameraPosition.y - 1., spot.y, 1.);
    return at.w < -2. || abs(at.x) > at.w * 1.15 + 3.;
  }
  // the square of a ring that this copy stands on.
  ivec3 square(int wide, float pitch, out float step, out float reach) {
    int ring = gl_InstanceID / (wide * wide), k = gl_InstanceID % (wide * wide);
    step = pitch * exp2(float(ring));
    reach = step * float(wide) * .71;
    vec2 middle = cameraPosition.xz + ahead * reach * .3;
    return ivec3(ivec2(floor(middle / step)) + ivec2(k % wide, k / wide) - wide / 2, ring);
  }`;

const plain = `
  varying vec3 tint;
  void main() {
    gl_FragColor = vec4(tint, 1.);
  }`;

// a tuft is two cards that cross, and a card is a row of blades. nobody mows the verge, so the
// blades there are high enough to run in the wind.
const row = 24;
const grassShader = `${common}${seek}
  uniform float dry;
  varying vec4 card;
  void main() {
    float step, reach;
    ivec3 cell = square(${wide}, ${pitch}, step, reach);
    vec4 tuft = dice(cell), own = dice(ivec3(cell.xy * 8 + int(position.z), cell.z + 9));
    float turn = 6.283 * tuft.z + 1.571 * position.z + own.x - .5, along = position.y;
    vec2 spot = (vec2(cell.xy) + tuft.xy) * step, across = vec2(cos(turn), sin(turn));
    float away = distance(spot, cameraPosition.xz);
    float size = 1. - smoothstep(.7 * reach, reach, away);
    if (cell.z > 0) size *= smoothstep(.34 * reach, .5 * reach, away);
    gl_Position = vec4(0.);
    if (size <= 0. || unseen(spot)) return;
    spot += across * position.x * .8 * step;
    vec3 foot, soil;
    float grass, slope;
    // a side of a card where nothing grows has no height, but it still stands on the ground: a streak would hang down
    // from there into a tunnel.
    bool there = stand(spot, foot, soil, grass, slope);
    if (!there) foot = vec3(spot.x, cameraPosition.y - 3., spot.y);
    there = there && grass < 1.1;
    float high = there ? grass * size * (1.1 + .9 * own.y) : 0.;
    vec3 at = foot;
    at.xz += (vec2(across.y, -across.x) * (own.z - .5) * .7 + breeze(foot.xz, tuft.w)) * high * along;
    at.y += high * along;
    // a dry stalk carries an ear, a green blade does not.
    bool stalk = own.w < dry;
    vec3 leaf = (stalk ? mix(soil * 1.25, vec3(${straw}), .5) : soil * vec3(.92, 1.06, .75)) * mix(.55, 1.25, along);
    leaf = mix(leaf, vec3(.75), .8 * snowfall);
    vec3 up = normalize(vec3(.3 * across.y, 1., -.3 * across.x));
    vec3 lit = leaf * (ambient(up) * mix(.5, 1., along) + sunlight * (.3 + .7 * max(0., dot(up, sun))) * sunReach(at) * overHills(at) * mix(.5, 1., along));
    tint = air(lit, at);
    // a blade is never thinner than a pixel, or it would flicker.
    float thick = clamp(away * .0011 * ${row}. / (1.6 * step), .16, .45);
    card = vec4((position.x * .5 + .5) * ${row}., along, 91. * own.x, there ? (stalk ? -thick : thick) : 0.);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  }`;

const grassSurface = `
  varying vec3 tint;
  varying vec4 card;
  float luckOf(float k) { return fract(sin(k * 12.99 + floor(card.z) * 78.23) * 43758.5); }
  void main() {
    // the blades stand in clumps, which are high in their middle and open towards the light.
    float clump = floor(card.x / ${row / 3}.), off = (card.x - (clump + .5) * ${row / 3}.) / (1. + .7 * card.y * card.y), which = floor(off);
    float luck = luckOf(which + 31. * clump), more = fract(luck * 91.7), edge = (which + .5) / ${row / 6}.;
    float along = card.y / ((1. - .5 * edge * edge) * (.55 + .45 * luck) * (.5 + .5 * luckOf(clump + 71.))), thick = abs(card.w);
    // a leaf ends in a point. a stalk is thin up to its ear.
    thick *= card.w > 0. ? 1.3 * (1. - along) : along < .72 ? .55 : 4. * (1.02 - along) + .2;
    if (along > 1. || abs(off - which - .5 - (more - .5) * .8 * along * along) > thick) discard;
    gl_FragColor = vec4(tint * (.7 + .6 * more), 1.);
  }`;

const stoneShader = (wide, pitch, mown) => `${common}${seek}
  uniform vec3 pale;
  varying vec3 world;
  void main() {
    float step, reach;
    ivec3 cell = square(${wide}, ${pitch.toFixed(2)}, step, reach);
    vec4 own = dice(ivec3(cell.xy, cell.z + 20));
    vec2 spot = (vec2(cell.xy) + own.xy) * step;
    float away = distance(spot, cameraPosition.xz);
    float size = (.05 + .5 * pow(own.w, 7.)) * exp2(float(cell.z)) * (1. - smoothstep(.75 * reach, reach, away));
    if (cell.z > 0) size *= smoothstep(.34 * reach, .5 * reach, away);
    vec3 foot, soil;
    float grass, slope;
    gl_Position = vec4(0.);
    if (size <= 0. || unseen(spot) || !stand(spot, foot, soil, grass, slope) || grass < ${mown} || grass > 1.1) return;
    // people have cleared the stones from flat land.
    if (own.z > smoothstep(.04, .2, slope)) return;
    // every corner has its own length, so no two stones are the same.
    vec4 rough = dice(ivec3(cell.xy * 16 + gl_VertexID, cell.z + 40));
    float turn = 6.283 * own.x * 7.;
    vec3 at = position * (.65 + .7 * rough.x) * size * vec3(1.2, .75, .85);
    at.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * at.xz;
    world = foot + at + vec3(0., .2 * size, 0.);
    tint = mix(soil, pale, .7) * (.75 + .5 * own.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }`;
const stoneSurface = `
  #include <common>
  #include <light>
  ${hillShade}
  varying vec3 tint, world;
  void main() {
    vec3 up = normalize(cross(dFdx(world), dFdy(world)));
    vec3 lit = mix(tint, vec3(.8), snowfall * smoothstep(.3, .7, up.y)) * (ambient(up) * (.45 + .55 * max(0., up.y)) + sunlight * max(0., dot(up, sun)) * sunReach(world) * overHills(world));
    gl_FragColor = vec4(air(lit, world), 1.);
  }`;

const crownShader = `${common}
  uniform float spire;
  attribute vec4 leaf;
  attribute vec4 spot;
  attribute vec4 look;
  varying vec4 card;
  void main() {
    float away = distance(spot.xz, cameraPosition.xz), c = cos(look.z * 6.283), s = sin(look.z * 6.283);
    // twigs drop out one by one with the distance, and the others grow.
    float keep = clamp(${((bands[1].twigs / twigs) * bands[0].reach ** 2).toFixed(1)} / (away * away), ${(last.twigs / twigs).toFixed(3)}, 1.);
    float size = (1. - smoothstep(${(last.reach * 0.88).toFixed(1)}, ${last.reach}., away)) * (leaf.w < 0. ? 1. : 1. / sqrt(keep));
    gl_Position = vec4(0.);
    if (leaf.w > keep || size <= 0.) return;
    int corner = gl_VertexID & 3;
    // the higher and the darker the land lies, the more of its trees are spruces. the others are aspens.
    bool cone = fract(look.z * 7.7) < spire * smoothstep(-200., 250., spot.y) * mix(.12, 1., look.w), wood = leaf.w < 0.;
    // a large card moves inwards, so that the crown keeps its size.
    vec3 middle = leaf.xyz, at = wood ? position : middle * (1.1 - .1 * size) + (position - middle) * size;
    // it holds several twigs side by side, so a leaf stays about 9 cm long on every tree, and further off a few pixels.
    float rows = max(1., floor(.09 * size * spot.w / max(.13, away * .0036)));
    if (cone && leaf.w < -1.5) return;
    if (cone && wood) at *= vec3(1. - 1.2 * at.y, 1.7, 1. - 1.2 * at.y);
    else if (cone) {
      // the boughs of a spruce go round the stem, long ones near the ground, and hang a little.
      // near or far, all of them end at the outside of the tree, and the first few already reach its top.
      float k = floor(leaf.w * ${twigs}. + .5), t = 1. - sqrt(1. - fract(k * .618034)), turn = k * 3.58;
      float reach = (1.06 - t) * (.76 + .28 * fract(k * .37)), bough = min((.07 + .12 * (1. - t)) * size, .5 * reach);
      vec2 way = vec2(cos(turn), sin(turn));
      middle = vec3(way * (reach - bough), 2.1 * t - 1.1).xzy;
      at = middle + bough * ((corner == 0 || corner == 3 ? 1. : -1.) * vec3(way, -.5).xzy + (corner < 2 ? .7 : -.7) * vec3(-way.y, .35, way.x));
      rows = -clamp(floor(2. * bough * spot.w / max(.14, away * .0045)), 3., 16.);
    }
    card = vec4(corner == 0 || corner == 3, corner < 2, wood ? 0. : rows, leaf.w * 91.7);
    at.xz = mat2(c, s, -s, c) * at.xz;
    vec3 out_ = normalize(vec3(middle.x * c - middle.z * s, cone ? .5 : middle.y + .25, middle.x * s + middle.z * c));
    vec3 world = spot.xyz + vec3(at.x * spot.w, look.x * (wood ? at.y : .55 + .45 * at.y), at.z * spot.w);
    world.xz += breeze(spot.xz, look.z) * .05 * at.y * look.x;
    float own = fract(leaf.w * 77.7 + look.z), inside = cone ? 1. : length(leaf.xyz);
    // a third of the leaves is almost dark, and so is the inside of a crown.
    float shade = smoothstep(.35, 1., inside) * mix(.35, 1., smoothstep(-.8, .7, middle.y)) * (own < .3 ? .45 : .8 + .4 * own);
    vec3 skin = wood ? (cone || spire == 0. ? vec3(.075, .06, .048) : vec3(.27, .27, .2) * (.6 + .4 * step(.3, fract(at.y * 3.1 + look.z * 9.)))) : (cone ? vec3(.06, .09, .055) : vec3(.115, .145, .06)) * look.y * mix(vec3(1.), vec3(1.3, 1.12, 1.25), own);
    skin = mix(skin, vec3(.75), .7 * snowfall * smoothstep(-.2, .7, middle.y));
    float direct = wood ? .35 : .12 + .88 * max(0., dot(out_, sun));
    vec3 lit = skin * (ambient(out_) * mix(.4, 1., shade) + sunlight * direct * shade * sunReach(world) * overHills(world));
    tint = air(lit, world);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }`;

// a card is a row of twigs with four pairs of leaves. each leaf is a lens that points forward.
// for a spruce it is one bough: twigs that lean forward on both sides, and a point at the end.
const crownSurface = `
  varying vec3 tint;
  varying vec4 card;
  void main() {
    float tone = 1.;
    if (card.z < 0.) {
      float across = abs(card.y * 2. - 1.), twig = card.x * -card.z - 1.4 * across, which = floor(twig);
      float luck = fract(sin(which * 12.99 + step(.5, card.y) * 37.7 + card.w) * 43758.5);
      if (across > min(1., 1.7 * (1. - card.x)) * (.7 + .3 * luck) || twig - which > 1. - .55 * across) discard;
      tone = mix(.5, 1.1, max(card.x, across)) * (.8 + .4 * luck);
    } else if (card.z > 0.) {
      // the twigs bend and start where they like, and each leaf has its own place, size and turn, or all of them would stand in rows.
      float bend = .34 * sin(card.x * 5.3 + card.w * 7.), twig = floor(card.y * card.z + bend), start = fract(twig * .618 + card.w);
      float across = fract(card.y * card.z + bend) * 2. - 1., right = step(0., across), along = card.x * card.z * 4. + .5 * right + start;
      vec2 which = vec2(floor(along), 2. * twig + right);
      float luck = fract(52.98 * fract(dot(which, vec2(.0671, .0058)) + card.w)), own = fract(luck * 37.), turn = .3 + 1.2 * own;
      vec2 at = vec2(.5 * fract(along) - .25, .62 * abs(across) - .31) + .16 * vec2(fract(luck * 91.) - .5, own - .5);
      vec2 leaf = vec2(dot(at, vec2(cos(turn), sin(turn))), dot(at, vec2(-sin(turn), cos(turn)))) * (1.25 - .45 * fract(luck * 13.));
      // some leaves are missing, and more of them far from the middle, or a card would show its edge.
      vec2 centre = (which + .5 - vec2(start, 2. * bend)) / card.z * vec2(.5, 1.) - 1.;
      if (abs(leaf.y) > .16 - 1.4 * leaf.x * leaf.x || luck > 1.3 - dot(centre, centre)) discard;
      tone = .65 + .75 * luck;
    }
    gl_FragColor = vec4(tint * tone, 1.);
  }`;

function grassShape() {
  const points = [];
  for (const card of [0, 1]) points.push(-1, 0, card, 1, 0, card, 1, 1, card, -1, 1, card);
  const shape = new T.InstancedBufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  shape.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  shape.instanceCount = wide * wide * rings;
  return shape;
}

function stoneShape(wide) {
  const g = (1 + Math.sqrt(5)) / 2,
    corners = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) corners.push([0, a, b], [a, b, 0], [b, 0, a]);
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 2.1;
  const index = [];
  for (let a = 0; a < 12; a++)
    for (let b = a + 1; b < 12; b++)
      for (let c = b + 1; c < 12; c++) {
        const [p, q, r] = [corners[a], corners[b], corners[c]];
        if (!near(p, q) || !near(q, r) || !near(p, r)) continue;
        const out = new T.Vector3(...q).cross(new T.Vector3(...r)).dot(new T.Vector3(...p)) > 0;
        index.push(...(out ? [a, b, c] : [a, c, b]));
      }
  const shape = new T.InstancedBufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(corners.flat().map((v) => v / 1.9), 3));
  shape.setIndex(index);
  shape.instanceCount = wide * wide * 2;
  return shape;
}

// a trunk, and twigs on a few round limbs. the first twigs alone still give the whole form.
function crownShape() {
  let seed = 7;
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const round = () => {
    const y = 2 * luck() - 1,
      turn = 2 * Math.PI * luck(),
      r = Math.sqrt(1 - y * y);
    return new T.Vector3(r * Math.cos(turn), y, r * Math.sin(turn));
  };
  const points = [],
    centres = [],
    index = [];
  const sides = 5;
  for (let k = 0; k <= sides; k++)
    for (const y of [-0.02, 0.55]) {
      const turn = (2 * Math.PI * k) / sides,
        r = y < 0 ? 0.055 : 0.02;
      points.push(r * Math.cos(turn), y, r * Math.sin(turn));
      centres.push(Math.cos(turn), 0, Math.sin(turn), -1);
      if (k < sides) index.push(2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 2, 2 * k + 1, 2 * k + 3);
    }
  const trunk = index.length;
  const limbs = Array.from({ length: 9 }, (_, k) => {
    const turn = 2.4 * k;
    return new T.Vector3(Math.cos(turn) * 0.55, -0.45 + 0.13 * k, Math.sin(turn) * 0.55).multiplyScalar(k > 6 ? 0.45 : 1);
  });
  // the wood of a limb leaves the stem below its leaves and ends among them. it is a thin cone, and a spruce has none.
  // it has four corners, so the corners of the leaves still start at a multiple of four.
  limbs.forEach(({ x, y, z }, k) => {
    const first = points.length / 3, foot = 0.2 + 0.035 * k, far = Math.hypot(x, z), long = 0.8;
    for (let side = 0; side < 3; side++) {
      const turn = (2 * Math.PI * side) / 3, across = Math.cos(turn) / far, up = Math.sin(turn);
      points.push(-0.026 * across * z, foot + 0.013 * up, 0.026 * across * x);
      centres.push(-across * z, up, across * x, -2);
      index.push(first + side, first + ((side + 1) % 3), first + 3);
    }
    points.push(long * x, foot + long * (0.55 + 0.45 * y - foot), long * z);
    centres.push(0, 1, 0, -2);
  });
  const wood = index.length;

  for (let k = 0; k < twigs; k++) {
    const middle = limbs[k % limbs.length].clone().addScaledVector(round(), 0.46 * (0.55 + 0.45 * luck()));
    if (middle.length() > 1) middle.normalize();

    // a spray lies on the outside of the crown, a little out of line.
    const out = middle.clone().normalize().addScaledVector(round(), 0.7).normalize(),
      a = round().cross(out).normalize(),
      b = out.clone().cross(a),
      size = 0.083 + 0.044 * luck(),
      first = points.length / 3;
    for (const [u, v] of [[1, 0.62], [-1, 0.62], [-1, -0.62], [1, -0.62]]) {
      points.push(...middle.clone().addScaledVector(a, u * size).addScaledVector(b, v * size));
      centres.push(...middle, k / twigs);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  // from far away nobody sees the limbs.
  const part = (count, near) => [...index.slice(0, near ? wood : trunk), ...index.slice(wood, wood + 6 * count)];
  return { points: new T.Float32BufferAttribute(points, 3), centres: new T.Float32BufferAttribute(centres, 4), part };
}

// `dry` is the share of grass that is straw, `spire` the share of trees that are spruces, and
// `stony` the share of the places for a stone that have one. no stone lies in grass that is lower than `mown`.
export function createGrowth({ scene, uniforms, grid, finest, grass, dry, stony, pale, mown = 0.05, spire = 0 }) {
  const shared = {
    ...light,
    ...uniforms,
    clock: { value: 0 },
    patches: { value: new Float32Array(16) },
    span: { value: new T.Vector2(...grid.size(finest)) },
    ahead: { value: new T.Vector2() },
    dry: { value: dry },
    spire: { value: spire },
    pale: { value: pale },
  };
  const group = new T.Group();
  group.name = "growth";
  const add = (geometry, vertexShader, fragmentShader = plain, side = T.DoubleSide) => {
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({ uniforms: shared, vertexShader, fragmentShader, side }));
    mesh.frustumCulled = false;
    // a surface with holes comes after the solid ones.
    mesh.renderOrder = 2;
    group.add(mesh);
    return mesh;
  };
  if (grass) add(grassShape(), grassShader, grassSurface);
  if (stony) {
    const pitch = apart / Math.sqrt(stony),
      wide = Math.round(stones / pitch);
    add(stoneShape(wide), stoneShader(wide, pitch, mown), stoneSurface, T.FrontSide);
  }
  const crown = crownShape();
  const crowns = bands.map(({ most, twigs, reach }) => {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", crown.points);
    geometry.setAttribute("leaf", crown.centres);
    geometry.setIndex(crown.part(twigs, reach < last.reach));
    const [spot, look] = ["spot", "look"].map((name) => {
      const column = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(T.DynamicDrawUsage);
      geometry.setAttribute(name, column);
      return column;
    });
    geometry.instanceCount = 0;
    add(geometry, crownShader, crownSurface);
    return { geometry, spot, look };
  });
  scene.add(group);

  const eye = new T.Vector3(),
    before = new T.Vector3(Infinity, 0, 0),
    facing = new T.Vector2();
  let known = "";

  // the nearest crowns in the view and a little beside it, as many as there is room for.
  function gather(tiles, camera) {
    const edge = Math.cos(Math.atan(1 / camera.projectionMatrix.elements[0]) + 0.25);
    const { x: dx, y: dz } = facing;
    const ring = new Uint32Array(last.reach / 5);
    const each = (visit) => {
      for (const { crowns: rows } of tiles)
        for (let k = 0; k < rows.length; k += 8) {
          const x = rows[k] - eye.x,
            z = rows[k + 2] - eye.z,
            away = Math.hypot(x, z);
          if (away < last.reach && x * dx + z * dz > edge * away - 6) visit((away / 5) | 0, rows, k);
        }
    };
    each((away) => ring[away]++);
    // where a band is full, the next one begins. the nearest crowns come first in each, because
    // they hide a part of the others.
    const begin = [],
      ends = [];
    let k = 0;
    bands.forEach(({ reach, most }, band) => {
      let count = 0;
      for (; k < reach / 5 && count + ring[k] <= most; count += ring[k++]) begin[k] = count;
      ends.push(k);
      crowns[band].geometry.instanceCount = count;
    });
    each((away, rows, k) => {
      const crown = crowns[ends.findIndex((end) => away < end)];
      if (!crown) return;
      const row = 4 * begin[away]++;
      crown.spot.array.set(rows.subarray(k, k + 4), row);
      crown.look.array.set(rows.subarray(k + 4, k + 8), row);
    });
    for (const { spot, look } of crowns) spot.needsUpdate = look.needsUpdate = true;
  }

  // `tile` gives a painted tile of the finest level, if it is there.
  function update(camera, now, tile) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    const e = camera.matrixWorld.elements,
      flat = Math.hypot(e[8], e[10]) || 1;
    const ahead = shared.ahead.value.set(-e[8] / flat, -e[10] / flat);
    if (!calm.matches) shared.clock.value = (now / 1000) % 3600;
    const [u, v] = grid.place(finest, eye.x, eye.z);
    // the four tiles around the nearest corner hold the grass.
    for (let k = 0; k < 4; k++) {
      const here = tile(Math.round(u) - 1 + (k >> 1), Math.round(v) - 1 + (k & 1));
      shared.patches.value.set(here ? [here.x, here.z, here.layer, 1] : [0, 0, 0, 0], 4 * k);
    }
    const tiles = [];
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++) {
        const here = tile(Math.floor(u) + i, Math.floor(v) + j);
        if (here) tiles.push(here);
      }
    group.visible = tiles.length > 0;
    const names = tiles.map((here) => here.id).join();
    if (names === known && before.distanceToSquared(eye) < 25 && ahead.dot(facing) > 0.985) return;
    known = names;
    before.copy(eye);
    facing.copy(ahead);
    gather(tiles, camera);
  }

  function dispose() {
    group.removeFromParent();
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return { group, update, dispose };
}
