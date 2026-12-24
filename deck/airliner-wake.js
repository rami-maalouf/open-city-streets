// what the aircraft leaves in the air: smoke where the wheels touch down, spray from a wet
// runway and the white threads that the ends of a loaded wing draw in damp air.
import * as T from "./three.js";
import { light } from "./air.js";
import { mobile } from "./mobile.js";

// puffs of smoke and spray: a fixed number, and the oldest gives its place to the newest.
const most = mobile ? 72 : 144;
// a thread goes through the places where the end of the wing has been.
const knots = mobile ? 40 : 64, pace = 1 / 40, life = (knots - 2) * pace;

const white = [0.8, 0.8, 0.8];
export function createWake() {
  const [born, going, look, dye] = [-1e3, 0, 0, 0].map((n) => new Float32Array(most * 4).fill(n));
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const lists = { born, going, look, dye };
  for (const [name, list] of Object.entries(lists)) geometry.setAttribute(name, new T.InstancedBufferAttribute(list, 4));
  geometry.instanceCount = most;
  const clock = { value: 0 }, wind = { value: new T.Vector3() };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, clock, wind },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      // place and moment of birth, first speed and drag, then life, sizes at both ends and strength, and the colour.
      attribute vec4 born, going, look, dye;
      uniform float clock;
      uniform vec3 wind;
      #include <common>
      #include <light>
      varying vec2 at;
      varying float strength, seed;
      varying vec3 world, colour;
      void main() {
        float age = clock - born.w, share = age / look.x;
        at = position.xy;
        seed = fract(born.w * 7.31 + born.x * .37);
        if (share < 0. || share >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float slow = max(.01, going.w), size = mix(look.y, look.z, sqrt(share));
        world = born.xyz + going.xyz * (1. - exp(-slow * age)) / slow + wind * (age - (1. - exp(-slow * age)) / slow);
        world.y = max(world.y, size * .35);
        // light goes through thin smoke more than once, and dyes it less.
        colour = mix(dye.rgb, sqrt(dye.rgb), share);
        strength = look.w * (1. - share) * (1. - share) * smoothstep(0., .04, share);
        vec3 eye = normalize(cameraPosition - world), side = normalize(cross(eye, vec3(0., 1., 0.)));
        world += (side * position.x + cross(side, eye) * position.y) * size;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <common>
      #include <light>
      varying vec2 at;
      varying float strength, seed;
      varying vec3 world, colour;
      float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float cloudy(vec2 p) {
        vec2 low = floor(p), part = p - low;
        part *= part * (3. - 2. * part);
        return mix(mix(speck(low), speck(low + vec2(1., 0.)), part.x), mix(speck(low + vec2(0., 1.)), speck(low + 1.), part.x), part.y);
      }
      void main() {
        float r = dot(at, at);
        if (r > 1.) discard;
        float body = (1. - r) * mix(.35, 1., cloudy(at * 2.4 + seed * 40.)) * mix(.6, 1., cloudy(at * 6.1 + seed * 90.));
        vec3 lit = colour * (ambient(vec3(0., 1., 0.)) * .8 + sunlight * (.35 + .25 * at.y));
        gl_FragColor = vec4(air(lit, world), body * strength);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  let next = 0, last = 0;
  return {
    mesh,
    wind: wind.value,
    puff(place, speed, { drag = 2, life = 1, from = 0.2, to = 1, strength = 0.5, age = 0, colour = white }) {
      born.set([place.x, place.y, place.z, clock.value - age], next * 4);
      going.set([speed.x, speed.y, speed.z, drag], next * 4);
      look.set([life, from, to, strength], next * 4);
      dye.set(colour, next * 4);
      next = (next + 1) % most;
      last = Math.max(last, clock.value + life);
      for (const name in lists) geometry.attributes[name].needsUpdate = true;
    },
    update(dt) {
      clock.value += dt;
      mesh.visible = clock.value < last;
    },
  };
}

export function createThreads() {
  // place and strength of each knot. the first one of a thread is the end of the wing itself.
  const spots = new Float32Array(2 * knots * 4), since = { value: 0 }, points = [], index = [];
  for (let i = 0; i < 2 * knots; i++) {
    points.push(i, -1, i % knots, i, 1, i % knots);
    if (i % knots) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(index);
  const material = new T.ShaderMaterial({
    uniforms: { ...light, spots: { value: spots }, since },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      uniform highp vec4 spots[${2 * knots}];
      uniform float since;
      varying vec2 at;
      varying float strength;
      varying vec3 world;
      void main() {
        int i = int(position.x + .5), k = int(position.z + .5);
        highp vec4 spot = spots[i];
        float age = k == 0 ? 0. : (float(k) - 1.) * ${pace} + since, share = clamp(age / ${life.toFixed(3)}, 0., 1.);
        world = spot.xyz;
        vec3 eye = cameraPosition - world, along = spots[i - min(k, 1)].xyz - spots[i + min(${knots - 1} - k, 1)].xyz;
        float far = length(eye);
        vec3 side = normalize(cross(along + vec3(0., 0., 1e-4), eye));
        // the thread turns around itself, sinks a little and frays.
        float turn = dot(world, vec3(.46, .3, .52));
        world += (side * cos(turn) + vec3(0., sin(turn), 0.)) * .34 * share - vec3(0., 1.4 * age, 0.);
        float wide = mix(.05, .17, smoothstep(0., .06, share)) + .3 * share, seen = max(wide, far * .0009);
        world += side * position.y * seen;
        at = vec2(position.y, dot(spot.xyz, vec3(.9, .4, 1.1)));
        strength = spot.w * wide / seen * smoothstep(0., .02, share) * pow(1. - share, 1.4);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <common>
      #include <light>
      varying vec2 at;
      varying float strength;
      varying vec3 world;
      void main() {
        float body = 1. - at.x * at.x;
        body *= body * (.6 + .4 * sin(at.y + 2. * sin(at.y * .37)));
        vec3 lit = vec3(.85) * (ambient(vec3(0., 1., 0.)) * .8 + sunlight * .42);
        gl_FragColor = vec4(air(lit, world), .5 * body * strength);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;
  let clear = 0;
  // the two ends of the wing in the world, and how much vapour they draw now.
  mesh.follow = (ends, strength, dt) => {
    clear = strength > 0 ? life : clear - dt;
    const jump = Math.hypot(ends[0].x - spots[0], ends[0].y - spots[1], ends[0].z - spots[2]) > 90;
    if (!mesh.visible || jump) for (const [n, { x, y, z }] of ends.entries()) for (let k = 0; k < knots; k++) spots.set([x, y, z, 0], (n * knots + k) * 4);
    mesh.visible = clear > 0;
    if (!mesh.visible) return;
    const from = since.value;
    since.value += dt;
    const added = Math.floor(since.value / pace);
    since.value -= added * pace;
    for (const [n, { x, y, z }] of ends.entries()) {
      const head = n * knots * 4, old = spots.slice(head, head + 4);
      for (let i = 1; i <= added; i++) {
        spots.copyWithin(head + 8, head + 4, head + (knots - 1) * 4);
        // a slow frame lays several knots on the way that it has flown.
        const share = Math.min(1, (i * pace - from) / dt);
        spots.set([old[0] + (x - old[0]) * share, old[1] + (y - old[1]) * share, old[2] + (z - old[2]) * share, strength], head + 4);
      }
      spots.set([x, y, z, strength], head);
    }
  };
  return mesh;
}
