// one light for everything you see: the sun, the sky, the hour, the weather and the air.
//
// every built-in material has it already: the sun, the light of the sky around it and the
// air in front of it. a shader of your own writes `#include <light>`, asks for the parts it
// needs and takes `uniforms: { ...light }`. the values are shared by reference, so a new
// hour reaches every material at once.
//
// light is linear and may be brighter than one. one is about a white matte wall in the sun.
// picture.js sets the exposure and makes colours for the screen, so a shader writes plain
// light and does nothing else. lengths are metres. sky.js works the values out.
import { Color, Matrix4, ShaderChunk, UniformsUtils, Vector2, Vector3 } from "./three.js";

export const light = {
  // towards the sun, its bearing alone, and what a white matte surface that faces it sends back.
  sun: { value: new Vector3(0, 1, 0) },
  sunFlat: { value: new Vector2(1, 0) },
  sunlight: { value: new Color() },
  // brings a place in the world onto the shadow map of the street.
  sunLens: { value: new Matrix4() },
  // the same for a surface that looks up at the open sky and for one that looks down. an
  // upright one gets `skySide` more than their mean, and `skyTilt` more towards the sun.
  skyAbove: { value: new Color() },
  skyBelow: { value: new Color() },
  skySide: { value: new Color() },
  skyTilt: { value: new Color() },
  // what the walls and the ground of a street throw back into its shade.
  streetLight: { value: new Color() },
  // the clear sky by bearing from the sun and by height, and the glow of haze around the sun.
  skyTable: { value: null },
  sunGlow: { value: new Color() },
  // the whole sky with its clouds, small and in many levels, for everything that mirrors it.
  skyPicture: { value: null },
  // the clouds of a fair day: their pattern, how far the wind has moved it, how high they
  // stand and which share of the sky they cover, the sun on them and the light in their shade.
  cloudShape: { value: null },
  cloudDrift: { value: new Vector2() },
  cloudHigh: { value: 1500 },
  cloudAmount: { value: 0 },
  cloudSun: { value: new Color() },
  cloudShade: { value: new Color() },
  // the clouds of this view, small, and what brings a direction onto them.
  cloudPicture: { value: null },
  cloudLens: { value: new Matrix4().multiplyScalar(0) },
  // the hour and the weather, as shares from nought to one.
  daylight: { value: 1 },
  twilight: { value: 0 },
  lamplight: { value: 0 },
  overcast: { value: 0 },
  wetness: { value: 0 },
  snowfall: { value: 0 },
  indoors: { value: 0 },
  // how much light a metre of clean air, of haze and of the mist near the ground takes away
  // at the height of the sea, and how far the world is drawn.
  airThin: { value: new Vector3(5.8e-6, 13.6e-6, 33.1e-6) },
  airThick: { value: 1e-4 },
  airLow: { value: 3e-4 },
  airEnd: { value: 1900 },
  // the glow of the haze around a low sun gets half of its strength on the first so many metres.
  airNear: { value: 0 },
  // daylight.js draws this map of the city: up to which height a place stands in shade,
  // and how high the roofs around it are. it counts from reachOrigin for one span. the
  // texture repeats, and its own corner lies at reachStart. near reachCentre the sharper
  // shadow map does the work, except for the share reachBeyond.
  reachMap: { value: null },
  reachOrigin: { value: new Vector2() },
  reachStart: { value: new Vector2() },
  reachSpan: { value: new Vector2(1, 1) },
  reachCentre: { value: new Vector2() },
  reachBeyond: { value: 0 },
  reachStrength: { value: 1 },
  skyShade: { value: 0 },
  // counts the frames that add up to one picture, for noise that has to average out.
  turn: { value: 0 },
  // the last picture in linear light, small and in many levels. its alpha is how far away
  // each thing stands, and less than nought for the own car when it moves. lastLens brings a place in the world onto it.
  lastPicture: { value: null },
  lastLens: { value: new Matrix4().multiplyScalar(0) },
  // where the own car is and how far it has moved since that picture, and the same of the nearest other cars that move.
  ownPlace: { value: new Vector3() },
  ownStep: { value: new Vector3() },
  carPlaces: { value: [0, 1, 2].map(() => new Vector3()) },
  carSteps: { value: [0, 1, 2].map(() => new Vector3()) },
};

// the size of the table in sky.js, and the heights over which haze and mist thin out.
export const columns = 48, rows = 40, hazeHeight = 1200, mistHeight = 130;
// how high a tall cloud grows above its flat base.
export const cloudDepth = 850;

ShaderChunk.light = `
#ifndef LIGHT
#define LIGHT
  uniform highp vec3 sun, airThin;
  uniform highp vec2 sunFlat, cloudDrift;
  uniform vec3 sunlight, skyAbove, skyBelow, skySide, skyTilt, streetLight, sunGlow, cloudSun, cloudShade;
  uniform float daylight, twilight, lamplight, overcast, wetness, snowfall, indoors, turn;
  uniform highp float airThick, airLow, airEnd, airNear, cloudHigh;
  uniform float cloudAmount;
  uniform float reachBeyond, reachStrength, skyShade;
  uniform highp vec2 reachOrigin, reachStart, reachSpan, reachCentre;
  uniform highp sampler2D skyTable, reachMap;
  uniform sampler2D skyPicture, lastPicture, cloudPicture;
  uniform highp sampler2D cloudShape;
  uniform highp mat4 lastLens, cloudLens, sunLens;
  uniform highp vec3 ownPlace, ownStep, carPlaces[3], carSteps[3];

  // evenly spread noise that is different in every frame.
  float grain(vec2 pixel) { return fract(52.9829189 * fract(dot(pixel + 5.588238 * turn, vec2(.06711056, .00583715)))); }

  // haze throws light forwards: a bright patch around the sun in a wide, faint glow.
  float glowAround(float facing) {
    vec2 g = vec2(1.5776, 1.04) - vec2(1.52, .4) * facing;
    return dot(vec2(.02521, .0191), inversesqrt(g * g * g));
  }

  // where a ray meets the table of the clear sky. below the horizon it stays on it.
  vec2 skySpot(vec3 ray) {
    float side = dot(ray.xz, sunFlat) / max(length(ray.xz), 1e-4);
    return (vec2(.5 - .5 * side, sqrt(max(ray.y, 0.))) * vec2(${columns - 1}., ${rows - 1}.) + .5) / vec2(${columns}., ${rows}.);
  }
  vec3 clearSky(vec3 ray) {
    vec4 s = textureLod(skyTable, skySpot(ray), 0.);
    return s.rgb + s.a * glowAround(dot(ray, sun)) * sunGlow;
  }

  vec2 panorama(vec3 ray) { return vec2(atan(ray.z, ray.x) * .15915494 + .5, asin(clamp(ray.y, -1., 1.)) * .31830989 + .5); }

  // what a white matte surface sends back from the open sky and the ground.
  vec3 ambient(vec3 normal) {
    return mix(skyBelow, skyAbove, .5 + .5 * normal.y) + (1. - normal.y * normal.y) * skySide + dot(normal.xz, sunFlat) * skyTilt;
  }

  // what a smooth or a rough mirror shows of the sky, its clouds and the ground below. the
  // disc of the sun is not in it: every built-in material has its own highlight for that. a
  // matte thing has no picture in it, and most of a street is matte.
  vec3 skyLight(vec3 ray, float roughness) {
    if (indoors > .5) return mix(skyBelow, skyAbove, .5 + .5 * ray.y);
    float matte = smoothstep(.55, .7, roughness);
    if (matte == 1.) return ambient(ray);
    return mix(textureLod(skyPicture, panorama(ray), max(0., 7. + 2. * log2(max(roughness, .01)))).rgb, ambient(ray), matte);
  }
  vec3 skyLight(vec3 ray) { return skyLight(ray, 0.); }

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

  // clouds gather in some parts of the sky and leave others open.
  float cloudGathered(highp vec2 p) {
    return .5 * textureLod(cloudShape, (p + cloudDrift).yx * 2.1875e-5 + .37, 0.).r - 1.25 + cloudAmount;
  }
  // the share of the sun that the clouds let through to a place.
  float cloudReach(highp vec3 world) {
    highp float up = cloudHigh + 200. - world.y;
    if (cloudAmount <= 0. || up < 0.) return 1.;
    highp vec2 p = world.xz + sun.xz / max(sun.y, .1) * up;
    return 1. - .82 * smoothstep(0., .17, textureLod(cloudShape, (p + cloudDrift) / 9600., 1.).r + cloudGathered(p));
  }

  // the share of the sun that passes the roofs of the city and the clouds and reaches a place.
  float roofReach(vec3 world);
  float sunReach(vec3 world) { return roofReach(world) * cloudReach(world); }
  float roofReach(vec3 world) {
    float mapped = reachMapped(world.xz) * reachStrength;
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
    return 1. - mapped * (1. - mix(mix(open.x, open.y, part.x), mix(open.z, open.w, part.x), part.y));
  }

  // what a mirror at this place shows: the sky, or the walls that stand in the way of the
  // ray. the map knows the height of the roofs, not their shape, so look twice.
  vec3 mirrored(vec3 world, vec3 ray, float roughness) {
    vec3 sky = skyLight(ray, roughness);
    if (skyShade <= 0.) return sky;
    highp vec2 way = ray.xz / max(length(ray.xz), .05);
    float rise = ray.y / max(length(ray.xz), .05), soft = 5. + 22. * roughness, ground = world.y + 2.;
    float near = smoothstep(-soft, soft, roofsAt(world.xz + way * 16.) - ground - rise * 16.);
    float far = smoothstep(-soft, soft, roofsAt(world.xz + way * 52.) - ground - rise * 52.);
    return mix(sky, streetLight, max(near, far) * .92);
  }

  // the share of the sky that the buildings around a place hide.
  float enclosed(vec3 world) { return skyShade > 0. ? skyShade * smoothstep(-25., 72., roofsAt(world.xz) - world.y) : 0.; }

  // the light of the sky on a place in the city, where walls stand before a part of it. they
  // stand beside a street, not above it: the ground still faces a strip of sky.
  vec3 ambient(vec3 normal, float hidden) { return mix(ambient(normal), streetLight, hidden * (1. - .4 * max(normal.y, 0.))); }
  vec3 ambient(vec3 normal, vec3 world) { return ambient(normal, enclosed(world)); }

  // the share of light that passes the air between two heights. haze thins out slowly, and
  // mist lies on the ground: a street closes softly, and a mountain stands clear above it.
  vec3 passes(highp float far, highp float from, highp float to) {
    const highp vec2 thin = 1. / vec2(${hazeHeight}., ${mistHeight}.);
    highp vec2 low = exp(-max(from, 0.) * thin), high = exp(-max(to, 0.) * thin), span = (max(to, 0.) - max(from, 0.)) * thin;
    highp vec2 mean = mix((low - high) / span, .5 * (low + high), lessThan(abs(span), vec2(.02)));
    return exp(-far * (airThin + dot(vec2(airThick, airLow), mean)));
  }

  // the air between the eye and a place lets a part of its light through and adds its own.
  struct Air { vec3 through, added; };
  Air airTo(vec3 world) {
    highp vec3 way = world - cameraPosition;
    highp float far = max(length(way), .001);
    // so close to the eye it changes less than one step of a colour.
    if (far * (airThin.b + airThick + airLow) < .004) return Air(vec3(1.), vec3(0.));
    vec3 ray = way / far;
    vec3 through = passes(far, cameraPosition.y, world.y);
    vec4 edge = indoors > .5 ? vec4(.1 * skyBelow, 0.) : textureLod(skyTable, skySpot(vec3(ray.x, 0., ray.z)), 0.);
    // a low sun shines over the city, and the air close to the eye lies in the shade.
    return Air(through, (1. - through) * (edge.rgb + edge.a * glowAround(dot(ray, sun)) * far / (far + airNear) * sunGlow));
  }
  // the camera sees only so far. let the last part of the world melt into the sky behind it.
  void melt(inout Air between, vec3 world) {
    highp vec3 way = world - cameraPosition;
    highp float far = dot(way, way) / (airEnd * airEnd);
    if (far < .3844) return;
    float gone = smoothstep(.62, .97, sqrt(far));
    // the small picture of the sky has the dark ground in its next row below the horizon.
    way = normalize(way);
    between.added = mix(between.added, skyLight(vec3(way.x, max(way.y, .0062), way.z), 0.), gone);
    between.through *= 1. - gone;
  }
  vec3 air(vec3 colour, vec3 world) {
    Air between = airTo(world);
    melt(between, world);
    return colour * between.through + between.added;
  }
#endif
`;

// a mirror for fragment shaders: what the last picture shows along a ray that leaves a
// surface, and how sure that is. it knows only what stood on the screen, so the sky and the
// walls of `mirrored` have to fill the rest. a rough surface draws every light out into a
// streak that points at the eye.
ShaderChunk.seen = `
#ifndef SEEN
#define SEEN
  // whether the own car stands in the last picture so close to a place. a look between the car and the road reads a
  // distance that nothing has.
  bool byCar(vec2 at, int wide) {
    ivec2 first = ivec2(floor(at * vec2(textureSize(lastPicture, 0)) - .5));
    for (int k = 0; k < 4; k++) if (texelFetch(lastPicture, first + ivec2(k & 1, k >> 1) * (2 * wide + 1) - wide, 0).a < 0.) return true;
    return false;
  }
  // the first look is that many metres away, and each one goes a third further than the one before. world is where the
  // surface was at the time of the last picture. the own car stood somewhere else then. a ray of its paint passes it by,
  // and a ray of the road looks for it from a start of its own. such a ray meets the car in the first near looks or
  // never. it has less than nought of them on the paint. solid is how many metres a thing close to the surface goes on
  // behind what the picture shows of it: a ray that goes below a car meets its dark bottom and not the sky.
  vec4 seenFrom(highp vec3 world, vec3 ray, float roughness, float first, int steps, highp vec4 start, int near, float solid) {
    highp vec4 from = lastLens * vec4(world, 1.), way = lastLens * vec4(ray, 0.);
    // a ray that comes back to the eye would see the far side of things.
    float sure = smoothstep(-.35, .1, way.w);
    if (sure <= 0. || from.w <= 0.) return vec4(0.);
    float noise = grain(gl_FragCoord.xy), before = 0., off = 0., beside = 0., t = 0.;
    highp vec3 spot = vec3(0.);
    bool met = false;
    for (int i = 0; i < steps && !met; i++) {
      t = first * exp2(.45 * (float(i) + noise));
      highp vec4 p = from + way * t;
      vec3 next = vec3(p.xy / p.w, p.w);
      if (p.w < .2 || any(greaterThan(abs(next.xy - .5), vec2(.5)))) break;
      float deep = max((t - before) * (.6 + abs(way.w)) + .25, t < 3. ? solid : 0.);
      if (i < near) {
        highp vec4 q = start + way * t;
        float stood = textureLod(lastPicture, q.xy / q.w, 0.).a, behind = q.w - abs(stood);
        if (stood < 0. && behind > 0. && behind < deep) {
          met = true;
          t = mix(before, t, beside / (beside + behind));
          p = start + way * t;
          spot = vec3(p.xy / p.w, p.w);
          break;
        }
        beside = max(-behind, .001);
      }
      float stands = textureLod(lastPicture, next.xy, 0.).a, behind = p.w - stands;
      spot = next;
      if (behind > 0. && behind < deep && !(near > 0 && byCar(next.xy, 0))) {
        met = true;
        // what stands behind the own car does not begin at the look before, which shows the car.
        if (off >= 0.) t = mix(before, t, off / (off + behind));
        p = from + way * t;
        spot = vec3(p.xy / p.w, p.w);
      } else {
        off = stands < 0. ? -1. : max(-behind, .001);
        before = t;
      }
    }
    if (!met && off < 0.) return vec4(0.);
    // the lamps of the car are so bright that one step of the copy beside them is red too.
    if (spot.z <= 0. || (near < 0 && byCar(spot.xy, 1))) return vec4(0.);
    // the light of far things is still right when the ray never met one.
    vec2 edge = smoothstep(vec2(0.), vec2(.07, .1), min(spot.xy, 1. - spot.xy));
    sure *= edge.x * edge.y * (met ? 1. : smoothstep(20., 60., before));
    if (sure <= 0.) return vec4(0.);
    float size = float(textureSize(lastPicture, 0).y), wide = min(1.2 * roughness * roughness * t / spot.z, .3), total = 0.;
    // a clear mirror needs no blur.
    if (wide * size < 2.) return vec4(textureLod(lastPicture, spot.xy, 0.).rgb, sure);
    float level = log2(1. + wide * size * .3);
    vec3 sum = vec3(0.);
    for (int k = -3; k <= 3; k++) {
      float w = exp(-.22 * float(k * k));
      sum += w * textureLod(lastPicture, vec2(spot.x, clamp(spot.y + wide * float(k) / 3., .002, .998)), level).rgb;
      total += w;
    }
    return vec4(sum / total, sure);
  }
  vec4 seenAlong(highp vec3 world, vec3 ray, float roughness, float first, int steps) { return seenFrom(world, ray, roughness, first, steps, vec4(0.), -1, 0.); }
  vec4 seenAlong(highp vec3 world, vec3 ray, float roughness) {
    highp vec3 off = world - ownPlace, then = world;
    bool near = dot(ownStep, ownStep) > 0. && dot(off, off) < 49.;
    highp vec4 start = near ? lastLens * vec4(world - ownStep, 1.) : vec4(0.);
    // the road close to another car goes with that one, or a pale gap lies between the car and its mirror image.
    float least = 25.;
    for (int i = 0; i < 3; i++) {
      off = world - carPlaces[i];
      float far = dot(off, off);
      if (far >= least) continue;
      least = far;
      then = world - carSteps[i] * (1. - smoothstep(14., 25., far));
    }
    return seenFrom(then, ray, roughness, .22, 20, start, near ? 10 : 0, near || least < 25. ? 3. : 0.);
  }
#endif
`;

// three.js copies the uniforms of a built-in material for each one. hand all of them the
// one light on the way.
const { clone } = UniformsUtils;
UniformsUtils.clone = (uniforms) => Object.assign(clone(uniforms), light);

// prints and glows were painted for blending in display colours.
const define = (name) => (material) => {
  material.defines = { ...material.defines, [name]: "" };
  return material;
};
export const darkens = define("DARKENS"), glows = define("GLOWS");

// a closed room or a tunnel has lamps of its own and no sky. lend it other values for one
// picture. the function that comes back returns them.
export function lend(values) {
  const kept = Object.keys(values).map((name) => {
    const uniform = light[name], old = uniform.value?.clone?.() ?? uniform.value;
    if (uniform.value?.isColor) uniform.value.setRGB(...values[name]);
    else uniform.value = values[name];
    return () => (uniform.value?.isColor ? uniform.value.copy(old) : (uniform.value = old));
  });
  return () => kept.forEach((giveBack) => giveBack());
}
export const room = (above, below) => ({
  indoors: 1, sunlight: [0, 0, 0], skyAbove: above, skyBelow: below, skySide: [0, 0, 0], skyTilt: [0, 0, 0],
  streetLight: below, skyShade: 0, overcast: 0,
});

export function edit(text, changes) {
  for (const [from, to] of changes) {
    if (!text.includes(from)) throw Error("three.js moved " + from);
    text = text.replace(from, () => to);
  }
  return text;
}

// a place in the world, from what every lit material knows.
export const worldPoint = "(cameraPosition - vViewPosition * mat3(viewMatrix))";

const change = (chunk, changes) => (ShaderChunk[chunk] = edit(ShaderChunk[chunk], changes));

// air instead of fog. a lit material finds its place by itself, the others pass it on.
ShaderChunk.fog_pars_vertex = `
#if defined(USE_FOG) && !defined(STANDARD)
  varying vec3 vAir;
#endif`;
ShaderChunk.fog_vertex = `
#if defined(USE_FOG) && !defined(STANDARD)
  vAir = (vec4(mvPosition.xyz, 0.) * viewMatrix).xyz;
#endif`;
ShaderChunk.fog_pars_fragment = `
#include <light>
#if defined(USE_FOG) && !defined(STANDARD)
  varying vec3 vAir;
#endif`;
ShaderChunk.fog_fragment = `
#ifdef USE_FOG
{
  #ifdef STANDARD
    highp vec3 place = ${worldPoint};
  #else
    highp vec3 place = cameraPosition + vAir;
  #endif
  Air between = airTo(place);
  melt(between, place);
  vec3 left = gl_FragColor.rgb * between.through;
  #ifdef GLOWS
    gl_FragColor.rgb = left;
  #else
    gl_FragColor.rgb = left + between.added;
  #endif
  #ifdef OPAQUE
    gl_FragColor.a = 1. - (1. - gl_FragColor.a) * dot(left, vec3(1.)) / max(dot(gl_FragColor.rgb, vec3(1.)), 1e-5);
  #endif
}
#endif`;

// the alpha of an opaque surface holds the share of its light that a dark corner cannot
// take away. picture.js darkens the corners with it. a dark print and a glow were painted
// for blending in display colours, and light needs another alpha for the same look.
ShaderChunk.opaque_fragment = `
#ifdef USE_TRANSMISSION
  diffuseColor.a *= material.transmissionAlpha;
#endif
#ifdef DARKENS
  diffuseColor.a = 1. - pow(1. - min(diffuseColor.a, 1.), 2.2);
#endif
#ifdef GLOWS
  diffuseColor.a = pow(diffuseColor.a, 2.2);
#endif
#ifdef OPAQUE
  #ifdef STANDARD
    diffuseColor.a = 1. - clamp(dot(reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular, vec3(1.)) / max(dot(outgoingLight, vec3(1.)), 1e-5), 0., 1.);
  #else
    diffuseColor.a = 1.;
  #endif
#endif
gl_FragColor = vec4(outgoingLight, diffuseColor.a);
`;

// leaves, fences and signs are cut out of flat pictures. the frames add up, so let each
// one draw a different part of a soft edge.
change("alphatest_fragment", [
  ["diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );",
    "diffuseColor.a = step( grain( gl_FragCoord.xy ), clamp( ( diffuseColor.a - alphaTest ) / max( fwidth( diffuseColor.a ), .001 ) + .5, 0., 1. ) );"],
]);

// the light of the sky and of the street instead of a photographed panorama. a wall looks
// at the open side in front of it, not at the building behind it.
change("lights_fragment_begin", [
  ["IncidentLight directLight;", `IncidentLight directLight;
vec3 herePoint = ${worldPoint}, openPoint = herePoint;
openPoint.xz += ( nonPerturbedNormal * mat3( viewMatrix ) ).xz * 5.;
// near the player the shadow map is sharper than the map of the city.
float beyond = max( reachBeyond, smoothstep( 145., 185., distance( herePoint.xz, reachCentre ) ) );
float sunlit = ( beyond > 0. ? 1. - beyond * ( 1. - roofReach( openPoint ) ) : 1. ) * cloudReach( herePoint );`],
  ["getDirectionalLightInfo( directionalLight, directLight );",
    "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= sunlit;"],
]);
change("lights_fragment_maps", [
  ["#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )", `float hidden = enclosed( openPoint );
	#if ! defined( USE_ENVMAP )

		iblIrradiance += PI * ambient( inverseTransformDirection( geometryNormal, viewMatrix ), hidden );

	#endif

	#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )`],
  ["#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )", `#if ! defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )

	// a rough surface leans its mirror image towards its own direction.
	vec3 facing = normalize( mix( reflect( - geometryViewDir, geometryNormal ), geometryNormal, pow4( material.roughness ) ) );
	// its own hollows hide a part of it.
	#ifdef WET

		// a road lies open along its street, so at a low angle it always shows the sky there.
		const bool open = true;

	#else

		bool open = material.roughness < .6;

	#endif

	radiance += ( 1. - .6 * pow4( material.roughness ) ) * ( open
		? mirrored( openPoint, inverseTransformDirection( facing, viewMatrix ), material.roughness )
		: mix( skyLight( inverseTransformDirection( facing, viewMatrix ), material.roughness ), streetLight, hidden ) );
	#ifdef WET

		if ( wetness > 0. ) {

			vec4 seen = vec4( 0. );
			if ( material.roughness < .6 ) seen = seenAlong( herePoint, inverseTransformDirection( facing, viewMatrix ), material.roughness );
			// each pixel looks at other places on its way. four neighbours share what they have found, or its edges are dots.
			seen.rgb *= seen.a;
			vec2 side = 2. - 4. * fract( gl_FragCoord.xy * .5 );
			seen += .5 * side.x * dFdx( seen );
			seen += .5 * side.y * dFdy( seen );
			radiance = radiance * ( 1. - seen.a ) + seen.rgb;

		}

	#endif

	#ifdef USE_CLEARCOAT

		clearcoatRadiance += mirrored( openPoint, inverseTransformDirection( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix ), material.clearcoatRoughness );

	#endif

#endif

#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )`],
]);
