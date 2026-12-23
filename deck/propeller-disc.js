// six blades that turn faster than the eye follows. each point of the disc shows the share of
// the time that a blade stands there. a camera with a short shutter sees soft blades, and the
// eye keeps a thin veil between them. their width follows from the pitch of the blade and from
// the side you look from, and they flash where the turning faces throw the sun towards you.
import * as T from "./three.js";
import { light } from "./air.js";

export const blades = { count: 6, long: 2.055 };

export function createPropellerDisc(hubs) {
  const position = [], offset = [], index = [];
  const wide = blades.long * 1.02;
  for (const [i, [x, y, z]] of hubs.entries()) {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      position.push(x + a * wide, y + b * wide, z);
      offset.push(a * wide, b * wide);
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("offset", new T.Float32BufferAttribute(offset, 2));
  geometry.setIndex(index);
  const uniforms = { ...light, pitch: { value: 0.6 }, phase: { value: 0 }, lamp: { value: new T.Vector3() }, solid: { value: 0 } };
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      #include <common>
      #include <light>
      attribute vec2 offset;
      varying vec2 at;
      varying vec3 toEye, toSun;
      flat varying vec3 fromAbove, fromBelow;
      void main() {
        at = offset;
        fromAbove = ambient(vec3(0., .5, 0.));
        fromBelow = ambient(vec3(0., -.5, 0.));
        toEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz - position;
        toSun = transpose(mat3(modelMatrix)) * sun;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float pitch, phase, solid;
      uniform vec3 lamp, sunlight;
      varying vec2 at;
      varying vec3 toEye, toSun;
      flat varying vec3 fromAbove, fromBelow;

      // how long a blade of this width covers a point this far from the middle of its sweep.
      float stay(float away, float width, float sweep) {
        return max(0., min(away + width, sweep) - max(away - width, -sweep)) / (2. * sweep);
      }
      void main() {
        float r = length(at), share = r / ${blades.long.toFixed(3)};
        float rim = fwidth(share);
        if (share > 1. + rim || share < .16) discard;
        vec3 eye = normalize(toEye);
        // the propeller turns to the right for the pilot.
        vec3 ahead = vec3(at.y, -at.x, 0.) / r, nose = vec3(0., 0., -1.);
        float open = clamp((share - .17) / .83, 0., 1.);
        float angle = pitch + .42 * pow(1. - open, 1.6) - .12 - .06 * share;
        float chord = mix(.2, .325, smoothstep(.15, .5, share)) * sqrt(max(0., 1. - pow(min(share, 1.), 9.)));
        float axial = abs(eye.z) < .02 ? .02 * (eye.z < 0. ? -1. : 1.) : eye.z;
        float width = .5 * chord * min(6., abs(cos(angle) + sin(angle) * dot(eye, ahead) / axial)) / r;
        const float gap = ${((2 * Math.PI) / blades.count).toFixed(6)};
        float away = mod(atan(at.x, at.y) - phase + .5 * gap, gap) - .5 * gap;
        float there = 0.;
        for (float k = -1.; k < 2.; k++) there += .76 * stay(away + k * gap, width, .15) + .24 * stay(away + k * gap, width, .9);
        float alpha = min(1., there) * (1. - smoothstep(1. - rim, 1. + rim, share));
        if (alpha <= max(solid, .004)) discard;

        vec3 face = cos(angle) * nose - sin(angle) * ahead;
        face *= sign(dot(face, eye));
        float yellow = smoothstep(.8, .9, share) * (1. - smoothstep(.965, .985, share));
        vec3 paint = mix(vec3(.026, .029, .034), vec3(.7, .36, .01), yellow * .8) + vec3(.03) * smoothstep(.55, .6, share);
        float facing = max(0., dot(face, toSun));
        vec3 colour = paint * (mix(fromBelow, fromAbove, .5 + .5 * face.y) + sunlight * facing + lamp);
        // the faces are curved, so the flash is a broad one.
        vec3 middle = normalize(eye + toSun);
        float peak = max(0., dot(face, middle)), slope = peak * peak * (.05 - 1.) + 1.;
        colour += sunlight * facing * .05 / (slope * slope) * .07;
        gl_FragColor = vec4(colour, alpha);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.renderOrder = 2;
  // in a cloud the blades need a place in the depth of the picture, or the cloud hides them.
  mesh.solid = (yes) => {
    material.depthWrite = yes;
    uniforms.solid.value = yes ? 0.14 : 0;
  };
  return mesh;
}
