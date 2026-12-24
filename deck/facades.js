// draw every ordinary building from a table, without a picture of a whole facade.
//
// a corner of a wall carries whole numbers: its building, and the kind of wall. the shader
// looks up the style, the colours and the heights of the floors, and puts a bay in every
// cell of the wall. the bays were built and baked in blender, see scene/modules. behind
// their openings the shader looks into the depth itself: jambs, rooms, curtains, goods.
// what stands out of the wall is a real box near the player, and only its picture beyond.
import { light } from "./air.js";
import { cellDistance } from "./cells.js";
import { partStarts, shopsOf, wallParts } from "./facade-parts.js";
import { mirror } from "./glass.js";
import { cellHere, nowhere } from "./held-cells.js";
import { mobile } from "./mobile.js";
import * as T from "./three.js";

const reach = mobile ? 46 : 92;
const most = mobile ? { parts: 5000, rails: 1200 } : { parts: 18000, rails: 4000 };

function sheet(numbers, wide, format, type, internal) {
  const high = Math.ceil(numbers.length / 4 / wide);
  const data = new numbers.constructor(wide * high * 4);
  data.set(numbers);
  const map = new T.DataTexture(data, wide, high, format, type);
  map.internalFormat = internal;
  map.minFilter = map.magFilter = T.NearestFilter;
  map.needsUpdate = true;
  return map;
}

async function picture(path, signal) {
  const response = await fetch(new URL(path, import.meta.url), { signal });
  if (!response.ok) throw Error(`${path} returned ${response.status}`);
  // the fourth channel is a measurement, not a transparency.
  return createImageBitmap(await response.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

function filtered(map) {
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.anisotropy = mobile ? 4 : 8;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

// a texture whose layers are cut from sheets of square pictures, four in a row. loaded comes
// true when they are in it.
function layers(size, ...sheets) {
  const count = sheets.reduce((sum, [, many]) => sum + many, 0);
  const map = filtered(new T.DataArrayTexture(null, size, size, count));
  // set the memory aside without a copy of it on the page.
  map.source.dataReady = false;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return { map, load: (renderer, signal, send) => fill(renderer, map, sheets, signal, send) };
}
async function fill(renderer, map, sheets, signal, send) {
  const pictures = await Promise.all(sheets.map(([path]) => picture(path, signal)));
  if (signal.aborted) return;
  renderer.initTexture(map);
  const { width: size, depth: count } = map.image;
  // the card takes the pictures in this order, and makes the smaller copies of all with the last.
  const part = new T.Box2(), layer = new T.Vector3(), jobs = [];
  sheets.forEach(([, many], k) => {
    const from = new T.Texture(pictures[k]);
    from.flipY = false;
    for (let i = 0; i < many; i++) jobs.push(send(size * size * 4, () => {
      part.min.set((i % 4) * size, Math.floor(i / 4) * size);
      part.max.copy(part.min).addScalar(size);
      map.generateMipmaps = layer.z === count - 1;
      renderer.copyTextureToTexture(from, map, part, layer);
      layer.z++;
      if (i === many - 1) pictures[k].close();
    }));
  });
  await Promise.all(jobs);
}

const rooms = ["", "home", "office", "shop", "lobby"];

// the styles, the streets, the bays, the boards, the trades and the parts as rows of eight times four numbers.
function book({ styles, streets, modules, boards, trades }) {
  const rows = [];
  const row = (...numbers) => rows.push(...numbers, ...Array(32 - numbers.length).fill(0));
  for (const s of styles) row(...s.front, s.middle, s.side, s.top, s.coat, s.glass, ...s.hang, s.loose, s.edge, s.base, s.cap, s.bay);
  for (const s of streets) row(...s.wide, ...s.narrow, s.door, s.single, ...s.hang, ...s.names);
  for (const m of modules) {
    row(...(m.open ?? [0, 0, 0, 0]), m.depth ?? 0, m.count ?? 0, m.pitch || 1, m.height, m.rise ?? 0, m.point ?? 0,
      rooms.indexOf(m.room), m.lining ?? 0, ...(m.rail ?? [0, 0, 0, 0, 0, 0]), m.width, 0, ...(m.spot ?? [-1, 0, 0, 0]),
      ...(m.board ?? [0, 0]), ...(m.door ?? [0, 0]), ...(m.stair ?? [0, 0, 0, 0]));
  }
  for (let i = 0; i < boards.length; i += 8) {
    row(...boards.slice(i, i + 8).flatMap((code) => [...new T.Color("#" + code).toArray(), 0]));
  }
  for (let i = 0; i < trades.length; i += 32) row(...trades.slice(i, i + 32));
  modules.forEach(({ parts = [] }, i) => parts.forEach((part) => row(...part, i)));
  return new Float32Array(rows);
}

// the list is enough to build the shaders. loaded comes true when the pictures are there too.
export async function loadFacades(renderer, signal, send) {
  const list = await (await fetch(new URL("facades.json", import.meta.url), { signal })).json();
  const { size, modules } = list;
  const face = layers(size, ["facade-face.webp", modules.length]);
  const form = layers(size / 2, ["facade-form.webp", modules.length]);
  // two rooms share a layer. the goods of the shops come after them.
  const inside = layers(512, ["materials/rooms.webp", 8], ["materials/goods.webp", 16]);
  const names = new T.Texture();
  names.format = T.RedFormat;
  names.flipY = false;
  async function write() {
    const image = await picture("facade-names.webp", signal);
    await send(image.width * image.height, () => {
      names.image = image;
      renderer.initTexture(filtered(names));
      image.close();
    });
  }
  return {
    list, face: face.map, form: form.map, inside: inside.map, names,
    book: sheet(book(list), 8, T.RGBAFormat, T.FloatType, "RGBA32F"),
    loaded: Promise.all([write(), ...[face, form, inside].map(({ load }) => load(renderer, signal, send))]),
  };
}

// what a corner reads about its building. scene/architecture.py packs the row.
const reading = `
  uniform highp usampler2D buildings;
  uvec4 buildingRow(uint number) { return texelFetch(buildings, ivec2(number & 255u, number >> 8u & 255u), 0); }
  // the place on the wall or the roof in steps of a 64th, see scene/pack/encode.mjs.
  vec2 placeOf(uint steps) { return vec2(steps & 65535u, steps >> 16u) / 64.; }
  vec3 reflectance(uint code) {
    vec3 c = vec3(uvec3(code >> 11u, code >> 5u, code) & uvec3(31u, 63u, 31u)) / vec3(31., 63., 31.);
    return c * c;
  }
`;

// where the rows of the book begin, and the things that every shader here reads from it.
function reads({ styles, streets, modules, boards, trades, notes }) {
  const bays = styles.length + streets.length, shops = bays + modules.length, names = shops + Math.ceil(boards.length / 8);
  return `
  #define STREETS ${styles.length}
  #define BAYS ${bays}
  #define SHOPS ${shops}
  #define SHOP_COUNT ${boards.length}
  #define NAMES ${names}
  #define NOTES ${notes}
  #define PARTS ${names + Math.ceil(trades.length / 32)}
  #define NAME_ROWS ${Math.ceil(trades.length / 2)}.
  uniform highp sampler2D facadeBook;
  vec4 booked(int row, int part) { return texelFetch(facadeBook, ivec2(part, row), 0); }
  // the front of a shop is painted like its board, or it is made of dark metal.
  vec3 shopFrame(vec3 board, float die) { return fract(die * 5.) < .35 ? vec3(.05) : board * .8; }
  vec3 shopBoard(float die) {
    int i = min(int(die * float(SHOP_COUNT)), SHOP_COUNT - 1);
    return booked(SHOPS + i / 8, i & 7).rgb;
  }
`;
}

// the name over a shop, from the distance to the edge of its letters. at is in metres from
// the middle of the board, and stepX and stepY are the metres in a pixel.
const lettering = `
  uniform sampler2D facadeNames;
  int nameOf(int street, float die) {
    vec2 group = booked(STREETS + street, 3).xy;
    return int(group.x) + int(die * 255. + .5) % int(group.y);
  }
  float letters(vec2 at, vec2 board, int name, vec2 stepX, vec2 stepY) {
    vec2 line = vec2(8., 1.) * min(board.y, board.x / 8.);
    vec2 cell = at / line + .5;
    if (cell != clamp(cell, 0., 1.)) return 0.;
    vec2 many = vec2(2., NAME_ROWS), flip = vec2(1., -1.) / line / many;
    float far = textureGrad(facadeNames, (vec2(name & 1, name >> 1) + vec2(cell.x, 1. - cell.y)) / many, stepX * flip, stepY * flip).r - .5;
    float soft = clamp(sqrt(length(stepX) * length(stepY)) / line.y * 3., .03, .5);
    return smoothstep(-soft, soft, far);
  }
  // white, cream or gold letters on a dark board, dark or red ones on a pale board.
  vec3 inkOn(vec3 board, float die) {
    float turn = fract(die * 7.);
    return dot(board, vec3(.3, .6, .1)) > .22 ? mix(vec3(.02, .02, .03), vec3(.33, .02, .02), step(.6, turn))
      : turn < .5 ? vec3(.72, .70, .64) : turn < .8 ? vec3(.70, .58, .36) : vec3(.62, .42, .12);
  }
`;

const wallPassed = `
  varying vec4 wallSpot, wallTone, wallTrim, wallAccent, wallFloor;
  varying vec3 wallAge;
`;

const wallLook = `
  wallTone = vec4(reflectance(row.x >> 16u), float((row.x >> 7u & 511u) ^ (number >> 6u)));
  wallTrim = vec4(reflectance(row.y & 65535u), float(row.x & 127u));
  wallAccent = vec4(reflectance(row.z & 65535u), float(number & 63u));
  wallFloor = vec4(float(row.z >> 26u) * .2, 2. + .02 * float(row.w >> 20u & 255u), float(row.z >> 16u & 255u), float(row.y >> 16u & 8191u) * .1);
  wallAge = vec3(float(row.y >> 29u) / 7., float(row.w >> 28u & 7u) / 7., float(row.z >> 24u & 1u));
`;
const wallVertex = `
  uvec4 row = buildingRow(house.y);
  uint number = house.y >> 16u;
  wallSpot = vec4(placeOf(house.x), float(number >> 6u & 63u), 1.2 * pow(1.11, float(number >> 12u)));
  ${wallLook}
`;

// a house beyond the survey is a box with a roof: its place and its turn, then its width,
// its depth, the height of its eaves and how far the roof climbs above them. below nought
// the roof has four slopes, else two slopes and two gables. see deck/far-houses.js.
const farVertex = `
  float climb = abs(size.w), hip = step(size.w, -.001);
  bool cover = normal.y > .75 || normal.y > .25 && hip > .5;
  vec3 farPlace = vec3(position.x * size.x, size.z, position.z * size.y);
  if (position.y < .5) farPlace.y = -max(2., .1 * size.x);
  else if (position.y > 1.5) farPlace = vec3(position.x * (size.x - hip * size.y), size.z + climb, 0.);
  else if (cover && climb > 0.) farPlace += vec3(sign(position.x) * .3, -.6 * climb / size.y, sign(position.z) * .3);
  vec3 farNormal = !cover ? vec3(normal.x, 0., normal.z)
    : normalize(normal.y > .75 ? vec3(0., size.y * .5, normal.z * climb) : vec3(normal.x * climb, size.y * .5, 0.));
  // the long sides of a house in a row look at the next one.
  uint number = uint(row.w >> 31u == 1u && abs(normal.z) > .5) | (row.w >> 16u & 15u) << 2u;
  ${wallLook}
  if (cover) {
    wallSpot = vec4(normal.y > .75 ? farPlace.xz : farPlace.zx, climb > 0. ? -2. : -1., 1.);
    wallSpot.y *= length(vec2(size.y * .5, climb)) / (size.y * .5);
    wallTone.rgb = reflectance(row.w & 65535u);
    wallFloor.w = 9999.;
  } else {
    float far = abs(normal.x) > .5 ? size.y : size.x, bays = normal.y > .1 ? 0. : max(1., floor(far / booked(int(row.x & 127u), 3).z + .5));
    float steps = bays > 0. ? bays : far / 3.07;
    wallSpot = vec4((.5 + dot(position.xz, vec2(farNormal.z, -farNormal.x))) * steps, farPlace.y, bays, far / steps);
  }
  float turnCos = cos(spot.w), turnSin = sin(spot.w);
  mat2 turned = mat2(turnCos, turnSin, -turnSin, turnCos);
  farPlace.xz = turned * farPlace.xz;
  // the real house is here. a box without a size covers nothing.
  farPlace = cellHere(spot.xz, 40.) ? vec3(0.) : farPlace + spot.xyz;
  farNormal.xz = turned * farNormal.xz;
`;

// a house with a shape of its own. each face says which part of a bay covers it, and how large
// that part is: pane holds metres from the lower left corner, then the slot and the width, then
// a die and the height. slots: paint, boards, blocks or tiles, a garage, four doors, eight windows.
const cutVertex = `
  ivec2 packed = ivec2(pane.zw);
  int slot = packed.x >> 11;
  vec4 cut = slot == 3 ? vec4(.053, .675, 0., .692) : slot < 8 ? vec4(.75, .922, .262, .76) : vec4(.3333, .6667, .3, .8167);
  bool plain = slot < 3 || slot > 15;
  vec2 whole = plain ? vec2(1.) : vec2(packed & 2047) / 32. / (cut.yw - cut.xz), along = pane.xy / 64.;
  wallSpot = vec4(along, float(slot), whole.x);
  if (!plain) wallSpot.xy = vec2(cut.x + along.x / whole.x, cut.z * whole.y + along.y);
  else if (slot == 2 && normal.y > .3) wallSpot.z = -2.;
  wallTone = vec4(color * .72, float(packed.y >> 11));
  wallTrim = vec4(wallTone.rgb, 0.);
  wallAccent = vec4(slot == 4 ? vec3(.12, .05, .04) : slot == 5 ? vec3(.02, .055, .08) : slot == 6 ? vec3(.055, .12, .075) : vec3(.2, .035, .03), 0.);
  wallFloor = vec4(0., whole.y, 1., 9999.);
  wallAge = vec3(.35, .5, 0.);
`;
const cutChoice = (module) => `
  int slot = int(max(0., wallSpot.z) + .5), which = slot < 3 || slot > 15 ? -1 : slot < 8 ? ${module("entry")} : ${module("single")};
  int bay = slot, storey = 0;
  vec2 at = vec2(wallSpot.x, high / tall), size = vec2(wide, tall);
  vec4 finish = vec4(0., 0., slot == 1 ? 4. : slot == 2 ? 2. : slot == 16 ? 6. : 0., .1), hangs = vec4(-1.), luck = vec4(1.);
  bool shop = false;
`;

// four dice for a bay of a floor. facade-parts.js throws the same ones.
const throwing = `
  vec4 dice(int bay, int storey, int seed) {
    uint h = uint(bay + 64) + (uint(storey + 8) << 8u) + (uint(seed) << 16u);
    h = (h ^ h >> 16u) * 0x7feb352du;
    h = (h ^ h >> 15u) * 0x846ca68bu;
    h ^= h >> 16u;
    return vec4(h & 255u, h >> 8u & 255u, h >> 16u & 255u, h >> 24u) / 255.;
  }
`;

// what covers a roof, in metres along it. the kinds are those of scene/architecture.py.
const covering = `
  uniform sampler2D coatPlain;
  vec3 roofing(int kind, vec2 at, vec3 tone, int seed, float pixel) {
    vec3 paint = tone * mix(1., texture2D(coatPlain, at * .037 + float(seed) * .37).g / .171, .8)
      * mix(1., texture2D(coatPlain, at * .23).g / .171, .8);
    if (kind == 0) {
      // from the air a flat roof is never empty: hatches, coolers and skylights, each with its shade.
      vec2 place = at / 5.5, mine = floor(place);
      vec4 die = dice(int(mine.x) & 63, int(mine.y) & 63, seed);
      vec2 away = abs((fract(place) - .5) * 5.5 + (die.zw - .5) * 1.8) - vec2(.45 + 1.2 * die.x, .4 + .8 * die.y);
      float crowd = dice(int(mine.x) >> 2 & 63, int(mine.y) >> 2 & 63, seed + 7).x;
      float edge = max(away.x, away.y), here = step(fract(die.z * 9.), crowd * crowd * .7) * (1. - smoothstep(.8, 2.6, pixel));
      paint *= 1. - here * .5 * (1. - smoothstep(0., .9, edge));
      paint = mix(paint, vec3(.36, .36, .35) * (fract(die.w * 5.) < .3 ? .2 : .6 + .6 * die.w), here * clamp(-edge / pixel + .5, 0., 1.));
    } else if (kind == 1 || kind == 7) {
      // rows of clay tiles, each one a little darker or lighter.
      vec2 tile = at / vec2(.24, .36), in_ = fract(tile);
      vec3 v = fract(floor(tile).xyx * vec3(.1031, .1030, .0973));
      v += dot(v, v.yzx + 33.33);
      paint *= mix((.74 + .5 * fract((v.x + v.y) * v.z)) * smoothstep(0., .22, in_.y) * (.66 + .34 * sin(in_.x * 3.14159)), .82, smoothstep(.08, .2, pixel));
    } else if (kind == 2) {
      paint *= mix(smoothstep(0., .5, fract(at.y / .16)) * 1.1 + .25, .95, smoothstep(.05, .14, pixel));
    } else if (kind == 4) {
      // staves, and the iron hoops around them.
      float stave = smoothstep(0., .2, .5 - abs(fract(at.x / .15) - .5)) * .5 + .62;
      float hoop = step(.05, abs(fract(at.y / .55) - .5) * .55);
      paint *= mix(stave * mix(.35, 1., hoop), .95, smoothstep(.05, .14, pixel));
    }
    return paint;
  }
`;

const wallShared = `
  precision highp sampler2DArray;
  uniform sampler2DArray facadeFace, facadeForm, facadeInside;
  uniform sampler2D coatPlainNormal, coatBrick, coatBrickNormal;
  uniform float partReach;
  ${throwing}${covering}
  // the coat of a wall around one: paint on render or concrete, or bricks and their joints.
  // the photograph shows red bricks. pale and painted ones keep its light and dark only.
  // paint covers the joints that cast concrete keeps from its forms.
  vec3 coatGrain(vec2 metres, vec2 gradX, vec2 gradY, bool bricks, bool painted, vec3 tone) {
    if (bricks) {
      vec3 c = textureGrad(coatBrick, metres / 1.25, gradX / 1.25, gradY / 1.25).rgb / vec3(.155, .0997, .0832);
      return mix(vec3(mix(1., c.g, .6)), c, smoothstep(.35, .7, (tone.r - tone.b) / tone.r));
    }
    if (painted) return vec3(textureLod(coatPlain, metres / 3.4, log2(max(23., length(gradX) * 300.))).g / .171);
    return vec3(textureGrad(coatPlain, metres / 3.4, gradX / 3.4, gradY / 3.4).g / .171);
  }
  // cut stones: each one a little paler or darker, with a fine joint around it.
  float ashlar(vec2 metres, float pixel) {
    vec2 size = vec2(1.12, .56), at = metres / size;
    at.x += .5 * mod(floor(at.y), 2.);
    vec2 edge = (.5 - abs(fract(at) - .5)) * size, wide = max(vec2(.007), vec2(pixel));
    vec2 joint = (1. - smoothstep(wide * .5, wide, edge)) * .007 / wide;
    float stone = fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453);
    return (1. + (stone - .5) * .16 * (1. - smoothstep(.15, .5, pixel))) * (1. - .55 * max(joint.x, joint.y));
  }
  // boards that lap over each other. each one throws a thin shade on the next.
  float siding(float up, float pixel) {
    float lap = fract(up / .16);
    return mix(mix(.45, 1.04, smoothstep(0., .13, lap)) * (1.03 - .1 * lap), .93, smoothstep(.05, .13, pixel));
  }
  // shingles with a round edge, row over row, as in the gable of a wooden house.
  float scales(vec2 metres, float pixel) {
    vec2 at = metres / vec2(.15, .13);
    at.x += .5 * mod(floor(at.y), 2.);
    vec2 spot = fract(at) - .5;
    float edge = length(vec2(spot.x, min(0., spot.y)));
    return mix(mix(.42, 1.04 - .16 * (spot.y + .5), smoothstep(.52, .4, edge)), .86, smoothstep(.04, .11, pixel));
  }
  float stains(vec2 at) { return texture2D(coatPlain, at).g / .0171 - 10.; }

  // the sun, the way up and the way out of the wall, seen from the side: as a share of a right angle.
  float sunRise(vec3 way) { return atan(max(0., way.y), max(.001, way.z)) * .63661977; }

  // a room behind the glass is the photograph of a real one, laid out as the inside of a
  // box: the wall opposite in the middle, the sides around it. spot and way are metres
  // along the wall, up from the floor, and into the house. see scene/modules/rooms.py.
  vec3 roomBehind(vec3 spot, vec3 way, vec3 box, int room, float pixel) {
    vec3 far = (step(0., way) * box - spot) / (way + mix(vec3(-1e-4), vec3(1e-4), step(0., way)));
    vec3 end = (spot + way * min(far.x, min(far.y, far.z))) / box;
    vec2 at = (end.xy * 2. - 1.) / (1. + .6 * end.z) * vec2(.496, -.492) + .5;
    vec3 c = textureLod(facadeInside, vec3(at.x, (at.y + float(room >> 2 & 1)) * .5, room / 8 * 4 + (room & 3)), log2(max(1., pixel * 512. / box.x))).rgb;
    return c * c;
  }
  // the goods stand close behind the glass, one window beside the other, and none behind the
  // door. see scene/modules/goods.py.
  vec4 goodsBehind(vec3 spot, vec3 way, vec2 size, vec2 door, int what, float pixel) {
    vec2 at = spot.xy + way.xy * .5 / max(.04, way.z);
    if (at.x < 0. || at.x > size.x || at.y < 0. || at.y > 2.97 || at.x > door.x - .06 && at.x < door.y + .06) return vec4(0.);
    vec4 c = textureLod(facadeInside, vec3(at.x / size.x * max(1., floor(size.x / 2.9)), at.y / 3., 8 + what), log2(max(1., pixel * 160.)));
    return vec4(c.rgb * c.rgb, c.a);
  }
`;

const wallFrame = `
  #include <map_fragment>
  // where the pixel lies, in metres along the wall, up and out of it.
  vec3 wallOut = (gl_FrontFacing ? 1. : -1.) * normalize(vNormal) * mat3(viewMatrix);
  vec3 wallPoint = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 wallAlong = vec3(wallOut.z, 0., -wallOut.x);
  vec3 wallRay = normalize(wallPoint - cameraPosition);
  vec3 sunWay = vec3(dot(sun, wallAlong), sun.y, dot(sun, wallOut));
  vec3 rayWay = vec3(dot(wallRay, wallAlong), wallRay.y, -dot(wallRay, wallOut));
  float wide = wallSpot.w, high = wallSpot.y;
  float foot = wallFloor.x, tall = wallFloor.y, top = wallFloor.w, head = foot + tall * floor(wallFloor.z + .5);
  int seed = int(wallTone.w + .5), mixed = int(wallAccent.w + .5);
  vec2 stepX = vec2(dFdx(wallSpot.x) * wide, dFdx(high)), stepY = vec2(dFdy(wallSpot.x) * wide, dFdy(high));
  // metres of wall in a pixel. depth and rooms fade before a bay gets too small for them.
  float pixel = max(length(stepX), length(stepY));
  float close = 1. - smoothstep(.05, .14, pixel), clear = 1. - smoothstep(.12, .32, pixel);
  float parts = 1. - smoothstep(partReach * .8, partReach, distance(cameraPosition, wallPoint));
`;

// which bay stands here. at counts from its lower left corner, size is in metres.
const wallChoice = `
  // the inner side of a parapet is plain.
  int bays = gl_FrontFacing ? int(wallSpot.z + .5) : 0, sort = mixed & 3;
  int style = int(wallTrim.w + .5), which = -1;
  vec4 front = booked(style, 0), finish = booked(style, 1), hangs = booked(style, 2), ends = booked(style, 3);
  if (wallAge.z > .5) finish.y = hangs.w;
  int bay = int(floor(wallSpot.x)), storey = int(floor((high - foot) / tall)), crown = int(finish.y);
  vec2 at = vec2(wallSpot.x, (high - foot) / tall), size = vec2(wide, tall);
  float crownHigh = booked(BAYS + crown, 1).w;
  bool shop = false;
  vec4 luck = dice(bay, storey, seed);
  if (gl_FrontFacing && top - high < crownHigh && high > head - .05 && high < top + .06) {
    which = crown;
    at.y = 1. - (top - high) / crownHigh;
    size.y = crownHigh;
    hangs.x = -1.;
  } else if (bays > 0 && high > 0. && high < head) {
    // the bays above each other are the same in most houses.
    float die = hangs.z > .5 ? luck.x : dice(bay, 0, seed).x;
    which = sort == 1 || storey < 0 ? int(finish.x) : die < front.z ? int(front.y) : int(front.x);
    if (storey < 0) {
      storey = -1;
      at.y = high / foot;
      size.y = foot;
    }
    // the first floor over the street and the last one below the crown may have bays of their own.
    if (storey >= 0 && sort != 1) which = ends.y >= 0. && storey == int(wallFloor.z + .5) - 1 ? int(ends.y) : ends.x >= 0. && storey == 0 ? int(ends.x) : which;
    if (sort == 0) {
      // the way in stands in the middle when the bays are odd.
      int door = (bays & 1) == 1 ? bays / 2 : bays;
      if (storey >= 0) {
        if (front.w >= 0. && bay == door && !(ends.x >= 0. && storey == 0)) which = int(front.w);
      } else {
        int street = STREETS + (mixed >> 2), from = bay > door ? door + 1 : 0, many = (bay > door ? bays : door) - from;
        vec4 rule = booked(street, 2);
        hangs = rule.zwzw;
        if (bay == door && bays > 1) {
          which = int(rule.x);
          hangs.x = -1.;
          luck = dice(bay, -1, seed);
        } else {
          // shops take two bays on both sides of it, and a small one the bay that is left.
          int unit = (bay - from) / 2;
          bool pair = rule.y < .5 && unit * 2 + 1 < many;
          if (pair) {
            bay = from + unit * 2;
            at.x = (wallSpot.x - float(from)) * .5;
            size.x *= 2.;
          }
          luck = dice(bay, -1, seed);
          which = int(booked(street, pair ? 0 : 1)[int(luck.x * 3.99)]);
        }
      }
    }
  }

`;

const wallLooks = `
  // the shares of trim, accent, glass and metal. then the turn of the surface, and its shade.
  vec4 mask = vec4(0.), shape = vec4(.5, .5, 1., 1.);
  vec3 wallTurn = vec3(0., 0., 1.), paneSpot = vec3(0.);
  float wallSun = 1., wallSky = 1., paneRoom = 0.;
  // the name over a shop, what it sells and the room behind the glass.
  int name = 0, trade = 0;
  if (which >= 0) {
    vec2 look = at, cell = fract(at), spot = cell * size, gradX = stepX / size, gradY = stepY / size;
    vec4 hole = booked(BAYS + which, 0), deep = booked(BAYS + which, 1), arch = booked(BAYS + which, 2);
    vec4 rail = booked(BAYS + which, 3), place = booked(BAYS + which, 5);
    paneRoom = arch.z;
    shop = paneRoom == 3.;
    if (shop) {
      name = nameOf(mixed >> 2, luck.y);
      trade = int(booked(NAMES + name / 32, name / 4 & 7)[name & 3]);
    }
    float sunk = 0., lining = 0.;
    if (hangs.x >= 0. && place.x >= 0. && luck.w < hangs.y) {
      // something hangs here: a cooler with its own size, or an awning as wide as the shop.
      vec4 own = booked(BAYS + int(hangs.x), 4), tight = booked(BAYS + int(hangs.x), 1);
      vec2 big = place.z > 0. ? place.zw * size : vec2(own.z, tight.w);
      vec2 on = (spot - place.xy * size) / big;
      if (on.x > 0. && on.x < 1. && on.y > 0. && on.y < 1.) {
        which = int(hangs.x);
        look = on;
        gradX = stepX / big;
        gradY = stepY / big;
        deep.x = rail.w = 0.;
      }
    }
    if (close > 0. && deep.x > 0.) {
      // the nearest opening of the row, in metres.
      float turn = clamp(floor((cell.x - hole.x) / deep.z), 0., deep.y - 1.) * deep.z;
      vec4 gap = (hole + vec4(turn, turn, 0., 0.)) * size.xxyy;
      if (arch.x > 0.) {
        float side = clamp((spot.x - gap.x) / (gap.y - gap.x) * 2. - 1., -1., 1.), curve = sqrt(max(0., 1. - side * side));
        gap.w += arch.x * size.y * (curve + arch.y * (1. - abs(side) - curve) - 1.);
      }
      if (spot.x > gap.x && spot.x < gap.y && spot.y > gap.z && spot.y < gap.w) {
        float depth = deep.x * close;
        vec2 slip = rayWay.xy / max(.04, rayWay.z);
        // how deep the ray gets before it meets a jamb, the sill or the head.
        vec2 room = mix(spot - gap.xz, gap.yw - spot, step(0., slip)) / max(abs(slip), vec2(1e-4));
        sunk = min(depth, min(room.x, room.y));
        spot += slip * sunk;
        if (sunk < depth - 1e-4) {
          lining = 1.;
          wallTurn = room.x < room.y ? vec3(-sign(slip.x), 0., 0.) : vec3(0., -sign(slip.y), 0.);
          // a ceiling is painted white.
          wallSky = mix(.9, .35, sunk / depth);
          mask = vec4(max(arch.w, .7 * step(wallTurn.y, -.5)), 0., 0., 0.);
        }
        // the sun comes in through the same opening.
        vec2 leave = spot + sunWay.xy / max(.02, sunWay.z) * sunk;
        vec2 lit = smoothstep(vec2(-.02), vec2(.02) + sunk * .012, min(leave - gap.xz, gap.yw - leave));
        wallSun = lit.x * lit.y * step(0., sunWay.z);
        look = floor(at) + spot / size;
      }
    }
    if (lining < .5) {
      vec3 texel = vec3(look, which);
      mask = textureGrad(facadeFace, texel, gradX, gradY);
      shape = textureGrad(facadeForm, texel, gradX, gradY);
      // a mask stays sharp when one texel covers many pixels.
      float zoom = clamp(.0045 / max(length(gradX), length(gradY)), 1., 3.);
      mask = clamp((mask - .5) * zoom + .5, 0., 1.);
      wallTurn.xy = shape.xy * 2. - 1.;
      wallTurn.xy *= step(.02, abs(wallTurn.xy));
      wallTurn.z = sqrt(max(.04, 1. - dot(wallTurn.xy, wallTurn.xy)));
      wallSky = shape.w;
      // what stands out above throws its shade down, further when the sun is high.
      if (sunk <= 0.) wallSun = smoothstep(-.02, .02, shape.z - sunRise(sunWay));
    }
    if (rail.w > 0. && parts < 1. && cell.x > rail.x && cell.x < rail.y && cell.y < rail.w) {
      // past the real railings, their share of the picture.
      mask = mix(mask, vec4(0., 0., 0., 1.), (1. - parts) * .24);
    }
    vec4 stair = booked(BAYS + which, 7);
    if (stair.y > 0. && parts < 1. && storey < int(wallFloor.z + .5) - 1) {
      float climb = (cell.x - stair.x) / (stair.y - stair.x);
      if (climb == clamp(climb, 0., 1.) && abs(cell.y - .12 - ((storey & 1) == 1 ? 1. - climb : climb)) < .13)
        mask = mix(mask, vec4(0., 0., 0., 1.), (1. - parts) * .5);
    }
    paneSpot = vec3(spot, sunk);
  } else if (mixed == 63) {
    // boards along both slopes of a gable, with their shade, and a round vent between them.
    float edge = wide * (.5 - abs(wallSpot.x - .5)) - (high - top) * .59, vent = length(vec2((wallSpot.x - .5) * wide, high - top - .72)) - .24;
    if ((seed & 3) == 0) vent = 9.;
    mask.r = clamp((max(.24 - edge, .07 - abs(vent)) / pixel) + .5, 0., 1.);
    mask.a = clamp(-vent / pixel + .5, 0., 1.) * (1. - mask.r);
    wallSky = mix(.5, 1., smoothstep(.24, .5, edge + .24 * step(edge, .24)));
  }

  // paint, and what the years did to it. rain leaves dark tongues below every edge.
  bool bricks = finish.z == 3., painted = finish.z == 0. || finish.z == 4. || finish.z == 6.;
  vec2 plane = vec2(dot(wallPoint, wallAlong), wallPoint.y);
  vec3 grain = mix(coatGrain(plane, stepX, stepY, bricks, painted, wallTone.rgb), vec3(1.), smoothstep(.2, .6, pixel));
  if (finish.z == 2.) grain *= ashlar(plane, pixel);
  else if (finish.z == 4.) grain *= siding(plane.y, pixel);
  else if (finish.z == 6.) grain *= scales(plane, pixel);
  float runs = smoothstep(.1, 1.7, stains(vec2(plane.x * .31, plane.y * .021 + float(seed))));
  float patches = smoothstep(.2, 1.6, stains(plane * .043 + float(seed)));
  float grime = wallAge.x * (runs * .5 + patches * .3 + .35 * smoothstep(1.2, 0., high) + .25 * (1. - wallSky));
  vec3 accent = shop ? shopBoard(luck.y) : wallAccent.rgb, trim = shop ? shopFrame(accent, luck.y) : wallTrim.rgb;
  float bare = max(0., 1. - dot(mask, vec4(1.)));
  // the board of a shop as shares of its height, and its door in metres. a pale front has a dark
  // door and a dark front a bright one, so the way in shows from across the street.
  vec2 board = vec2(0.), door = vec2(0.);
  vec3 steel = vec3(.055, .052, .05);
  if (shop && which >= 0) {
    vec4 front = booked(BAYS + which, 6);
    board = front.xy;
    door = front.zw * size.x;
    if (paneSpot.x > door.x && paneSpot.x < door.y && paneSpot.y < 2.31) steel = trim = dot(trim, vec3(.3, .6, .1)) > .12 ? luck.z < .5 ? vec3(.085, .034, .016) : vec3(.022, .026, .03)
      : luck.z < .4 ? vec3(.44, .44, .43) : luck.z < .7 ? vec3(.34, .155, .06) : vec3(.46, .42, .33);
  }
  vec3 paint = wallTone.rgb * grain * bare + trim * mix(1., grain.g, bricks ? 0. : .4) * mask.r + accent * mask.g + steel * mask.a;
  paint *= 1. - min(grime, .75) * vec3(.55, .61, .68);
  if (wallSpot.z < -.5) paint = roofing(int(-wallSpot.z) - 1, wallSpot.xy + 99., wallTone.rgb, seed, pixel);
  vec3 behind = vec3(0.);
  if (shop && mask.g > .5 && which >= 0) {
    vec2 on = (fract(at) - vec2(.5, (board.x + board.y) * .5)) * size;
    float ink = letters(on, vec2(size.x - .5, (board.y - board.x) * size.y * 1.14), name, stepX, stepY);
    vec3 colour = inkOn(accent, luck.y);
    paint = mix(paint, colour, ink);
    // some names are tubes and boxes of light, the others stand in the light of a lamp.
    behind = mix(accent * .3, colour * mix(.5, 2.2, step(.4, luck.y)), ink) * lamplight;
  }

  // the glass, and what stands behind it.
  float pane = mask.b, written = 0.;
  vec3 writing = vec3(.7);
  if (door.y > 0. && pixel < .03) {
    // near the door: the pull, a plate against kicks, the number over it, the hours, and a sign beside it.
    vec2 on = vec2(paneSpot.x - (door.x + door.y) * .5, paneSpot.y);
    float leaf = (door.y - door.x) * .5;
    bool twin = leaf > .62;
    // the pull is a tube on two arms. it stands five centimetres before the glass, one on each leaf.
    vec2 grip = on - rayWay.xy / max(.15, rayWay.z) * .05;
    float side = twin ? abs(grip.x) - .16 : grip.x + leaf - .2, rest = twin ? abs(on.x) - .16 : on.x + leaf - .2;
    float tube = min(.02 - abs(side), .42 - abs(grip.y - 1.16)), arm = .026 - length(vec2(rest, abs(on.y - 1.16) - .33));
    vec2 plate = vec2(leaf - .13, .13) - abs(on - vec2(0., .27));
    float handle = clamp(max(tube, arm) / pixel + .5, 0., 1.), kick = clamp(min(plate.x, plate.y) / pixel + .5, 0., 1.);
    paint = mix(paint, vec3(.24), kick);
    paint = mix(paint, vec3(.2 + .62 * smoothstep(1.1, .1, abs(side / .02 + .3))), handle);
    pane *= 1. - max(kick, handle);
    float line = floor((1.76 - on.y) / .056);
    if (line >= 0. && line < 4.) written = letters(vec2(on.x - (twin ? leaf * .5 : 0.), on.y - 1.76 + (line + .5) * .056), vec2(.42, .052), NOTES + 8 + int(line), stepX, stepY);
    written = max(written, letters(on - vec2(0., 2.58), vec2(1.44, .18), NOTES + 4 + (name & 3), stepX, stepY));
    vec2 sign = vec2(paneSpot.x - (door.x > size.x - door.y ? door.x - .6 : door.y + .6), on.y - 1.7), rim = vec2(.56, .13) - abs(sign);
    float card = clamp(min(rim.x, rim.y) / pixel + .5, 0., 1.) * step(.25, luck.x), ink = letters(sign, vec2(1.3, .155), NOTES + (name + bay & 3), stepX, stepY);
    if (card > written) {
      written = card;
      writing = mix(luck.x < .6 ? vec3(.02) : vec3(.34, .02, .02), vec3(.75, .72, .66), ink);
    }
  }
  if (pane > .01) {
    bool open = paneRoom > 2.5, office = paneRoom == 2.;
    // three bays of an office look into the same hall.
    int unit = office ? bay / 3 : bay;
    vec4 home = dice(unit + 31, storey, seed);
    float on = mix(step(open ? .12 : .82 - .5 * wallAge.y, home.w), open ? .88 : .3, smoothstep(.5, 1.6, pixel));
    // the means of the photographs of the rooms and the goods, and of all curtains.
    vec3 inside = vec3(.36, .30, .24);
    vec4 goods = shop ? vec4(.11, .09, .07, .4) : vec4(0.);
    vec2 drawn = open ? vec2(0.) : vec2(mix(home.y > .6 ? .62 : .08, .28, smoothstep(.6, 1.6, pixel)), .9);
    if (clear > 0.) {
      vec3 spot = vec3(paneSpot.xy, .02), box = vec3(size, office ? 9. : open ? 6.6 : 4.6);
      if (office) {
        spot.x += float(bay - unit * 3) * size.x;
        box.x *= 3.;
      }
      // the rooms of the sheet: six homes, two offices, six shops, two halls.
      int room = open ? shop ? 8 + (trade >> 4) : 14 + int(home.x * 1.99) : office ? 6 + int(home.x * 1.99) : int(home.x * 5.99);
      if (home.y > .5) {
        spot.x = box.x - spot.x;
        inside = roomBehind(spot, rayWay * vec3(-1., 1., 1.), box, room, pixel);
      } else inside = roomBehind(spot, rayWay, box, room, pixel);
      inside = mix(vec3(.36, .30, .24), inside, clear);
      if (shop) goods = mix(goods, goodsBehind(vec3(paneSpot.xy, .0), rayWay, size, door, trade & 15, pixel), clear);
      // curtains and blinds. a shop has none.
      if (!open) {
        vec2 share = paneSpot.xy / size;
        float side = home.z > .3 ? home.x * .34 : 0., blind = home.y > .6 ? .82 - home.x * .5 : 2.;
        vec2 hangs = share.y > blind ? vec2(1., .82 + .18 * step(.3, fract(paneSpot.y * 17.)))
          : vec2(step(min(share.x, 1. - share.x), side), .84 + .16 * sin(paneSpot.x * 43. + home.x * 50.));
        hangs.x *= step(.12, home.y);
        drawn = mix(drawn, hangs, clear);
      }
    }
    paint = mix(paint, vec3(0.), pane) + pane * (drawn.x * drawn.y * vec3(.34, .32, .28) + goods.rgb * .5);
    // homes are lit warm, most offices white. by day the lamps of a shop are weak against the street.
    vec3 bulb = mix(vec3(1., .66, .36), vec3(1., .90, .76), step(open ? .3 : office ? .15 : .7, home.z)) * (.5 + .6 * home.y);
    float lamps = on * (open ? max(lamplight * 2.6, .2) : lamplight * 1.7);
    paint = mix(paint, writing, written * pane);
    behind += pane * (1. - written) * mix((1. - drawn.x) * inside * (skyAbove * .22 + bulb * lamps) + drawn.x * drawn.y * bulb * lamps * .09, goods.rgb * bulb * lamps * .8, goods.a);
  }
  diffuseColor.rgb = paint;
`;

const wallNormal = `
  {
    vec2 relief = vec2(0.);
    // the frames of windows and shops are smooth, whatever the wall is made of.
    float bumps = painted ? 0. : (1. - smoothstep(.012, .04, pixel)) * bare;
    if (bumps > 0.) relief = bumps * (bricks ? .8 * (textureGrad(coatBrickNormal, plane / 1.25, stepX / 1.25, stepY / 1.25).xy * 2. - 1.)
      : .45 * (textureGrad(coatPlainNormal, plane / 3.4, stepX / 3.4, stepY / 3.4).xy * 2. - 1.));
    vec3 turned = wallAlong * (wallTurn.x + relief.x) + vec3(0., wallTurn.y + relief.y, 0.) + wallOut * wallTurn.z;
    normal = normalize((viewMatrix * vec4(turned, 0.)).xyz);
  }
`;

const wallPane = `
  reflectedLight.directDiffuse *= wallSun;
  reflectedLight.directSpecular *= wallSun;
  // pale walls throw the light on to each other, so a deep room stays brighter and warmer.
  reflectedLight.indirectDiffuse *= wallSky / (1. - diffuseColor.rgb * .9 * (1. - wallSky));
  reflectedLight.indirectSpecular *= wallSky;
  if (pane > .002) {
    vec4 hang = dice(bay * 3 + int(paneSpot.x * .9), storey * 2 + int(paneSpot.y * .7), seed);
    vec3 ray = reflect(wallRay, normalize(wallOut + (hang.xyz - .5) * .022 * close));
    vec3 image = cityMirror(wallPoint, ray, hang.x - .5, close);
    float graze = pow(1. - clamp(rayWay.z, 0., 1.), 5.);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, image * mix(shop ? max(finish.w, .08) : finish.w, 1., graze) * mix(.35, 1., wallSky), pane);
  }
  #include <aomap_fragment>
`;

const uniformsOf = (maps, buildings) => ({
  ...light, ...(maps.held ?? nowhere),
  buildings: { value: buildings },
  facadeFace: { value: maps.facades.face },
  facadeForm: { value: maps.facades.form },
  facadeBook: { value: maps.facades.book },
  facadeInside: { value: maps.facades.inside },
  facadeNames: { value: maps.facades.names },
  coatPlain: { value: maps.concrete },
  coatPlainNormal: { value: maps.concreteNormal },
  coatBrick: { value: maps.brick },
  coatBrickNormal: { value: maps.brickNormal },
  partReach: { value: reach },
});

// the same wall on three kinds of houses.
const kinds = {
  // a corner of the survey names its house in the table of buildings.
  survey: { attributes: "attribute uvec2 house;", place: wallVertex, choice: () => wallChoice },
  // an instance is a whole house beyond the survey, see deck/far-houses.js.
  far: {
    attributes: "attribute vec4 spot, size;\nattribute uvec4 row;" + cellHere, place: farVertex, choice: () => wallChoice,
    normal: "farNormal", position: "farPlace",
  },
  // a house with a shape of its own, see scene/sf/deck/houses.js.
  shaped: { attributes: "attribute vec4 pane;\nattribute vec3 color;", place: cutVertex, choice: cutChoice },
};

export function wallMaterial(maps, kind, buildings) {
  const { list } = maps.facades, known = reads(list), uniforms = uniformsOf(maps, buildings);
  // only the streets of the survey have real parts before their walls.
  if (kind !== "survey") uniforms.partReach = { value: 0.001 };
  const { attributes, place, choice, normal, position } = kinds[kind];
  const chosen = choice((name) => list.modules.findIndex((module) => module.name === name));
  return {
    customProgramCacheKey: () => "wall-" + kind,
    onBeforeCompile(shader) {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\n${attributes}\n${reading}${known}${wallPassed}`)
        .replace("#include <uv_vertex>", `#include <uv_vertex>\n${place}`);
      if (position) shader.vertexShader = shader.vertexShader
        .replace("#include <beginnormal_vertex>", `vec3 objectNormal = ${normal};`)
        .replace("#include <begin_vertex>", `vec3 transformed = ${position};`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n#include <light>\n${mirror}${known}${lettering}${wallPassed}${wallShared}`)
        .replace("#include <map_fragment>", wallFrame + chosen + wallLooks)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(.93, .5, mask.a), .08, pane);")
        .replace("#include <normal_fragment_maps>", wallNormal)
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += behind;")
        .replace("#include <aomap_fragment>", wallPane);
    },
  };
}

const roofMain = `
  #include <map_fragment>
  diffuseColor.rgb = roofing(int(roofSpot.z + .5), roofSpot.xy, roofTone, int(roofSpot.w + .5), max(length(dFdx(roofSpot.xy)), length(dFdy(roofSpot.xy))));
`;

export function roofMaterial(maps, buildings) {
  const passed = "varying vec4 roofSpot;\nvarying vec3 roofTone;";
  return {
    roughness: 0.94,
    onBeforeCompile(shader) {
      Object.assign(shader.uniforms, { buildings: { value: buildings }, coatPlain: { value: maps.concrete } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\nattribute uvec2 house;\n${reading}${passed}`)
        .replace("#include <uv_vertex>", `#include <uv_vertex>
          uvec4 row = buildingRow(house.y);
          uint number = house.y >> 16u;
          roofSpot = vec4(placeOf(house.x), float(number), float(row.x >> 7u & 511u));
          // louvres, iron, the wood of a water tank, pale and dark plastic look the same on
          // every house.
          roofTone = number < 2u ? reflectance(row.w & 65535u) : number == 2u ? vec3(.30, .31, .31)
            : number == 3u ? vec3(.12, .11, .10) : number == 4u ? vec3(.15, .10, .07)
            : number == 5u ? vec3(.58, .59, .58) : vec3(.035, .045, .06);`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${passed}${throwing}${covering}`)
        .replace("#include <map_fragment>", roofMain);
    },
  };
}

// the parts near the player. every one is the same box, stretched into its place in a bay.
// its front keeps the picture of the bay, so nothing changes where the boxes begin.
const partVertex = `
  attribute vec3 spot;
  attribute vec2 way;
  attribute uvec2 code;
  uniform float partReach;
  varying vec4 partWall, partTrim, partAccent, partAt, partSign;
  varying float partCoat;
`;
const partPlace = `
  int piece = PARTS + int(code.y & 1023u);
  float cellHigh = float(code.y >> 18u) * .01, wide = length(way);
  vec4 edge = booked(piece, 0), more = booked(piece, 1);
  vec3 along = vec3(way.x, 0., way.y) / wide, out_ = vec3(-along.z, 0., along.x);
  // the box sinks into the wall before it goes.
  float fold = 1. - smoothstep(partReach * .8, partReach * .97, distance(cameraPosition, spot));
  vec2 on = mix(edge.xz, edge.yw, position.xy);
  vec3 transformed = spot + along * on.x * wide + out_ * mix(more.x, more.y, position.z) * fold;
  transformed.y += (on.y - (more.w < 0. ? more.w * position.x : more.w * position.z)) * cellHigh;
`;
const partColours = `
  uvec4 row = buildingRow(code.x);
  float finish = more.z, die = float(code.y >> 10u & 255u) / 255.;
  bool shop = booked(BAYS + int(booked(piece, 2).x), 2).z == 3. || more.w > 0.;
  partWall = vec4(reflectance(row.x >> 16u), booked(piece, 2).x);
  partAccent = vec4(shop ? shopBoard(die) : reflectance(row.z & 65535u), normal.z);
  partTrim = vec4(shop ? shopFrame(partAccent.rgb, die) : reflectance(row.y & 65535u), finish);
  partAt = vec4(on, position.xy * vec2(edge.y - edge.x, edge.w - edge.z) * vec2(wide, cellHigh));
  // below nought for bricks, and twice as much for a fire escape.
  partCoat = (booked(int(row.x & 127u), 1).z == 3. ? -1. : 1.) * (booked(BAYS + int(partWall.w), 7).y > 0. ? 2. : 1.);
  // the board over a shop: its size, its name, and the die for the colour of the letters.
  partSign = vec4(0.);
  if (finish == 2. && more.w == 0. && booked(BAYS + int(partWall.w), 6).y > 0.)
    partSign = vec4(vec2(edge.y - edge.x, edge.w - edge.z) * vec2(wide, cellHigh), die, float(code.x >> 18u & 15u));
`;
const partMain = `
  #include <map_fragment>
  vec3 partOut = normalize(vNormal) * mat3(viewMatrix);
  float layer = floor(partWall.w + .5), finish = floor(partTrim.w + .5), isFront = step(.5, partAccent.w);
  vec4 mask = texture(facadeFace, vec3(partAt.xy, layer)), shape = texture(facadeForm, vec3(partAt.xy, layer));
  float partSun = mix(1., smoothstep(-.02, .02, shape.z - atan(max(0., sun.y), max(.001, dot(sun, partOut))) * .63661977), isFront);
  float partSky = mix(partOut.y < -.5 ? .3 : partOut.y > .5 ? .9 : .7, shape.w, isFront);
  mask = mix(vec4(finish == 1., finish == 2., 0., finish == 3.), mask, isFront);
  float bare = max(0., 1. - dot(mask, vec4(1.)));
  float grime = 1. - .18 * smoothstep(0., 1.6, texture2D(coatPlain, partAt.zw * .31 + partWall.r * 9.).g / .0171 - 10.);
  // the wall behind goes on over a pier or a parapet, with the same bricks.
  vec3 partPoint = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec2 plane = abs(partOut.y) > .5 ? partPoint.xz : vec2(dot(partPoint, vec3(partOut.z, 0., -partOut.x)), partPoint.y);
  vec3 brick = texture2D(coatBrick, plane / 1.25).rgb / vec3(.155, .0997, .0832);
  vec3 grain = partCoat < 0. ? mix(brick.ggg, brick, smoothstep(.35, .7, (partWall.r - partWall.b) / partWall.r)) : vec3(texture2D(coatPlain, plane / 3.4).g / .171);
  diffuseColor.rgb = (partWall.rgb * mix(grain, vec3(1.), smoothstep(.2, .6, fwidth(plane.y))) * bare + partTrim.rgb * mask.r + partAccent.rgb * mask.g + vec3(.055, .052, .05) * (mask.a + mask.b)) * grime;
  // the floor of a fire escape is a grating. the sky comes through it.
  vec3 partGlow = abs(partCoat) > 1.5 && finish == 3. && partOut.y < -.5 ? mix(vec3(skyAbove.g), skyAbove, .5) * .13 : vec3(0.);
  if (partSign.x > 0. && isFront > .5) {
    vec2 stepX = dFdx(partAt.zw), stepY = dFdy(partAt.zw);
    float die = partSign.z, ink = letters(partAt.zw - partSign.xy * .5, vec2(partSign.x - .5, partSign.y), nameOf(int(partSign.w + .5), die), stepX, stepY);
    vec3 colour = inkOn(partAccent.rgb, die);
    diffuseColor.rgb = mix(diffuseColor.rgb, colour, ink);
    partGlow = mix(partAccent.rgb * .3, colour * mix(.5, 2.2, step(.4, die)), ink) * lamplight;
  }
`;

function partsMaterial(maps, buildings) {
  const material = new T.MeshStandardMaterial({ name: "parts", roughness: 0.85 });
  const known = reads(maps.facades.list), uniforms = uniformsOf(maps, buildings);
  const passed = "varying vec4 partWall, partTrim, partAccent, partAt, partSign;\nvarying float partCoat;";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${reading}${known}${partVertex}`)
      .replace("#include <beginnormal_vertex>", `${partPlace}${partColours}
        vec3 objectNormal = along * normal.x + vec3(0., normal.y, 0.) + out_ * normal.z;`)
      .replace("#include <begin_vertex>", "");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n#include <light>\n${passed}
        precision highp sampler2DArray;
        uniform sampler2DArray facadeFace, facadeForm;
        uniform sampler2D coatPlain, coatBrick;
        ${known}${lettering}`)
      .replace("#include <map_fragment>", partMain)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += partGlow;")
      .replace("#include <aomap_fragment>", `
        reflectedLight.directDiffuse *= partSun;
        reflectedLight.directSpecular *= partSun;
        reflectedLight.indirectDiffuse *= partSky / (1. - diffuseColor.rgb * .9 * (1. - partSky));
        reflectedLight.indirectSpecular *= partSky;
        #include <aomap_fragment>`);
  };
  return material;
}

// iron bars, a sheet of glass or the stair of a fire escape, blended by the share of a
// pixel that they cover.
function railsMaterial(maps, buildings) {
  const material = new T.MeshStandardMaterial({
    name: "rails", roughness: 0.5, side: T.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
  });
  const known = reads(maps.facades.list), uniforms = uniformsOf(maps, buildings);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${reading}${known}
        attribute vec3 spot;
        attribute vec2 way;
        attribute uvec2 code;
        uniform float partReach;
        varying vec4 railAt, railTone;
        varying float railKind;`)
      .replace("#include <beginnormal_vertex>", `
        int module = BAYS + int(code.y & 1023u);
        vec4 edge = booked(module, 3), more = booked(module, 4), stair = booked(module, 7);
        float wide = length(way), cellHigh = float(code.y >> 18u) * .01, high = (edge.w - edge.z) * cellHigh;
        vec3 along = vec3(way.x, 0., way.y) / wide, out_ = vec3(-along.z, 0., along.x);
        float fold = 1. - smoothstep(partReach * .8, partReach * .97, distance(cameraPosition, spot));
        // position.x runs along the front, position.z back to the wall at both ends.
        float across = mix(edge.x, edge.y, position.x) * wide, stands = more.x * position.z * fold;
        float rise = edge.z * cellHigh;
        railKind = 0.;
        if (position.z > 1.5) {
          // the two sides of a stair, and its steps between them.
          uint turn = code.y >> 10u & 3u;
          railKind = normal.y > .5 ? 2. : 1.;
          high = .95;
          across = turn > 1u ? 0. : mix(stair.x, stair.y, turn == 1u ? 1. - position.x : position.x) * wide;
          stands = mix(stair.z, stair.w, position.z - 2.) * fold;
          rise = position.x * cellHigh;
          more.y = .92;
        }
        vec3 transformed = spot + along * across + out_ * stands;
        transformed.y += rise + position.y * high;
        railAt = vec4(abs(normal.x) < .5 ? across : stands, position.y * high, high, more.y);
        uvec4 row = buildingRow(code.x);
        railTone = vec4(mix(vec3(.05), reflectance(row.z & 65535u), .45), fold);
        vec3 objectNormal = along * normal.x + vec3(0., normal.y, 0.) + out_ * normal.z;`)
      .replace("#include <begin_vertex>", "");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec4 railAt, railTone;\nvarying float railKind;
        // the share of a pixel inside a bar, down to the plain average far away.
        float bars(float at, float half_, float pixel) { return clamp((half_ - abs(at)) / pixel + .5, 0., 1.); }`)
      .replace("#include <map_fragment>", `
        vec2 railPixel = max(fwidth(railAt.xy), vec2(1e-4));
        float beam = max(bars(railAt.z - .022 - railAt.y, .022, railPixel.y), bars(railAt.y - .09, .012, railPixel.y));
        if (railKind > .5) beam = max(beam, bars(railAt.y - .08, .08, railPixel.y));
        if (railKind > 1.5) {
          diffuseColor = vec4(railTone.rgb, mix(bars((fract(railAt.x / .22) - .5) * .22, .075, railPixel.x), .68, smoothstep(.4, 1., railPixel.x / .22)) * railTone.w);
        } else if (railAt.w > 0.) {
          float bar = bars((fract(railAt.x / railAt.w) - .5) * railAt.w, .008, railPixel.x);
          diffuseColor = vec4(railTone.rgb, max(beam, mix(bar, .13, smoothstep(.4, 1., railPixel.x / railAt.w))) * railTone.w);
        } else diffuseColor = mix(vec4(.30, .38, .38, .30 * railTone.w), vec4(.25, .25, .25, railTone.w), beam);`);
  };
  return material;
}

function box() {
  const corners = [], normals = [], index = [];
  // the face against the wall is never seen.
  for (const [n, u, v] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]]) {
    const first = corners.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      corners.push(...n.map((c, k) => (c + u[k] * a + v[k] * b + 1) / 2));
      normals.push(...n);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { corners, normals, index };
}
function fence() {
  return {
    // the front and both ends of a railing, then the inner side, the steps and the outer side of a stair.
    corners: [
      0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1,
      0, 0, 2, 1, 0, 2, 1, 1, 2, 0, 1, 2, 0, 0, 2, 0, 0, 3, 1, 0, 3, 1, 0, 2, 0, 0, 3, 1, 0, 3, 1, 1, 3, 0, 1, 3,
    ],
    normals: [[0, 0, 1], [-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], [0, 0, 1]].flatMap((n) => [n, n, n, n].flat()),
    index: Array.from({ length: 6 }, (_, k) => [0, 1, 2, 0, 2, 3].map((i) => i + 4 * k)).flat(),
  };
}

function crowd({ corners, normals, index }, most, material) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  const places = new T.InstancedInterleavedBuffer(new Float32Array(most * 5), 5);
  const codes = new T.InstancedBufferAttribute(new Uint32Array(most * 2), 2);
  geometry.setAttribute("spot", new T.InterleavedBufferAttribute(places, 3, 0));
  geometry.setAttribute("way", new T.InterleavedBufferAttribute(places, 2, 3));
  geometry.setAttribute("code", codes);
  geometry.instanceCount = 0;
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  mesh.receiveShadow = true;
  return {
    mesh, count: 0,
    // false when there is no room left.
    add(spots, numbers) {
      if (this.count + numbers.length / 2 > most) return false;
      places.array.set(spots, this.count * 5);
      codes.array.set(numbers, this.count * 2);
      this.count += numbers.length / 2;
      return true;
    },
    show() {
      for (const [buffer, size] of [[places, 5], [codes, 2]]) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, this.count * size);
        buffer.needsUpdate = true;
      }
      geometry.instanceCount = this.count;
      mesh.visible = this.count > 0;
    },
  };
}

// keep the parts of the walls around the player that show him their face. a wall gets its
// parts when he comes near and loses them when he has left.
export function facadeDetail(city, maps) {
  const { list } = maps.facades, starts = partStarts(list), rows = city.buildings.image.data;
  const parts = crowd(box(), most.parts, partsMaterial(maps, city.buildings));
  const rails = crowd(fence(), most.rails, railsMaterial(maps, city.buildings));
  parts.mesh.name = "facade-parts";
  rails.mesh.name = "facade-rails";
  city.join(parts.mesh, rails.mesh);
  const files = new Map(), last = new T.Vector3(Infinity), waiting = new Set();
  city.watch((file, here) => {
    if (!file.walls?.length) return;
    if (here) {
      files.set(file, { numbers: new Uint32Array(file.walls.buffer), made: new Map() });
      waiting.add(file);
    } else {
      files.delete(file);
      if (!waiting.delete(file)) city.lamps.shine(file);
    }
    last.x = Infinity;
  });
  // the shops of one cell light the pavement in front of them.
  function shine(file) {
    const { walls } = file, { numbers } = files.get(file), panes = [];
    for (let i = 0; i < walls.length; i += 7) {
      for (const { x, z, u, v, power, cool } of shopsOf(walls.subarray(i, i + 6), numbers[i + 6], rows, list)) {
        if (power) panes.push(x, z, u, v, power, cool);
      }
    }
    city.lamps.shine(file, Float32Array.from(panes));
    waiting.delete(file);
  }
  function gather(eye, range) {
    parts.count = rails.count = 0;
    for (const [{ x, z, walls }, { numbers, made }] of files) {
      const near = cellDistance(x, z, eye.x, eye.z) < range + 50;
      for (let i = 0; near && i < walls.length; i += 7) {
        const u = walls[i + 2], v = walls[i + 3], long = Math.hypot(u, v);
        const dx = eye.x - walls[i] - u / 2, dz = eye.z - walls[i + 1] - v / 2;
        if (Math.hypot(dx, dz) > range + long / 2 || (dz * u - dx * v) / long < -8) {
          made.delete(i);
          continue;
        }
        if (!made.has(i)) made.set(i, wallParts(walls.subarray(i, i + 6), numbers[i + 6], rows, list, starts));
        const wall = made.get(i);
        if (!parts.add(...wall.parts) || !rails.add(...wall.rails)) return false;
      }
      if (!near) made.clear();
    }
    return true;
  }
  return {
    update(eye) {
      // one cell in a picture, so that none of them waits for it.
      for (const file of waiting) {
        shine(file);
        break;
      }
      if (last.distanceToSquared(eye) < 36) return;
      last.copy(eye);
      // a street with too many of them shows them from less far away.
      for (let range = reach; !gather(eye, range); range *= 0.85);
      parts.show();
      rails.show();
    },
  };
}
