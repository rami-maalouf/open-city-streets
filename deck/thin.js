// leaves, paper and the cloth of a flag. all of them are thin, and the sun shines through. they share one shader,
// because each new one keeps the player waiting at the start.
import { light } from "./air.js";
import * as T from "./three.js";
import { wind } from "./wind.js";

// the numbers of one thing, see the attributes below.
export const row = 12;
// the cloth in metres.
const wide = 2.3, high = 1.35;

const vertexShader = `
  #include <light>
  #include <wind>
  // a leaf: where it lies and how large it is, how it is turned and which picture it has, its colour and how far it is
  // folded. a flag has no size. it says where its upper corner is, a number of its own and its picture.
  attribute vec4 spot, turned, tone;
  uniform float reach;
  uniform vec2 pictures;
  varying vec2 coord;
  varying vec3 colour, haze;
  mat2 turn2(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
  // the cloth at a place of it, u away from the pole and v down from the upper edge, in metres. a weak wind lets it
  // hang and swing, a strong one stretches it.
  vec3 clothAt(vec2 at, vec2 way, float push, float own) {
    float taut = smoothstep(.15, 1.1, push), u = at.x / ${wide.toFixed(2)};
    float hang = mix(1.2, .06, taut) * (.88 + .12 * sin(flutter * .9 + own)), swing = (.5 - .3 * taut) * sin(flutter * .7 + own * 2.) * u;
    // it leaves the pole outwards and then falls, more and more.
    float bent = hang * (.35 + .65 * u), wave = u * sin(at.x * mix(3.4, 4.6, taut) - flutter * mix(2., 7., taut) + at.y * .9 + own) * mix(.09, .15, taut);
    float out_ = at.x * cos(bent), fall = at.x * sin(bent);
    vec2 side = vec2(-way.y, way.x);
    vec2 flat_ = way * out_ + side * (wave + swing * at.x * .5 + .1 * (1. - taut) * sin(at.x * 7. + own) * u);
    return vec3(flat_.x, -fall - at.y * mix(1., .97, u), flat_.y);
  }
  void main() {
    bool cloth = spot.w == 0.;
    vec3 p, n;
    vec2 inner = position.xy + .5;
    if (cloth) {
      inner.y = 1. - inner.y;
      vec2 at = inner * vec2(${wide.toFixed(2)}, ${high.toFixed(2)}), air_ = breeze * gust(spot.xz);
      float push = length(air_);
      vec2 way = air_ / max(push, .01);
      p = clothAt(at, way, push, turned.x);
      n = normalize(cross(clothAt(at + vec2(0., .05), way, push, turned.x) - p, clothAt(at + vec2(.05, 0.), way, push, turned.x) - p));
      p += vec3(way.x, 0., way.y) * .05;
      // the pictures lie side by side, and the edge of one must not show the next.
      inner = mix(vec2(.012, .02), vec2(.988, .98), inner);
    } else {
      p = vec3(position.x, abs(position.x) * tone.a, position.y);
      n = normalize(vec3(-sign(position.x) * tone.a, 1., 0.));
      p.xy = turn2(turned.z) * p.xy; n.xy = turn2(turned.z) * n.xy;
      p.yz = turn2(turned.y) * p.yz; n.yz = turn2(turned.y) * n.yz;
      p.xz = turn2(turned.x) * p.xz; n.xz = turn2(turned.x) * n.xz;
      p *= spot.w;
    }
    vec3 at = spot.xyz + p * (1. - smoothstep(.7 * reach, reach, distance(spot.xyz, cameraPosition)));
    if (dot(n, cameraPosition - at) < 0.) n = -n;
    // sunReach knows the shade of roofs. a leaf lies in that of its tree too, and paper does not.
    float facing = dot(n, sun), open = cloth || turned.w > 1.5 ? 1. : .42;
    vec3 lit = ambient(n, at) + sunlight * sunReach(at) * open * (max(facing, 0.) + .35 * max(-facing, 0.)) + lamplight * vec3(1., .8, .56) * (cloth ? .1 : .22);
    haze = air(vec3(0.), at);
    colour = air(tone.rgb * lit, at) - haze;
    coord = (vec2(mod(turned.w, pictures.x), floor(turned.w / pictures.x)) + inner) / pictures;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
  }`;
const fragmentShader = `
  uniform sampler2D picture;
  varying vec2 coord;
  varying vec3 colour, haze;
  void main() {
    vec4 seen = texture2D(picture, coord);
    if (seen.a < .5) discard;
    gl_FragColor = vec4(colour * seen.rgb + haze, 1.);
  }`;

// room for so many things with the corners of a sheet. picture has them side by side, across and down.
export function thin(name, most, sheet, { picture, across, down = 1, reach }) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(sheet.index);
  geometry.setAttribute("position", sheet.attributes.position);
  const data = new T.InstancedInterleavedBuffer(new Float32Array(most * row), row).setUsage(T.DynamicDrawUsage);
  ["spot", "turned", "tone"].forEach((name, i) => geometry.setAttribute(name, new T.InterleavedBufferAttribute(data, 4, i * 4)));
  geometry.instanceCount = 0;
  const material = new T.ShaderMaterial({
    name: "thin", side: T.DoubleSide, vertexShader, fragmentShader,
    uniforms: { ...light, ...wind, reach: { value: reach }, picture: { value: picture }, pictures: { value: new T.Vector2(across, down) } },
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  return {
    mesh,
    // rows of numbers, and no more of them than there is room for.
    write(rows) {
      rows.forEach((numbers, i) => data.array.set(numbers, i * row));
      data.clearUpdateRanges();
      data.addUpdateRange(0, rows.length * row);
      data.needsUpdate = true;
      geometry.instanceCount = rows.length;
    },
    // so that the shader is ready before the first one comes near.
    sample: () => new T.Mesh(geometry, material),
  };
}
