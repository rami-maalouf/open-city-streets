import { shareNormalUv } from "./lean.js";

// individual dashes and crosswalk bars restart their uvs. project the same
// aggregate and its normal map across the road and the paint above it.
function street(shader, finish) {
  shader.vertexShader = shader.vertexShader.replace(
    "#include <begin_vertex>",
    `#include <begin_vertex>
    vec2 roadMetres = (modelMatrix * vec4(position, 1.)).xz;
    vMapUv = mat2(.957,.29,-.29,.957) * roadMetres;`,
  );
  shareNormalUv(shader, "(vMapUv / 4.7)");
  shader.fragmentShader =
    variation +
    shader.fragmentShader.replace(
      "#include <map_fragment>",
      `vec3 stoneColour = texture2D(map, vNormalMapUv).rgb;
    vec3 fineColour = texture2D(map, mat2(.31,-.21,.21,.31) * vMapUv).rgb;
    float age = streetNoise(vMapUv * .34);
    vec3 aggregate = mix(stoneColour, fineColour, .12 + .62 * smoothstep(.2, .8, age));
    ${finish}`,
    );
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

export function asphalt(shader) {
  street(
    shader,
    `
    // occasional darker resurfacing with a narrow sealed edge. keep the cut
    // inside its cell and filter it out as the footprint of a pixel grows.
    vec2 cell = vMapUv / 12.;
    vec3 seed = fract(floor(cell).xyx * vec3(.1031,.1030,.0973));
    seed += dot(seed, seed.yzx + 33.33);
    seed = fract((seed.xxy + seed.yzz) * seed.zyx);
    vec2 offset = (fract(cell) - .5) * 12. - (seed.xy - .5) * 5.;
    vec2 extent = vec2(.45, .9) + vec2(.9, 1.9) * seed.z;
    vec2 edge = abs(offset) - (seed.x > .5 ? extent : extent.yx);
    float dist = max(edge.x, edge.y) + clamp((fineColour.g - .11) * .36, -.03, .03);
    float width = .015 + length(fwidth(vMapUv)) * .5;
    float resurfaced = 1. - smoothstep(-width, width, dist);
    float seal = 1. - smoothstep(.012, .022 + width, abs(dist));
    float repair = (.26 * resurfaced + .32 * seal) * (1. - smoothstep(.07, .35, width));
    vec3 grit = mix(vec3(.115,.113,.1), aggregate, .68);
    diffuseColor.rgb *= grit * (.86 + age * .33 - repair);
  `,
  );
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <roughnessmap_fragment>",
    `#include <roughnessmap_fragment>
    roughnessFactor += (age - .5) * .19 - .26 * repair;`,
  );
}

export function roadPaint(shader) {
  street(
    shader,
    `
    // let dark aggregate show through chipped paint, even across adjacent strips.
    float grit = clamp((aggregate.g - .11) * 3., -.3, .3);
    float wear = streetNoise(vMapUv * 2.7) * .6 + age * .4 + grit;
    float coverage = .17 + .83 * smoothstep(.185, .51, wear);
    diffuseColor.rgb *= mix(vec3(.011), mix(vec3(.09), aggregate, .34), coverage);
  `,
  );
}

export function paving(shader) {
  shader.fragmentShader =
    variation +
    shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
    diffuseColor.rgb *= .82 + .36 * streetNoise(vMapUv * .65);`,
    );
}
