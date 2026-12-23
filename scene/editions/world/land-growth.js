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
// blades stand on squares around the eye. each square is twice as wide as the one inside it.
const wide = mobile ? 36 : 60,
  rings = mobile ? 2 : 3,
  blades = 6;
const stones = mobile ? 24 : 44;
// crowns with all their twigs near by, and with fewer and larger ones further off.
const bands = [
  { reach: 30, most: mobile ? 8 : 24, twigs: 480 },
  { reach: 90, most: mobile ? 32 : 90, twigs: 190 },
  { reach: 270, most: mobile ? 240 : 700, twigs: 34 },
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
      soil = textureLod(paint, coord, 0.).rgb / 1.5;
      vec4 face = textureLod(shape, coord, 0.);
      grass = face.a * 25.5;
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

const grassShader = `${common}${seek}
  void main() {
    float step, reach;
    ivec3 cell = square(${wide}, .42, step, reach);
    vec4 tuft = dice(cell), own = dice(ivec3(cell.xy * 8 + int(position.z), cell.z + 9));
    float turn = 6.283 * own.x, along = position.y, ring = float(cell.z);
    vec2 lean = vec2(cos(turn), sin(turn));
    vec2 spot = (vec2(cell.xy) + tuft.xy) * step + lean * step * .55 * own.y;
    float away = distance(spot, cameraPosition.xz);
    float size = 1. - smoothstep(.7 * reach, reach, away);
    if (cell.z > 0) size *= smoothstep(.34 * reach, .5 * reach, away);
    vec3 foot, soil;
    float grass, slope;
    gl_Position = vec4(0.);
    if (size <= 0. || unseen(spot) || !stand(spot, foot, soil, grass, slope) || grass < .05 || grass > 1.1) return;
    float high = grass * size * (.5 + own.z) * (1. + .2 * ring);
    // a blade is never thinner than a pixel, or it would flicker.
    float thick = max(.005 * exp2(ring), away * .0009) * (.7 + .6 * own.w);
    vec2 face = normalize(foot.xz - cameraPosition.xz);
    vec3 at = foot;
    at.xz += normalize(vec2(-face.y, face.x) + .6 * lean) * position.x * thick * (1. - along);
    at.xz += (lean * (.2 + .5 * own.w) + breeze(foot.xz, own.x)) * high * along * along;
    at.y += high * along;
    // a third of the blades is dry.
    vec3 leaf = soil * (own.w > .66 ? vec3(1.3, 1.14, .85) : vec3(.92, 1.04, .8)) * (.7 + .6 * own.z) * mix(.35, 1.3, along);
    leaf = mix(leaf, vec3(.75), .8 * snowfall);
    vec3 up = normalize(vec3(lean.x * .5, 1., lean.y * .5));
    vec3 lit = leaf * (ambient(up) * mix(.5, 1., along) + sunlight * (.25 + .75 * max(0., dot(up, sun))) * sunReach(at) * overHills(at) * mix(.5, 1., along));
    tint = air(lit, at);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  }`;

const stoneShader = `${common}${seek}
  uniform float stony;
  uniform vec3 pale;
  varying vec3 world;
  void main() {
    float step, reach;
    ivec3 cell = square(${stones}, 1.1, step, reach);
    vec4 own = dice(ivec3(cell.xy, cell.z + 20));
    vec2 spot = (vec2(cell.xy) + own.xy) * step;
    float away = distance(spot, cameraPosition.xz);
    float size = (.05 + .5 * pow(own.w, 7.)) * exp2(float(cell.z)) * (1. - smoothstep(.75 * reach, reach, away));
    if (cell.z > 0) size *= smoothstep(.34 * reach, .5 * reach, away);
    vec3 foot, soil;
    float grass, slope;
    gl_Position = vec4(0.);
    if (own.z > stony || size <= 0. || unseen(spot) || !stand(spot, foot, soil, grass, slope) || grass < .05 || grass > 1.1) return;
    // people have cleared the stones from flat land.
    if (own.z > stony * smoothstep(.04, .2, slope)) return;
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
  attribute vec4 leaf;
  attribute vec4 spot;
  attribute vec4 look;
  varying vec4 card;
  void main() {
    float away = distance(spot.xz, cameraPosition.xz), c = cos(look.z * 6.283), s = sin(look.z * 6.283);
    // twigs drop out one by one with the distance, and the others grow.
    float keep = clamp(${((bands[1].twigs / twigs) * bands[0].reach ** 2).toFixed(1)} / (away * away), ${(last.twigs / twigs).toFixed(3)}, 1.);
    float size = (1. - smoothstep(${last.reach * 0.88}, ${last.reach}., away)) * (leaf.w < 0. ? 1. : 1. / sqrt(keep));
    gl_Position = vec4(0.);
    if (leaf.w > keep || size <= 0.) return;
    // a large card moves inwards, so that the crown keeps its size.
    vec3 at = leaf.w < 0. ? position : leaf.xyz * (1.1 - .1 * size) + (position - leaf.xyz) * size;
    // a large card holds several twigs side by side, so a leaf stays about 15 cm long.
    int corner = gl_VertexID & 3;
    float rows = max(1., floor(.09 * size * spot.w / max(.26, away * .005)));
    card = vec4(corner == 0 || corner == 3, corner < 2, leaf.w < 0. ? 0. : rows, leaf.w * 91.7);
    at.xz = mat2(c, s, -s, c) * at.xz;
    vec3 out_ = normalize(vec3(leaf.x * c - leaf.z * s, leaf.y + .25, leaf.x * s + leaf.z * c));
    vec3 world = spot.xyz + vec3(at.x * spot.w, look.x * (leaf.w < 0. ? at.y : .55 + .45 * at.y), at.z * spot.w);
    world.xz += breeze(spot.xz, look.z) * .05 * at.y * look.x;
    float own = fract(leaf.w * 77.7 + look.z), inside = length(leaf.xyz);
    // a third of the leaves is almost dark, and so is the inside of a crown.
    float shade = smoothstep(.35, 1., inside) * mix(.35, 1., smoothstep(-.8, .7, leaf.y)) * (own < .3 ? .45 : .8 + .4 * own);
    vec3 skin = leaf.w < 0. ? vec3(.075, .06, .048) : vec3(.066, .082, .036) * look.y * mix(vec3(1.), vec3(1.3, 1.12, 1.25), own);
    skin = mix(skin, vec3(.75), .7 * snowfall * smoothstep(-.2, .7, leaf.y));
    float direct = leaf.w < 0. ? .35 : .12 + .88 * max(0., dot(out_, sun));
    vec3 lit = skin * (ambient(out_) * mix(.4, 1., shade) + sunlight * direct * shade * sunReach(world) * overHills(world));
    tint = air(lit, world);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
  }`;

// a card is a row of twigs with four pairs of leaves. each leaf is a lens that points forward.
const crownSurface = `
  varying vec3 tint;
  varying vec4 card;
  void main() {
    float tone = 1.;
    if (card.z > 0.) {
      float across = fract(card.y * card.z) * 2. - 1., right = step(0., across), along = card.x * card.z * 4. + .5 * right;
      vec2 at = vec2(.5 * fract(along) - .25, .62 * abs(across) - .31);
      vec2 leaf = vec2(dot(at, vec2(.64, .77)), dot(at, vec2(-.77, .64)));
      // some leaves are missing, and more of them at the corners, or a card would show its edge.
      vec2 which = vec2(floor(along), 2. * floor(card.y * card.z) + right), centre = (which + .5) / card.z * vec2(.5, 1.) - 1.;
      float luck = fract(52.98 * fract(dot(which, vec2(.0671, .0058)) + card.w));
      if (abs(leaf.y) > .16 - 1.4 * leaf.x * leaf.x || luck > 1.15 - .6 * dot(centre, centre)) discard;
      tone = .65 + .75 * luck;
    }
    gl_FragColor = vec4(tint * tone, 1.);
  }`;

function grassShape() {
  const points = [];
  for (let blade = 0; blade < blades; blade++) points.push(-1, 0, blade, 1, 0, blade, 0, 1, blade);
  const shape = new T.InstancedBufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  shape.instanceCount = wide * wide * rings;
  return shape;
}

function stoneShape() {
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
  shape.instanceCount = stones * stones * 2;
  return shape;
}

// a trunk, and twigs on a few round limbs. the first twigs alone still give the whole form.
// `spire` turns the round crown into the cone of a spruce.
function crownShape(spire) {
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
  const limbs = Array.from({ length: 9 }, (_, k) => {
    const turn = 2.4 * k;
    return new T.Vector3(Math.cos(turn) * 0.55, -0.45 + 0.13 * k, Math.sin(turn) * 0.55).multiplyScalar(k > 6 ? 0.45 : 1);
  });
  const narrow = (at) => {
    const thin = 1 - spire * (0.45 + 0.5 * at.y);
    return at.set(at.x * thin, at.y, at.z * thin);
  };
  for (let k = 0; k < twigs; k++) {
    const middle = limbs[k % limbs.length].clone().addScaledVector(round(), 0.46 * (0.55 + 0.45 * luck()));
    if (middle.length() > 1) middle.normalize();
    narrow(middle);
    // a spray lies on the outside of the crown, a little out of line.
    const out = middle.clone().normalize().addScaledVector(round(), 0.7).normalize(),
      a = round().cross(out).normalize(),
      b = out.clone().cross(a),
      size = 0.075 + 0.04 * luck(),
      first = points.length / 3;
    for (const [u, v] of [[1, 0.62], [-1, 0.62], [-1, -0.62], [1, -0.62]]) {
      points.push(...middle.clone().addScaledVector(a, u * size).addScaledVector(b, v * size));
      centres.push(...middle, k / twigs);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { points: new T.Float32BufferAttribute(points, 3), centres: new T.Float32BufferAttribute(centres, 4), index, trunk: sides * 6 };
}

export function createGrowth({ scene, uniforms, grid, finest, grass, stony, pale, spire = 0 }) {
  const shared = {
    ...light,
    ...uniforms,
    clock: { value: 0 },
    patches: { value: new Float32Array(16) },
    span: { value: new T.Vector2(...grid.size(finest)) },
    ahead: { value: new T.Vector2() },
    stony: { value: stony },
    pale: { value: pale },
  };
  const group = new T.Group();
  group.name = "growth";
  const add = (geometry, vertexShader, fragmentShader = plain, side = T.DoubleSide) => {
    const mesh = new T.Mesh(geometry, new T.ShaderMaterial({ uniforms: shared, vertexShader, fragmentShader, side }));
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  };
  if (grass) add(grassShape(), grassShader);
  if (stony) add(stoneShape(), stoneShader, stoneSurface, T.FrontSide);
  const crown = crownShape(spire);
  const crowns = bands.map(({ most, twigs }) => {
    const geometry = new T.InstancedBufferGeometry();
    geometry.setAttribute("position", crown.points);
    geometry.setAttribute("leaf", crown.centres);
    geometry.setIndex(crown.index.slice(0, crown.trunk + 6 * twigs));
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
    // where a band is full, the next one begins.
    let k = 0;
    const ends = bands.map(({ reach, most }) => {
      for (let sum = 0; k < reach / 5 && sum + ring[k] <= most; k++) sum += ring[k];
      return k;
    });
    const count = bands.map(() => 0);
    each((away, rows, k) => {
      const which = ends.findIndex((end) => away < end);
      if (which < 0) return;
      crowns[which].spot.array.set(rows.subarray(k, k + 4), 4 * count[which]);
      crowns[which].look.array.set(rows.subarray(k + 4, k + 8), 4 * count[which]++);
    });
    crowns.forEach(({ geometry, spot, look }, k) => {
      geometry.instanceCount = count[k];
      spot.needsUpdate = look.needsUpdate = true;
    });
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
