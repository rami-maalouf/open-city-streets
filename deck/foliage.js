// how a tree is drawn: near as a model, far as a card with its portraits, and twice
// without colours, for its shadow and for the portraits themselves. all species share
// these shaders. what differs between them is a row in the tables below.
//
// a leaf sends back a part of the light on its front and lets a part through. how much
// light reaches it, and from where, is known for every corner since the tree has grown.
import * as T from "./three.js";
import { light } from "./air.js";
import { lampMap, lampsAt } from "./lamps.js";
import { portraits } from "./leaves.js";
import { mobile } from "./mobile.js";
import { wind } from "./wind.js";

// how many species one city can have.
export const kindsAtMost = 8;
// all leaves of a tree show up to `full` metres. from there on they drop out one by one
// while the others grow. past `split` the graphics card gets only the first of them, and
// past `far` a picture takes over. no more than so many models are drawn.
export const range = mobile
  ? { full: 12, split: 26, far: 60, models: 70 }
  : { full: 20, split: 44, far: 110, models: 200 };
export const kept = (far) => Math.min(1, range.full / far);
// a shadow is made of a third of the leaves.
export const shadowShare = 0.34;

// where a corner of a tree stands. a leaf that is not needed at this distance shrinks
// into its twig.
const model = `
  attribute vec4 reach, face, across, soft, extra;
  attribute vec4 place, build;
  #include <wind>

  vec3 turned(vec3 p) {
    float c = cos(place.w), s = sin(place.w);
    return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  }
  vec3 standing(float kept) {
    float leaf = face.w;
    vec3 size = build.xyx, root = turned(position * size);
    vec3 tip = turned(reach.xyz * 8. * size);
    // the fronds of a palm are few, so they all stay.
    if (reach.w < .5) tip *= mix(1., pow(kept, -.36) * clamp((kept * 1.06 - extra.x) * 16., 0., 1.), step(.4, leaf));
    #ifdef PORTRAIT
      return root + tip;
    #else
      float phase = place.x * .7 + place.z * 1.3, own = phase + extra.z * 40.;
      float push = min(1.6, length(breeze) * gust(place.xz + root.xz));
      // the stem leans, limbs rock slowly and leaves tremble.
      vec2 lean = bend(place.xz, root.y, 160., phase);
      root += vec3(lean.x, -.5 * dot(lean, lean) / max(root.y, 1.), lean.y);
      root += extra.y * 2.55 * push * vec3(.09, .05, .09) * sin(flutter * vec3(2.3, 3.1, 2.7) + own * vec3(.05, .07, .06) + root.y);
      tip += leaf * push * .05 * length(tip) * sin(flutter * vec3(4.1, 4.7, 3.3) + own * vec3(1., 1.7, 2.3));
      return place.xyz + root + tip;
    #endif
  }
`;

const foliage = `
  // what leaves that lean in every direction send to the eye on average: light that comes
  // back and light that comes through. c is the angle between the ways to eye and sun.
  vec2 scattered(float c) {
    float angle = acos(clamp(c, -1., 1.)), s = sqrt(max(0., 1. - c * c));
    return .2122 * vec2(s + (3.1416 - angle) * c, s - angle * c);
  }
  // the share of a distant light that reaches a place in the crown. soft tells where its
  // light comes from, and how much. leaves pass a little on to each other.
  float open(vec4 soft, vec3 way) { return clamp(soft.w * (1. + 1.5 * dot(soft.xyz, way)), .04, 1.); }
  float sheltered(vec4 soft, vec3 way) { return .1 + .9 * open(soft, way); }
  // the wax on a leaf mirrors a little of everything, without a colour.
  const float wax = .035;
  const vec3 snow = vec3(.78, .84, .9);
`;

const tables = `
  uniform vec3 barks[${2 * kindsAtMost}], leaves[${2 * kindsAtMost}], through[${kindsAtMost}];
  // the widest and the highest point, then the middle of the crown and half its height.
  uniform vec4 crowns[${kindsAtMost}];
  // no two trees of a street have the same green.
  vec3 tint(float n) { return mix(vec3(.86, .94, 1.04), vec3(1.16, 1.06, .84), n); }
`;

const near = {
  vertexShader: `
    #include <common>
    #include <light>
    uniform vec3 eye;
    uniform float near;
    ${model}
    ${foliage}
    ${tables}
    ${lampsAt}
    varying vec3 at, toSun, toEye, sunPart, skyPart, thin, haze;
    varying vec4 mean;
    flat varying vec4 upper, glow;
    flat varying vec3 lower, stem, ridge;
    void main() {
      int kind = int(build.w);
      float leaf = step(.4, face.w), far = distance(eye, place.xyz);
      // the picture has taken over here, and every pixel of the model would be thrown away.
      if (far >= near) { gl_Position = vec4(0., 0., 2., 1.); return; }
      vec3 world = standing(clamp(${range.full.toFixed(1)} / far, .1, 1.));
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      at = vec3(uv, build.w);
      // a spray is flat, but its leaves are not. they face away from the crown as much as they
      // follow the spray, so a mass of leaves has one bright side and not a hundred.
      vec3 n = turned(face.xyz), t = turned(across.xyz), away = turned(soft.xyz);
      n = normalize(n + leaf * (dot(n, away) < 0. ? -away : away));
      t = normalize(t - n * dot(n, t));
      // the fragments compare everything in the frame of their picture.
      vec3 b = cross(n, t) * across.w;
      vec3 eyeWay = normalize(cameraPosition - world);
      toSun = vec3(dot(sun, t), dot(sun, b), dot(sun, n));
      toEye = vec3(dot(eyeWay, t), dot(eyeWay, b), dot(eyeWay, n));
      // a dead frond is straw.
      float dead = leaf * step(face.w, .75);
      vec3 own = tint(build.z) * (.84 + .32 * extra.z), straw = vec3(.23, .165, .09);
      upper = vec4(mix(leaves[2 * kind] * own, straw, dead), smoothstep(near * .82, near, far));
      lower = mix(leaves[2 * kind + 1] * own, straw * .8, dead);
      glow = vec4(1.2 * through[kind] * own * (1. - dead), extra.z);
      stem = barks[2 * kind];
      ridge = barks[2 * kind + 1];
      vec4 lit = vec4(turned(soft.xyz), soft.w);
      sunPart = sunlight * sunReach(world);
      vec3 from = leaf > .5 ? normalize(lit.xyz + vec3(0., .8, 0.)) : n;
      skyPart = ambient(from, world) * sheltered(lit, from);
      if (lamplight > 0.) {
        vec3 way, lamps = lampsAt(world, world.y - place.y, way);
        skyPart += lamplight * lamps * open(lit, way) * (leaf > .5 ? leafUnderLamp : vec3(max(0., .3 + .7 * dot(n, way))));
      }
      // in z the snow that lies on it, in w how much of the sun comes this far.
      mean = vec4(leaf * scattered(dot(eyeWay, sun)), snowfall * open(lit, vec3(0., 1., 0.)) * (leaf > .5 ? .3 + .7 * abs(n.y) : smoothstep(.1, .7, n.y)), open(lit, sun));
      Air between = airTo(world);
      thin = between.through;
      haze = between.added;
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    precision highp sampler2DArray;
    uniform sampler2DArray pictures;
    varying vec3 at, toSun, toEye, sunPart, skyPart, thin, haze;
    varying vec4 mean;
    flat varying vec4 upper, glow;
    flat varying vec3 lower, stem, ridge;
    ${foliage}
    void main() {
      // the frames add up to a finer picture than one of them, so take a sharper copy.
      vec4 texel = texture(pictures, at, -1.);
      float small = fwidth(at.x), size = small * float(textureSize(pictures, 0).x);
      // near leaves have a clear edge. where several share a pixel, their cover is the chance
      // to meet one, so the gaps between them stay open.
      float cover = clamp((texel.a - .5) * max(1.25, 5. / max(size, 1.)) + .54, 0., 1.);
      // a card that you see from its edge would be a line.
      if (mean.x + mean.y > 0.) cover *= smoothstep(.04, .28, abs(toEye.z) / length(toEye));
      if (grain(gl_FragCoord.xy) >= cover * (1. - upper.a)) discard;
      texel.rgb /= max(texel.a, .004);
      bool leaf = texel.b > .25;
      float tone = leaf ? (texel.b - .25) / .75 : texel.b * 4.;
      vec3 n = vec3((texel.rg * 2. - 1.) * (leaf ? 1.5 : 1.), 0.);
      n.z = sqrt(max(.03, 1. - dot(n.xy, n.xy)));
      n *= toEye.z < 0. ? -1. : 1.;
      float slope = dot(n, toSun);
      vec2 lit = vec2(max(slope, 0.), max(-slope, 0.));
      float white = mean.z * smoothstep(.1, .7, tone);
      vec3 shine;
      if (leaf) {
        // single leaves show their own slope, until several of them share a pixel.
        float single = 1. - smoothstep(.008, .03, small);
        lit = mix(mean.xy, lit, single);
        // a leaf stands in the sun or in the shade of another one, never between. the crown
        // knows how many of its leaves the sun reaches here, and the tone, which counts the
        // leaves above, tells which ones they are.
        // even in the open some lie behind another one.
        float first = toSun.z * toEye.z > 0. ? tone : 1. - tone, turn = .8 * smoothstep(.3, .95, first) + .2 * glow.w;
        float blur = mix(.5, .1, single), reached = smoothstep(-blur, blur, .88 * mean.w + turn - 1.);
        vec3 colour = mix((toEye.z > 0. ? upper.rgb : lower) + wax, snow, white), sunny = sunPart * reached;
        shine = colour * (sunny * lit.x + skyPart * mix(.3, 1.2, tone)) + glow.rgb * (1. - white) * (sunny * lit.y + skyPart * .3 * tone);
        shine += sunny * single * .16 * pow(max(0., dot(n, normalize(normalize(toSun) + normalize(toEye)))), 18.);
      } else {
        shine = mix(mix(stem, ridge, tone), snow, white) * (sunPart * mean.w * lit.x + skyPart);
      }
      gl_FragColor = vec4(shine * thin + haze, 1.);
    }`,
};

// a card that faces the eye. each patch of it takes its pixels from one of the nearest
// portraits, at the place where the line of sight meets the crown. that keeps the parts
// of the tree where they belong while you drive past.
const far = {
  vertexShader: `
    #include <common>
    #include <light>
    attribute vec4 place, build;
    uniform vec3 eye;
    uniform float from;
    #include <wind>
    ${foliage}
    ${tables}
    ${lampsAt}
    varying vec3 at, sunPart, skyPart, thin, haze;
    varying vec2 card;
    flat varying vec4 crown, seen;
    flat varying vec3 ray, sunWay, bark, leafy, green;
    void main() {
      float shown = from > 0. ? smoothstep(from * .82, from, distance(eye, place.xyz)) : 1.;
      if (shown <= 0.) { gl_Position = vec4(0., 0., 2., 1.); return; }
      int kind = int(build.w);
      crown = crowns[kind];
      vec3 size = build.xyx, middle = place.xyz + vec3(0., .5 * crown.y * size.y, 0.);
      vec3 way = normalize(cameraPosition - middle);
      vec3 right = normalize(vec3(way.z, 0., -way.x)), over = cross(way, right);
      // the corners of the box around the tree, as this view sees them.
      card = position.xy * vec2(crown.x * size.x, .5 * crown.y * size.y * length(way.xz) + crown.x * size.x * abs(way.y));
      vec3 off = right * card.x + over * card.y, world = middle + off;
      vec2 lean = bend(place.xz, max(0., world.y - place.y), 160., place.x * .7 + place.z * 1.3);
      gl_Position = projectionMatrix * viewMatrix * vec4(world + vec3(lean.x, 0., lean.y), 1.);
      // from here on everything is counted in the frame of the model.
      float c = cos(place.w), s = sin(place.w);
      mat3 unturn = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
      at = unturn * off / size;
      ray = unturn * way / size;
      sunWay = unturn * sun;
      vec3 look = normalize(ray);
      seen = vec4(atan(look.z, look.x) / 6.2832 + 1., asin(clamp(look.y, 0., 1.)), build.w, shown);
      card += place.xz;
      sunPart = sunlight * sunReach(world);
      skyPart = ambient(vec3(0., .6, 0.), world);
      vec3 lampWay;
      if (lamplight > 0.) skyPart += leafUnderLamp * lamplight * lampsAt(world, world.y - place.y, lampWay);
      vec2 mean = .72 * scattered(dot(way, sun));
      vec3 own = tint(build.z), leaf = mix(leaves[2 * kind], leaves[2 * kind + 1], .4) + wax;
      bark = mix(barks[2 * kind], barks[2 * kind + 1], .45);
      leafy = own * (leaf * mean.x + 1.2 * through[kind] * mean.y);
      green = own * (leaf + through[kind] * .2);
      Air between = airTo(world);
      thin = between.through;
      haze = between.added;
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    precision highp sampler2DArray;
    uniform sampler2DArray pictures;
    varying vec3 at, sunPart, skyPart, thin, haze;
    varying vec2 card;
    flat varying vec4 crown, seen;
    flat varying vec3 ray, sunWay, bark, leafy, green;
    ${foliage}
    vec2 chance(vec2 p) {
      p = fract(p * vec2(.1031, .1030));
      p += dot(p, p.yx + 33.33);
      return fract((p.x + p.y) * p.yx * 7.13);
    }
    void main() {
      vec3 squash = 1. / vec3(crown.x, crown.w, crown.x);
      vec3 q = (at - vec3(0., crown.z, 0.)) * squash, w = ray * squash;
      float a = dot(w, w), b = dot(q, w);
      // the leaves that you see lie half way between that shell and the stem.
      vec3 hit = at + ray * ((.55 * sqrt(max(0., b * b - a * (dot(q, q) - 1.))) - b) / a);

      vec2 pick = chance(floor(card * 2.6 + .8 * sin(card.yx * 5.3)) + 7.);
      const vec3 high = vec3(${portraits.high.join(", ")});
      float level = seen.y < high.y
        ? step(pick.y, smoothstep(.25, .75, (seen.y - high.x) / (high.y - high.x)))
        : 1. + step(pick.y, smoothstep(.25, .75, (seen.y - high.y) / (high.z - high.y)));
      float count = level < .5 ? ${portraits.around}. : level < 1.5 ? ${portraits.above}. : 1.;
      float side = seen.x * count, which = floor(side);
      which = mod(which + step(pick.x, smoothstep(.3, .7, side - which)), count);
      float angle = which / count * 6.2831853, tilt = level < .5 ? high.x : level < 1.5 ? high.y : high.z;
      float ca = cos(angle), sa = sin(angle), ct = cos(tilt), st = sin(tilt);
      vec3 right = vec3(sa, 0., -ca), over = vec3(-st * ca, ct, -st * sa), front = vec3(ct * ca, st, ct * sa);
      float tall = .5 * crown.y * ct + crown.x * st;
      vec2 frame = vec2(dot(hit, right) / crown.x, dot(hit, over) / tall) * .5 + .5;
      if (any(greaterThan(abs(frame - .5), vec2(.5)))) discard;
      if (level > 1.5) which = ${portraits.above}.;
      vec4 box = level < .5 ? vec4(which, 0., 1., ${portraits.split}) : vec4(which, ${portraits.split}, 1., .5 - ${portraits.split});
      box.xz /= ${portraits.around}.;
      float texels = float(textureSize(pictures, 0).x) * box.z / (2. * crown.x);
      float lod = log2(max(length(dFdx(card)), 1e-4) * texels) - .35;
      vec4 texel = textureLod(pictures, vec3(box.xy + frame * box.zw, seen.z), clamp(lod, 0., 4.));
      float cover = clamp((texel.a - .5) * max(1., exp2(-lod)) + .5, 0., 1.);
      // the model fades out in the pixels where the picture comes in.
      if (1. - grain(gl_FragCoord.xy) >= cover * seen.w) discard;
      texel.rgb /= max(texel.a, .004);
      vec2 slope = texel.rg * 2. - 1.;
      vec3 n = normalize(right * slope.x + over * slope.y + front * sqrt(max(.02, 1. - dot(slope, slope))));
      float leaf = smoothstep(.2, .3, texel.b);
      vec4 soft = vec4(n, mix(texel.b * 4., (texel.b - .25) / .75, leaf));
      vec3 from = mix(n, normalize(n + vec3(0., .8, 0.)), leaf);
      float reach = open(soft, sunWay);
      vec3 sky = skyPart * (.67 + .23 * from.y) * sheltered(soft, from), sunny = sunPart * reach * (.35 + .65 * reach);
      vec3 shine = mix(bark * (sky + sunny * max(0., dot(n, sunWay))), green * sky + leafy * sunny, leaf);
      if (snowfall > 0.) shine = mix(shine, snow * (sky + .4 * sunny), snowfall * .75 * open(soft, vec3(0., 1., 0.)));
      gl_FragColor = vec4(shine * thin + haze, 1.);
    }`,
};

// the shape alone. the shadow lets the sun fall through small gaps, so it reads them from
// a sharp copy of the picture. a portrait keeps where the light comes from, not a slope.
const shape = (portrait) => ({
  defines: portrait ? { PORTRAIT: 1 } : {},
  vertexShader: `
    ${model}
    varying vec3 at;
    varying vec4 lit;
    void main() {
      at = vec3(uv, build.w);
      float leaf = step(.4, face.w);
      lit = vec4(mat3(viewMatrix) * turned(normalize(soft.xyz * leaf + face.xyz * (1. - .75 * leaf))), soft.w);
      gl_Position = projectionMatrix * viewMatrix * vec4(standing(${portrait ? "1." : shadowShare}), 1.);
    }`,
  fragmentShader: `
    precision highp sampler2DArray;
    uniform sampler2DArray pictures;
    varying vec3 at;
    varying vec4 lit;
    void main() {
      ${portrait ? `
        vec4 texel = texture(pictures, at);
        if (texel.a < .5) discard;
        vec3 n = normalize(lit.xyz);
        float tone = texel.b / texel.a;
        gl_FragColor = vec4(n.xy * .5 + .5, tone > .25 ? .25 + .75 * clamp(lit.w * mix(.3, 1.3, (tone - .25) / .75), 0., 1.) : .24 * lit.w, 1.);
      ` : `
        if (textureLod(pictures, at, 2.5).a < .5) discard;
        gl_FragColor = vec4(1.);
      `}
    }`,
});

export function treeMaterials(pictures, kinds, grown) {
  const colours = (list, n) => ({ value: Array.from({ length: n }, (_, i) => new T.Color(list[i] ?? 0)) });
  const shared = { pictures: { value: pictures }, ...wind };
  const uniforms = {
    ...light,
    ...lampMap,
    ...shared,
    eye: { value: new T.Vector3() },
    near: { value: range.far },
    from: { value: range.far },
    barks: colours(kinds.flatMap((kind) => kind.colour.bark), 2 * kindsAtMost),
    leaves: colours(kinds.flatMap((kind) => kind.colour.leaf), 2 * kindsAtMost),
    through: colours(kinds.map((kind) => kind.colour.through), kindsAtMost),
    crowns: { value: Array.from({ length: kindsAtMost }).flatMap((_, k) => {
      if (!grown[k]) return [1, 1, 0, 1];
      const { wide, high } = grown[k], { base } = kinds[k].crown;
      return [wide, high, base / 2, (high - base) / 2];
    }) },
  };
  const make = (shader, uniforms) => new T.ShaderMaterial({ ...shader, uniforms, side: T.DoubleSide });
  return { uniforms, near: make(near, uniforms), far: make(far, uniforms), shadow: make(shape(false), shared), portrait: make(shape(true), shared) };
}
