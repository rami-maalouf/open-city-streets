// fair weather clouds: one layer that drifts with the wind, takes the light of the hour and
// throws its shade on the land. air.js holds what every shader asks for, sky.js draws them.
import * as T from "./three.js";
import { light } from "./air.js";

// one square of the pattern in metres, and the height of a tall cloud above its flat base.
export const cloudTile = 9600, cloudDepth = 850;

// the shape comes from noise that repeats without a seam: large bodies in red, their bumps
// in green, the frayed edges in blue and long high streaks in alpha.
const pattern = `
  varying vec2 at;
  vec2 spot(vec2 p, vec2 n) {
    p = mod(p, n);
    vec3 v = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.xx + v.yz) * v.zy);
  }
  float cells(vec2 p, float n) {
    p *= n;
    vec2 i = floor(p), f = p - i;
    float near = 1.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), d = g + spot(i + g, vec2(n)) - f;
      near = min(near, dot(d, d));
    }
    return 1. - sqrt(near);
  }
  float waves(vec2 p, vec2 n) {
    p *= n;
    vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
    float c[4];
    for (int k = 0; k < 4; k++) {
      vec2 g = vec2(k & 1, k >> 1);
      float a = 6.2831853 * spot(i + g, n).x;
      c[k] = dot(vec2(cos(a), sin(a)), f - g);
    }
    return mix(mix(c[0], c[1], u.x), mix(c[2], c[3], u.x), u.y);
  }
  float cellSum(vec2 p, float n) { return .62 * cells(p, n) + .26 * cells(p, n * 2.) + .12 * cells(p, n * 4.); }
  void main() {
    float body = 0., size = .5, streaks = 0.;
    for (int i = 0; i < 5; i++) { body += size * waves(at, vec2(5. * exp2(float(i)))); size *= .55; }
    for (int i = 0; i < 4; i++) streaks += exp2(-float(i) - 1.) * waves(at + .013 * float(i), vec2(3., 14.) * exp2(float(i)));
    body = clamp(.5 + .95 * body, 0., 1.);
    float bumps = cellSum(at, 8.);
    // round bodies that swell out of the soft field.
    body = clamp((body - (1. - bumps) * .42) / (1. - (1. - bumps) * .42), 0., 1.);
    gl_FragColor = vec4(body, cellSum(at, 22.), cellSum(at, 60.), clamp(.5 + 1.1 * streaks, 0., 1.));
  }`;

export function createClouds(renderer) {
  const shape = new T.WebGLRenderTarget(512, 512, {
    depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter,
    wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping,
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, fragmentShader: pattern,
    vertexShader: "varying vec2 at;\nvoid main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }",
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const target = renderer.getRenderTarget();
  renderer.setRenderTarget(shape);
  renderer.render(mesh, new T.Camera());
  renderer.setRenderTarget(target);
  geometry.dispose();
  material.dispose();
  light.cloudShape.value = shape.texture;
  return shape;
}
