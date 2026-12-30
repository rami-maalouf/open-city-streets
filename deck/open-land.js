// land that nobody paved: sand, earth and gravel, and the weeds on it. see scene/land.py.
import { worldPoint } from "./air.js";
import { place } from "./location.js";
import { scanned, variation } from "./street-finish.js";
import { scanCode } from "./street-look.js";
import { num, vec } from "./street-surface.js";
import { Color } from "./three.js";

// the light that dry and trodden ground sends back, and how much more grows on it than elsewhere. a
// desert has sand, a dry coast has dust, and the other cities have gravel.
const soils = {
  "dubai-drive": { dry: [0.47, 0.36, 0.235], trodden: [0.32, 0.235, 0.148], weeds: [0.17, 0.165, 0.075], wild: -0.22 },
  "beirut-drive": { dry: [0.33, 0.265, 0.185], trodden: [0.19, 0.148, 0.1], weeds: [0.19, 0.185, 0.075], wild: 0.03 },
};
const gravel = { dry: [0.225, 0.2, 0.168], trodden: [0.118, 0.101, 0.08], weeds: [0.13, 0.17, 0.055], wild: 0.03 };

// the turf of a lawn or a park, seen from any distance. wide shades and a second, turned copy hide where its
// picture ends.
const tended = `
  vec3 tended(sampler2D turf, vec2 at) {
    float high = smoothstep(.03, .3, max(fwidth(at.x), fwidth(at.y))), wide = streetNoise(at * .037 + 2.), patches = streetNoise(at.yx * .12);
    vec3 blades = mix(texture2D(turf, at / 5.).rgb, texture2D(turf, mat2(.83, -.56, .56, .83) * at * .047).rgb, .35 + .4 * high);
    return blades * (.78 + .28 * wide + .14 * patches) * mix(vec3(.86, .9, 1.02), vec3(1.05, .97, .82), .45 * smoothstep(.4, 1., patches));
  }`;
export function lawn(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${variation}\n${tended}`)
    .replace("#include <map_fragment>", `diffuseColor.rgb *= tended(map, ${worldPoint}.xz);`);
}

// what nobody tends: `land` is its soil, and `green` says where weeds with these `blades` cover it. it needs
// `grown`, the share of the ground below the weeds.
function untended() {
  const { dry, trodden, weeds, wild } = soils[place.key] ?? gravel;
  return `
    vec2 at = ${worldPoint}.xz;
    float pixel = max(fwidth(at.x), fwidth(at.y)), near = 1. - smoothstep(.03, .16, pixel);
    // wide shapes first, so the pictures of the stones do not repeat to the horizon.
    float wide = streetNoise(at * .031 + 5.), patches = streetNoise(at * .13), mottle = streetNoise(at.yx * .71 + 9.);
    vec3 stones = scan(WORN, at / 1.7), pebbles = scan(WORN, at.yx / .61);
    float years = .5 * (scan(WEAR, at.yx / 13.).b + scan(WEAR, mat2(.83, -.56, .56, .83) * at / 41.).b);
    float fine = mix(.5, streetNoise(at * 2.7), 1. - smoothstep(.1, .45, pixel));
    float worn = .25 * wide + .25 * patches + .3 * mottle + .2 * fine + .8 * (years - .5);
    // two wheels of a lorry leave two tracks, and they bend with the land.
    float across = dot(at, vec2(.8, .6)) + 11. * wide + 1.2 * patches, lane = abs(fract(across / 31.) - .5) * 31.;
    float tracks = (1. - smoothstep(.17, .3, abs(lane - .95) + .12 * (mottle - .5))) * smoothstep(.3, .5, patches) * (1. - smoothstep(.12, .5, pixel));
    worn = max(.8 * smoothstep(.2, .85, worn), tracks);
    float rough = clamp(stones.b * stones.b * 4., .5, 1.7) * mix(1., clamp(pebbles.b * pebbles.b * 4., .45, 2.1), near);
    vec3 land = mix(${vec(dry)}, ${vec(trodden)}, worn) * mix(1., rough, .75);
    // what grows stands in tufts, closer together where water stays.
    vec3 blades = texture2D(turf, at * .37).rgb;
    float tufts = mix(.5, fine * .6 + streetNoise(at * 7.3 + 3.) * .4, 1. - smoothstep(.1, .45, pixel));
    float grows = .3 * wide + .25 * patches + .45 * tufts + .5 * (blades.g - .35) - .5 * tracks + ${num(wild)};
    float green = smoothstep(-.035, .035, grows + grown - 1.);
    vec3 weeds = ${vec(weeds)} * (.35 + 1.9 * blades.g);`;
}
const stony = `#include <normal_fragment_begin>
  vec2 lean = (stones.rg + pebbles.gr - 1.) * near * (1. - green);
  normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, 0., -lean.y));`;

// grown is a number of the material, because materials with the same text share one program.
export const openLand = (turf, grown) => ({
  onBeforeCompile(shader) {
    Object.assign(shader.uniforms, scanned, { turf: { value: turf }, grown: { value: grown } });
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2D turf;\nuniform float grown;\n${scanCode}\n${variation}`)
      .replace("#include <map_fragment>", `${untended()}\n    diffuseColor.rgb = mix(land, weeds, green);`)
      .replace("#include <normal_fragment_begin>", stony);
  },
  roughness: 0.95,
});

// where a ground ends. there is no line: sand and stones thin out over the paving, and grass ends in tufts with
// bare soil before them. in the place of a picture it has the number of its kind, see VERGES in scene/land.py, and
// how deep inside the ground a point lies, from nought to one.
export const verge = (turf, colour) => ({
  map: turf,
  onBeforeCompile(shader) {
    Object.assign(shader.uniforms, scanned, { turf: { value: turf } });
    const { r, g, b } = new Color(colour);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform sampler2D turf;\n${scanCode}\n${variation}\n${tended}`)
      .replace("#include <map_fragment>", `
    float kind = floor(vMapUv.x + .5), grown = kind < .5 ? .36 : .56;
    ${untended()}
    float ragged = mix(.5, .45 * streetNoise(at * 1.3 + 4.) + .3 * streetNoise(at * 4.7) + .25 * streetNoise(at * 15.), 1. - smoothstep(.04, .3, pixel));
    float deep = vMapUv.y - .5 * ragged, share = smoothstep(-.05, .3, deep);
    vec3 mown = tended(turf, at);
    diffuseColor.rgb = mix(land, weeds, green);
    if (kind > 2.5) {
      // the broken stones of a railway.
      diffuseColor.rgb = vec3(.105, .098, .09) * (.6 + .5 * patches) * clamp(stones.b * stones.b * 4.6, .35, 2.1) * mix(1., clamp(pebbles.b * pebbles.b * 4., .4, 2.1), near);
      green = 0.;
    } else if (kind > 1.5) {
      float grass = smoothstep(.04, .12, deep + .3 * (blades.g - .35));
      diffuseColor.rgb = mix(${vec(soils[place.key]?.trodden ?? gravel.trodden)} * mix(1., rough, .75), ${vec([r, g, b])} * mown, grass);
      share = smoothstep(-.02, .04, deep);
      green = grass;
    }
    if (share < 1. && grain(gl_FragCoord.xy) >= share) discard;`)
      .replace("#include <normal_fragment_begin>", stony);
  },
  roughness: 0.95,
});

// 2.6 metres of a railway: broken stones, four sleepers and two rails that shine where the wheels run.
export const track = (canvasMap, randomStream) => ({
  map: canvasMap(256, 256, (ctx, w, h) => {
    const rand = randomStream(612), grey = (light, warm = 0) => `rgb(${light + warm},${light + warm * 0.4},${light - warm})`;
    ctx.fillStyle = grey(78, 4);
    ctx.fillRect(0, 0, w, h);
    const stones = (count, from, to) => {
      for (let i = 0; i < count; i++) {
        const size = 2 + rand() * 4;
        ctx.fillStyle = grey(44 + rand() * 88, 2 + rand() * 6);
        ctx.fillRect(rand() * w, from + rand() * (to - from), size, size * (0.6 + rand() * 0.6));
      }
    };
    stones(3600, 0, h);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = grey(34 + rand() * 18, 7);
      ctx.fillRect(((i + 0.3) * w) / 4, h * 0.13, w * 0.095, h * 0.74);
    }
    // some stones lie on the sleepers.
    stones(260, h * 0.13, h * 0.87);
    for (const side of [-1, 1]) {
      const y = h * (0.5 + (side * 0.7175) / 3.4);
      for (const [wide, colour] of [[15, "rgba(16,13,10,.8)"], [10, grey(70, 20)], [5.6, grey(214, 3)]]) {
        ctx.fillStyle = colour;
        ctx.fillRect(0, y - wide / 2, w, wide);
      }
    }
  }),
  roughness: 0.9,
});
