// the road and its pavement, worked out in every pixel from the map of the streets and
// the list of what lies on them. there is no mesh for a seam, a repair or a line, so a
// road costs the same with all of them.
import * as T from "./three.js";
import { light } from "./air.js";
import { worldPoint } from "./lean.js";
import { place } from "./location.js";
import { byCell, cellSize, roadRows, streetCode, streetMap, streetSize, trackCode, trackMap, trackRows, trackSize } from "./street-map.js";
import { lookCode, roadLook, walkLook } from "./street-look.js";
import { cities, groundAt, kindOf, touch, workCode } from "./street-surface.js";

const city = () => cities[place.key] ?? cities["midtown-drive"];

const squareOf = ({ x, y }, side) => Array.from({ length: side * side }, (_, n) => [x + (n % side), y + Math.floor(n / side)]);

// the two arrays of a table as pictures, and the cells of it that surround the player.
function pictured(table, { texels, across, down, layers }) {
  const picture = (data, width, height, format, type) => {
    const texture = new T.DataArrayTexture(data, width, height, layers);
    Object.assign(texture, { format, type, internalFormat: null });
    texture.needsUpdate = true;
    return texture;
  };
  const index = picture(table.index, texels, texels, T.RGBAIntegerFormat, T.UnsignedShortType);
  const rows = picture(table.rows, across, down, T.RGBAFormat, T.FloatType);
  const corner = new T.Vector2(1e6, 1e6), { side } = table;
  let queue = [];
  const renew = () => corner.set(1e6, 1e6);
  function send(layer) {
    if (layer < 0) return;
    index.addLayerUpdate(layer);
    index.needsUpdate = true;
  }
  // fill as many cells as the budget allows, the nearest first, and say if more wait.
  function follow(rowsOf, touch, x, z, budget) {
    const i = Math.round(x / cellSize) - side / 2, j = Math.round(z / cellSize) - side / 2;
    if (i !== corner.x || j !== corner.y) {
      for (const [a, b] of squareOf(corner, side)) if (a < i || a >= i + side || b < j || b >= j + side) send(table.remove(a, b));
      corner.set(i, j);
      const far = ([a, b]) => Math.hypot((a + 0.5) * cellSize - x, (b + 0.5) * cellSize - z);
      queue = squareOf(corner, side).filter((cell) => !table.holds(...cell)).sort((a, b) => far(a) - far(b));
    }
    for (; budget > 0 && queue.length; budget--) {
      const [a, b] = queue.shift(), layer = table.add(a, b, rowsOf(a, b), touch);
      send(layer);
      rows.addLayerUpdate(layer);
      rows.needsUpdate = true;
    }
    return queue.length > 0;
  }
  return { index, rows, corner, follow, renew };
}
const map = streetMap(), rails = trackMap();
const streetTable = pictured(map, streetSize), trackTable = pictured(rails, trackSize);

// shared by reference, like the light.
const street = {
  streetIndex: { value: streetTable.index },
  streetRows: { value: streetTable.rows },
  streetCorner: { value: streetTable.corner },
  trackIndex: { value: trackTable.index },
  trackRows: { value: trackTable.rows },
  trackCorner: { value: trackTable.corner },
  streetWorn: { value: null },
  streetSmooth: { value: null },
  streetConcrete: { value: null },
  streetWear: { value: null },
};

export function streetPictures(maps) {
  for (const name of ["streetWorn", "streetSmooth", "streetConcrete", "streetWear"]) street[name].value = maps[name];
}

// the roads around the core of a city arrive later, cell by cell.
let region = null;
export function regionStreets(rowsOf) {
  region = rowsOf;
  for (const [a, b] of squareOf(streetTable.corner, streetSize.side)) map.remove(a, b);
  streetTable.renew();
}
export const kinds = () => kindOf(city());

// keep the map around the player. the first call may fill several cells at once.
export function streets({ roads, tracks = [] }) {
  const roadCells = byCell(roadRows(roads, kinds())), works = touch(city());
  const railCells = byCell(trackRows(tracks, city().tracks), 0);
  const near = (cells) => (i, j) => cells.get(i + "," + j) ?? [];
  const around = (i, j) => [...near(roadCells)(i, j), ...(region?.(i, j) ?? [])];
  return (x, z, budget = 1) =>
    streetTable.follow(around, works, x, z, budget) || (tracks.length > 0 && trackTable.follow(near(railCells), null, x, z, budget));
}
// what lies under a wheel or a foot, from the same map.
export const underfoot = () => groundAt(city(), map, rails);

function groundShader(shader, code, at) {
  Object.assign(shader.uniforms, light, street);
  const parts = [streetCode, city().tracks ? trackCode : "", workCode, lookCode, code];
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n#include <light>\n${parts.join("\n")}`)
    .replace("#include <map_fragment>", `vec3 spot = ${worldPoint};\nLook look;\n${at}\ndiffuseColor.rgb = look.colour;`)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor = look.rough;")
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor = look.metal;")
    .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
      normal = normalize(normal + mat3(viewMatrix) * vec3(look.lean.x, 0., -look.lean.y));`)
    .replace("#include <lights_fragment_maps>", "")
    .replace("#include <lights_fragment_end>", skyOnGround);
}
export const asphalt = (shader) => groundShader(shader, roadLook(city()), "look = roadAt(spot);");
// around the core one mesh holds the roads, and in the colours of its vertices the walls,
// the gravel and the rails beside them. black stands for the road. snow hides them all.
export const regionRoad = (shader) => {
  groundShader(shader, roadLook(city()), `
    #ifdef USE_COLOR
      if (vColor.r + vColor.g > .001) look = Look(vColor.rgb, .9, 0., vec2(0.)); else look = roadAt(spot);
    #else
      look = Look(diffuse, .9, 0., vec2(0.));
    #endif`);
  shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "");
};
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
