// the road and its pavement, worked out in every pixel from the map of the streets and
// the list of what lies on them. there is no mesh for a seam, a repair or a line, so a
// road costs the same with all of them.
import * as T from "./three.js";
import { light, worldPoint } from "./air.js";
import { photograph, wide } from "./photographs.js";
import { place } from "./location.js";
import { byCell, cellSize, streetCode, streetMap, streetSize, touchTracks, trackCode, trackMap, trackRows, trackSize } from "./street-map.js";
import { lineCode, lookCode, mirrorLook, roadLook, scanCode, scans, turfCode, walkLook } from "./street-look.js";
import { cities, grounds, groundAt, kindOf, num, touch, vec, waterAt, workCode } from "./street-surface.js";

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
  let queue = [], parts = null, urgent = 0, again = false;
  // more pieces may have come to every cell.
  function renew() {
    for (const cell of squareOf(corner, side)) table.doubt(...cell);
    again = true;
  }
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
    if (again || i !== corner.x || j !== corner.y) {
      again = false;
      for (const [a, b] of squareOf(corner, side)) if (a < i || a >= i + side || b < j || b >= j + side) send(table.remove(a, b));
      corner.set(i, j);
      const far = ([a, b]) => Math.hypot((a + 0.5) * cellSize - x, (b + 0.5) * cellSize - z);
      queue = squareOf(corner, side).filter((cell) => table.wants(...cell)).sort((a, b) => far(a) - far(b));
      parts = null;
      urgent = table.shows(Math.floor(x / cellSize), Math.floor(z / cellSize)) ? 0 : 4;
    }
    const start = performance.now();
    while (queue.length && (urgent > 0 || performance.now() - start < 2)) {
      if (!parts) {
        const next = queue.findIndex((cell) => has(...cell));
        if (next < 0) return false;
        queue.unshift(...queue.splice(next, 1));
        const cell = queue[0], list = rowsOf(...cell), weight = [...list, ...(lines.get(cell.join()) ?? [])].flat().reduce((sum, number) => sum + number, 0);
        if (table.keeps(...cell, weight)) {
          queue.shift();
          continue;
        }
        parts = table.fill(...cell, list, touch, weight);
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

// a material may read sixteen pictures, so four of them become one, see deck/photographs.js.
export async function streetPictures(photographs) {
  const stack = new T.DataArrayTexture(null, wide, wide, scans.length);
  Object.assign(stack, {
    wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter,
    anisotropy: 4,
  });
  await photographs.load(stack, ...scans.map((name) =>
    ({ ...photograph(`street-${name.toLowerCase()}.jpg`), seen: name === "Wear" ? keep : null })));
  street.streetScans.value = stack;
}

// the roads around the core of a city arrive later, cell by cell, and the tracks on them as
// a short list.
let region = null, lines = new Map();
export function regionStreets(rowsOf, tracks = []) {
  region = rowsOf;
  lines = byCell(trackRows(tracks, city().tracks), 0);
  streetTable.renew();
  trackTable.renew();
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
// every road runs this shader. an expressway stands on its piers above the streets.
//
// around the core of a city one mesh holds the roads, and in the colours of its vertices the walls,
// the gravel and the rails beside them. without red a vertex belongs to a road, with its deck as half
// steps of blue, and with green to the pavement, which ends where another road crosses. the streets on
// the hills have a whole one, and there green is one and the metres above the road. their lamps are in
// a picture of a square, with the height of a lamp in blue.
export const lampSquare = 1536;
// an airfield lies beyond the map of the streets. its asphalt and its lines have the colour of their mesh.
const airfieldLook = `
  uniform float around;
  Look airfieldAt(vec3 colour, vec2 ground, bool line) {
    float stones = scan(WORN, ground / 2.3).b * 2.;
    vec3 wear = scan(WEAR, ground / (line ? 9.7 : 7.3)), years = scan(WEAR, ground.yx / 61.);
    float grey = smoothstep(.45, .9, wear.g), hold = .7 + .3 * (stones * stones - 1.) + .5 * (wear.b - .5) - .4 * grey;
    colour = line ? mix(vec3(.13, .126, .118), colour, .12 + .88 * smoothstep(.18, .62, hold))
      : colour * stones * stones * (.7 + .6 * years.b) * (1. - .35 * grey) * (1. - .6 * wear.r * years.g);
    return soaked(Look(colour, line ? .62 : .77, 0., vec2(0.), 0.), line ? .19 : .32, 0.);
  }
`, onAirfield = "if (around > 1.) look = airfieldAt(diffuseColor.rgb, spot.xz, around > 2.);\n    else";
// a tunnel has no sky, but a row of lamps on each of its walls: so many metres apart, so long and so high above the road.
// the colours of its vertices say how far the daylight has gone. a wall has two and that share in red, then its height above
// the road and the metres along it. the ceiling is higher than any wall, and the road has the share in the half step of blue
// after its deck.
export const inTunnel = { wall: (deep, high, along) => [2 + deep, high, along], ceiling: 9, road: (deep) => 0.24 * deep };
const lamp = { apart: 12, long: 1.9, tall: 0.15, high: 4.5 };
const tunnelLook = `
  // how far the daylight has gone, the metres along the tunnel and above its road.
  vec3 within = vec3(0.);
  float fromLamp(float along) { return (fract(along / ${num(lamp.apart)}) - .5) * ${num(lamp.apart)}; }
  // panels that somebody washes stand below the lamps, and bare concrete above them.
  Look tunnelAt(vec2 at) {
    float up = max(fwidth(at.y), .001), on = max(fwidth(at.x), .001), old = scan(WEAR, at / 7.3).b, dirt = scan(WEAR, at.yx / 3.1).g;
    if (at.y > 3.6) return Look(vec3(.118, .114, .107) * (.7 + .6 * old), .92, 0., vec2(0.), 0.);
    float gap = max(joints(at.x, 1.5, .02, on), joints(at.y, .9, .02, up));
    vec3 tone = mix(vec3(.5, .485, .43), vec3(.12, .2, .24), stripe(at.y - 3.42, .2, up));
    return Look(tone * (.8 + .3 * old) * (1. - .55 * gap) * (1. - .45 * dirt * exp(-1.1 * at.y)), .5, 0., vec2(0.), 0.);
  }
  // what the lamps throw on a place. far below them their pools run into each other.
  vec3 lampsOn(vec3 within) {
    float beside = max(0., abs(fromLamp(within.y)) - ${num(lamp.long / 2)}), off = within.z - ${num(lamp.high)};
    float pool = within.z > ${num(8)} ? .5 : .82 + .16 * cos(${num(2 * Math.PI)} * (within.y / ${num(lamp.apart)} - .5)) + (within.z > 0. ? 1.5 / (1. + 5. * (beside * beside + off * off)) : 0.);
    return vec3(.3, .262, .2) * pool * min(1., 4. * within.x);
  }
  // the light of a lamp itself.
  vec3 lampAt(vec3 within) {
    vec2 px = max(fwidth(within.yz), .001);
    return vec3(5., 4.3, 3.2) * stripe(fromLamp(within.y), ${num(lamp.long)}, px.x) * stripe(within.z - ${num(lamp.high)}, ${num(lamp.tall)}, px.y);
  }
`;
const road = (numbers) => (shader) => {
  Object.assign(shader.uniforms, numbers);
  if (!place.regional && numbers !== aroundCore)
    return groundShader(shader, airfieldLook + roadLook(city()), onAirfield + " look = roadAt(spot, spot.y > 5. ? 1 : 0);");
  const { flags: { tone }, steep } = city();
  groundShader(shader, `${airfieldLook}uniform float lampDusk;\nuniform sampler2D lampField;\nuniform vec2 lampOrigin;\n${roadLook(city())}${tunnelLook}${steep ? walkLook(city()) : ""}`, `
    vec3 own = around * vColor.rgb;
    ${onAirfield} if (own.r > 1.9) {
      within = vec3(own.r - 2., own.b, own.g);
      look = tunnelAt(own.bg);
    }
    else if (own.r > .001) {
      // gravel, earth and concrete are never quite even.
      float grain = scan(WORN, spot.xz / 1.9).b, patches = scan(WEAR, spot.zx / 11.).b;
      look = Look(own * (.62 + .5 * grain + .26 * patches), .9, 0., vec2(0.), 0.);
    }
    else {
      int deck = around > 0. ? int(own.b * 2. + .5) : spot.y > 5. ? 1 : 0;
      Street street = streetAt(spot.xz, deck);
      within = vec3(clamp((own.b - .5 * float(deck)) * 4.2 - .008, 0., 1.), street.along, 0.);
      if (own.g > .5 && street.kerb < .05) {
        look = Look(${vec(tone)} * (.7 + .6 * scan(WEAR, spot.zx / 37.).b), .86, 0., vec2(0.), 0.);
        ${steep ? "if (own.b < .1) look = walkOn(street, vec3(spot.x, own.g - 1., spot.z));" : ""}
      }
      else look = roadOn(street, pixelOn(street.way, dFdx(spot.xz), dFdy(spot.xz)), spot);
    }`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <color_fragment>", "")
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      if (lampDusk > 0.) {
        vec3 pools = texture2D(lampField, (spot.xz - lampOrigin) / ${lampSquare}.).rgb;
        float level = abs(fract(spot.y * .015625 - pools.b) - .5) * 64.;
        float reach = (1. - smoothstep(360., 620., length(spot - cameraPosition))) * (1. - smoothstep(2.3, 5.5, level));
        totalEmissiveRadiance += diffuseColor.rgb * (pools.r * vec3(1.50, .78, .28) + pools.g * vec3(1.26, 1.07, .80)) * reach * lampDusk;
      }
      if (within.x > 0.) {
        // no snow falls in here.
        diffuseColor.rgb = mix(diffuseColor.rgb, look.colour, min(1., 4. * within.x));
        totalEmissiveRadiance += diffuseColor.rgb * lampsOn(within) + (own.r > 1.9 ? lampAt(within) : vec3(0.));
      }`)
    .replace("#include <aomap_fragment>", `#include <aomap_fragment>
      if (within.x > 0.) {
        float day = (1. - within.x) * (1. - within.x);
        reflectedLight.directDiffuse *= day;
        reflectedLight.directSpecular *= day;
        reflectedLight.indirectDiffuse *= day;
        reflectedLight.indirectSpecular *= day;
      }`);
};
// around: nought in the district, one on a mesh around it, two for the asphalt of an airfield, three for its lines.
const numbersOf = (around) => ({
  around: { value: around }, lampDusk: { value: 0 }, lampField: { value: null }, lampOrigin: { value: new T.Vector2() },
});
export const asphalt = road(numbersOf(0));
export const aroundCore = numbersOf(1), regionRoad = road(aroundCore);
// what an airport takes from the street. the card knows this shader from the start.
const tar = road(numbersOf(2)), marking = road(numbersOf(3));
export const airside = { asphalt: tar, white: marking, yellow: marking };
// a road on a mesh that knows its own measures.
export const roadway = (shader, street, px) => groundShader(shader, roadLook(city()), `look = roadOn(${street}, ${px}, spot);`);
// what a mirror on a car shows of the street below it.
export function mirrorStreet(shader) {
  Object.assign(shader.uniforms, street);
  return streetCode + mirrorLook(city());
}
// one mesh holds the pavements and, just under street level, what lies between them. lawn is the picture of the turf and its colour.
export function paving(shader, yards, lawn) {
  yards?.prepare(shader);
  const green = city().footpath && lawn;
  // the yards bring the picture themselves.
  if (green) shader.uniforms.turf = { value: lawn.map };
  const own = yards?.code ?? (green ? `uniform sampler2D turf;\n${variation}` : "");
  groundShader(shader, own + (green ? turfCode : "") + walkLook(city(), green && new T.Color(lawn.color).toArray()), `${yards ? "if (spot.y < 0.) look = yardAt(spot); else" : ""} look = walkAt(spot);`);
}

// the ground pictures for something that stands beside the street.
export const scanned = { streetScans: street.streetScans };

// the lines that do not belong to a road: parking bays, paths, the expressway. those of a bay lie in a wider
// strip that knows how far its middle is, see line in scene/parking.py. so a line that is thinner than a pixel gets
// pale, where it would break into dashes.
export function roadPaint(shader) {
  Object.assign(shader.uniforms, street);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float bayLine;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nbayLine = uv.y;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float bayLine;\n" + scanCode + lineCode)
    .replace("#include <map_fragment>", `
      float share = stripe(bayLine - 8., .11, fwidth(bayLine) + 1e-4);
      if (bayLine > 4. && grain(gl_FragCoord.xy) >= share) discard;
      vec2 ground = ${worldPoint}.xz;
      float stones = scan(WORN, ground / 2.3).b * 2.;
      vec3 wear = scan(WEAR, ground / 9.7);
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
