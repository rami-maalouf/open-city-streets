// the road and its pavement, worked out in every pixel from the map of the streets and
// the list of what lies on them. there is no mesh for a seam, a repair or a line, so a
// road costs the same with all of them.
import * as T from "./three.js";
import { light, worldPoint } from "./air.js";
import { place } from "./location.js";
import { byCell, cellSize, streetCode, streetMap, streetSize, touchTracks, trackCode, trackMap, trackRows, trackSize } from "./street-map.js";
import { lookCode, mirrorLook, roadLook, scanCode, scans, walkLook } from "./street-look.js";
import { cities, grounds, groundAt, kindOf, touch, vec, waterAt, workCode } from "./street-surface.js";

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
  let queue = [], parts = null, urgent = 0;
  const renew = () => corner.set(1e6, 1e6);
  function send(layer) {
    if (layer < 0) return;
    index.addLayerUpdate(layer);
    index.needsUpdate = true;
  }
  // fill the cells around a place, the nearest first, and say if more wait. two
  // milliseconds in a frame are enough, except where nothing is known around the place.
  // a cell whose file is still on its way has its turn when that arrives.
  function follow(has, rowsOf, touch, x, z) {
    const i = Math.round(x / cellSize) - side / 2, j = Math.round(z / cellSize) - side / 2;
    if (i !== corner.x || j !== corner.y) {
      for (const [a, b] of squareOf(corner, side)) if (a < i || a >= i + side || b < j || b >= j + side) send(table.remove(a, b));
      corner.set(i, j);
      const far = ([a, b]) => Math.hypot((a + 0.5) * cellSize - x, (b + 0.5) * cellSize - z);
      queue = squareOf(corner, side).filter((cell) => !table.holds(...cell)).sort((a, b) => far(a) - far(b));
      parts = null;
      urgent = table.holds(Math.floor(x / cellSize), Math.floor(z / cellSize)) ? 0 : 4;
    }
    const start = performance.now();
    while (queue.length && (urgent > 0 || performance.now() - start < 2)) {
      if (!parts) {
        const next = queue.findIndex((cell) => has(...cell));
        if (next < 0) return false;
        queue.unshift(...queue.splice(next, 1));
        parts = table.fill(...queue[0], rowsOf(...queue[0]), touch);
      }
      const { done, value: layer } = parts.next();
      if (!done) continue;
      send(layer);
      rows.addLayerUpdate(layer);
      rows.needsUpdate = true;
      parts = null;
      queue.shift();
      urgent--;
    }
    return queue.length > 0;
  }
  return { index, rows, corner, follow, send, renew };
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
  streetScans: { value: null },
};

// a material may read sixteen pictures, so four of them become one. read(name) brings one, and
// send says when the card takes it.
export async function streetPictures(renderer, read, send) {
  const images = await Promise.all(scans.map((name) => read("street-" + name.toLowerCase())));
  const [{ width, height }] = images, stack = new T.DataArrayTexture(null, width, height, images.length);
  Object.assign(stack, {
    wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true, anisotropy: 4, needsUpdate: true,
  });
  stack.source.dataReady = false;
  renderer.initTexture(stack);
  await Promise.all(images.map((image, layer) => send(width * height * 4, () => {
    // the smaller copies of all four are made once, with the last one.
    stack.generateMipmaps = layer === images.length - 1;
    renderer.copyTextureToTexture(Object.assign(new T.Texture(), { image }), stack, null, new T.Vector3(0, 0, layer));
    if (scans[layer] === "Wear") keep(image);
    image.close();
  })));
  street.streetScans.value = stack;
}

// the roads around the core of a city arrive later, cell by cell, and the tracks on them as
// a short list.
let region = null, lines = new Map();
export function regionStreets(rowsOf, tracks = []) {
  region = rowsOf;
  lines = byCell(trackRows(tracks, city().tracks), 0);
  for (const [table, { corner, renew }, { side }] of [[map, streetTable, streetSize], [rails, trackTable, trackSize]]) {
    for (const [a, b] of squareOf(corner, side)) table.remove(a, b);
    renew();
  }
}
export const kinds = (height) => kindOf(city(), height);

// keep the map around the player. the files of the cells bring the pieces, see deck/ways.js,
// and the trees, which have a hole in their pavement.
export function streets({ has, roads, tracks }, life) {
  const works = touch(city()), laid = (i, j) => [...tracks(i, j), ...(lines.get(i + "," + j) ?? [])];
  const plant = ({ trees }) => trees && map.plant(trees).forEach(streetTable.send);
  const mark = (rows, set, i, j) => {
    works(rows, set);
    touchTracks(laid(i, j), set);
    life.over(i * cellSize - 1, j * cellSize - 1, (i + 1) * cellSize, (j + 1) * cellSize).forEach(plant);
  };
  life.use({ add: plant });
  const around = (i, j) => [...roads(i, j), ...(region?.(i, j) ?? [])];
  return (x, z) => {
    const waits = city().tracks && trackTable.follow(has, laid, null, x, z);
    return streetTable.follow(has, around, mark, x, z) || waits;
  };
}
// what lies under a wheel or a foot, from the same map.
export const underfoot = () => groundAt(city(), map, rails);

// the hollows of the ground, from the picture in which the shader finds them.
const side = 64, tile = 37;
let wear = null, shape = null;
function keep(image) {
  wear = new OffscreenCanvas(side, side).getContext("2d", { willReadFrequently: true });
  wear.drawImage(image, 0, 0, side, side);
}
function hollow(x, z) {
  shape ??= wear.getImageData(0, 0, side, side).data;
  const u = (z / tile) * side - 0.5, v = (x / tile) * side - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const at = (i, j) => shape[(((j & (side - 1)) * side) + (i & (side - 1))) * 4 + 2] / 255;
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
}
// how much of the rain stands at a place, from nought to one.
export function puddles() {
  const deep = waterAt(map, hollow);
  return (x, z, deck) => {
    const wet = light.wetness.value;
    return wet > 0.05 && wear ? Math.min(1, Math.max(0, deep(x, z, deck, wet) / 0.16)) : 0;
  };
}

// what a shoe stands on. height says where the paving of the core lies: around it, the
// ground is soft.
const metal = new Set(["iron", "steel", "grate", "rail"]);
export function underShoe(height) {
  const under = underfoot(), out = {};
  return ({ x, z, roadY }) => {
    const name = grounds[under(x, z, out).ground];
    if (name === "soil" || (roadY == null && (out.piece < 0 || name === "flags") && height(x, z) < 0.02)) return "grass";
    return metal.has(name) ? "metal" : "stone";
  };
}

function groundShader(shader, code, at) {
  Object.assign(shader.uniforms, light, street);
  const parts = [streetCode, city().tracks ? trackCode : "", workCode, lookCode, code];
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n#include <light>\n${parts.join("\n")}`)
    .replace("#include <map_fragment>", `vec3 spot = ${worldPoint};\nLook look;\n${at}\ndiffuseColor.rgb = look.colour;`)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor = look.rough;")
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor = look.metal;")
    .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
      normal = normalize(mix(normal, viewMatrix[1].xyz, look.level) + mat3(viewMatrix) * vec3(look.lean.x, 0., -look.lean.y));`);
}
// an expressway stands on its piers above the streets.
export const asphalt = (shader) => groundShader(shader, roadLook(city()), "look = roadAt(spot, spot.y > 5. ? 1 : 0);");
// a road on a mesh that knows its own measures.
export const roadway = (shader, street, px) => groundShader(shader, roadLook(city()), `look = roadOn(${street}, ${px}, spot);`);
// what a mirror on a car shows of the street below it.
export function mirrorStreet(shader) {
  Object.assign(shader.uniforms, street);
  return streetCode + mirrorLook(city());
}
// around the core one mesh holds the roads, and in the colours of its vertices the walls,
// the gravel and the rails beside them. without red a vertex belongs to a road, with its
// deck as half steps of blue, and with green to the pavement, which ends where another
// road crosses. the streets on the hills have a whole one, and there green is one and the
// metres above the road. snow hides them all.
export const regionRoad = (shader) => {
  const { flags: { tone }, steep } = city();
  groundShader(shader, roadLook(city()) + (steep ? walkLook(city()) : ""), `
    #ifdef USE_COLOR
      int deck = int(vColor.b * 2. + .5);
      if (vColor.r > .001) look = Look(vColor.rgb, .9, 0., vec2(0.), 0.);
      else {
        Street street = streetAt(spot.xz, deck);
        if (vColor.g > .5 && street.kerb < .05)
          look = ${steep ? "walkOn(street, vec3(spot.x, vColor.g - 1., spot.z))" : `Look(${vec(tone)} * (.7 + .6 * scan(WEAR, spot.zx / 37.).b), .86, 0., vec2(0.), 0.)`};
        else look = roadOn(street, pixelOn(street.way, dFdx(spot.xz), dFdy(spot.xz)), spot);
      }
    #else
      look = Look(diffuse, .9, 0., vec2(0.), 0.);
    #endif`);
  shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", "");
};
// one mesh holds the pavements and, just under street level, what lies between them.
export function paving(shader, yards) {
  yards?.prepare(shader);
  groundShader(shader, walkLook(city()) + (yards?.code ?? ""), `${yards ? "if (spot.y < 0.) look = yardAt(spot); else" : ""} look = walkAt(spot);`);
}

// the lines that do not belong to a road: parking bays, paths, the expressway.
export function roadPaint(shader) {
  Object.assign(shader.uniforms, street);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\n" + scanCode)
    .replace("#include <map_fragment>", `
      vec2 ground = ${worldPoint}.xz;
      float stones = scan(WORN, ground / 2.3).b * 2.;
      vec3 wear = scan(WEAR, ground / 9.7);
      float hold = .7 + .3 * (stones * stones - 1.) + .5 * (wear.b - .5) - .4 * smoothstep(.45, .9, wear.g);
      diffuseColor.rgb = mix(vec3(.13, .126, .118), diffuseColor.rgb, .12 + .88 * smoothstep(.18, .62, hold));`);
}

// asphalt that belongs to no street, like a runway. its colour is the one of its mesh.
function tarmac(shader) {
  Object.assign(shader.uniforms, street);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\n" + scanCode)
    .replace("#include <map_fragment>", `
      vec2 ground = ${worldPoint}.xz;
      float stones = scan(WORN, ground / 2.3).b * 2.;
      vec3 wear = scan(WEAR, ground / 7.3), years = scan(WEAR, ground.yx / 61.);
      diffuseColor.rgb *= stones * stones * (.7 + .6 * years.b) * (1. - .35 * smoothstep(.45, .9, wear.g)) * (1. - .6 * wear.r * years.g);`);
}
// what an airport takes from the street.
export const airside = { asphalt: tarmac, white: roadPaint, yellow: roadPaint };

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
