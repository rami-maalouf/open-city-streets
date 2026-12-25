// one water for the lake, the sea, the gulf, the bay and the rivers. it knows what lies
// below it, the wind, the sun and the sky, and reads one small picture of waves.
import * as T from "./three.js";
import { light } from "./air.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

// a square of wind waves that repeats. red and green hold the slope and blue its square, so
// the coarser copies still know how rough the water is where its waves are too small to see. it comes
// in short steps, see pace.js.
function* waves(size = 256) {
  const south = new Float32Array(size * size),
    west = new Float32Array(size * size);
  let seed = 11;
  const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 56; n++) {
    // the wind blows along the diagonal, and short waves run in more directions than long ones.
    const long = 3 * 1.055 ** n,
      turn = 0.75 + (luck() + luck() + luck() - 1.5) * (0.7 + n / 56),
      a = Math.round(long * Math.cos(turn)),
      b = Math.round(long * Math.sin(turn)),
      step = (2 * Math.PI) / size,
      c = Math.cos(b * step),
      s = Math.sin(b * step),
      share = Math.hypot(a, b) ** -0.45;
    let start = 2 * Math.PI * luck();
    for (let i = 0, k = 0; i < size; i++, start += a * step) {
      let x = Math.cos(start) * share,
        y = Math.sin(start) * share;
      for (let j = 0; j < size; j++, k++) {
        south[k] += a * x;
        west[k] += b * x;
        [x, y] = [x * c - y * s, x * s + y * c];
      }
    }
    yield;
  }
  const scale = Math.sqrt((2 * size * size) / south.reduce((sum, v, k) => sum + v * v + west[k] * west[k], 0));
  const pixels = new Uint8Array(size * size * 4);
  for (let k = 0; k < size * size; k++) {
    const a = south[k] * scale,
      b = west[k] * scale;
    pixels.set([127.5 + 32 * a, 127.5 + 32 * b, 16 * (a * a + b * b), 255], 4 * k);
  }
  const map = new T.DataTexture(pixels, size, size);
  Object.assign(map, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter });
  Object.assign(map, { generateMipmaps: true, anisotropy: 4, needsUpdate: true });
  return map;
}

// `chop` is the wind on the open water and `surf` the height of the waves that reach the shore.
export const sea = {
  waveMap: { value: null },
  seaTime: { value: 0 },
  chop: { value: 1 },
  surf: { value: 0.5 },
};
export function* openWater({ chop, surf }) {
  sea.waveMap.value ??= yield* waves();
  sea.chop.value = chop;
  sea.surf.value = surf;
}
export function moveWater(now) {
  if (!calm.matches) sea.seaTime.value = (now / 1000) % 3600;
}

T.ShaderChunk.water = `
  uniform sampler2D waveMap;
  uniform highp float seaTime;
  uniform float chop, surf;
  // the slope of the waves of one size, and the share of it that is too small to see.
  vec3 ripple(highp vec2 at, vec2 drift, float steep) {
    vec3 wave = texture2D(waveMap, at + drift * seaTime, .6).xyz;
    vec2 slope = (wave.xy * 255. - 127.5) / 32.;
    return vec3(slope * steep, steep * steep * max(0., wave.z * 255. / 16. - dot(slope, slope)));
  }
  // light from a stretch of water. \`below\` is the colour that comes up through it, \`shore\`
  // the way to the land in metres, \`wide\` is nought in a harbour and one at sea, and \`reach\`
  // the share of the sun that comes to this place.
  vec3 water(vec3 world, vec3 below, float shore, float wide, float reach) {
    highp vec3 way = cameraPosition - world;
    vec3 eye = normalize(way);
    float free = chop * mix(.3, 1., wide), swell = surf * wide;
    vec3 small = ripple(world.xz / 11., vec2(-.05, -.034), .085 * free),
      middle = ripple(world.zx / 47. + .3, vec2(-.021, -.026), .06 * free),
      large = ripple(world.xz / 231., vec2(-.009, -.012), .045 * free);
    vec2 slope = small.xy + middle.yx + large.xy;
    float rough = small.z + middle.z + large.z + .0012, spread = sqrt(rough);
    vec3 up = normalize(vec3(-slope.x, 1., -slope.y));
    float facing = clamp(dot(up, eye), .02, 1.);
    // a rough sea turns some of its faces to the eye, so towards the horizon it mirrors less,
    // and what it mirrors is the sky high above.
    float mirror = .02 + .98 * pow(1. - facing, 5. * exp(-2.69 * spread)) / (1. + 22.7 * pow(spread, 1.5));
    vec3 ray = reflect(-eye, up);
    ray.y = abs(ray.y) + 1.6 * spread;
    vec3 lit = skyLight(normalize(ray)) * mirror;
    float day = max(0., sun.y);
    lit += below * (1. - mirror) * (ambient(vec3(0., 1., 0.)) + sunlight * day * reach);
    // the sun shines back from every face that is turned the right way.
    vec3 between = normalize(eye + sun);
    if (sun.y > 0. && between.y > .1) {
      vec2 miss = -between.xz / between.y - slope;
      float glint = exp(-dot(miss, miss) / rough) / rough, tilt = between.y * between.y;
      float skin = .02 + .98 * pow(1. - max(0., dot(between, eye)), 5.);
      lit += sunlight * reach * min(60., glint * skin / (4. * max(.06, eye.y) * tilt * tilt));
    }
    // foam: a line that comes and goes at the edge, and low breakers that run in.
    float near = 1. - smoothstep(0., 90. * swell + 4., shore);
    if (near > 0. && swell > .02) {
      float lace = texture2D(waveMap, world.xz / 17. + seaTime * .004).x + texture2D(waveMap, world.zx / 6.3 - seaTime * .006).y - 1.;
      float roll = fract(shore / 26. + seaTime * .055 + large.x * 3. + .4 * lace);
      float foam = smoothstep(.35, 1., near * near * (.35 + swell) * pow(roll, 5.) * 1.9 + .9 * lace * near)
        + 1. - smoothstep(0., 3. + 5. * swell * (.5 + .5 * sin(seaTime * .35 + dot(world.xz, vec2(.013, .019)))), shore + 5. * lace);
      // from close by it is a net with holes, and only the thick foam at the edge is nearly closed.
      highp float away = length(way);
      float close = 1. - smoothstep(30., 120., away);
      if (close > 0.) {
        float level = log2(max(1., away * .09 / max(.12, eye.y)));
        float net = textureLod(waveMap, world.xz / 2.3 + .12 * lace, level).x + textureLod(waveMap, world.zx / .83 - .2 * lace, level + 1.5).y - 1.;
        foam *= mix(1., smoothstep(-.09, .13, net + .22 * (min(1., foam) - .62)), close);
      }
      lit = mix(lit, vec3(.62) * (ambient(vec3(0., 1., 0.)) + sunlight * day * reach), min(.85, foam) * min(1., 1.6 * swell));
    }
    return lit;
  }
`;
