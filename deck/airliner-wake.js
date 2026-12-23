// what the aircraft leaves in the air: smoke where the wheels touch down, spray from a wet
// runway and the thin white threads that a loaded wing draws in damp air. a fixed number of
// soft puffs, and the oldest gives its place to the newest.
import * as T from "./three.js";
import { light } from "./air.js";
import { mobile } from "./mobile.js";

const most = mobile ? 72 : 144;

export function createWake() {
  const born = new Float32Array(most * 4).fill(-1e3), going = new Float32Array(most * 4), look = new Float32Array(most * 4);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const lists = { born, going, look };
  for (const [name, list] of Object.entries(lists)) geometry.setAttribute(name, new T.InstancedBufferAttribute(list, 4));
  geometry.instanceCount = most;
  const clock = { value: 0 }, wind = { value: new T.Vector3() };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, clock, wind },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      // place and moment of birth, first speed and drag, then life, sizes at both ends and strength.
      attribute vec4 born, going, look;
      uniform float clock;
      uniform vec3 wind;
      #include <common>
      #include <light>
      varying vec2 at;
      varying float strength, seed;
      varying vec3 world;
      void main() {
        float age = clock - born.w, share = age / look.x;
        at = position.xy;
        seed = fract(born.w * 7.31 + born.x * .37);
        if (share < 0. || share >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float slow = max(.01, going.w), size = mix(look.y, look.z, sqrt(share));
        world = born.xyz + going.xyz * (1. - exp(-slow * age)) / slow + wind * (age - (1. - exp(-slow * age)) / slow);
        world.y = max(world.y, size * .35);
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
      varying vec3 world;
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
        vec3 lit = vec3(.8) * (ambient(vec3(0., 1., 0.)) * .8 + sunlight * (.35 + .25 * at.y));
        gl_FragColor = vec4(air(lit, world), body * strength);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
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
    puff(place, speed, { drag = 2, life = 1, from = 0.2, to = 1, strength = 0.5 }) {
      born.set([place.x, place.y, place.z, clock.value], next * 4);
      going.set([speed.x, speed.y, speed.z, drag], next * 4);
      look.set([life, from, to, strength], next * 4);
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
