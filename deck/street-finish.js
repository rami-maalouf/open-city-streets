// the road and its pavement, worked out in every pixel from the map of the streets and
// the list of what lies on them. there is no mesh for a seam, a repair or a line, so a
// road costs the same with all of them.
import * as T from "./three.js";
import { light } from "./air.js";
import { worldPoint } from "./lean.js";
import { place } from "./location.js";
import { byCell, cellSize, mapSize, roadRows, streetCode, streetMap } from "./street-map.js";
import { lookCode, roadLook, walkLook } from "./street-look.js";
import { cities, kindOf, touch, workCode } from "./street-surface.js";

const city = () => cities[place.key] ?? cities["midtown-drive"];
export const map = streetMap((row, mark) => touch(city())(row, mark));
const { layers, texels, across, down } = mapSize;

function table(data, width, height, format, type) {
  const texture = new T.DataArrayTexture(data, width, height, layers);
  Object.assign(texture, { format, type, internalFormat: null });
  texture.needsUpdate = true;
  return texture;
}
const index = table(map.index, texels, texels, T.RGBAIntegerFormat, T.UnsignedShortType);
const rows = table(map.rows, across, down, T.RGBAFormat, T.FloatType);

// shared by reference, like the light.
export const street = {
  streetIndex: { value: index },
  streetRows: { value: rows },
  streetCorner: { value: new T.Vector2(1e6, 1e6) },
  streetWorn: { value: null },
  streetSmooth: { value: null },
  streetConcrete: { value: null },
  streetWear: { value: null },
};

export function streetPictures(maps) {
  for (const name of ["streetWorn", "streetSmooth", "streetConcrete", "streetWear"]) street[name].value = maps[name];
}

// keep the cells around the player. one is filled for each frame, the nearest first.
export function streets(roads) {
  const cells = byCell(roadRows(roads, kindOf(city()))), corner = street.streetCorner.value;
  let queue = [];
  return (x, z, budget = 1) => {
    const i = Math.round(x / cellSize) - 2, j = Math.round(z / cellSize) - 2;
    if (i !== corner.x || j !== corner.y) {
      const gone = [];
      for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) {
        const [a, b] = [corner.x + u, corner.y + v];
        if (a < i || a > i + 3 || b < j || b > j + 3) gone.push([a, b]);
      }
      for (const cell of gone) send(map.remove(...cell));
      queue = [];
      for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) queue.push([i + u, j + v]);
      queue = queue.filter(([a, b]) => !map.holds(a, b));
      const far = ([a, b]) => Math.hypot((a + 0.5) * cellSize - x, (b + 0.5) * cellSize - z);
      queue.sort((a, b) => far(a) - far(b));
      corner.set(i, j);
    }
    for (; budget > 0 && queue.length; budget--) {
      const [a, b] = queue.shift();
      const layer = map.add(a, b, cells.get(a + "," + b) ?? []);
      send(layer);
      rows.addLayerUpdate(layer);
      rows.needsUpdate = true;
    }
    return queue.length > 0;
  };
  function send(layer) {
    if (layer < 0) return;
    index.addLayerUpdate(layer);
    index.needsUpdate = true;
  }
}

function groundShader(shader, code, at) {
  Object.assign(shader.uniforms, light, street);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n#include <light>\n${streetCode}\n${workCode}\n${lookCode}\n${code}`)
    .replace("#include <map_fragment>", `vec3 spot = ${worldPoint};\nLook look;\n${at}\ndiffuseColor.rgb = look.colour;`)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor = look.rough;")
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor = look.metal;")
    .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
      normal = normalize(normal + mat3(viewMatrix) * vec3(look.lean.x, 0., -look.lean.y));`)
    .replace("#include <lights_fragment_maps>", "")
    .replace("#include <lights_fragment_end>", skyOnGround);
}
export const asphalt = (shader) => groundShader(shader, roadLook(city()), "look = roadAt(spot);");
// one mesh holds the pavements and, just under street level, what lies between them.
export function paving(shader, yards) {
  Object.assign(shader.uniforms, yards?.uniforms);
  groundShader(shader, walkLook(city()) + (yards?.code ?? ""), `${yards ? "if (spot.y < 0.) look = yardAt(spot); else" : ""} look = walkAt(spot);`);
}

// the ground looks straight up, so the light of the sky is one colour for all of it.
// only steel and water are smooth enough to show what stands around them.
const skyOnGround = `
  vec3 upward = inverseTransformDirection(normal, viewMatrix);
  vec3 open = ambient(upward);
  float grazing = 1. - saturate(dot(normal, geometryViewDir));
  vec3 bright = material.specularColorBlended + max(vec3(0.), 1. - material.roughness - material.specularColorBlended) * pow4(grazing) * grazing;
  vec3 around = material.roughness < .6 ? getIBLRadiance(geometryViewDir, normal, material.roughness) : open;
  reflectedLight.indirectDiffuse += material.diffuseContribution * open;
  reflectedLight.indirectSpecular += around * bright;
`;

// the lines that do not belong to a road: parking bays, paths, the expressway.
export function roadPaint(shader) {
  Object.assign(shader.uniforms, street);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D streetWorn, streetWear;")
    .replace("#include <map_fragment>", `
      vec2 ground = ${worldPoint}.xz;
      float stones = texture2D(streetWorn, ground / 2.3).b * 2.;
      vec3 wear = texture2D(streetWear, ground / 9.7).rgb;
      float hold = .7 + .3 * (stones * stones - 1.) + .5 * (wear.b - .5) - .4 * smoothstep(.45, .9, wear.g);
      diffuseColor.rgb = mix(vec3(.13, .126, .118), diffuseColor.rgb, .12 + .88 * smoothstep(.18, .62, hold));`);
}

// continuous shifts in the age of the finish break up the repeating scans.
export const variation = `
  float streetNoise(vec2 p) {
    vec2 tile = floor(p);
    vec4 x = tile.x + vec4(0.,1.,0.,1.);
    vec4 y = tile.y + vec4(0.,0.,1.,1.);
    vec4 h = fract(x * .06711 + y * .00584);
    h = fract(h * (h + 17.23) * 31.07);
    vec2 f = smoothstep(vec2(0.), vec2(1.), fract(p));
    return mix(mix(h.x,h.y,f.x), mix(h.z,h.w,f.x), f.y);
  }
`;
