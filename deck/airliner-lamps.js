// the lamps of an aircraft as the eye sees them from far away: a hard point, a halo and, in
// thick air, a wide glow. a lamp that points somewhere also draws its beam through the haze.
import * as T from "./three.js";
import { light } from "./air.js";

const red = [1, 0.05, 0.03], green = [0.04, 1, 0.32], white = [1, 0.96, 0.88], cold = [0.86, 0.93, 1];
// which lamp burns when. airframe.js sets one level for each of them.
export const switches = { position: 0, beacon: 1, strobe: 2, landing: 3, taxi: 4 };

// place, colour, switch, radius of the halo in metres, and the way it points: a lamp without a
// way shines to all sides.
export function lampsOf(spec, jet) {
  const roof = Math.max(...spec.body.map((row) => row[3])), scale = spec.length / 38.7;
  const [under, at] = spec.bellyBeacon ?? [Math.min(...spec.body.map((row) => row[4])), -1.2 * scale];
  const [x, front, , y] = spec.wing.at(-1), [end, , tail] = spec.body.at(-1);
  const wide = spec.winglet || spec.fence ? x + 0.1 : spec.span / 2, sweep = spec.rake ? spec.rake.sweep : 0;
  const list = [
    { at: [0, roof + 0.09, -3.3 * scale], colour: red, by: "beacon", size: 0.8 },
    { at: [0, under - 0.09, at], colour: red, by: "beacon", size: 0.8 },
    { at: jet ? [0, tail, end + 0.05] : [0, 8.03, 16.44], colour: white, by: "position", size: 0.4, way: [0, 0, 1], spread: -0.2 },
  ];
  for (const side of [-1, 1]) {
    const tip = [side * wide, y + (spec.rake?.rise ?? 0), front + sweep + 0.06];
    list.push({ at: tip, colour: side < 0 ? red : green, by: "position", size: 0.5, way: [side * 0.82, 0, -0.57], spread: -0.45 });
    list.push({ at: [tip[0], tip[1], tip[2] + 0.3], colour: cold, by: "strobe", size: 2.6 });
    const root = jet ? spec.fuselageRadius + 0.55 : 5.42, i = Math.max(1, spec.wing.findIndex((row) => row[0] > root));
    const [a, b] = [spec.wing[i - 1], spec.wing[i]], t = (root - a[0]) / (b[0] - a[0]);
    const mix = (k) => a[k] + (b[k] - a[k]) * t;
    list.push({ at: [side * root, mix(3), mix(1) - 0.03], colour: white, by: "landing", size: 1.5, way: [side * 0.03, -0.07, -1], spread: 0.86, beam: 70 });
  }
  const leg = spec.center - spec.fuselageRadius;
  list.push({ at: [0, leg * 0.62 + 0.3, spec.nose - 0.16], colour: white, by: "taxi", size: 0.9, way: [0, -0.05, -1], spread: 0.8, beam: 40 });
  return list;
}

export function createLamps(uniforms, lamps) {
  const at = [], corner = [], tint = [], trait = [], way = [], index = [];
  const quad = (lamp, beam) => {
    const base = at.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      at.push(...lamp.at);
      corner.push(a, b);
      tint.push(...lamp.colour);
      trait.push(lamp.size, switches[lamp.by], beam, lamp.spread ?? -2);
      way.push(...(lamp.way ?? [0, 0, 0]));
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const lamp of lamps) {
    quad(lamp, 0);
    if (lamp.beam) quad(lamp, lamp.beam);
  }
  const geometry = new T.BufferGeometry();
  for (const [name, list, size] of [["position", at, 3], ["corner", corner, 2], ["tint", tint, 3], ["trait", trait, 4], ["way", way, 3]])
    geometry.setAttribute(name, new T.Float32BufferAttribute(list, size));
  geometry.setIndex(index);
  const level = { value: new Float32Array(Object.keys(switches).length) };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, bend: uniforms.bend, level },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec2 corner;
      attribute vec3 tint, way;
      attribute vec4 trait;
      uniform vec4 bend;
      uniform float level[${Object.keys(switches).length}];
      #include <common>
      #include <light>
      varying vec2 at;
      varying vec3 colour;
      flat varying float beam;
      void main() {
        vec3 place = position;
        float out_ = max(0., abs(place.x) - bend.x) * bend.y;
        if (place.z < bend.w) place.y += bend.z * out_ * out_;
        vec3 world = (modelMatrix * vec4(place, 1.)).xyz, eye = cameraPosition - world;
        vec3 towards = mat3(modelMatrix) * way;
        float far = length(eye), power = level[int(trait.y)];
        eye /= far;
        at = corner;
        beam = trait.z;
        // thick air, rain and the dark make a lamp look larger.
        float murk = clamp(airDensity * 900. + wetness * .5 + overcast * .25, 0., 1.);
        if (beam > 0.) {
          vec3 across = normalize(cross(towards, eye));
          float along = corner.y * .5 + .5;
          world += towards * along * beam + across * corner.x * (.12 + along * beam * .085);
          colour = tint * power * murk * (.02 + .05 * lamplight) * (1. - daylight * .9) * (1. - .75 * abs(dot(towards, eye)));
        } else {
          float seen = trait.w < -1.5 ? 1. : mix(.12, 1., smoothstep(trait.w - .15, min(1., trait.w + .35), dot(towards, eye)));
          float size = trait.x * mix(.5, 1., lamplight) * (1. + murk) + far * .0035;
          vec3 side = normalize(cross(eye, vec3(0., 1., 0.)));
          world += (side * corner.x + cross(side, eye) * corner.y) * size * sqrt(seen) + eye * min(.6, far * .02);
          colour = tint * power * seen * mix(1., .55, daylight);
        }
        colour *= airTo(world).through;
        gl_Position = power * dot(colour, vec3(1.)) > .001 ? projectionMatrix * viewMatrix * vec4(world, 1.) : vec4(2., 2., 2., 1.);
      }`,
    fragmentShader: `
      varying vec2 at;
      varying vec3 colour;
      flat varying float beam;
      void main() {
        float r = length(at), shine;
        if (beam > 0.) {
          float along = at.y * .5 + .5, side = max(0., 1. - abs(at.x));
          shine = side * side * (1. - along) * (1. - along) * smoothstep(0., .02, along);
        } else {
          float edge = max(0., 1. - r);
          shine = edge * edge * (.22 + 5. * exp(-r * r * 90.) + .8 * exp(-r * r * 14.));
        }
        gl_FragColor = vec4(colour * shine, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, level: level.value };
}
