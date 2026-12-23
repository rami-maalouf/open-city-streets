// how a tree is drawn: near as a model, far as a card with its portraits, and twice
// without colours, for its shadow and for the portraits themselves. all species share
// these shaders. what differs between them is a row in the tables below.
//
// a leaf sends back a part of the light on its front and lets a part through. how much
// light reaches it, and from where, is known for every corner since the tree has grown.
import * as T from "./three.js";
import { light } from "./air.js";
import { portraits } from "./leaves.js";
import { mobile } from "./mobile.js";
import { wind } from "./wind.js";

// how many species one city can have. all leaves of a tree show up to `full` metres.
// from there on they drop out one by one while the others grow, and past `far` a picture
// takes over. no more than so many models are drawn.
export const kindsAtMost = 8;
export const range = mobile
  ? { full: 14, split: 34, far: 80, models: 90 }
  : { full: 24, split: 60, far: 150, models: 280 };
export const least = 0.14, shadowShare = 0.34;

// where a corner of a tree stands. a leaf that is not needed at this distance shrinks
// into its twig.
const model = `
  attribute vec4 reach, face, across, soft, extra;
  attribute vec4 place, build;
  uniform vec3 eye;
  uniform float near;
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
      tip += leaf * push * .07 * length(tip) * sin(flutter * vec3(8.1, 9.7, 7.3) + own * vec3(1., 1.7, 2.3));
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
  float open(vec4 soft, vec3 way) { return clamp(soft.w * (1. + 1.5 * dot(soft.xyz, way)), .05, 1.); }
  float sheltered(vec4 soft, vec3 way) { return .2 + .8 * open(soft, way); }
  // no two trees of a street have the same green.
  vec3 tint(float n) { return mix(vec3(.88, .95, 1.05), vec3(1.14, 1.05, .84), n); }
  const vec3 snow = vec3(.78, .84, .9);
`;

const tables = `
  uniform vec3 barks[${2 * kindsAtMost}], leaves[${2 * kindsAtMost}], through[${kindsAtMost}];
  // the widest and the highest point, then the middle of the crown and half its height.
  uniform vec4 crowns[${kindsAtMost}];
`;

// models and pictures change places over some metres, pixel by pixel.
const dither = `
  float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }
`;

const near = {
  vertexShader: `
    #include <common>
    #include <light>
    ${model}
    ${foliage}
    ${tables}
    varying vec3 at, toSun, toEye, sunPart, skyPart, mean;
    varying vec4 airPart;
    flat varying vec4 dark;
    flat varying vec3 bright, glow;
    void main() {
      int kind = int(build.w);
      float leaf = face.w, far = distance(eye, place.xyz);
      vec3 world = standing(clamp(${range.full.toFixed(1)} / far, ${least}, 1.));
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      at = vec3(uv, build.w);
      // the fragments compare everything in the frame of their picture.
      vec3 n = turned(face.xyz), t = turned(across.xyz), b = cross(n, t) * across.w;
      vec3 eyeWay = normalize(cameraPosition - world);
      toSun = vec3(dot(sun, t), dot(sun, b), dot(sun, n));
      toEye = vec3(dot(eyeWay, t), dot(eyeWay, b), dot(eyeWay, n));
      vec3 own = tint(build.z) * (.9 + .2 * extra.z);
      dark = vec4(mix(barks[2 * kind], leaves[2 * kind] * own, leaf), smoothstep(near * .9, near, far));
      bright = mix(barks[2 * kind + 1], leaves[2 * kind + 1] * own, leaf);
      glow = through[kind] * own * leaf;
      vec4 lit = vec4(turned(soft.xyz), soft.w);
      sunPart = sunlight * open(lit, sun) * sunReach(world);
      vec3 from = leaf > .4 ? normalize(lit.xyz + vec3(0., .8, 0.)) : n;
      skyPart = ambient(from, world) * sheltered(lit, from);
      // in z the snow that lies on it.
      mean = vec3(leaf * scattered(dot(eyeWay, sun)), snowfall * open(lit, vec3(0., 1., 0.)) * (leaf > .4 ? .3 + .7 * abs(n.y) : smoothstep(.1, .7, n.y)));
      Air between = airTo(world);
      airPart = vec4(between.added, between.through.x);
    }`,
  fragmentShader: `
    precision highp sampler2DArray;
    uniform sampler2DArray pictures;
    varying vec3 at, toSun, toEye, sunPart, skyPart, mean;
    varying vec4 airPart;
    flat varying vec4 dark;
    flat varying vec3 bright, glow;
    ${foliage}
    ${dither}
    void main() {
      if (dark.a > 0. && grain() < dark.a) discard;
      vec4 texel = texture(pictures, at);
      // thin leaves would vanish in the small copies of the picture. keep their weight.
      float small = fwidth(at.x), whole = texel.a * (1. + .2 * log2(max(1., small * float(textureSize(pictures, 0).x))));
      float cover = clamp((whole - .5) / max(fwidth(whole), .001) + .5, 0., 1.);
      if (cover < .05) discard;
      texel.rgb /= texel.a;
      bool leaf = texel.b > .25;
      float tone = leaf ? (texel.b - .25) / .75 : texel.b * 4.;
      vec3 n = vec3(texel.rg * 2. - 1., 0.);
      n.z = sqrt(max(.05, 1. - dot(n.xy, n.xy)));
      n *= toEye.z < 0. ? -1. : 1.;
      float slope = dot(n, toSun);
      vec2 lit = vec2(max(slope, 0.), max(-slope, 0.));
      // single leaves show their own slope, until several of them share a pixel.
      float single = 1.;
      if (mean.x + mean.y > 0.) {
        single = 1. - smoothstep(.001, .005, small);
        lit = mix(mean.xy, lit, single);
      }
      float white = mean.z * smoothstep(.1, .7, tone);
      vec3 colour = mix(mix(dark.rgb, bright, tone), snow, white);
      vec3 shine = colour * (sunPart * lit.x + skyPart) + glow * (1. - white) * (sunPart * lit.y + skyPart * .3);
      if (leaf) shine += sunPart * single * .16 * pow(max(0., dot(n, normalize(normalize(toSun) + normalize(toEye)))), 18.);
      gl_FragColor = vec4(shine * airPart.a + airPart.rgb, cover);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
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
    varying vec3 at, sunPart, skyPart;
    varying vec2 card;
    varying vec4 airPart;
    flat varying vec4 crown, seen;
    flat varying vec3 ray, sunWay, bark, leafy, green;
    void main() {
      float gone = from > 0. ? 1. - smoothstep(from * .9, from, distance(eye, place.xyz)) : 0.;
      if (gone >= 1.) { gl_Position = vec4(0., 0., 2., 1.); return; }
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
      seen = vec4(atan(look.z, look.x) / 6.2832 + 1., asin(clamp(look.y, 0., 1.)), build.w, gone);
      card += place.xz;
      sunPart = sunlight * sunReach(world);
      skyPart = vec3(1. - enclosed(world));
      vec2 mean = scattered(dot(way, sun));
      vec3 own = tint(build.z), leaf = mix(leaves[2 * kind], leaves[2 * kind + 1], .5);
      bark = mix(barks[2 * kind], barks[2 * kind + 1], .45);
      leafy = own * (leaf * mean.x + through[kind] * mean.y);
      green = own * (leaf + through[kind] * .3);
      Air between = airTo(world);
      airPart = vec4(between.added, between.through.x);
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    precision highp sampler2DArray;
    uniform sampler2DArray pictures;
    varying vec3 at, sunPart, skyPart;
    varying vec2 card;
    varying vec4 airPart;
    flat varying vec4 crown, seen;
    flat varying vec3 ray, sunWay, bark, leafy, green;
    ${foliage}
    ${dither}
    vec2 chance(vec2 p) {
      p = fract(p * vec2(.1031, .1030));
      p += dot(p, p.yx + 33.33);
      return fract((p.x + p.y) * p.yx * 7.13);
    }
    void main() {
      if (seen.w > 0. && grain() >= 1. - seen.w) discard;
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
      float turn = seen.x * count, which = floor(turn);
      which = mod(which + step(pick.x, smoothstep(.3, .7, turn - which)), count);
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
      if (cover < .06) discard;
      texel.rgb /= texel.a;
      vec2 slope = texel.rg * 2. - 1.;
      vec3 n = normalize(right * slope.x + over * slope.y + front * sqrt(max(.02, 1. - dot(slope, slope))));
      float leaf = smoothstep(.2, .3, texel.b);
      vec4 soft = vec4(n, mix(texel.b * 4., (texel.b - .25) / .75, leaf));
      vec3 from = mix(n, normalize(n + vec3(0., .8, 0.)), leaf);
      vec3 sky = ambient(from) * skyPart * sheltered(soft, from), sunny = sunPart * open(soft, sunWay);
      vec3 shine = mix(bark * (sky + sunny * max(0., dot(n, sunWay))), green * sky + leafy * sunny, leaf);
      if (snowfall > 0.) shine = mix(shine, snow * (sky + .4 * sunny), snowfall * .75 * open(soft, vec3(0., 1., 0.)));
      gl_FragColor = vec4(shine * airPart.a + airPart.rgb, cover);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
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
      lit = vec4(mat3(viewMatrix) * turned(normalize(soft.xyz * face.w + face.xyz * (1. - .75 * face.w))), soft.w);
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
        gl_FragColor = vec4(n.xy * .5 + .5, tone > .25 ? .25 + .75 * clamp(lit.w * (.6 + .6 * tone), 0., 1.) : .24 * lit.w, 1.);
      ` : `
        if (textureLod(pictures, at, 2.5).a < .5) discard;
        gl_FragColor = vec4(1.);
      `}
    }`,
});

// the ground under a crown sees less of the sky, and least of all beside the stem.
const ground = {
  vertexShader: `
    #include <common>
    #include <light>
    attribute vec4 place, build;
    uniform vec3 eye;
    uniform float near;
    ${tables}
    varying vec2 at;
    varying vec3 dark;
    void main() {
      vec4 crown = crowns[int(build.w)];
      float wide = 1.1 * crown.x * build.x;
      vec3 world = place.xyz + vec3(position.x * wide, .17, position.y * wide);
      at = position.xy;
      // a crown high up leaves more light under it than one near the ground.
      dark = vec3(.34 * min(1., 3. / (2. * crown.z)), .5, wide * wide * 2.5);
      dark.xy *= airTo(world).through.x * (1. - smoothstep(near * .7, near, distance(eye, place.xyz)));
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }`,
  fragmentShader: `
    varying vec2 at;
    varying vec3 dark;
    void main() {
      float r = dot(at, at);
      gl_FragColor = vec4(0., 0., 0., 1. - (1. - dark.x * (1. - smoothstep(0., 1., sqrt(r)))) * (1. - dark.y * exp(-r * dark.z)));
    }`,
};

export function treeMaterials(pictures, kinds, grown) {
  const colours = (list, n) => ({ value: Array.from({ length: n }, (_, i) => new T.Color(list[i] ?? 0)) });
  const shared = { pictures: { value: pictures }, eye: { value: new T.Vector3() }, near: { value: range.far }, ...wind };
  const uniforms = {
    ...light,
    ...shared,
    from: { value: 0 },
    barks: colours(kinds.flatMap((kind) => kind.colour.bark), 2 * kindsAtMost),
    leaves: colours(kinds.flatMap((kind) => kind.colour.leaf), 2 * kindsAtMost),
    through: colours(kinds.map((kind) => kind.colour.through), kindsAtMost),
    crowns: { value: Array.from({ length: kindsAtMost }).flatMap((_, k) => {
      if (!grown[k]) return [1, 1, 0, 1];
      const { wide, high } = grown[k], { base } = kinds[k].crown;
      return [wide, high, base / 2, (high - base) / 2];
    }) },
  };
  const make = (shader, uniforms, rest) => new T.ShaderMaterial({ ...shader, uniforms, ...rest });
  const both = { side: T.DoubleSide };
  return {
    uniforms,
    near: make(near, uniforms, { ...both, alphaToCoverage: true }),
    far: make(far, uniforms, { alphaToCoverage: true }),
    ground: make(ground, uniforms, { ...both, transparent: true, depthWrite: false }),
    shadow: make(shape(false), shared, both),
    portrait: make(shape(true), shared, both),
  };
}
