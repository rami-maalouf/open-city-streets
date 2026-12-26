// how the picture looks in the years before colour, and how a building leaves the street.
//
// one number, the year, moves everything. a building sinks below the street in the year in which it was
// not there yet. a brick house does the same after the year in which it was torn down.
import { addCode } from "./layers.js";
import * as T from "./three.js";

const uniform = (value) => ({ value });
export const present = 2027;
export const year = uniform(present);
// how deep something sinks at most. from the air the lake hides nothing below it, see deck/horizon.js, so there a
// building ends just below its street.
export const deepest = uniform(-1e4);

const sinking = `
  uniform float yearNow, deepest;
  float sunken(vec2 birth) { return birth.x < 1. ? 0. : birth.y * smoothstep(0., 1., clamp((birth.x - yearNow) / 5., 0., 1.)); }`;
const byCorner = "attribute vec2 birth;" + sinking;
const byRow = "uniform highp sampler2D rowBirths;" + sinking;
const rowOf = "texelFetch(rowBirths, ivec2(code.x & 255u, code.x >> 8u & 255u), 0).xy";

const sink = (material, name, uniforms, code, birth) => addCode(material, name, { yearNow: year, deepest, ...uniforms }, (shader) => {
  shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\n" + code)
    .replace("#include <project_vertex>", `transformed.y = max(transformed.y - sunken(${birth}), min(transformed.y, deepest));\n#include <project_vertex>`);
  // the lines on the road are paint of the thirties, see deck/street-look.js.
  if (material.name === "asphalt") shader.fragmentShader = "#define PAST\nuniform float yearNow;\n" + shader.fragmentShader;
});
export const ageCorners = (material) => sink(material, "years", {}, byCorner, "birth");
export const ageRows = (material, rowBirths) => sink(material, "row-years", { rowBirths: uniform(rowBirths) }, byRow, rowOf);

// the plain houses below a plane, once their years are known.
export const ageFar = (material) => sink(material, "far-years", {}, byCorner, "birth");

// the map of heights that says where the sun reaches, see deck/daylight.js.
export function ageHeights(material) {
  Object.assign(material.uniforms, { yearNow: year, deepest });
  material.vertexShader = byCorner + material.vertexShader.replace("point = position;", "point = position;\n        point.y -= sunken(birth);")
    .replace("vec4(position,1.)", "vec4(point,1.)");
  material.needsUpdate = true;
}

// the last pass of the picture becomes the film of its year. car is where the own car stands and where it
// looks: it keeps its colours. print is an old photograph, and place says where on the screen it lies.
export const film = {
  yearNow: year, car: uniform(new Float32Array([0, 0, 0, 1])), day: uniform(1), flash: uniform(0),
  // a plane instead of a car: its place, and metres around it. w is nought on the street.
  plane: uniform(new T.Vector4(0, 0, 0, 0)),
  print: uniform(null), place: uniform(new Float32Array([0, 0, 1, 1])), share: uniform(0),
};
const develop = `
  uniform highp sampler2D depthNow;
  uniform highp mat4 backNow;
  uniform highp vec4 frameNow, car, place, plane;
  uniform float yearNow, flash, share, day;
  uniform sampler2D print;
  float since(float a, float b) { return clamp((a - yearNow) / (a - b), 0., 1.); }
  // colour fades, then it is grey, and then brown on a plate of glass, with a white sky.
  vec3 film(vec3 c) {
    bool aloft = plane.w > 0.;
    if (yearNow > 2024.5 && flash <= 0. && share <= 0.) return c;
    highp vec2 p = at * frameNow.xy - .5, low = floor(p);
    vec2 f = vec2(p - low), beside = vec2(0.);
    float own = 0.;
    highp float far = 0., ground = 9.;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1), s = clamp(ivec2(low) + o, ivec2(0), ivec2(frameNow.xy) - 1);
      highp float z = texelFetch(depthNow, s, 0).r;
      highp vec4 w = backNow * vec4((vec2(s) + .5 - frameNow.zw) / frameNow.xy, z, 1.);
      w.xyz /= w.w;
      highp vec2 d = w.xz - car.xy;
      vec2 l = abs(vec2(dot(d, car.wz), dot(d, vec2(car.z, -car.w))));
      if (z < 1. && (aloft ? distance(w.xyz, plane.xyz) < plane.w : l.x < 1.12 && l.y < 2.5 && w.y > .05 && w.y < 1.6)) own += (o.x == 1 ? f.x : 1. - f.x) * (o.y == 1 ? f.y : 1. - f.y);
      if (i == 0) {
        far = z < 1. ? aloft ? .16 * distance(w.xyz, plane.xyz) : length(d) : 1e6;
        ground = z < 1. ? w.y : 9.;
        beside = l;
      }
    }
    float grey = .94 * since(1972., 1938.), brown = .16 * since(1995., 1970.) + .3 * since(1935., 1905.);
    float dust = since(1985., 1910.), pale = clamp((1955. - yearNow) / 45., 0., 1.);
    vec3 old = c;
    // the road becomes dry earth.
    if (!aloft && ground < .1 && ground > -1.) old = mix(old, vec3(.8, .74, .64) * (.38 + .62 * dot(old, vec3(.3333))), .6 * since(1936., 1912.));
    old = mix(old, vec3(dot(old, vec3(.2126, .7152, .0722))), grey);
    old = mix(old, vec3(dot(old, vec3(.393, .769, .189)), dot(old, vec3(.349, .686, .168)), dot(old, vec3(.272, .534, .131))), brown);
    old = (old - .5) * (1. + .14 * since(1950., 1910.)) + .5;
    old = mix(old, vec3(.93, .9, .85) * day, pale * (far > 5e5 ? (aloft ? .5 : .84) : (aloft ? .34 : .66) * (1. - exp(-far / 480.))));
    if (share > 0.) {
      vec2 u = (at - place.xy) * place.zw;
      if (all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) {
        vec4 k = textureLod(print, u, 0.);
        old = mix(old, k.rgb * mix(.34, 1., day), k.a * share);
      }
      // the car stands in the photograph, so it needs a shadow there.
      if (ground < .1) old *= 1. - .5 * share * (1. - smoothstep(.75, 1.35, max(beside.x / 1.12, beside.y / 2.5)));
    }
    highp float speck = fract(sin(dot(floor(gl_FragCoord.xy * .5), vec2(12.9898, 78.233)) + turn * 1.618) * 43758.5453);
    old += old * (1. - old) * (speck - .5) * .42 * dust;
    old *= 1. - .6 * dust * smoothstep(.36, 1.02, length((at - .5) * vec2(1.25, 1.1)));
    return mix(mix(old, c, own * clamp(grey * 1.6, 0., 1.)), vec3(1., .985, .95), flash);
  }
`;
// seen says where the depth of the scene is, and how to come from there back to a place in the city.
export function ageFilm(material, { depth, back, frame }) {
  Object.assign(material.uniforms, film, { depthNow: depth, backNow: back, frameNow: frame });
  material.fragmentShader = "#define PAST\n" + material.fragmentShader.replace("void main()", develop + "  void main()");
  material.needsUpdate = true;
}
