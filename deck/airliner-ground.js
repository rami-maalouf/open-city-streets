// what the aircraft takes away from flat ground: the sun in its shadow, whose edge grows
// softer with the height, and the sky close under the body, the wings and the wheels.
import * as T from "./three.js";
import { light } from "./air.js";

// just above the asphalt and its paint.
const groundHeight = "0.116";

export function createGroundShadow(uniforms, spec, wheels) {
  const geometry = new T.BufferGeometry();
  const corners = [-1, -1, 1, -1, 1, 1, -1, 1];
  geometry.setAttribute("position", new T.Float32BufferAttribute([0, 1].flatMap((part) =>
    [0, 1, 2, 3].flatMap((i) => [corners[2 * i], part, corners[2 * i + 1]])), 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2, 4, 6, 5, 4, 7, 6]);
  const middle = spec.wing[Math.floor(spec.wing.length / 2)], reach = Math.hypot(spec.length, spec.span) / 2 + 1;
  const own = {
    shade: uniforms.shade,
    shadeFrame: uniforms.shadeFrame,
    shadeCentre: uniforms.shadeCentre,
    origin: { value: new T.Vector3() },
    back: { value: new Float32Array(9) },
    // height of the axis of the body, its radius, and half of the length.
    body: { value: new T.Vector3(spec.center, spec.fuselageRadius, spec.length / 2) },
    // half of the span, the middle of the wing, half of its chord, its height.
    wing: { value: new T.Vector4(spec.span / 2, (middle[1] + middle[2]) / 2, (middle[2] - middle[1]) / 2, middle[3]) },
    wheels: { value: new Float32Array(wheels.flat()) },
  };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, ...own },
    transparent: true,
    premultipliedAlpha: true,
    blending: T.MultiplyBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    vertexShader: `
      uniform vec3 sun, origin, body;
      varying vec3 world;
      flat varying float part;
      void main() {
        part = position.y;
        vec2 low = sun.xz / max(.0001, length(sun.xz));
        float size = ${reach.toFixed(2)};
        world = vec3(origin.x, ${groundHeight}, origin.z);
        if (part < .5) {
          // the shadow lies down sun from the aircraft and grows longer as the sun sinks.
          float rise = max(.045, sun.y);
          vec2 along = low * position.z * size / rise;
          world.xz += along + vec2(-low.y, low.x) * position.x * size - low * length(sun.xz) * (origin.y + body.x) / rise;
        } else world.xz += position.xz * (size + 3.);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <common>
      #include <light>
      uniform sampler2D shade;
      uniform mat3 shadeFrame, back;
      uniform vec3 shadeCentre, origin, body;
      uniform vec4 wing;
      uniform vec3 wheels[${wheels.length}];
      varying vec3 world;
      flat varying float part;
      float across(float at, float far) { return at / sqrt(at * at + far * far); }
      void main() {
        vec3 place = back * (world - origin);
        vec3 day = sunlight * max(0., sun.y) * sunReach(world), dome = ambient(vec3(0., 1., 0.), world), taken;
        if (part < .5) {
          vec3 q = shadeFrame * (place - shadeCentre);
          if (max(abs(q.x), abs(q.y)) > 1. || sun.y < .01) discard;
          // the sun is a disc, so the edge widens by a hundredth of the way.
          float size = float(textureSize(shade, 0).x), far = max(0., -q.z) / length(shadeFrame[0]);
          float blur = clamp(far * .0047, .012, 6.) * length(shadeFrame[0]) * .5 * size;
          float level = max(0., log2(blur * .8)), cover = 0.;
          float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
          for (int i = 0; i < 8; i++) {
            float a = turn + float(i) * 2.3999632;
            cover += textureLod(shade, q.xy * .5 + .5 + vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 8.) * blur / size, level).g;
          }
          taken = day * cover * .125;
        } else {
          // the share of the sky that a long round body and a flat wing hide from a place.
          float high = max(.2, body.x + origin.y - world.y), d2 = high * high + place.x * place.x;
          float hidden = body.y * high / d2 * .5 * (across(place.z + body.z, sqrt(d2)) - across(place.z - body.z, sqrt(d2)));
          float up = max(.3, wing.w + origin.y - world.y);
          hidden += .25 * (across(place.z - wing.y + wing.z, up) - across(place.z - wing.y - wing.z, up))
            * (across(place.x + wing.x, up) - across(place.x - wing.x, up));
          float open = 1. - min(.9, hidden);
          for (int i = 0; i < ${wheels.length}; i++) {
            vec2 way = place.xz - wheels[i].xy;
            float lift = 1. + max(0., origin.y - .02) * 6.;
            open *= 1. - .92 * exp(-dot(way, way) / (wheels[i].z * wheels[i].z * lift)) / (lift * lift);
          }
          taken = dome * (1. - open);
        }
        gl_FragColor = vec4(1. - taken / max(day + dome, vec3(1e-5)), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}
