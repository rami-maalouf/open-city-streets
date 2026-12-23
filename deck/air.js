// one light for everything you see: the sun, the sky, the hour, the weather and the air.
//
// a shader writes `#include <light>` and asks for the parts it needs. a ShaderMaterial
// takes `uniforms: { ...light }`, the hook of a built-in material does
// `Object.assign(shader.uniforms, light)`. the values are shared by reference, so a new
// hour reaches every material at once. light is linear and may be brighter than one.
// lengths are metres.
import { Color, ShaderChunk, Vector2, Vector3 } from "./three.js";

export const light = {
  // towards the sun, and what a white matte surface that faces it sends back.
  sun: { value: new Vector3(0, 1, 0) },
  sunlight: { value: new Color() },
  // the same for a surface that looks up at the open sky, and for one that looks down.
  skyAbove: { value: new Color() },
  skyBelow: { value: new Color() },
  // the clouds, as a panorama.
  skyPicture: { value: null },
  // the hour and the weather, as shares from nought to one.
  daylight: { value: 1 },
  twilight: { value: 0 },
  lamplight: { value: 0 },
  overcast: { value: 0 },
  wetness: { value: 0 },
  snowfall: { value: 0 },
  // the colour of thick air, what it gains towards the sun and how soon it closes.
  airColour: { value: new Color() },
  airGlow: { value: new Color() },
  airDensity: { value: 0 },
  // daylight.js draws this map of the city: up to which height a place stands in shade,
  // and how high the roofs around it are. it counts from reachOrigin for one span. the
  // texture repeats, and its own corner lies at reachStart.
  reachMap: { value: null },
  reachOrigin: { value: new Vector2() },
  reachStart: { value: new Vector2() },
  reachSpan: { value: new Vector2(1, 1) },
  reachStrength: { value: 1 },
  skyShade: { value: 0 },
};

ShaderChunk.light = `
#ifndef LIGHT
#define LIGHT
  uniform vec3 sun, sunlight, skyAbove, skyBelow, airColour, airGlow;
  uniform float daylight, twilight, lamplight, overcast, wetness, snowfall;
  uniform float airDensity, reachStrength, skyShade;
  uniform sampler2D skyPicture, reachMap;
  uniform vec2 reachOrigin, reachStart, reachSpan;

  vec3 skyPhoto(vec2 at) { return textureLod(skyPicture, at, 0.).rgb; }

  // the sky along a ray, and in w how much cloud stands there. the disc of the sun is
  // not in it: discLight has that.
  vec4 skyAlong(vec3 ray) {
    vec2 at = vec2(atan(ray.z, ray.x) * .15915494 + .5, asin(clamp(ray.y, -1., 1.)) * .31830989 + .5);
    // replace the photographed sun with nearby cloud detail.
    vec3 source = min(skyPhoto(at), vec3(2.));
    float patched = 1. - smoothstep(.035, .12, length((at - vec2(.595, .767)) * vec2(1.4, 1.)));
    if (patched > 0.) source = mix(source, skyPhoto(at - vec2(.13, 0.)), patched);
    float elevation = clamp(ray.y, 0., 1.);
    float horizon = exp(-elevation * 5.);
    float scatter = dot(ray, sun);
    float facing = max(0., scatter);
    float cloud = smoothstep(.09, .8, source.r);
    vec3 sky = source * vec3(1.29, 1.4, 1.51);
    if (daylight < 1.) {
      vec3 midnight = mix(vec3(.024, .035, .063), vec3(.002, .004, .015), smoothstep(0., .6, elevation));
      midnight += cloud * vec3(.007, .009, .015);
      sky = mix(midnight, sky, daylight);
    }
    if (twilight > 0.) {
      float rise = facing * facing;
      rise *= rise;
      vec3 warm = mix(vec3(.055, .116, .26), mix(vec3(.51, .29, .24), vec3(1.08, .35, .10), facing), horizon);
      warm += vec3(1.4, .34, .055) * rise * (.36 + horizon);
      warm *= .68 + cloud * .70;
      warm += vec3(.22, .065, .086) * cloud;
      sky = mix(sky, warm, twilight * .89);
    }
    if (scatter > 0.) {
      float glow = pow(facing, 265.) + .27 * pow(facing, 18.);
      sky += mix(vec3(1., .39, .095), vec3(1., .91, .7), daylight) * 1.9 * glow
        * (1. - .58 * cloud) * smoothstep(-.06, .04, sun.y);
    } else sky += vec3(.82, .89, 1.) * .066 * pow(-scatter, 320.) * (1. - cloud * .85);
    if (overcast > 0.) {
      vec3 slate = mix(vec3(.023, .036, .064), vec3(.2, .235, .28), daylight);
      vec3 bank = mix(vec3(.068, .096, .162), vec3(.75, .82, .89), daylight);
      float layer = smoothstep(.04, .86, source.r);
      vec3 deck = mix(slate, bank, .37 * layer + .53 * horizon + .1 * facing) * (1. + .49 * snowfall);
      sky = mix(min(sky, vec3(1.)), deck + twilight * vec3(.23, .095, .046) * horizon, overcast);
    }
    return vec4(sky, cloud);
  }
  vec3 skyLight(vec3 ray) { return skyAlong(ray).rgb; }

  // the disc of the sun or the moon behind that much cloud. only the dome and polished
  // glass show it. everything else has its highlight from three.js.
  vec3 discLight(vec3 ray, float cloud) {
    float clear = 1. - smoothstep(.2, .8, overcast);
    if (dot(ray, sun) > 0.) return mix(vec3(1., .39, .095), vec3(1., .91, .7), daylight)
      * 10. * (1. - smoothstep(.004, .007, length(ray - sun))) * (1. - .58 * cloud) * smoothstep(-.06, .04, sun.y) * clear;
    return vec3(.82, .89, 1.) * 2.5 * (1. - smoothstep(.006, .008, length(ray + sun))) * (1. - cloud * .85) * clear;
  }

  // how much the map of the city counts at a place. past its edge everything is open
  // ground, so no seam shows.
  float reachMapped(vec2 ground) {
    vec2 at = (ground - reachOrigin) / reachSpan;
    vec2 edge = min(at, 1. - at);
    return smoothstep(0., .02, min(edge.x, edge.y));
  }
  float roofsAt(vec2 ground) {
    return reachMapped(ground) * textureLod(reachMap, (ground - reachStart) / reachSpan, 0.).g;
  }

  // the share of the sun that passes the roofs of the city and reaches a place.
  float sunReach(vec3 world) {
    float mapped = reachMapped(world.xz);
    if (mapped <= 0.) return 1.;
    // compare the four nearest columns before blending them. blending the heights
    // first would draw every diagonal shadow as a staircase.
    vec2 size = vec2(textureSize(reachMap, 0));
    vec2 cell = (world.xz - reachStart) / reachSpan * size - .5, low = floor(cell), part = cell - low;
    ivec2 a = ivec2(mod(low + .5, size)), b = ivec2(mod(low + 1.5, size));
    vec4 shade = vec4(
      texelFetch(reachMap, a, 0).r, texelFetch(reachMap, ivec2(b.x, a.y), 0).r,
      texelFetch(reachMap, ivec2(a.x, b.y), 0).r, texelFetch(reachMap, b, 0).r);
    vec4 open = smoothstep(-3., 0., world.y - shade);
    return 1. - mapped * reachStrength * (1. - mix(mix(open.x, open.y, part.x), mix(open.z, open.w, part.x), part.y));
  }

  // the share of the sky that the buildings around a place hide.
  float enclosed(vec3 world) { return skyShade * smoothstep(-25., 72., roofsAt(world.xz) - world.y); }

  // what a white matte surface sends back from the open sky and the ground, and the same
  // for a place in the city, where buildings stand around it.
  vec3 ambient(vec3 normal) { return mix(skyBelow, skyAbove, .5 + .5 * normal.y); }
  vec3 ambient(vec3 normal, vec3 world) { return ambient(normal) * (1. - enclosed(world)); }

  // the air between the eye and a place lets a part of its light through and adds its own.
  struct Air { vec3 through, added; };
  Air airTo(vec3 world) {
    vec3 way = world - cameraPosition;
    float far = max(length(way), .001);
    // the tops of the towers stand clear of the thickest air.
    float thick = airDensity * far * (1. - .3 * smoothstep(30., 280., world.y));
    float through = exp(-thick * thick);
    float facing = max(0., dot(way, sun) / far);
    facing *= facing;
    return Air(vec3(through), (1. - through) * (airColour + airGlow * (.35 * facing + .65 * facing * facing * facing)));
  }
  vec3 air(vec3 colour, vec3 world) {
    Air between = airTo(world);
    return colour * between.through + between.added;
  }
#endif
`;

// read the lights of the scene as the clock and the weather left them. a matte surface
// sends back a pi-th of the light that three.js counts.
const street = { up: new Color(1.202, 1.321, 1.626), down: new Color(0.087, 0.074, 0.071) };
export function shareLight(scene, lamp, fill) {
  const { sunlight, skyAbove, skyBelow, airColour, airDensity } = light;
  sunlight.value.copy(lamp.color).multiplyScalar(lamp.intensity / Math.PI);
  // the averages of the street panorama that lights every built-in material.
  const add = (side, colour, panorama) => side.value.copy(panorama).multiplyScalar(scene.environmentIntensity)
    .add(bounce.copy(colour).multiplyScalar(fill.intensity / Math.PI));
  add(skyAbove, fill.color, street.up);
  add(skyBelow, fill.groundColor, street.down);
  airColour.value.copy(scene.fog.color);
  airDensity.value = scene.fog.density;
}
const bounce = new Color();

// built-in materials still mix their fog after tone mapping, in display colours. the
// horizon of the dome uses the same one, so the edge of the city never shows a seam.
export const haze = `
  vec3 hazeColour(vec3 ray) {
    float facing = max(0., dot(ray, sun));
    facing *= facing;
    return min(vec3(1.), fogColor + airGlow * (.35 * facing + .65 * facing * facing * facing));
  }
`;
