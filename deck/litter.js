// what lies at the edge of the road: dry leaves under the trees and along the kerb, and paper beside the bins. it is quiet
// until a car goes by. then it jumps up, whirls behind the car and comes to rest somewhere else.
//
// nothing about it is in the files of the map. each tree and each bin has the same leaves and papers around it every
// time, and a leaf that has moved stays there for as long as its tree is near.
import * as T from "./three.js";
import { light } from "./air.js";
import { cellOf } from "./cells.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";
import { furniture } from "./props.js";
import { randomStream } from "./random.js";
import { marks } from "./street-map.js";
import { cities } from "./street-surface.js";
import { canvasMap } from "./surfaces.js";
import { wind } from "./wind.js";

const reach = mobile ? 34 : 55, most = mobile ? 130 : 480, row = 12;
// a car pushes the air away this far beside it, and drags it along behind.
const beside = 1.5, half = 0.92, long = 2.3;
// palms and needles leave nothing that would fly.
const bare = /palm|spruce|pine|cypress|ghaf/i, wide = /maple|plane|oak|poplar|poinciana/i;
const keepers = new Set(["bin", "newsbox", "crates"]);
const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)");
const { hypot, max, min, sin, cos, exp, abs, sign, PI } = Math;

// a lobed leaf, a narrow one, a page of a newspaper and a paper bag, side by side.
function pictures(ctx, w, h) {
  const size = w / 4, at = (i, draw) => { ctx.save(); ctx.translate((i + 0.5) * size, h / 2); draw(size / 2); ctx.restore(); };
  const vein = (x, y, u, v) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(u, v); ctx.stroke(); };
  ctx.lineWidth = size / 40;
  ctx.strokeStyle = "#a0a0a0";
  at(0, (r) => {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * 2 * PI, far = r * (0.55 + 0.36 * abs(cos(2.5 * (a + PI / 2))) ** 0.8);
      ctx.lineTo(far * cos(a), far * sin(a));
    }
    ctx.fill();
    for (let k = 0; k < 5; k++) vein(0, 0, 0.75 * r * cos(PI / 2 + (k * 2 * PI) / 5), 0.75 * r * sin(PI / 2 + (k * 2 * PI) / 5));
  });
  at(1, (r) => {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(0, -0.92 * r);
    ctx.quadraticCurveTo(0.85 * r, 0, 0, 0.92 * r);
    ctx.quadraticCurveTo(-0.85 * r, 0, 0, -0.92 * r);
    ctx.fill();
    vein(0, -0.9 * r, 0, 0.9 * r);
  });
  at(2, (r) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(-0.9 * r, -0.72 * r, 1.8 * r, 1.44 * r);
    ctx.fillStyle = "#8a8a8a";
    ctx.fillRect(-0.8 * r, -0.62 * r, 1.6 * r, 0.16 * r);
    ctx.fillRect(-0.8 * r, -0.36 * r, 0.7 * r, 0.5 * r);
    for (let k = 0; k < 5; k++) ctx.fillRect(0, (-0.34 + 0.13 * k) * r, 0.8 * r, 0.045 * r);
    for (let k = 0; k < 4; k++) ctx.fillRect(-0.8 * r, (0.22 + 0.11 * k) * r, 1.6 * r, 0.045 * r);
  });
  at(3, (r) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(-0.55 * r, -0.85 * r, 1.1 * r, 1.7 * r);
    ctx.fillStyle = "#d0d0d0";
    ctx.fillRect(-0.55 * r, -0.85 * r, 0.2 * r, 1.7 * r);
  });
}

const vertexShader = `
  #include <light>
  // where it lies and how large it is, how it is turned and which picture it has, its colour and how far it is folded.
  attribute vec4 spot, turned, tone;
  uniform float reach;
  varying vec2 coord;
  varying vec3 colour;
  mat2 turn2(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
  void main() {
    vec3 p = vec3(position.x, abs(position.x) * tone.a, position.y), n = normalize(vec3(-sign(position.x) * tone.a, 1., 0.));
    p.xy = turn2(turned.z) * p.xy; n.xy = turn2(turned.z) * n.xy;
    p.yz = turn2(turned.y) * p.yz; n.yz = turn2(turned.y) * n.yz;
    p.xz = turn2(turned.x) * p.xz; n.xz = turn2(turned.x) * n.xz;
    vec3 at = spot.xyz + p * spot.w * (1. - smoothstep(.7 * reach, reach, distance(spot.xyz, cameraPosition)));
    if (dot(n, cameraPosition - at) < 0.) n = -n;
    // the sun also shines through it. sunReach knows the shade of roofs, and a leaf lies in that of its tree too.
    float facing = dot(n, sun), open = turned.w < 1.5 ? .42 : 1.;
    vec3 lit = ambient(n, at) + sunlight * sunReach(at) * open * (max(facing, 0.) + .35 * max(-facing, 0.)) + lamplight * vec3(1., .8, .56) * .22;
    colour = air(tone.rgb * lit, at);
    coord = vec2((turned.w + position.x + .5) / 4., position.y + .5);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  }`;
const fragmentShader = `
  uniform sampler2D picture;
  varying vec2 coord;
  varying vec3 colour;
  void main() {
    vec4 seen = texture2D(picture, coord);
    if (seen.a < .5) discard;
    gl_FragColor = vec4(colour * seen.rgb, 1.);
  }`;

// where the kerb is that stands closest to a tree, for the rows of deck/street-map.js: a place in the gutter, the way
// along it, and how far it goes on to both sides before the next corner.
export function gutter(rows, x, z) {
  let best, near = 5;
  for (const [ax, az, bx, bz, along, wide, , code, from, to] of rows) {
    // a highway has no kerb, and a road in the air has no trees.
    if (code & marks.highway || code >> 11) continue;
    const length = hypot(bx - ax, bz - az), u = (bx - ax) / length, v = (bz - az) / length;
    const s = (x - ax) * u + (z - az) * v, aside = (z - az) * u - (x - ax) * v, far = abs(abs(aside) - wide);
    const back = s - max(0, from - along), ahead = min(length, to - along) - s;
    if (far > near || back < 0 || ahead < 0) continue;
    near = far;
    const side = sign(aside) * (wide - 0.08);
    best = { x: ax + u * s - v * side, z: az + v * s + u * side, u, v, side: sign(aside), back, ahead };
  }
  return best;
}

// the leaves of one tree. dry ones have the colour that the pavement of the city shows, and a few are still green. the
// wind sweeps most of them against the kerb, and there they stay.
export function fallen(x, z, name, tall, dry, kerb) {
  if (bare.test(name)) return [];
  const random = randomStream((abs(x * 73.1 + z * 37.7) * 100) | 0), kind = wide.test(name) ? 0 : 1, few = mobile ? 0.4 : 1;
  const one = (x, z) => {
    const green = random() < 0.2, bright = 0.6 + 0.7 * random();
    return leaf(x, z, kind, (kind ? 0.1 : 0.13) + 0.06 * random(), (green ? [0.075, 0.095, 0.03] : dry).map((k) => k * bright), 0.1 + 0.35 * random(), random);
  };
  const under = Array.from({ length: (4 + 4 * random()) * few }, () => {
    const a = random() * 2 * PI, far = 0.5 + random() ** 0.7 * (0.8 + 0.22 * tall);
    return one(x + far * cos(a), z + far * sin(a));
  });
  if (!kerb) return under;
  return under.concat(Array.from({ length: (7 + 9 * random()) * few }, () => {
    // they lie close together before the tree, and less so to both sides.
    const s = max(-kerb.back, min(kerb.ahead, (random() + random() - 1) * 0.6 * tall)), off = random() ** 2 * 0.6 * kerb.side;
    return one(kerb.x + kerb.u * s + kerb.v * off, kerb.z + kerb.v * s - kerb.u * off);
  }));
}
// one of three bins has missed something.
export function dropped(x, z) {
  const random = randomStream((abs(x * 41.3 + z * 91.7) * 100) | 0);
  if (random() > 0.35) return [];
  return Array.from({ length: 1 + 2 * random() }, () => {
    const a = random() * 2 * PI, far = 0.6 + random(), news = random() < 0.5;
    const tone = news ? [0.55, 0.53, 0.48] : random() < 0.5 ? [0.62, 0.61, 0.58] : [0.36, 0.24, 0.13];
    return leaf(x + far * cos(a), z + far * sin(a), news ? 2 : 3, news ? 0.36 : 0.24, tone, 0.12 + 0.2 * random(), random);
  });
}
const leaf = (x, z, kind, size, tone, fold, random) =>
  ({ x, y: 0, z, kind, size, tone, fold, yaw: random() * 2 * PI, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, own: random(), up: false });

// the push of one car on one leaf. it is stronger the faster the car, and the leaf cannot rise through the car.
function push(a, { x, z, dx, dz, speed }, dt, wet) {
  const u = a.x - x, w = a.z - z, along = u * dx + w * dz;
  if (along > long + 0.4 || along < -long - 1.4 - 0.14 * speed) return;
  const across = w * dx - u * dz, side = max(0, abs(across) - half);
  if (side > beside) return;
  const under = !side && along > -long;
  const force = speed * (1 - side / beside) * wet * (0.45 + 0.75 * a.own) * exp(-max(0, a.y - 0.5) * 2) * dt;
  const out = sign(across) * (side ? 1.5 : 0.5) * force;
  a.vx += dx * 2.6 * force - dz * out;
  a.vz += dz * 2.6 * force + dx * out;
  if (!under) a.vy += 2.1 * force;
  if (force > 0.02) a.up = true;
}

// one step through the air. true while it moves.
function fly(a, dt, clock, height) {
  const { x: bx, y: bz } = wind.breeze.value, free = a.y > height + 0.03;
  const drag = 1 - exp(-dt * (free ? 1.8 : 6)), spin = free ? hypot(a.vx, a.vy, a.vz) : 0;
  a.vx += (free ? 2.4 * bx - a.vx : -a.vx) * drag;
  a.vz += (free ? 2.4 * bz - a.vz : -a.vz) * drag;
  a.vy += (-1.2 - a.vy) * (1 - exp(-dt * 2.4));
  // it swings from side to side as it falls.
  const swing = free ? 0.5 * sin(clock * 6 + a.own * 40) : 0;
  a.x += (a.vx + swing) * dt;
  a.z += (a.vz + swing * (a.own - 0.5)) * dt;
  a.y += a.vy * dt;
  a.yaw += (a.own - 0.5) * 3 * spin * dt;
  a.pitch += (0.4 + a.own) * 3.4 * spin * dt;
  a.roll += (a.own - 0.4) * 4 * spin * dt;
  if (a.y > height) return true;
  a.y = height;
  a.vy = max(0, a.vy);
  // it falls flat on the side that is closest.
  const flat = 1 - exp(-dt * 14), rest = (v) => Math.round(v / PI) * PI;
  a.pitch += (rest(a.pitch) - a.pitch) * flat;
  a.roll += (rest(a.roll) - a.roll) * flat;
  return hypot(a.vx, a.vz) > 0.05 || abs(sin(a.pitch)) + abs(sin(a.roll)) > 0.02;
}

export function scatterLitter(parent, life, ways, height, texture = canvasMap) {
  const geometry = new T.InstancedBufferGeometry(), sheet = new T.PlaneGeometry(1, 1, 2, 1), dry = cities[place.key].leaf ?? [0.22, 0.15, 0.06];
  geometry.setIndex(sheet.index);
  geometry.setAttribute("position", sheet.attributes.position);
  const data = new T.InstancedInterleavedBuffer(new Float32Array(most * row), row).setUsage(T.DynamicDrawUsage);
  ["spot", "turned", "tone"].forEach((name, i) => geometry.setAttribute(name, new T.InterleavedBufferAttribute(data, 4, i * 4)));
  geometry.instanceCount = 0;
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    name: "litter", side: T.DoubleSide, vertexShader, fragmentShader,
    uniforms: { ...light, reach: { value: reach }, picture: { value: texture(256, 64, pictures) } },
  }));
  mesh.name = "litter";
  mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  parent.add(mesh);
  const cells = new Set(), eye = { x: Infinity, z: 0 };
  life.use({
    add(cell) { cells.add(cell); eye.x = Infinity; },
    remove(cell) { if (cells.delete(cell)) eye.x = Infinity; },
  });
  // what lies around each tree and bin near the player.
  let heaps = new Map(), near = [], clock = 0, stirred = false;
  // false while the streets of a tree are still on their way.
  function gather() {
    const next = new Map(), streets = new Map();
    let whole = true;
    const at = (key, x, z, make) => { if (hypot(x - eye.x, z - eye.z) < reach) next.set(key, heaps.get(key) ?? make(x, z)); };
    const rowsOf = (i, j) => streets.get(i + "," + j) ?? streets.set(i + "," + j, ways.roads(i, j)).get(i + "," + j);
    for (const { trees, props, names, x: i, z: j } of cells) {
      for (let k = 0; k < (trees?.count ?? 0); k++) at(`${i},${j},${k}`, trees.x[k], trees.z[k], (x, z) => {
        const [a, b] = [cellOf(x), cellOf(z)];
        if (ways.has(a, b)) return fallen(x, z, names[trees.kind[k]], trees.height[k], dry, gutter(rowsOf(a, b), x, z));
        whole = false;
      });
      for (let k = 0; k < (props?.count ?? 0); k++) if (keepers.has(furniture[props.kind[k]])) at("p" + props.id[k], props.x[k], props.z[k], dropped);
    }
    heaps = next;
    near = [...heaps.values()].flat().filter(Boolean);
    if (near.length > most) near = near.map((a) => [hypot(a.x - eye.x, a.z - eye.z), a]).sort(([a], [b]) => a - b).slice(0, most).map(([, a]) => a);
    // the ground may have come after the leaf.
    for (const a of near) if (!a.up) a.y = height(a.x, a.z) + 0.015;
    return whole;
  }
  function write() {
    near.forEach(({ x, y, z, size, yaw, pitch, roll, kind, tone, fold }, i) => data.array.set([x, y, z, size, yaw, pitch, roll, kind, ...tone, fold], i * row));
    data.clearUpdateRanges();
    data.addUpdateRange(0, near.length * row);
    data.needsUpdate = true;
    geometry.instanceCount = near.length;
  }
  return {
    // true while something moves. fleet has the other cars, and own is that of the player.
    update(own, fleet, dt, still) {
      const moved = !(hypot(own.x - eye.x, own.z - eye.z) < 8);
      if (moved) {
        Object.assign(eye, { x: own.x, z: own.z });
        if (!gather()) eye.x = Infinity;
      }
      mesh.visible = near.length > 0 && light.snowfall.value < 0.5;
      const cars = [];
      if (dt > 0 && !still && !calm.matches && mesh.visible) {
        const way = sign(own.speed);
        if (own.car && abs(own.speed) > 3)
          cars.push({ x: own.car.carX, z: own.car.carZ, dx: sin(own.car.carHeading) * way, dz: -cos(own.car.carHeading) * way, speed: abs(own.speed) });
        for (const c of fleet) if (c.speed > 3 && c.y < 1 && hypot(c.x - own.x, c.z - own.z) < reach) cars.push(c);
      }
      stirred = false;
      clock += dt;
      if (cars.length || near.some((a) => a.up)) {
        const wet = 1 - 0.7 * light.wetness.value;
        for (const a of near) {
          for (const car of cars) push(a, car, dt, wet);
          if (!a.up) continue;
          a.up = fly(a, dt, clock, height(a.x, a.z) + 0.015);
          stirred = true;
        }
      }
      if (moved || stirred) write();
      return stirred;
    },
    // so that the shader is ready before the first leaf comes near.
    sample: () => new T.Mesh(geometry, mesh.material),
  };
}
