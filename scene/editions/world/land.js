// the ground beyond the streets, from the kerb to the horizon. a tree of tiles follows
// the camera, a worker paints them, and a fixed number of layers on the card holds them,
// so a longer coast or a second valley costs a frame nothing.
import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { light } from "./air.js";
import { moveWater, openWater, sea } from "./water.js";
import { side, rim, relief, far, quarter, posts, merges, top, finest, scan, still, createShelves, floorOver, landGrid, key, survey } from "./land-grid.js";
import { charted, corners, loadHeights, terrainHeight } from "./terrain.js";
import { createHorizon, foot, lensFrom, lensTo } from "./land-horizon.js";
import { hillShade, shadeLevel, shadeSize, shadeTiles } from "./land-shade.js";
import { createGrowth, grassReach, straw } from "./land-growth.js";

const full = side + 2 * rim;
const shelves = mobile ? 60 : 116;
// a pixel of the land covers about this many pixels of the screen before a finer tile takes over.
// the picture is put together from frames of two thirds of its size.
const sharp = mobile ? 2.2 : 1.8;
const jobs = 3;
// a flat piece of land needs no small triangles, and they cost more than anything else here. so the ground may lie so
// many pixels of the screen too high or too low, about one of the picture that is drawn. where there are roads it
// stays closer, because they lie 0.22 above it.
const loose = mobile ? 2 : 1.5,
  bedding = 0.15,
  // up to here the ground is what the wheels feel, and from there on it is the true relief.
  facets = 700,
  roadside = 2400;
// a mirror gets a tile when it is closer than this many lengths of the tile.
const glance = mobile ? 0.25 : 0.6;
// the choice of the tiles holds for two frames. so it is made for a view that is wider than the picture by this share,
// and for boxes with a margin of some metres. an eye that turns or moves further than that gets a new choice at once.
const wider = 0.03,
  margin = 2;
// the ground is open above so many pieces of the roads that go down to a tunnel, the nearest ones.
const pits = 24;

const vertexShader = `
  #include <common>
  #include <light>
  uniform sampler2DArray ground;
  attribute vec4 place;
  attribute vec4 tile;
  attribute vec4 before;
  varying vec3 world, through, added;
  varying vec2 coord, coordBefore;
  flat varying vec3 which;
  flat varying vec2 metre;
  flat varying float stride;
  varying float clear;
  uniform float pixel, lens, below;
  uniform bool beyond;
  const float cells = ${posts - 1}.;
  // the drawn relief, and the plain facets that the wheels feel.
  vec2 height(ivec2 at, float layer) { return texelFetch(ground, ivec3(at.yx, int(layer)), 0).rg; }
  void main() {
    // the posts of cells that are drawn as one meet in one place, and their triangles are gone.
    float merged = abs(before.w);
    vec2 spot = floor(position.xy / merged + .5) * merged;
    float hem = min(position.z, 1.);
    if (beyond) {
      // the mesh begins with its far corner for an eye in the north-west. turn it for the others.
      // an eye beside it sees the columns one behind the other, not the rows.
      vec2 eye = vec2(cameraPosition.x - place.x, place.y - cameraPosition.z) / (place.zw * ${quarter}.);
      if (eye.x > 0. && eye.x < 1.) spot = spot.yx;
      spot = mix(spot, ${quarter}. - spot, step(.5, eye));
      // such an eye looks at both ends of the columns from the inside, so there the ground has
      // to cover the hem of either end. the second one lies in the mesh before and after it.
      bool beside = abs(eye.x - .5) < .5 || abs(eye.y - .5) < .5;
      if (position.z > 1. && beside != position.z < 2.5) hem = 0.;
    }
    vec2 at = spot + tile.yz;
    vec2 old = before.xy + at * .5;
    vec2 y = height(ivec2(at), tile.x);
    if (before.z < 1.) {
      ivec2 low = ivec2(floor(old)), high = ivec2(ceil(old));
      y = mix(.5 * (height(low, tile.w) + height(high, tile.w)), y, before.z);
    }
    world = vec3(place.x + spot.x * place.z, 0., place.y - spot.y * place.w);
    float away = distance(world.xz, cameraPosition.xz);
    // the car stands on the facets, so they are the ground wherever they are near.
    float hangs = place.z * 4.;
    // the hem closes a gap between two tiles, and a gap close to the eye is small. it must not hang down into a tunnel,
    // and somebody in there sees the land from below.
    if (!beyond) hangs = below * min(hangs, .03 * away);
    world.y = mix(y.g, y.r, smoothstep(${facets}., ${roadside}., away)) - .22 - hem * hangs;
    // the earth is round, so the foot of a far mountain lies below the horizon. and a wide lens
    // makes far mountains smaller than the eye of a driver sees them.
    float round = max(0., away - 12000.);
    float drawn = world.y + lens * smoothstep(${lensFrom}., ${lensTo}., away) * max(0., world.y - ${foot}.) - round * round / 1.5e7;
    coord = (${rim}. + ${side}. * at / cells) / ${full}.;
    coordBefore = (${rim}. + ${side}. * old / cells) / ${full}.;
    which = vec3(tile.x, tile.w, before.z);
    // how far a metre reaches in the pictures. far tiles have nothing standing on them.
    metre = step(0., before.w) * vec2(1. / place.w, 1. / place.z) * ${side}. / (cells * ${full}.);
    // the way to the shore is stored in eighths of a pixel of the satellite.
    stride = max(place.z * cells / ${side}., pixel) / 8. * 255.;
    // the air and the shadows of the clouds change slowly, so the corners are enough.
    clear = cloudReach(world);
    Air between = airTo(world);
    melt(between, world);
    through = between.through;
    added = between.added;
    gl_Position = projectionMatrix * viewMatrix * vec4(world.x, drawn, world.z, 1.);
    if (beyond) {
      // behind all that is near and before the sky. the clouds hang behind it for an eye below
      // them, and in front of it for one above them. the quarters hide each other by their order
      // alone, so every corner has the same depth to the last bit.
      float behind = cameraPosition.y < cloudHigh ? .9999985 : .9999995;
      gl_Position = gl_Position.w > 0. ? vec4(gl_Position.xy / gl_Position.w, behind, 1.) : vec4(gl_Position.xy, behind * gl_Position.w, gl_Position.w);
    }
  }`;

const fragmentShader = `
  #include <common>
  #include <light>
  #include <water>
  ${hillShade}
  uniform sampler2DArray paint, shape, earth;
  uniform float close, snowline, dry;
  uniform bool beyond;
  varying vec3 world, through, added;
  varying vec2 coord, coordBefore;
  flat varying vec3 which;
  flat varying vec2 metre;
  flat varying float stride;
  varying float clear;
  #ifdef OPEN
    // a line along each of them, and half the width.
    uniform vec4 pits[${pits}];
    uniform float wide[${pits}];
    bool inPit(vec2 at) {
      for (int k = 0; k < ${pits}; k++) {
        vec2 way = pits[k].zw - pits[k].xy, off = at - pits[k].xy;
        float square = dot(way, way), along = dot(off, way), aside = off.x * way.y - off.y * way.x;
        if (along > 0. && along < square && aside * aside < wide[k] * wide[k] * square) return true;
      }
      return false;
    }
    #ifdef RIVER
      uniform sampler2D river;
      uniform highp vec4 riverAt;
    #endif
  #endif
  vec4 look(sampler2DArray map) {
    vec4 now = texture(map, vec3(coord.yx, which.x));
    // a new tile fades in over the one it replaces.
    return which.z < 1. ? mix(texture(map, vec3(coordBefore.yx, which.y)), now, which.z) : now;
  }
  // the tone and the height of two scans, twice: at their own size, and larger and turned, so
  // that nobody sees them repeat.
  mat2x4 scan(vec2 at, vec2 dx, vec2 dy, float layer) {
    const mat2 turn = mat2(.13, .04, -.04, .13);
    return mat2x4(textureGrad(earth, vec3(at, layer), dx, dy), textureGrad(earth, vec3(turn * at, layer), turn * dx, turn * dy));
  }
  // the light that a piece of ground sends to the eye, with the share of the sun that reaches it.
  vec3 land(vec3 albedo, vec4 face, float direct, float paving) {
    vec2 lean = face.xy * (255. / 127.) - 128. / 127.;
    lean *= abs(lean);
    vec3 up = vec3(lean.x, sqrt(max(.04, 1. - dot(lean, lean))), lean.y);
    // below a deck light still comes from its sides.
    float open = max(.42, face.z), top = face.w * 25.5, white = 0.;
    if (snowfall > 0. || world.y > snowline - 900.) {
      // snow covers what is flat, and less of a wood than of a field.
      white = snowfall * smoothstep(.6, .85, up.y) * (1. - .6 * smoothstep(1.5, 5., top));
      // on high mountains it stays, longer where the slope looks away from the sun and in the gullies.
      white = max(white, smoothstep(0., 500., world.y - snowline - 700. * up.x + 900. * (open - .8)) * smoothstep(.45, .8, up.y));
    }
    if (!beyond && close > 0.) {
      float bump = 0., away = distance(world, cameraPosition);
      // the straw that stands on the grass near by goes on as a colour where no blade is drawn.
      float straw = dry * smoothstep(.05, .2, top) * step(top, 1.1) * smoothstep(${grassReach * 0.7}, ${grassReach}., away) * (1. - smoothstep(400., 1500., away));
      albedo = mix(albedo, mix(albedo * 1.25, vec3(${straw}), .5), straw);
      vec2 at = world.xz / 2.2, dx = dFdx(at), dy = dFdy(at);
      if (away < close) {
        // the satellite gives the colour. the scans say how each stone and each blade differs from it.
        float green = smoothstep(.03, .2, (2. * albedo.g - albedo.r - albedo.b) / (albedo.r + albedo.g + albedo.b + .01)),
          fade = 1. - smoothstep(.5 * close, close, away), fine = 1. - smoothstep(20., 90., away);
        mat2x4 soil = scan(at, dx, dy, 0.);
        float grown = smoothstep(.3, .7, green + .5 * (soil[0].w - soil[0].y)), steep = smoothstep(.3, .55, length(lean));
        vec2 small = mix(soil[0].xy, soil[0].zw, grown), large = mix(soil[1].xy, soil[1].zw, grown);
        if (steep + paving > 0.) {
          mat2x4 hard = scan(at * .5, dx * .5, dy * .5, 1.);
          float bare = smoothstep(.3, .7, steep + .5 * (hard[0].y - small.y));
          small = mix(mix(small, hard[0].xy, bare), hard[0].zw, paving);
          large = mix(mix(large, hard[1].xy, bare), hard[1].zw, paving);
        }
        albedo *= mix(1., small.x * large.x * 6.25, fade);
        bump = (small.y * .05 * fine + large.y * .16) * fade * (1. - .7 * paving);
        open *= 1. - fade * (.45 - .6 * min(.75, small.y));
      }
      // turn the surface by the slope of the grain.
      vec3 px = dFdx(world), py = dFdy(world), slope = vec3(dFdx(bump), dFdy(bump), 0.);
      if (away < close) {
        vec3 r1 = cross(py, up), r2 = cross(up, px);
        float det = dot(px, r1);
        up = normalize(abs(det) * up - sign(det) * (slope.x * r1 + slope.y * r2));
      }
    }
    // nothing that throws a shadow of its own stands out there.
    bool near = !beyond && metre.x > 0.;
    // rain makes the ground dark.
    albedo = mix(albedo * (1. - .4 * wetness), vec3(.8), white);
    direct *= max(0., dot(up, sun));
    if (near && direct > 0.) {
      // walk a few steps towards the sun. what stands higher than its ray there throws a shadow
      // here. each step is twice as long as the last and looks at a coarser picture, and a
      // picture that is coarser still tells whether anything stands on the way at all.
      vec2 way = vec2(-sun.z, sun.x) / max(.15, sun.y) * metre;
      float fine = log2(max(1., length(dFdx(coord)) * ${full}.)), mip = log2(length(way) * ${full}. * .7);
      vec4 ahead = textureLod(shape, vec3(coord.yx + way * 4., which.x), max(fine, mip + 2.));
      float high = ahead.w * 25.5;
      // no slope hides so much of the sky as a deck does. its shadow lies beside it when the sun is low.
      direct *= smoothstep(.08, .34, ahead.z);
      if (high > top + .6) {
        float shade = 0.;
        // the first step is shorter than a pixel of a coarse tile.
        for (int k = mip < -1.5 ? 1 : 0; k < 3; k++) {
          float rise = 2. * exp2(1.2 * float(k));
          float there = textureLod(shape, vec3(coord.yx + way * rise, which.x), max(fine, mip + 1.2 * float(k) + .5)).w * 25.5;
          shade = max(shade, smoothstep(0., .8 + .25 * rise, there - top - rise));
        }
        direct *= 1. - shade;
        // walls and trees also hide a part of the sky.
        open *= 1. - .35 * smoothstep(0., 3., high - top);
      }
    }
    // the slopes around a hollow light it with what the sun sends them.
    vec3 bounce = (1. - open) * .22 * (sunlight * max(0., sun.y) + skyAbove * .6);
    return albedo * (ambient(up) * open + bounce + sunlight * direct);
  }
  void main() {
    #ifdef OPEN
      if (inPit(world.xz)) discard;
      #ifdef RIVER
        vec2 uv = (world.zx - riverAt.xy) * riverAt.zw;
        if (riverAt.z > 0. && all(greaterThanEqual(uv, vec2(0.))) && all(lessThan(uv, vec2(1.))) && texture2D(river, uv).r < .5) discard;
      #endif
    #endif
    vec4 soil = look(paint), face = look(shape);
    vec3 below = soil.rgb / 1.5, lit = vec3(0.);
    float shore = (soil.a - .5) * stride, wet = clamp(.5 - shore / max(1., fwidth(shore)), 0., 1.);
    float direct = clear * overHills(world);
    if (!beyond) direct *= roofReach(world);
    // far from the shore the same number says where a town has paved the ground.
    if (wet < 1.) lit = land(below, face, direct, smoothstep(.74, .84, soil.a));
    if (wet > 0.) lit = mix(lit, water(world, below, max(0., -shore), max(0., (face.z * 255. - ${still}.) / ${255 - still}.), direct * smoothstep(.08, .34, face.z)), wet);
    gl_FragColor = vec4(lit * through + added, 1.);
  }`;

// one quarter of a tile, with a hem that hides the gap to a coarser neighbour. its cells come
// from the far corner to the near one for an eye in the north-west, between the far hem and
// the near one, so that it also looks right without a depth. `wide` cells of it are one.
function patch(wide = 1) {
  const cells = quarter / wide,
    n = cells + 1,
    points = [],
    index = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) points.push(r * wide, c * wide, 0);
  const edge = [];
  for (let k = 0; k < cells; k++) edge.push([0, k]);
  for (let k = 0; k < cells; k++) edge.push([k, cells]);
  for (let k = cells; k > 0; k--) edge.push([cells, k]);
  for (let k = cells; k > 0; k--) edge.push([k, 0]);
  const hem = (from, to, kind) => {
    for (let k = from; k < to; k++) {
      const [r, c] = edge[k],
        [s, d] = edge[(k + 1) % edge.length],
        low = points.length / 3;
      points.push(r * wide, c * wide, kind, s * wide, d * wide, kind);
      index.push(r * n + c, s * n + d, low, s * n + d, low + 1, low);
    }
  };
  hem(cells, 3 * cells, 1);
  hem(3 * cells, 4 * cells, 2);
  // the seam runs from the south-west to the north-east, as in the physics.
  for (let r = cells - 1; r >= 0; r--)
    for (let c = cells - 1; c >= 0; c--) {
      const a = r * n + c;
      index.push(a + 1, a + n, a + n + 1, a, a + n, a + 1);
    }
  hem(0, cells, 1);
  hem(3 * cells, 4 * cells, 3);
  return { position: new T.Float32BufferAttribute(points, 3), index: new T.BufferAttribute(new Uint16Array(index), 1) };
}

// a quarter takes twelve numbers on the card, four for each attribute.
const width = 12;
// one draw of many quarters. `lay` adds a quarter, and `done` hands them to the card, the
// last one first when `behind` says that they have to hide each other.
function sheet({ position, index }, material, behind = false) {
  const geometry = new T.InstancedBufferGeometry(),
    room = shelves * 4;
  geometry.setAttribute("position", position);
  geometry.setIndex(index);
  const rows = new T.InstancedInterleavedBuffer(new Float32Array(room * width), width).setUsage(T.DynamicDrawUsage);
  ["place", "tile", "before"].forEach((name, k) => geometry.setAttribute(name, new T.InterleavedBufferAttribute(rows, 4, 4 * k)));
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  let count = 0;
  return {
    mesh,
    lay(row) {
      rows.array.set(row, width * (behind ? room - 1 - count : count));
      count++;
    },
    done() {
      if (behind) rows.array.copyWithin(0, width * (room - count));
      rows.clearUpdateRanges();
      rows.addUpdateRange(0, width * count);
      rows.needsUpdate = count > 0;
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      count = 0;
    },
  };
}

function layers(size, options, count = 1, depth = shelves) {
  const map = new T.DataArrayTexture(null, size, size, depth);
  Object.assign(map, options);
  // only make room. each tile fills one layer when it arrives.
  map.mipmaps = Array(count);
  map.source.dataReady = false;
  map.needsUpdate = true;
  const parts = Array.from({ length: count }, (_, k) => new T.DataTexture(null, size >> k, size >> k, map.format, map.type));
  const spot = new T.Vector3();
  return {
    map,
    put(renderer, layer, pictures) {
      spot.z = layer;
      pictures.forEach((data, k) => {
        parts[k].image.data = data;
        renderer.copyTextureToTexture(parts[k], map, null, spot, 0, k);
        parts[k].image.data = null;
      });
    },
  };
}

// `earth` names the scans of bare, green, steep and paved ground, `roofs` the colours of the houses.
// `paved` is the colour of the ground between the houses of a town, if it is not bare.
// `grass` and `stony` are shares, and `lens` is the share by which the far mountains grow.
// `open` tells where a road goes down to a tunnel: pieces of its line with half the width of the opening.
export async function createLand({ scene, renderer, profile, known, streets, open, runways, earth: scans, roofs, water, pace, snowline = 1e4, lens = 0, stature = 1, dry = 0.33, paved, ...plants }) {
  await pace.walk(openWater(water));
  await loadHeights(profile);
  // ground that is still on its way hides nothing.
  const horizon = createHorizon((x, z) => (charted(z) ? terrainHeight(x, z) : -Infinity), profile.imageBounds, lens);
  const worker = new Worker(new URL("land-worker.js", import.meta.url), { type: "module" });
  const picture = { minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: mobile ? 2 : 4 };
  const paint = layers(full, { ...picture, colorSpace: T.SRGBColorSpace }, 5),
    shape = layers(full, { ...picture, anisotropy: 2 }, 5),
    ground = layers(posts, { format: T.RGFormat, type: T.FloatType }),
    earth = layers(scan, { ...picture, anisotropy: 4, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping }, Math.log2(scan) + 1, 2);
  const hills = layers(shadeSize, { format: T.RedFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter }, 1, 2);
  const maps = {
    paint: { value: paint.map },
    shape: { value: shape.map },
    ground: { value: ground.map },
    hills: { value: hills.map },
    hillsNear: { value: new Float32Array(4) },
    hillsAll: { value: new Float32Array(4) },
  };
  // how far away the scans still show. nought until they are here, and for a plane.
  const close = { value: 0 },
    straws = { value: dry },
    pixel = { value: 0 },
    // one, and nought for an eye below the ground.
    below = { value: 1 };
  const uniforms = { ...light, ...sea, ...maps, earth: { value: earth.map }, close, pixel, below, snowline: { value: snowline }, lens: { value: lens }, dry: straws };
  // the ground with an opening has a shader of its own. the card cannot tell early which of its pixels hide something.
  const opening = { pits: { value: new Float32Array(4 * pits) }, wide: { value: new Float32Array(pits) } };
  // the near land and the far land run the same shader, so the card builds it once. three would write the side of a
  // surface into its text.
  const surface = (beyond, side, more = {}) => {
    const onBeforeCompile = (shader) => void (shader.doubleSided = false);
    return new T.ShaderMaterial({ vertexShader, fragmentShader, side, onBeforeCompile, ...more, uniforms: { ...uniforms, ...more.uniforms, beyond: { value: beyond } } });
  };
  // the same sheet also cuts the channel of a river through a surveyed town.
  const defines = { OPEN: "" };
  if (profile.patches?.length) {
    defines.RIVER = "";
    opening.river = { value: null };
    opening.riverAt = { value: new T.Vector4() };
  }
  const material = surface(false, T.FrontSide),
    opened = surface(false, T.FrontSide, { uniforms: opening, defines }),
    behind = surface(true, T.DoubleSide);
  const quarters = patch(),
    near = sheet(quarters, material),
    flat = sheet(patch(merges[0]), material),
    torn = sheet(quarters, opened),
    // a car sees two kilometres. the land goes on behind them, painted from the back to the front.
    beyond = sheet(quarters, behind, true);
  near.mesh.name = "land";
  flat.mesh.name = "flat land";
  torn.mesh.name = "open land";
  beyond.mesh.name = "land beyond";
  // the city and its floor hide a part of the land, so they come first. the far land comes last, just before the sky.
  near.mesh.renderOrder = flat.mesh.renderOrder = torn.mesh.renderOrder = 1;
  beyond.mesh.renderOrder = 9999;
  const sheets = [near, flat, torn, beyond],
    group = new T.Group();
  group.add(...sheets.map(({ mesh }) => mesh));
  scene.add(group);

  const tiles = new Map(),
    shelve = createShelves(shelves, tiles),
    arrived = [];
  let grid,
    index,
    busy = 0,
    shown = 0,
    leaving = 0,
    hurry = 0,
    frame = 0,
    reach = 0,
    // the height that is too small to see, for each metre that it is away.
    unseen = 0,
    slack = 1,
    // which ground nobody can see, because the floor of the city lies over it.
    covered,
    // the frame of the last choice, and how far around a box it looked.
    chosen = -2,
    around = margin,
    flying = true,
    grounded = false,
    scanned = 0,
    growth,
    shading = false,
    mirror = null,
    shadeOf = {},
    wishes = [],
    // the openings that the picture shows now.
    holes = [];
  // what the camera sees, and what the mirrors of a cabin see behind it. each view has an end, and the land goes on there.
  const ahead = { frustum: new T.Frustum(), end: new T.Plane() },
    back = { frustum: new T.Frustum(), end: new T.Plane() },
    view = new T.Matrix4(),
    box = new T.Box3(),
    eye = new T.Vector3(),
    before = new T.Vector3(),
    // where the eye was at the last choice, with the ways to its front and its top, and the lens.
    spot = new T.Vector3(),
    pose = new Float64Array(8);

  function tileAt(level, i, j) {
    const id = key(level, i, j);
    let tile = tiles.get(id);
    if (!tile) {
      if (!index.has(level, i, j)) return null;
      const [x, z] = grid.corner(level, i, j),
        size = grid.size(level),
        half = size.map((s) => s / 2);
      // the quarters below the floor stay coarse. they are there, but nobody sees them.
      const under = [0, 1, 2, 3].map((q) => covered(x + (q >> 1) * half[0], z - (q & 1) * half[1], half));
      tile = { id, level, i, j, x, z, size, half, under, ranges: null, flaws: null, low: 0, high: 0, layer: -1, used: 0, need: 0, share: 0, seen: 0, split: false, open: false, asked: false };
      tiles.set(id, tile);
    }
    return tile;
  }

  function aim({ frustum, end }, camera) {
    view.copy(camera.projectionMatrix);
    view.elements[0] *= 1 - wider;
    view.elements[5] *= 1 - wider;
    frustum.setFromProjectionMatrix(view.multiply(camera.matrixWorldInverse));
    // the fifth plane is the end of the view.
    end.copy(frustum.planes[4]);
    frustum.planes[4].constant = Infinity;
  }
  function seen(x, z, size, low, high) {
    const [down, up] = horizon.shift(x, z, size, high);
    box.min.set(x - around, low - down - 30, z - size[1] - around);
    box.max.set(x + size[0] + around, high + up + 30, z + around);
    return ahead.frustum.intersectsBox(box) ? ahead : mirror && back.frustum.intersectsBox(box) ? back : null;
  }
  // how far the eye has left that view since the last choice.
  function strayed({ projectionMatrix: { elements: lens }, matrixWorld: { elements: e } }) {
    // half the width and half the height of the view, one metre in front of the eye.
    const wide = Math.min(1 / lens[0], 1 / lens[5]),
      turn = (wider * wide) / (1 + wide * wide);
    const lean = (at, k) => (e[at] - pose[k]) ** 2 + (e[at + 1] - pose[k + 1]) ** 2 + (e[at + 2] - pose[k + 2]) ** 2;
    return spot.distanceToSquared(eye) > around * around || lean(8, 0) > turn * turn || lean(4, 3) > turn * turn || lens[0] < 0.995 * pose[6] || lens[5] < 0.995 * pose[7];
  }
  const gap = (v, a, b) => Math.max(a - v, 0, v - b);
  // the way to a box. in safari hypot takes ten times as long as a root.
  const long = (x, z, y) => Math.sqrt(x * x + z * z + y * y);
  const away = ({ x, z, size: [south, east], low, high }) => long(gap(eye.x, x, x + south), gap(eye.z, z - east, z), gap(eye.y, low, high));

  // how many cells of a quarter are drawn as one. a tile that fades in also shows the one above it, so both have to allow it.
  function merge(tile, parent, q, distance) {
    // which of its two grounds the quarter shows.
    const drawn = distance + tile.half[0] + tile.half[1] > facets,
      felt = distance < roadside,
      room = felt ? Math.min(bedding, distance * unseen) : distance * unseen;
    const fits = (flaws, k) => (!drawn || flaws[k] < room) && (!felt || flaws[k + 1] < room);
    const own = 2 * q * merges.length,
      above = parent && tile.share < 1 ? 2 * (2 * (tile.i & 1) + (tile.j & 1)) * merges.length : -1;
    for (let m = 0; m < merges.length; m++) if (fits(tile.flaws, own + 2 * m) && (above < 0 || fits(parent.flaws, above + 2 * m))) return merges[m];
    return 1;
  }

  // the nearest openings in the ground.
  function dig() {
    const far = ([a, b, c, d]) => (eye.x - (a + c) / 2) ** 2 + (eye.z - (b + d) / 2) ** 2;
    holes = open();
    if (holes.length > pits) holes = holes.slice().sort((a, b) => far(a) - far(b)).slice(0, pits);
    opening.pits.value.fill(0);
    holes.forEach(([a, b, c, d, half], k) => {
      opening.pits.value.set([a, b, c, d], 4 * k);
      opening.wide.value[k] = half;
    });
  }
  let river;
  function openRiver(map, at) {
    if (!opening.river) return;
    opening.river.value = map;
    if (map) {
      const [z, x, across, down] = at;
      river = [x, z, x + 1 / down, z + 1 / across];
      opening.riverAt.value.fromArray(at);
    } else {
      river = undefined;
      opening.riverAt.value.set(0, 0, 0, 0);
    }
    chosen = -Infinity;
  }
  const hasHole = (x, z, south, east) =>
    (river && x + south > river[0] && z > river[1] && x < river[2] && z - east < river[3]) ||
    holes.some(([a, b, c, d, half]) => Math.max(a, c) + half > x && Math.min(a, c) - half < x + south && Math.max(b, d) + half > z - east && Math.min(b, d) - half < z);

  const row = new Float32Array(width);
  function draw(tile, parent, r, c, end, merged) {
    const [south, east] = tile.half;
    row[0] = tile.x + r * south;
    row[1] = tile.z - c * east;
    row[2] = south / quarter;
    row[3] = east / quarter;
    row[4] = tile.layer;
    row[5] = r * quarter;
    row[6] = c * quarter;
    row[7] = parent ? parent.layer : 0;
    row[8] = (tile.i & 1) * quarter;
    row[9] = (tile.j & 1) * quarter;
    row[10] = parent ? tile.share : 1;
    // less than nought where nothing stands on the ground.
    row[11] = tile.level < 0 ? merged : -merged;
    // the box still holds the quarter. where the view of the car ends, both draw it.
    const crosses = end.intersectsBox(box);
    if (crosses || end.distanceToPoint(box.min) > 0) (hasHole(row[0], row[1], south, east) ? torn : merged === merges[0] ? flat : near).lay(row);
    if (crosses || end.distanceToPoint(box.min) <= 0) beyond.lay(row);
  }

  // a tile fades in over the one above it, and it fades out again before it goes. far mountains take seconds, so
  // nobody sees their outline move.
  function fade(tile, wanted, now) {
    const pace = 350 + (now < hurry ? 0 : Math.min(2600, away(tile) / 10)),
      step = Math.min(100, now - tile.seen) / pace;
    tile.seen = now;
    // what stands on it goes first.
    tile.share = Math.max(0, Math.min(1, tile.share + (wanted || tile.open ? step : -step)));
    return wanted || tile.share > 0;
  }

  function visit(tile, parent, now) {
    tile.used = frame;
    tile.open = false;
    shown++;
    const { x, z, size, half, level, ranges, under } = tile;
    // a tile that is split stays so a little longer. else a small change of the reach would split and join it all the time.
    const finer = (tile.split = level > finest && away(tile) < size[0] * reach * (tile.split ? 1.06 : 1));
    // the nearest quarter first, so that a ridge hides what stands behind it before it is shaded.
    const r = eye.x > x + half[0] ? 1 : 0,
      c = eye.z < z - half[1] ? 1 : 0;
    for (let n = 0; n < 4; n++) {
      const a = n & 1 ? 1 - r : r, b = n & 2 ? 1 - c : c;
      const low = ranges[4 * a + 2 * b], high = ranges[4 * a + 2 * b + 1];
      const north = x + a * half[0], west = z - b * half[1], sight = seen(north, west, half, low, high);
      if (!sight) continue;
      // a mirror is small. the tiles around the car reach behind it, and only what is close there needs its own.
      const wanted = finer && !under[2 * a + b] && (sight === ahead || long(gap(eye.x, north, north + half[0]), gap(eye.z, west - half[1], west), 0) < half[0] * glance);
      const i = tile.i * 2 + a, j = tile.j * 2 + b,
        child = wanted ? tileAt(level - 1, i, j) : tiles.get(key(level - 1, i, j));
      if (child?.layer >= 0 && fade(child, wanted, now)) {
        tile.open = true;
        if (!wanted) leaving++;
        visit(child, tile, now);
      } else {
        if (wanted && child && !child.asked) wishes.push(child);
        // the ground hides more of the country than it shows. its pictures still come, for the next hill.
        if (horizon.hides(north, west, half, high)) continue;
        const distance = long(gap(eye.x, north, north + half[0]), gap(eye.z, west - half[1], west), gap(eye.y, low, high));
        draw(tile, parent, a, b, sight.end, merge(tile, parent, 2 * a + b, distance));
      }
    }
  }

  function ask(tile) {
    const { level, i, j, size, x, z } = tile, near = level <= 0;
    // the roads and the heights of the country beyond the city are still on their way.
    if (near && !known(z - size[1], z)) return false;
    tile.asked = true;
    busy++;
    const job = { id: tile.id, level, i, j, corner: [x, z], size };
    if (near) {
      const corner = grid.corner(0, i >> -level, j >> -level);
      Object.assign(job, { nodes: corners(...corner, grid.size(0)), flying }, streets(x, z, size, level < 0));
    }
    worker.postMessage(job, [job.nodes, job.strokes, job.roofs, job.banks].filter(Boolean).map((part) => part.buffer));
    return true;
  }

  // the worker finds the shadows of the hills again when the sun or the eye has moved.
  function shade() {
    const sun = light.sun.value,
      [i, j] = grid.place(shadeLevel, eye.x, eye.z).map((v) => Math.round(v) - shadeTiles / 2);
    if (shading || sun.y < 0.005 || (shadeOf.i === i && shadeOf.j === j && shadeOf.sun.angleTo(sun) < 0.002)) return;
    shading = true;
    shadeOf = { i, j, sun: sun.clone() };
    const pitch = grid.size(shadeLevel).map((v) => v / relief);
    worker.postMessage({ shade: { sun: sun.toArray(), i, j, pitch } });
  }
  function shaded({ shades, i, j }) {
    shading = false;
    shades.forEach((data, k) => hills.put(renderer, k, [data]));
    const frame = (level, i, j, count) => {
      const [x, z] = grid.corner(level, i, j),
        [south, east] = grid.size(level).map((v) => v / relief);
      // a sample lies in the middle of its pixel.
      return [x - south / 2, z + east / 2, 1 / (count * relief * south), 1 / (count * relief * east)];
    };
    maps.hillsNear.value.set(frame(shadeLevel, i, j, shadeTiles));
    maps.hillsAll.value.set(frame(far, 0, 0, 128 >> far));
  }

  function settle(now) {
    const deadline = performance.now() + 2;
    while (arrived.length && performance.now() < deadline) {
      const data = arrived[0],
        tile = tiles.get(data.id);
      if (!tile || !shelve(tile, chosen, frame)) {
        // the view has changed since, and everything on the card is in it.
        if (tile) tile.asked = false;
        arrived.shift();
        continue;
      }
      paint.put(renderer, tile.layer, data.paint);
      shape.put(renderer, tile.layer, data.shape);
      ground.put(renderer, tile.layer, [data.ground]);
      const { ranges, flaws, lush, crowns } = data;
      Object.assign(tile, { ranges, flaws, low: Math.min(...ranges), high: Math.max(...ranges), lush, crowns, share: 0, seen: now });
      arrived.shift();
    }
  }

  await new Promise((resolve, reject) => {
    worker.onerror = reject;
    worker.onmessage = ({ data }) => {
      if (data.survey) {
        index = survey(data.survey);
        grid = landGrid(profile.grid, index);
        covered = floorOver(profile.core, profile.openings);
        pixel.value = grid.size(0)[0] / side;
        // the world goes on to the edge of the land, so nothing near has to melt into the sky.
        scene.userData.horizon = grid.size(top)[0] / 2;
        growth = createGrowth({ scene, uniforms: maps, grid, finest, dry, ...plants });
        ask(tileAt(top, 0, 0));
        return;
      }
      if (data.earth) {
        data.earth.forEach((pictures, k) => earth.put(renderer, k, pictures));
        scanned = 180;
        return;
      }
      if (data.shades) return shaded(data);
      busy--;
      if (data.failed) return;
      arrived.push(data);
      if (tiles.get(data.id)?.level === top) resolve();
    };
    worker.postMessage({ begin: { coasts: profile.coasts, core: profile.core, runways, grass: plants.grass, stature, roofing: roofs, paved } });
  });

  // which tiles the picture shows, and which it would like to have.
  function choose(camera, now, root) {
    const e = camera.matrixWorld.elements,
      lens = camera.projectionMatrix.elements;
    chosen = frame;
    spot.copy(eye);
    pose.set([e[8], e[9], e[10], e[4], e[5], e[6], lens[0], lens[5]]);
    aim(ahead, camera);
    mirror = camera.userData.mirror;
    if (mirror) aim(back, mirror);
    // how many lengths of a tile away its pixels are as large as the screen needs them.
    const pixels = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    reach = (slack * pixels) / (side * sharp);
    unseen = loose / pixels;
    wishes = [];
    shown = leaving = 0;
    dig();
    visit(root, null, now);
    for (const one of sheets) one.done();
    const coming = busy + arrived.length;
    // look closer again when there is room for it.
    if (shown + coming < 0.88 * shelves) slack = Math.min(1, slack + 0.0004);
    let room = Math.min(jobs, shelves - shown) - coming;
    // everything on the card is in view: look at the land a little less closely. what is leaving makes room in a moment.
    if (wishes.length && coming < jobs && shown - leaving + coming >= shelves) slack = Math.max(0.5, slack * 0.94);
    if (wishes.length && room > 0) {
      // near tiles come first, and the coarse ones before the fine ones, for which they stand in.
      for (const tile of wishes) tile.need = tile.size[0] / (away(tile) + 200) ** 1.5;
      wishes.sort((a, b) => b.need - a.need);
      for (const tile of wishes) if (room > 0 && ask(tile)) room--;
    }
    if (!busy && !arrived.length) shade();
  }

  function update(camera) {
    const now = performance.now(),
      root = tiles.get(key(top, 0, 0));
    frame++;
    settle(now);
    moveWater(now);
    if (!(root?.layer >= 0)) return;
    camera.updateMatrixWorld();
    before.copy(eye);
    eye.setFromMatrixPosition(camera.matrixWorld);
    // in a new place everything is wanted at once.
    if (eye.distanceTo(before) > 60) hurry = now + 4000;
    const height = eye.y - terrainHeight(eye.x, eye.z);
    flying = height > 60;
    below.value = +(height > -0.3);
    // from high above a few metres are nothing.
    around = margin + Math.max(0, height) / 50;
    close.value = height < scanned ? scanned : 0;
    straws.value = dry * Math.max(0, Math.min(1, 1.5 - height / 120));
    horizon.follow(eye);
    growth.update(camera, now, (i, j) => {
      const tile = flying ? null : tiles.get(key(finest, i, j));
      return tile?.lush && tile.layer >= 0 ? tile : null;
    });
    // most flights and most streets never need the scans.
    if (growth.group.visible && !grounded) {
      worker.postMessage({ earth: scans });
      grounded = true;
    }
    if (frame - chosen > 1 || strayed(camera)) choose(camera, now, root);
  }

  function dispose() {
    worker.terminate();
    growth.dispose();
    group.removeFromParent();
    delete scene.userData.horizon;
    for (const { mesh } of sheets) mesh.geometry.dispose();
    for (const one of [material, opened, behind]) one.dispose();
    for (const { map } of [paint, shape, ground, earth, hills]) map.dispose();
  }
  return { group, update, open: openRiver, dispose };
}
