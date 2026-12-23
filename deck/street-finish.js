// the road, worked out in every pixel from the map of the streets and the list of what
// lies on them. there is no mesh for a seam, a repair or a line, so a road costs the
// same with all of them, and they thin out by themselves where a pixel covers more
// ground than they do.
import * as T from "./three.js";
import { light } from "./air.js";
import { worldPoint } from "./lean.js";
import { place } from "./location.js";
import { byCell, cellSize, mapSize, roadRows, streetCode, streetMap } from "./street-map.js";
import { cities, eachWork, section, touch, workCode } from "./street-surface.js";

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
  const cells = byCell(roadRows(roads)), corner = street.streetCorner.value;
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

// a city writes only its own works into the shader.
const look = (city) => `
  uniform sampler2D streetWorn, streetSmooth, streetConcrete, streetWear;

  // how much of a pixel an edge or a stripe covers, from the metres inside it.
  float cover(float inside, float size, float px) { return clamp(inside + px * .5, 0., min(size, px)) / px; }
  float stripe(float off, float wide, float px) { return cover(wide * .5 - abs(off), wide, px); }
  float painted(float x, float every, float wide) { float e = x / every; return floor(e) * wide + min(fract(e) * every, wide); }
  float stripes(float x, float every, float wide, float px) {
    return (painted(x + px * .5, every, wide) - painted(x - px * .5, every, wide)) / px;
  }

  struct Look { vec3 colour; float rough, metal; vec2 lean; };

  Look lookAt(vec3 world) {
    vec2 at = world.xz, gx = dFdx(at), gy = dFdy(at);
    Street street = streetAt(at);
    vec2 side = vec2(-street.way.y, street.way.x);
    vec2 px = vec2(abs(dot(gx, street.way)) + abs(dot(gy, street.way)), abs(dot(gx, side)) + abs(dot(gy, side))) + 1e-4;
    float near = 1. - smoothstep(.05, .16, max(length(gx), length(gy)));

    float laneWide = 2. * street.wide / float(street.lanes);
    float edge = street.aside + street.wide;
    int lane = clamp(int(floor(edge / laneWide)), 0, street.lanes - 1);
    float off = edge - (float(lane) + .5) * laneWide;
    float open = cover(min(street.along - street.lines.x, street.lines.y - street.along), 1e3, px.x);

    vec3 wear = texture2D(streetWear, at / 5.3).rgb, years = texture2D(streetWear, at.yx / 37.).rgb;
    vec3 worn = texture2D(streetWorn, at / 1.7).rgb;

    // each section went down in its own year.
    float stage = street.along / ${section}.;
    uint past = dice(street.number, int(floor(stage)) * 16 + 15);
    float age = float(past & 255u) / 255., fresh = smoothstep(.8, .82, age);
    vec3 colour = mix(vec3(.118, .114, .105) * (.86 + .3 * fract(age * 7.)), vec3(.06, .06, .062), fresh);
    colour *= .94 + .12 * float(dice(street.number, lane + 77) & 255u) / 255.;
    float rough = mix(.86, .78, fresh), metal = 0.;
    colour *= .8 + .4 * years.b;
    colour *= 1. - .3 * smoothstep(.5, .95, wear.g) * smoothstep(.3, .7, years.g);

    // tyres polish two bands and drop their oil between them, most of all where they wait.
    float queue = float(street.marks >> 2 & 1) * smoothstep(26., 0., street.lines.y - street.along);
    float bands = exp(-pow((abs(off) - .82) / .3, 2.)) * open, oil = exp(-pow(off / .42, 2.)) * open;
    colour *= 1. + .1 * bands - (.12 + .25 * queue) * oil * (.5 + wear.g);
    rough -= .1 * bands + .08 * oil;

    // fine cracks open where a section is old and tired.
    float tired = smoothstep(.42, .7, years.g + .3 * (age - .5)) * (1. - fresh);
    float crack = smoothstep(.34, .5, wear.r) * tired;
    colour *= 1. - .6 * crack;
    // the joints between two lanes and two sections open too.
    float joint = 0.;
    if (street.lanes > 1 && abs(street.aside) < street.wide - .5)
      joint = stripe(abs(off + .14) - laneWide * .5, .025, px.y) * smoothstep(.2, .5, years.b + .5 * (wear.b - .5));
    joint = max(joint, stripe((fract(stage + .5) - .5) * ${section}., .04, px.x));
    colour *= 1. - .5 * joint;

    // the works, from the oldest to the newest. their edges follow the stones.
    float ragged = (worn.b - .5) * .06 + (wear.g - .5) * .06;
    ${eachWork(city, (ground) => ({
      patch: `
      vec2 inner = at.xy + ragged;
      float whole = cover(inner.x, at.z * 2., px.x) * cover(inner.y, at.w * 2., px.y);
      if (whole > 0.) {
        float seal = 1. - smoothstep(.015, .04 + max(px.x, px.y), min(inner.x, inner.y));
        vec3 dark = vec3(.056, .056, .058) * (.75 + 1.1 * rolled(8)) * (.86 + .28 * years.b);
        colour = mix(colour, dark * (1. - .4 * seal), whole);
        rough = mix(rough, .8, whole);
        fresh = mix(fresh, 1., whole);
        crack *= 1. - whole;
      }`,
      seal: `
      float whole = cover(at.x + (wear.g - .5) * .03, at.z * 2., px.x) * cover(at.y, at.w * 2., px.y);
      colour = mix(colour, vec3(.03), whole * .85);
      rough = mix(rough, .5, whole);
      fresh = max(fresh, whole);`,
      iron: `
      float inner = at.z - length(at.zw - at.xy), wide = max(px.x, px.y);
      float whole = cover(inner, at.z * 2., wide), collar = cover(inner + .2, at.z * 2.4, wide);
      if (collar > 0.) {
        vec2 stud = abs(fract((at.zw - at.xy) / .075) - .5);
        float raised = smoothstep(.12, .2, max(stud.x, stud.y));
        colour = mix(colour, vec3(.066, .066, .067), collar * .75);
        colour = mix(colour, vec3(.2, .185, .165) * mix(.8, .45 + .75 * raised, near), whole);
        colour *= 1. - .6 * stripe(inner, .03, wide);
        metal = mix(metal, .55, whole);
        rough = mix(rough, .52, whole);
        fresh = mix(fresh, 1., collar);
      }`,
      steel: `
      float whole = cover(at.x, at.z * 2., px.x) * cover(at.y, at.w * 2., px.y);
      float ramp = cover(at.x + .3 + ragged, at.z * 2.6, px.x) * cover(at.y + .3 + ragged, at.w * 2.6, px.y);
      if (ramp > 0.) {
        colour = mix(colour, vec3(.05), ramp);
        colour = mix(colour, vec3(.21, .165, .13) * (.6 + .8 * wear.g), whole);
        metal = mix(metal, .7, whole);
        rough = mix(rough, .5, whole);
        fresh = mix(fresh, 1., ramp);
      }`,
    })[ground])}

    // dust and grit gather where no wheel passes.
    float dust = smoothstep(1.3, .1, street.kerb) * step(-3., street.kerb);
    colour = mix(colour, vec3(.135, .125, .108), dust * (.25 + .4 * years.g));

    // the stones and their gaps.
    vec3 grain = worn;
    if (near > 0. && fresh > 0.) grain = mix(worn, textureGrad(streetSmooth, at / 1.7, gx / 1.7, gy / 1.7).rgb, fresh);
    float flakes = grain.b * grain.b * 4.;
    vec2 lean = (grain.rg * 2. - 1.) * near * (1. - metal);
    colour *= mix(1., flakes, .8 * near * (1. - metal));

    // paint wears off the high stones first, and where the wheels pass.
    float line = 0.;
    vec3 ink = vec3(.66, .65, .61);
    if (street.kerb > 0. && street.wide > 0.) {
      if (open > 0.) {
        if ((street.marks & 1) == 0) {
          line = stripe(abs(street.aside) - .11, .105, px.y) * open;
          if (line > 0.) ink = vec3(.62, .36, .045);
        }
        if (street.lanes > 1) {
          float between = abs(off) - laneWide * .5;
          bool middle = (street.marks & 1) == 0 && abs(street.aside) < laneWide * .5;
          if (!middle && abs(street.aside) < street.wide - .6)
            line = max(line, stripe(between, .12, px.y) * stripes(street.along - street.lines.x, 10., 3.2, px.x) * open);
        }
      }
      // the crossings, and the bar where the cars stop.
      for (int end = 0; end < 2; end++) {
        if ((street.marks >> (1 + end) & 1) == 0) continue;
        float past = end == 0 ? street.lines.x - 4.2 - street.along : street.along - street.lines.y - 4.2;
        float walk = cover(1.85 - abs(past), 3.7, px.x);
        if (walk > 0.) line = max(line, walk * stripes(street.aside + 60.25, 1.1, .5, px.y));
        float held = end == 1 ? street.aside : -street.aside;
        float from = (street.marks & 1) == 1 ? -street.wide : 0.;
        if (end == 1 || (street.marks & 1) == 0)
          line = max(line, stripe(past + 2.77, .46, px.x) * cover(min(held - from, street.wide - held) - .17, 9., px.y));
      }
    }
    float hold = .78 + .5 * (years.b - .5) - .3 * bands - .5 * crack + .3 * (flakes - 1.) * near - .35 * smoothstep(.45, .9, wear.g);
    line *= .12 + .88 * smoothstep(.18, .62, hold);
    colour = mix(colour, ink, line);
    rough = mix(rough, .62, line);
    lean *= 1. - .6 * line;
    return Look(colour, rough, metal, lean);
  }
`;

export function asphalt(shader) {
  Object.assign(shader.uniforms, light, street);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n#include <light>\n${streetCode}\n${workCode}\n${look(city())}`)
    .replace("#include <map_fragment>", `Look road = lookAt(${worldPoint});\ndiffuseColor.rgb = road.colour;`)
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor = road.rough;")
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor = road.metal;")
    .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
      normal = normalize(normal + mat3(viewMatrix) * vec3(road.lean.x, 0., -road.lean.y));`)
    .replace("#include <lights_fragment_maps>", "")
    .replace("#include <lights_fragment_end>", skyOnGround);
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

export function paving(shader) {
  shader.fragmentShader =
    variation +
    shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
    diffuseColor.rgb *= .82 + .36 * streetNoise(vMapUv * .65);`,
    );
}
