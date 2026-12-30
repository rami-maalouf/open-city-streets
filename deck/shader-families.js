// one shader for many surfaces.
//
// the card needs about 50 ms to build a new shader, one after the other, and the first picture
// waits for all of them. most surfaces have no code of their own. they differ in what they have:
// a picture, windows that glow, a relief, colours at their corners, the light of the street lamps,
// rain and snow. one shader does all of this, and each surface switches off what it does not have.
// the card looks at a switch once for a whole draw, so what is off costs next to nothing.
//
// that holds for every place that comes to the city later: it brings pictures and numbers, and no
// shader. a surface with code of its own shares a shader with those that have the same code.
import * as T from "./three.js";
import { edit } from "./air.js";
import { addLayer, onlyLayers, runOne } from "./layers.js";
import { sameRepeat, shareNormalUv } from "./lean.js";
import { addLamps, noLamps } from "./time.js";
import { coat, noWeather } from "./weather.js";

// pictures of one point for surfaces without one. nothing reads them.
function point(colour, colorSpace) {
  const picture = new T.DataTexture(new Uint8Array([...colour, 255]), 1, 1);
  picture.colorSpace = colorSpace;
  picture.needsUpdate = true;
  return picture;
}
const white = point([255, 255, 255], T.SRGBColorSpace), flat = point([128, 128, 255], "");
const real = (picture) => +(picture.source !== white.source && picture.source !== flat.source);
// a relief repeats like the picture of its surface, also when there is none.
const whiteLike = ({ channel, repeat, offset, center, rotation }) =>
  Object.assign(white.clone(), { channel, repeat, offset, center, rotation });

// what else would change the code.
const others = [
  "flatShading", "wireframe", "clearcoat", "transmission", "sheen", "iridescence", "anisotropy", "dispersion",
  "bumpMap", "roughnessMap", "metalnessMap", "aoMap", "lightMap", "alphaMap", "displacementMap", "envMap",
  "specularMap", "specularColorMap", "specularIntensityMap",
];
const usualDefines = ["STANDARD", "PHYSICAL", "DOUBLE_SIDED", "DARKENS", "GLOWS"];
const isPlain = (material) =>
  onlyLayers(material, ["lamps", "uv", "cap"]) &&
  Object.keys(material.defines ?? {}).every((name) => usualDefines.includes(name)) &&
  !others.some((name) => material[name]) && (!material.map || !material.normalMap || sameRepeat(material));

// with these numbers a physical surface looks like a standard one.
const usual = ({ ior, specularIntensity, specularColor }) =>
  ior === 1.5 && specularIntensity === 1 && specularColor.getHex() === 0xffffff;

const guard = (chunk, trait) => [`#include <${chunk}>`, `if (${trait} > 0.) {\n#include <${chunk}>\n}`];
// an opaque surface, a dark print and a glow end in ways of their own, see air.js. here a number
// says which way it is, and zero is a surface that lets light through.
const ways = ["OPAQUE", "DARKENS", "GLOWS"];
const solid = ({ transparent, blending, alphaToCoverage }) => !transparent && blending === T.NormalBlending && !alphaToCoverage;
const ends = edit(T.ShaderChunk.opaque_fragment, [
  ["#ifdef DARKENS\n  diffuseColor.a = 1. - pow(1. - min(diffuseColor.a, 1.), 2.2);\n#endif",
    "if (way == 2.) diffuseColor.a = 1. - pow(1. - min(diffuseColor.a, 1.), 2.2);"],
  ["#ifdef GLOWS\n  diffuseColor.a = pow(diffuseColor.a, 2.2);\n#endif", "if (way == 3.) diffuseColor.a = pow(diffuseColor.a, 2.2);"],
  ["#ifdef OPAQUE\n  #ifdef STANDARD", "if (way == 1.) {\n  #ifdef STANDARD"],
  ["    diffuseColor.a = 1.;\n  #endif\n#endif", "    diffuseColor.a = 1.;\n  #endif\n}"],
]);
const haze = edit(T.ShaderChunk.fog_fragment, [
  ["#ifdef GLOWS\n    gl_FragColor.rgb = left;\n  #else\n    gl_FragColor.rgb = left + between.added;\n  #endif",
    "gl_FragColor.rgb = way == 3. ? left : left + between.added;"],
  ["#ifdef OPAQUE\n    gl_FragColor.a", "if (way == 1.)\n    gl_FragColor.a"],
  ["1e-5);\n  #endif", "1e-5);"],
]);
const colours = edit(T.ShaderChunk.color_vertex, [
  ["vColor *= color;", "if (traits.w > 0.) vColor *= color;"],
  ["vColor.rgb *= color;", "if (traits.w > 0.) vColor.rgb *= color;"],
]);

// three writes the settings of a surface into the text of its shader. where a number or a define of ours
// says the same, it must not: the card knows a shader by its text, and the same code in other words is a
// new one.
const own = (shader, ...settings) => settings.forEach((name) => (shader[name] = false));

function makePlain(material) {
  const lit = material.isMeshStandardMaterial, traits = [0, 0, 0, +material.vertexColors];
  const slots = lit ? ["map", "emissiveMap", "normalMap"] : ["map"];
  if (lit) {
    material.normalMap ??= flat;
    material.emissiveMap ??= white;
  }
  material.map ??= lit && real(material.normalMap) ? whiteLike(material.normalMap) : white;
  // a copy of the material starts without the code for colours.
  const painted = Object.keys(material.defines ?? {}).find((name) => ways.includes(name));
  material.defines = { ...material.defines, USE_COLOR: "" };
  for (const name of ways) delete material.defines[name];
  if (material.isMeshPhysicalMaterial && usual(material)) delete material.defines.PHYSICAL;
  runOne(material, "plain", (shader) => {
    own(shader, "opaque", "vertexColors", "doubleSided");
    shader.uniforms.traits = {
      get value() {
        slots.forEach((name, i) => (traits[i] = real(material[name])));
        return traits;
      },
    };
    shader.vertexShader = "uniform vec4 traits;\n" + edit(shader.vertexShader, [["#include <color_vertex>", colours]]);
    shader.uniforms.way = {
      get value() {
        return painted ? 1 + ways.indexOf(painted) : +solid(material);
      },
    };
    shader.fragmentShader = "uniform vec4 traits;\nuniform float way;\n" + edit(shader.fragmentShader, [
      guard("map_fragment", "traits.x"), ["#include <opaque_fragment>", ends], ["#include <fog_fragment>", haze],
    ]);
    if (!lit) return;
    for (const [name, uniform] of Object.entries({ ...noLamps, ...noWeather })) shader.uniforms[name] ??= uniform;
    shader.fragmentShader = edit(shader.fragmentShader, [guard("emissivemap_fragment", "traits.y")]);
    shareNormalUv(shader, "vMapUv");
    addLamps(shader);
    coat(shader, "cap");
    // the weather comes to every surface, so only the relief itself stands behind the switch.
    shader.fragmentShader = edit(shader.fragmentShader, [guard("normal_fragment_maps", "traits.z")]);
  });
}

// materials with the same code of their own form a family. when one of them has a picture, the
// others get a white one. a family without a picture gets none, because reading one costs time.
const slots = ["map", "emissiveMap"];
const layers = ["alphaTest", "clearcoat", "transmission", "sheen", "iridescence", "anisotropy"];
const maps = ["normalMap", "roughnessMap", "metalnessMap", "bumpMap", "aoMap", "alphaMap"];
const familyOf = (material) =>
  [
    material.type, material.customProgramCacheKey(), JSON.stringify(material.defines), material.transparent,
    material.side === T.BackSide, material.vertexColors, material.flatShading,
    ...layers.map((name) => material[name] > 0), ...maps.map((name) => !!material[name]),
  ].join();
const seen = new WeakSet(), pictures = new Map();

// call it with all materials of a kind together, before anything is drawn with one of them.
export function share(materials) {
  const list = materials.filter((material) => (material.isMeshStandardMaterial || material.isMeshBasicMaterial) && !seen.has(material));
  for (const material of list) {
    seen.add(material);
    if (isPlain(material)) makePlain(material);
  }
  const families = list.map((material) => {
    const name = familyOf(material);
    if (!pictures.has(name)) pictures.set(name, new Set());
    for (const slot of slots) if (material[slot]) pictures.get(name).add(slot);
    return pictures.get(name);
  });
  list.forEach((material, i) => {
    for (const slot of families[i]) material[slot] ??= white;
    // the front of a surface looks the same with the code for both sides.
    if (!material.isMeshStandardMaterial || material.side === T.BackSide) return;
    material.defines = { ...material.defines, DOUBLE_SIDED: "" };
    if (material.side === T.DoubleSide) addLayer(material, "sides", {}, (shader) => own(shader, "doubleSided"));
  });
}
