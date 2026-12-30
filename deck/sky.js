// the light of the sky, worked out from the air itself.
//
// sunlight loses its blue on the way down, and the air sends that blue back from every
// side. haze does the same without a colour, and mostly forwards. ozone keeps the zenith
// blue after sunset. the method and its numbers follow hillaire, "a scalable and
// production ready sky and atmosphere rendering technique" (2020). it runs on the
// processor, a small piece in each frame while the sun moves, and leaves a small table. a
// pixel reads that table, for the dome as well as for the air in front of a far tower.
//
// lengths are metres. up to createSky the sun above the air counts as one.
import * as T from "./three.js";
import { columns, hazeHeight, light, mistHeight, rows } from "./air.js";
import { cloudPattern, cloudsAlong } from "./clouds.js";
import { place } from "./location.js";

const ground = 6360000, top = 6460000;
const rayleigh = [5.802e-6, 13.558e-6, 33.1e-6];
const ozone = [0.65e-6, 1.881e-6, 0.085e-6];
// haze keeps only a small part of the light that it meets.
const sends = 0.93;
const { cos, exp, sqrt, max, min, abs, PI } = Math;

// how much air, haze and ozone lie between a height and space, towards a direction with
// this sine above the horizon.
function depths(h, rise, steps = 24) {
  const r = ground + h, b = r * rise, far = -b + sqrt(max(0, b * b - r * r + top * top));
  let air = 0, haze = 0, layer = 0, last = 0;
  for (let i = 1; i <= steps; i++) {
    // short steps near the eye, where the air is thick.
    const t = far * (i / steps) ** 2, dt = t - last, m = (t + last) / 2;
    last = t;
    const y = sqrt(r * r + m * m + 2 * r * m * rise) - ground;
    air += exp(-y / 8000) * dt;
    haze += exp(-y / hazeHeight) * dt;
    layer += max(0, 1 - abs(y - 25000) / 15000) * dt;
  }
  return [air, haze, layer];
}

// thick says how much light a metre of haze takes away at the ground.
export function atmosphere(thick) {
  const left = (d, c) => exp(-(rayleigh[c] * d[0] + thick * d[1] + ozone[c] * d[2]));

  // the share of the sun that reaches a height, for every angle of the sun.
  const floors = 24, angles = 80, reach = new Float32Array(floors * angles * 3);
  const lowest = (h) => -sqrt(max(0, 1 - (ground / (ground + h)) ** 2));
  for (let j = 0; j < floors; j++) {
    const h = 100000 * (j / (floors - 1)) ** 2;
    for (let i = 0; i < angles; i++) {
      const d = depths(h, min(1, lowest(h) + (1.02 - lowest(h)) * (i / (angles - 1)) ** 2));
      for (let c = 0; c < 3; c++) reach[(j * angles + i) * 3 + c] = left(d, c);
    }
  }
  const seen = [0, 0, 0];
  // the sun as seen from a height. its disc is half a degree wide, so it sets softly.
  function sunAt(h, rise) {
    const low = lowest(h), set = min(1, max(0, (rise - low + 0.0045) / 0.009));
    if (set <= 0) return seen.fill(0);
    const x = min(angles - 1.001, sqrt(max(0, (rise - low) / (1.02 - low))) * (angles - 1));
    const y = min(floors - 1.001, sqrt(h / 100000) * (floors - 1));
    const i = x | 0, j = y | 0, u = x - i, v = y - j, a = (j * angles + i) * 3, b = a + angles * 3;
    for (let c = 0; c < 3; c++) {
      seen[c] = set * ((reach[a + c] * (1 - u) + reach[a + 3 + c] * u) * (1 - v) + (reach[b + c] * (1 - u) + reach[b + 3 + c] * u) * v);
    }
    return seen;
  }

  // walk along a ray and hand every step to the caller. returns where it meets the earth.
  function walk(h, rise, steps, visit) {
    const r = ground + h, b = r * rise, inside = b * b - r * r;
    const hit = rise < 0 ? inside + ground * ground : -1;
    const far = hit >= 0 ? -b - sqrt(hit) : -b + sqrt(max(0, inside + top * top));
    const through = [1, 1, 1];
    let last = 0;
    for (let i = 1; i <= steps; i++) {
      const t = far * (i / steps) ** 2, dt = t - last, m = last + dt * 0.45;
      last = t;
      const p = sqrt(r * r + m * m + 2 * r * m * rise), y = max(0, p - ground);
      const air = exp(-y / 8000), haze = exp(-y / hazeHeight), layer = max(0, 1 - abs(y - 25000) / 15000);
      visit(m, p, y, air, haze, dt, through);
      for (let c = 0; c < 3; c++) through[c] *= exp(-(rayleigh[c] * air + thick * haze + ozone[c] * layer) * dt);
    }
    return hit >= 0 ? far : 0;
  }

  // light that has bounced in the air more than once comes from everywhere alike.
  const layers = 10, sides = 32, again = new Float32Array(layers * sides * 3);
  for (let j = 0; j < layers; j++) for (let i = 0; i < sides; i++) {
    const h = 60000 * (j / (layers - 1)) ** 2, high = -0.35 + (1.35 * i) / (sides - 1), flat = sqrt(max(0, 1 - high * high));
    const once = [0, 0, 0], kept = [0, 0, 0], rays = 6, turns = 4;
    for (let k = 0; k < rays; k++) for (let q = 0; q < turns; q++) {
      const rise = 1 - (2 * k + 1) / rays, out = sqrt(1 - rise * rise) * cos(((q + 0.5) * PI) / turns);
      let through = [1, 1, 1];
      const end = walk(h, rise, 10, (m, p, y, air, haze, dt, now) => {
        const s = sunAt(min(y, 99999), ((ground + h + m * rise) * high + m * out * flat) / p);
        for (let c = 0; c < 3; c++) {
          const share = (rayleigh[c] * air + sends * thick * haze) * dt * now[c];
          once[c] += (share * s[c]) / (4 * PI);
          kept[c] += share;
        }
        through = now;
      });
      // the earth below sends a part of its light back up.
      if (end) {
        const facing = max(0, ((ground + h + end * rise) * high + end * out * flat) / ground), s = sunAt(0, facing);
        for (let c = 0; c < 3; c++) once[c] += (through[c] * s[c] * facing * 0.22) / PI;
      }
    }
    const count = rays * turns;
    for (let c = 0; c < 3; c++) again[(j * sides + i) * 3 + c] = once[c] / count / (1 - min(0.95, kept[c] / count));
  }
  const more = [0, 0, 0];
  function bounced(h, high) {
    const y = min(layers - 1.001, sqrt(min(1, h / 60000)) * (layers - 1)), x = min(sides - 1.001, max(0, ((high + 0.35) / 1.35) * (sides - 1)));
    const i = x | 0, j = y | 0, u = x - i, v = y - j, a = (j * sides + i) * 3, b = a + sides * 3;
    for (let c = 0; c < 3; c++) more[c] = (again[a + c] * (1 - u) + again[a + 3 + c] * u) * (1 - v) + (again[b + c] * (1 - u) + again[b + 3 + c] * u) * v;
    return more;
  }

  // the sky over a place, for a sun with this sine above the horizon. columns run from the
  // side of the sun to the far side, rows from the horizon to the zenith. the fourth number
  // is the haze that lights up around the sun, still without its shape.
  function dome(high, h, table, from = 0, to = rows) {
    const flat = sqrt(max(0, 1 - high * high));
    for (let j = from; j < to; j++) {
      const rise = max(0.0008, (j / (rows - 1)) ** 2), level = sqrt(1 - rise * rise);
      for (let i = 0; i < columns; i++) {
        const side = 1 - (2 * i) / (columns - 1), towards = side * level * flat + rise * high;
        const lobe = (3 / (16 * PI)) * (1 + towards * towards), sum = [0, 0, 0];
        let glow = 0;
        walk(h, rise, 18, (m, p, y, air, haze, dt, through) => {
          const local = ((ground + h + m * rise) * high + m * level * side * flat) / p;
          const s = sunAt(min(y, 99999), local), b = bounced(y, local);
          for (let c = 0; c < 3; c++) {
            const a = rayleigh[c] * air, out = a + thick * haze;
            // what this step sends, less what it takes away on the way out of itself.
            const share = (through[c] * (1 - exp(-out * dt))) / max(out, 1e-12);
            sum[c] += share * (a * lobe * s[c] + (a + sends * thick * haze) * b[c]);
            if (c === 1) glow += share * sends * thick * haze * s[c];
          }
        });
        table.set([sum[0], sum[1], sum[2], glow], (j * columns + i) * 4);
      }
    }
    return table;
  }
  return { dome, sunAt };
}

// haze throws light forwards: a bright patch around the sun in a wide, faint glow.
const throws = (g, c) => (1 - g * g) / (4 * PI * (1 + g * g - 2 * g * c) ** 1.5);
export const lobe = (c) => 0.75 * throws(0.76, c) + 0.25 * throws(0.2, c);

// what a white matte surface sends back from this sky when it faces up, towards the side
// of the sun and away from it.
export function gather(table, high, tint) {
  const flat = sqrt(max(0, 1 - high * high)), sums = { up: [0, 0, 0], near: [0, 0, 0], far: [0, 0, 0] };
  const n = 20, m = 20, weight = (2 * PI) / (n * m) / PI;
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) {
    const rise = (j + 0.5) / n, level = sqrt(1 - rise * rise), side = cos(((i + 0.5) / m) * PI), x = side * level;
    const u = (0.5 - 0.5 * side) * (columns - 1), v = sqrt(rise) * (rows - 1), a = min(columns - 2, u | 0), b = min(rows - 2, v | 0);
    const s = u - a, t = v - b, k = (b * columns + a) * 4, l = k + columns * 4;
    const read = (c) => (table[k + c] * (1 - s) + table[k + 4 + c] * s) * (1 - t) + (table[l + c] * (1 - s) + table[l + 4 + c] * s) * t;
    const glow = read(3) * lobe(x * flat + rise * high);
    for (let c = 0; c < 3; c++) {
      const light = (read(c) + glow * tint[c]) * weight;
      sums.up[c] += light * rise;
      sums.near[c] += light * max(0, x);
      sums.far[c] += light * max(0, -x);
    }
  }
  return sums;
}

// the sky along a ray, for the dome itself and for the small picture that everything else
// mirrors.
export const dome = `
  #include <common>
  #include <light>
  ${cloudsAlong}

  // the table through a soft filter. straight lines between its points would show as rings.
  vec4 softTable(vec2 at) {
    vec2 size = vec2(${columns}., ${rows}.), p = at * size - .5, i = floor(p), f = p - i, g = 1. - f;
    vec2 a = g * g * g / 6., d = f * f * f / 6., b = 2. / 3. - f * f * (1. - .5 * f), c = 1. - a - b - d;
    vec2 low = a + b, high = c + d, m = (i - .5 + b / low) / size, n = (i + 1.5 + d / high) / size;
    return low.y * (low.x * textureLod(skyTable, m, 0.) + high.x * textureLod(skyTable, vec2(n.x, m.y), 0.))
      + high.y * (low.x * textureLod(skyTable, vec2(m.x, n.y), 0.) + high.x * textureLod(skyTable, n, 0.));
  }

  // one star in a few cells of a cube around the eye, most of them faint.
  vec3 starsAlong(vec3 ray) {
    vec3 a = abs(ray);
    float most = max(a.x, max(a.y, a.z));
    int side = a.x == most ? 0 : a.y == most ? 1 : 2;
    vec2 q = (side == 0 ? ray.yz : side == 1 ? ray.xz : ray.xy) * 40. / most, cell = floor(q);
    float face = float(side) + (ray[side] < 0. ? 3. : 0.);
    vec3 dice = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9))) + 7.7 * face) * 43758.547);
    if (dice.x > .11) return vec3(0.);
    // measure across the sky and not across the cube, so that every star is round.
    vec3 p = vec3((cell + .2 + .6 * dice.yz) / 40., sign(ray[side])), star = side == 0 ? p.zxy : side == 1 ? p.xzy : p;
    float size = max(.0009, 1.1 * length(fwidth(ray)));
    return (.02 + .9 * pow(dice.x * 9., 9.)) * (1. - smoothstep(0., size, distance(ray, normalize(star)))) * mix(vec3(1., .82, .66), vec3(.75, .87, 1.), dice.y);
  }

  // everything in the sky but the heaped clouds. height is how far the eye stands above the
  // ground.
  vec3 openSky(vec3 ray, highp float height) {
    vec4 s = softTable(skySpot(ray));
    float facing = dot(ray, sun);
    vec3 sky = s.rgb + s.a * glowAround(facing) * sunGlow;
    if (ray.y > 0.) {
      highp vec2 above = cameraPosition.xz + ray.xz * heightAlong(ray.y, 9000.) + cloudDrift * 1.6;
      vec4 wide = textureLod(cloudShape, above / 90000., 0.);
      // thin streaks of ice in a part of the sky, far above the other clouds and bent by the wind.
      float ice = smoothstep(.45, 1., textureLod(cloudShape, above / 33000. + .035 * wide.rg, 0.).a);
      ice *= smoothstep(.4, .7, wide.g) * smoothstep(.02, .2, ray.y) * (1. - overcast);
      sky += ice * (cloudSun * (.035 + .3 * pow(max(0., facing), 8.)) + .06 * cloudShade);
      // a closed sky still shows its layers.
      if (overcast > 0.) {
        highp vec2 near = cameraPosition.xz + ray.xz * heightAlong(ray.y, 2400.) + cloudDrift * .6;
        sky *= 1. + overcast * ((textureLod(cloudShape, near / 14000., 1.).r + .6 * textureLod(cloudShape, near / 31000., 0.).r) * .62 - .36);
      }
      // the stars that the lamps of the city leave over.
      if (lamplight > .5) sky += starsAlong(ray) * (lamplight * 2. - 1.) * (1. - overcast) * smoothstep(.05, .5, ray.y);
      // from a street the foot of the sky lies behind the mist.
      float mist = exp(-airLow * ${mistHeight}. * exp(-height / ${mistHeight}.) / max(ray.y, .001));
      if (mist < .98) {
        vec4 edge = textureLod(skyTable, skySpot(vec3(ray.x, 0., ray.z)), 0.);
        sky = mix(edge.rgb + edge.a * glowAround(facing) * sunGlow, sky, mist);
      }
    } else {
      // whatever lies beyond the last piece of land.
      highp float far = height / max(-ray.y, 1e-4);
      sky = mix(sky, skyBelow * vec3(.8, .95, .9), passes(far, height, 0.));
    }
    return sky;
  }
  vec3 wholeSky(vec3 ray, highp float height, int steps, float jitter) {
    vec4 cloud = cloudsAlong(ray, height, steps, jitter) * (1. - smoothstep(.4, .9, overcast));
    return openSky(ray, height) * (1. - cloud.a) + cloud.rgb;
  }
`;

// a day outside is a hundred thousand times brighter than a night, and an eye or a camera
// follows most of that. this is how much brighter than at noon everything counts, so that
// all light stays near one. at noon a white wall in the sun sends back 2.1.
const wall = 2.1, brightest = 2150;
const weight = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const mix = (a, b, t) => a + (b - a) * t;

export function createSky(renderer) {
  const pattern = cloudPattern(renderer);
  light.cloudHigh.value = place.cloudHigh ?? 1750;
  // each city starts with a pattern that leaves its first minutes in the sun.
  light.cloudDrift.value.set(...(place.cloudStart ?? [6600, 900]));
  const values = new Float32Array(columns * rows * 4), halves = new Uint16Array(values.length);
  const table = new T.DataTexture(halves, columns, rows, undefined, T.HalfFloatType);
  table.magFilter = table.minFilter = T.LinearFilter;
  const picture = new T.WebGLRenderTarget(512, 256, {
    type: T.HalfFloatType, depthBuffer: false, generateMipmaps: true, wrapS: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter,
  });
  light.skyTable.value = table;
  light.skyPicture.value = picture.texture;
  const triangle = new T.BufferGeometry();
  triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const paint = new T.Mesh(triangle, new T.ShaderMaterial({
    uniforms: { ...light },
    depthTest: false,
    depthWrite: false,
    vertexShader: "varying vec2 at;\nvoid main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `
      ${dome}
      varying vec2 at;
      void main() {
        float turn = (at.x - .5) * 6.2831853, high = (at.y - .5) * 3.1415927;
        gl_FragColor = vec4(min(wholeSky(vec3(cos(high) * cos(turn), sin(high), cos(high) * sin(turn)), 2., 20, .5), vec3(60.)), 1.);
      }`,
  }));
  paint.frustumCulled = false;
  const flat = new T.Camera();
  const clean = atmosphere(place.haze ?? 0.5e-4);

  // the clear sky depends on the height of the sun alone, and one table of it takes some
  // milliseconds. keep one for every step of this many degrees and blend the two around the
  // sun. a day passes in minutes, so the next one grows by a few rows in each frame.
  const step = (1.5 * PI) / 180, kept = new Map();
  function grow(k, more = rows) {
    let sky = kept.get(k);
    if (!sky) kept.set(k, (sky = { table: new Float32Array(values.length), done: 0 }));
    if (sky.done < rows) clean.dome(Math.sin(k * step), 2, sky.table, sky.done, (sky.done = min(rows, sky.done + more)));
    return sky.table;
  }
  let was = 0;
  function clearSky(high) {
    const at = Math.asin(max(-0.35, high)) / step, k = Math.floor(at + 1e-6), t = max(0, at - k), a = grow(k);
    if (t < 1e-3) values.set(a);
    else {
      const b = grow(k + 1);
      for (let i = 0; i < values.length; i++) values[i] = a[i] + (b[i] - a[i]) * t;
    }
    was = at;
  }

  // work everything out from where the sun stands and from what the weather holds back. the
  // eye cannot see a smaller change than these, and each one costs a part of a frame.
  const last = [9, 9, 9, 9, 9, 9], least = [8e-4, 5e-4, 8e-4, 0.004, 0.01, 0.01], drawn = new T.Vector2();
  function update() {
    const { x, y: high, z } = light.sun.value;
    const cover = light.overcast.value, rain = light.wetness.value, snow = light.snowfall.value;
    const next = [x, high, z, cover, rain, snow];
    if (!next.some((v, i) => abs(v - last[i]) > least[i] || (v !== last[i] && v % 1 === 0))) {
      const at = Math.asin(max(-0.35, high)) / step;
      if (at !== was) grow(Math.floor(at) + (at > was ? 2 : -1), 2);
      if (drawn.distanceToSquared(light.cloudDrift.value) > 3600) draw();
      return;
    }
    next.forEach((v, i) => (last[i] = v));
    clearSky(high);
    // after sunset an eye sees less red in the weak light.
    const dusk = min(1, max(0, (0.05 - high) / 0.09));
    for (let k = 0; k < values.length; k += 4) {
      values[k] *= 1 - 0.6 * dusk;
      values[k + 1] *= 1 - 0.18 * dusk;
    }
    const sun = [...clean.sunAt(2, high)], aloft = [...clean.sunAt(1800, high)];
    // the haze around the sun has the colour of the sun behind it.
    const tint = aloft.map((c) => c / max(aloft[1], 1e-6));
    const open = gather(values, high, tint);

    // clouds let a part of all that light through, and it comes from everywhere alike.
    const passes = mix(0.3, 0.2, rain) * mix(1, 1.6, snow);
    const grey = [0.95, 0.985, 1.05].map((c, i) => c * passes * (open.up[i] * 0.6 + weight(open.up) * 0.4 + (weight(sun) * max(0, high)) / PI));
    const clear = 1 - cover, direct = clear ** 3;
    for (let j = 0; j < rows; j++) {
      const rise = (j / (rows - 1)) ** 2;
      for (let i = 0; i < columns; i++) {
        const k = (j * columns + i) * 4;
        for (let c = 0; c < 3; c++) values[k + c] = values[k + c] * clear + (grey[c] * cover * 9 * (1 + 2 * rise)) / 21;
        values[k + 3] *= direct;
      }
    }
    // a white matte surface under this sky, for each side it can look to.
    const up = open.up.map((c, i) => c * clear + grey[i] * cover);
    const near = open.near.map((c, i) => c * clear + grey[i] * cover * 0.396), far = open.far.map((c, i) => c * clear + grey[i] * cover * 0.396);
    const beam = sun.map((c) => (c * direct) / PI);

    // the eye follows the light of the hour, but not all the way.
    const flatSun = sqrt(max(0, 1 - high * high)), level = PI * (weight(up) + 0.5 * weight(beam) * (max(0, high) + (high > 0 ? flatSun : 0)));
    // a dull day looks duller than the numbers of a camera.
    const key = min(brightest, (0.65 / level) ** 0.85 * mix(1, mix(0.84, 0.7, rain), cover)), scale = wall * PI * key * (1 - 0.5 * dusk);
    // lamps gain on the day as fast as the eye opens.
    const night = sqrt(key / brightest);

    // the lamps of the city light the air above it, and the clouds more.
    const glow = [1, 0.8, 0.62].map((c) => c * 0.055 * night * night * mix(1, 1.8, cover));
    for (let k = 0; k < values.length; k += 4) {
      const rise = (Math.floor(k / 4 / columns) / (rows - 1)) ** 2, low = exp(-5 * rise);
      for (let c = 0; c < 3; c++) halves[k + c] = T.DataUtils.toHalfFloat(min(60000, values[k + c] * scale + glow[c] * low + [0.008, 0.014, 0.034][c] * night * night));
      halves[k + 3] = T.DataUtils.toHalfFloat(min(60000, values[k + 3] * scale));
    }
    table.needsUpdate = true;

    const set = (name, value) => light[name].value.setRGB(...[0, 1, 2].map(value));
    set("sunlight", (c) => beam[c] * scale);
    set("sunGlow", (c) => 0.62 * tint[c]);
    const above = up.map((c, i) => c * scale + [0.125, 0.145, 0.205][i] * night * night);
    // at night the pavement under the lamps lights the walls and the trees from below.
    const lamps = [0.16, 0.125, 0.085].map((c) => c * night * min(1, max(0, (0.12 - high) / 0.1)));
    const lit = beam.map((c, i) => c * scale * max(0, high) + above[i]);
    const earth = mix(0.17, 0.62, snow), below = lit.map((c, i) => c * earth * [1.03, 1, 0.94][i] + 0.8 * lamps[i]);
    set("skyAbove", (c) => above[c]);
    set("skyBelow", (c) => below[c]);
    set("skySide", (c) => ((near[c] + far[c] - up[c]) / 2) * scale);
    set("skyTilt", (c) => ((near[c] - far[c]) / 2) * scale);
    // walls send back about a third of what they get. only their tops stand in the sun, so
    // the light down in a street is nearly neutral. a low sun meets them squarely, and for an
    // hour the golden walls light the street.
    const reached = (0.18 + 0.14 * exp(-(((high - 0.16) / 0.1) ** 2))) * min(1, max(0, high) * 4);
    set("streetLight", (c) => 0.36 * [1.01, 1, 0.98][c] * (0.62 * above[c] + 0.4 * below[c] + reached * beam[c] * scale) + 0.6 * lamps[c]);
    set("cloudSun", (c) => (aloft[c] / PI) * scale * direct);
    set("cloudShade", (c) => (0.75 * up[c] + 0.12 * beam[c] * max(0, high)) * scale + 0.03 * glow[c] * 20);
    light.lamplight.value = night * min(1, max(0, (0.12 - high) / 0.1));
    // mornings and evenings are misty.
    const damp = 1 + 0.7 * exp(-(((high - 0.04) / 0.15) ** 2));
    light.airLow.value = mix((place.mist ?? 2.5e-4) * damp, mix(mix(3e-4, 5e-4, rain), 7e-4, snow), cover);
    light.cloudAmount.value = (place.clouds ?? 0.56) * clear + 0.9 * (cover > 0.4 ? cover : 0);
    light.airThick.value = mix(place.haze ?? 0.5e-4, mix(mix(1.6e-4, 6e-4, rain), 1.2e-3, snow), cover);
    light.airNear.value = 900 * min(1, max(0, (0.42 - high) / 0.25));

    draw();
  }
  function draw() {
    drawn.copy(light.cloudDrift.value);
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(picture);
    renderer.render(paint, flat);
    renderer.setRenderTarget(target);
  }
  return {
    update,
    // the clouds in the picture need their pattern first.
    prepare(pass) {
      pass([pattern.mesh], pattern.draw);
      pass([paint], draw);
    },
    dispose() {
      table.dispose();
      picture.dispose();
      pattern.dispose();
      triangle.dispose();
      paint.material.dispose();
    },
  };
}
