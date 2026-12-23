// the last steps between the light of the scene and the screen.
//
// the scene draws linear light into a target with fewer pixels than the screen. each
// frame looks between the samples of the frame before it, and the frames add up to one
// calm and sharp picture. the last pass sets the exposure and turns light into colours.
import * as T from "./three.js";
import { light } from "./air.js";
import { beneath, flyer, flyerFrom } from "./airliner-ground.js";
import { mobile } from "./mobile.js";
import { findMist, mist, mistTo } from "./mist.js";
import { capacity, moving } from "./motion.js";

// the scene has this share of the width and height of the screen. every picture looks at
// another point between its samples, and `rounds` of them fill the gaps.
const share = mobile ? 0.75 : 0.67, rounds = 16;
// an eye needs about this many seconds for most of the way into the light and into the dark.
const blinded = 0.25, opened = 0.8;

// light of any strength between nought and one, so that one very bright sample cannot
// outweigh its neighbours.
const squeeze = `
  float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
  vec3 tame(vec3 c) { c = clamp(c, 0., 400.); return c / (1. + peak(c)); }
  vec3 free(vec3 c) { return c / max(1. - peak(c), .0025); }`;

// where a thing that moves by itself was in the last frame. each one draws the back of
// its box, and a pixel counts when the surface behind it lies inside that box.
const followVertex = `
  attribute vec4 nowA, nowB, nowC, lastA, lastB, lastC;
  uniform mat4 lens, lastLens;
  flat varying highp vec4 inA, inB, inC, outA, outB, outC;
  void main() {
    mat4 now = mat4(vec4(nowA.xyz, 0.), vec4(nowB.xyz, 0.), vec4(nowC.xyz, 0.), vec4(nowA.w, nowB.w, nowC.w, 1.));
    mat4 inner = transpose(inverse(now));
    inA = inner[0]; inB = inner[1]; inC = inner[2];
    mat4 last = lastLens * mat4(vec4(lastA.xyz, 0.), vec4(lastB.xyz, 0.), vec4(lastC.xyz, 0.), vec4(lastA.w, lastB.w, lastC.w, 1.));
    last = transpose(last);
    outA = last[0]; outB = last[1]; outC = last[3];
    vec4 world = now * vec4(position, 1.);
    gl_Position = lens * world;
  }`;
const followFragment = `
  uniform highp sampler2D depth;
  uniform highp mat4 unlens;
  uniform vec4 frame;
  flat varying highp vec4 inA, inB, inC, outA, outB, outC;
  void main() {
    highp vec2 at = (gl_FragCoord.xy - frame.zw) / frame.xy;
    highp float z = texelFetch(depth, ivec2(gl_FragCoord.xy), 0).r;
    highp vec4 world = unlens * vec4(at * 2. - 1., z * 2. - 1., 1.);
    world /= world.w;
    highp vec4 inside = vec4(dot(inA, world), dot(inB, world), dot(inC, world), 1.);
    if (max(abs(inside.x), max(abs(inside.y), abs(inside.z))) > 1.) discard;
    highp vec2 last = vec2(dot(outA, inside), dot(outB, inside)) / dot(outC, inside);
    gl_FragColor = vec4(last * .5 + .5 - at, 1., 1.);
  }`;

// the corners of the boxes for a flight: the column of the shadow, the ground below, or the eye.
const aloftVertex = `
  uniform bool whole;
  uniform highp vec3 mistEye;
  uniform highp mat4 lens, flyerHome;
  uniform highp mat3 flyerFrame;
  uniform float flyerFar;
  uniform vec3 flyerCentre, flyerBody;
  uniform vec4 flyerWing;
  void main() {
    highp vec3 place = gl_InstanceID == 0
      ? inverse(flyerFrame) * vec3(1.05 * position.xy, position.z > 0. ? 1. : -flyerFar) + flyerCentre
      : vec3(position.x * (flyerWing.x + 12.), 9. * position.y - 5., position.z * (flyerBody.z + 12.));
    gl_Position = lens * (whole ? vec4(mistEye + position, 1.) : flyerHome * vec4(place, 1.));
    // nothing of a box is too near or too far.
    gl_Position.z = 0.;
  }`;

const gather = `
  uniform sampler2D light, past, motion, contact;
  uniform highp sampler2D depth;
  uniform vec4 frame;
  uniform highp mat4 back;
  #ifndef ALOFT
  varying vec2 at;
  #endif
  // how many frames count, how far the past may differ from what stands around the pixel
  // now, how narrow the filter over the new samples is and how sharp the one over the old.
  const float memory = 7., slack = 1.5, narrow = 3., cubic = .5;
  const ivec2 around[5] = ivec2[](ivec2(0), ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
  ${squeeze}
  vec3 split(vec3 c) { return vec3(dot(c, vec3(.25, .5, .25)), c.r - c.b, c.g - .5 * (c.r + c.b)); }
  vec3 join(vec3 c) { float t = c.x - .5 * c.z; return vec3(t + .5 * c.y, t + c.z, t - .5 * c.y); }

  // in flight: the shadow of the own aircraft, and the cloud around it.
  #ifdef ALOFT
  #include <common>
  #include <light>
  uniform bool whole;
  uniform highp mat4 unlens;
  ${beneath}
  ${mistTo}
  #endif

  // the last picture through a sharp filter, so that moving it does not blur it.
  vec4 remember(vec2 uv) {
    vec2 size = vec2(textureSize(past, 0));
    vec2 p = uv * size, c = floor(p - .5) + .5, f = p - c, g = 1. - f;
    vec2 a = -cubic * f * g * g;
    vec2 b = 1. + f * f * ((2. - cubic) * f - (3. - cubic));
    vec2 d = 1. + g * g * ((2. - cubic) * g - (3. - cubic));
    vec2 e = -cubic * g * f * f;
    vec2 m = b + d, s = (c - 1.) / size, t = (c + 2.) / size, o = (c + d / m) / size;
    vec4 middle = textureLod(past, o, 0.);
    vec3 sum = middle.rgb * m.x * m.y
      + textureLod(past, vec2(o.x, s.y), 0.).rgb * m.x * a.y
      + textureLod(past, vec2(s.x, o.y), 0.).rgb * a.x * m.y
      + textureLod(past, vec2(t.x, o.y), 0.).rgb * e.x * m.y
      + textureLod(past, vec2(o.x, t.y), 0.).rgb * m.x * e.y;
    float total = m.x * m.y + m.x * a.y + a.x * m.y + e.x * m.y + m.x * e.y;
    return vec4(max(sum / total, 0.), middle.a);
  }

  void main() {
    #ifdef ALOFT
    vec2 at = gl_FragCoord.xy / vec2(textureSize(past, 0));
    #endif
    vec2 here = at * frame.xy + frame.zw;
    ivec2 mid = ivec2(here), edge = ivec2(frame.xy) - 1;
    // alpha holds the share of the light that a dark corner cannot take away.
    vec2 spot = here / frame.xy, texel = 1. / vec2(textureSize(contact, 0));
    #ifdef ALOFT
    // the shadow of the own aircraft, whose skin knows its shade already and says so with an
    // alpha of two. the plain pass has done every other pixel.
    bool shaded = flyerThere > 0. && beneathReaches(vec3(spot, texelFetch(depth, mid, 0).r)), misty = false;
    if (!shaded && !whole) discard;
    #endif
    float open = .25 * (textureLod(contact, spot + texel * vec2(-.5, -1.), 0.).r + textureLod(contact, spot + texel * vec2(1., -.5), 0.).r
      + textureLod(contact, spot + texel * vec2(.5, 1.), 0.).r + textureLod(contact, spot + texel * vec2(-1., .5), 0.).r);
    #ifdef ALOFT
    float noise = grain(gl_FragCoord.xy), brightest = 0., darkest = 1.;
    highp vec3 places[5];
    vec4 veil[5];
    if (mistFar > 0.) {
      for (int i = 0; i < 5; i++) {
        ivec2 p = clamp(mid + around[i], ivec2(0), edge);
        highp vec4 place = unlens * vec4((vec2(p) + .5 - frame.zw) / frame.xy * 2. - 1., texelFetch(depth, p, 0).r * 2. - 1., 1.);
        places[i] = place.xyz / place.w;
        if (i == 0 && !(misty = mistReaches(places[0]))) break;
      }
      if (misty) mistTo(places, noise, veil);
    }
    #endif
    vec3 colour = vec3(0.), mean = vec3(0.), square = vec3(0.);
    float total = 0., near = 2., trust = 0.;
    ivec2 nearest = mid;
    for (int i = 0; i < 5; i++) {
      ivec2 p = clamp(mid + around[i], ivec2(0), edge);
      vec4 s = texelFetch(light, p, 0);
      float z = texelFetch(depth, p, 0).r;
      vec3 kept = vec3(mix(open, 1., clamp(s.a, 0., 1.)));
      #ifdef ALOFT
      if (shaded && s.a < 1.5) {
        vec2 left = beneath(vec3((vec2(p) + .5 - frame.zw) / frame.xy, z), noise + float(i) * .2);
        kept = keeps(clamp(s.a, 0., 1.), open, left);
        darkest = min(darkest, left.x);
        brightest = max(brightest, left.x);
      }
      #endif
      s.rgb *= kept;
      #ifdef ALOFT
      if (misty) s.rgb = s.rgb * veil[i].a + veil[i].rgb;
      #endif
      vec3 c = split(tame(s.rgb));
      vec2 d = vec2(p) + .5 - here;
      float w = exp(-dot(d, d) * narrow);
      colour += c * w;
      total += w;
      trust = max(trust, w);
      mean += c;
      square += c * c;
      if (z < near) { near = z; nearest = p; }
    }
    colour /= total;
    mean /= 5.;
    vec3 spread = sqrt(max(square / 5. - mean * mean, 0.));

    // follow the nearest thing around the pixel, so that its edge moves with it.
    spot = (vec2(nearest) + .5 - frame.zw) / frame.xy;
    highp mat4 way = back;
    #ifdef ALOFT
    // the edge of the shadow moves with the aircraft.
    if (brightest - darkest > .1) way = flyerBack;
    #endif
    highp vec4 was = way * vec4(spot * 2. - 1., near * 2. - 1., 1.);
    highp vec3 last = was.xyz / was.w * .5 + .5;
    vec3 own = texelFetch(motion, nearest, 0).rgb;
    bool rides = own.b > .5;
    if (rides) last.xy = spot + own.rg;
    vec2 uv = at + last.xy - spot;
    vec3 old = colour;
    float kept = 0.;
    if (was.w > 0. && all(greaterThan(uv, vec2(0.))) && all(lessThan(uv, vec2(1.)))) {
      vec4 found = remember(uv);
      old = split(found.rgb);
      kept = found.a * memory;
      // keep only what the samples around the pixel allow. what was far from them has
      // little to say: something else stood there.
      vec3 over = abs(old - mean) / (spread * slack + .002);
      float most = max(over.x, max(over.y, over.z));
      if (most > 1.) {
        old = mean + (old - mean) / most;
        kept /= .8 + .2 * most;
      }
    }
    float weight = kept + trust;
    gl_FragColor = vec4(max(join(mix(old, colour, trust / weight)), 0.), min(weight / memory, 1.));
  }`;

const develop = `
  uniform sampler2D picture, glare;
  uniform float turn, lamplight;
  varying vec2 at;
  ${squeeze}
  // a soft curve like the one of a camera: the middle stays, the shade keeps its drawing and
  // bright light bends into white. a bright colour loses a part of its colour on the way, but
  // the evening sun on a wall stays golden.
  vec3 film(vec3 c) {
    const vec3 seen = vec3(.2126, .7152, .0722);
    float bright = max(dot(c, seen), 1e-5), curved = pow(bright, 1.4);
    vec3 own = pow(mix(vec3(bright), c, .86), vec3(1.4));
    own /= own + .39;
    own = mix(vec3(dot(own, seen)), own, 1.32);
    return clamp(1.04 * mix(own, c * curved / ((curved + .39) * bright), .35 * smoothstep(.3, 1.5, bright)), 0., 1.);
  }
  float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  // the picture was put together from fewer samples than pixels. raise what stands out
  // from its neighbours, but never above the brightest or below the darkest of them.
  vec3 crisp(ivec2 p) {
    vec3 c = texelFetch(picture, p, 0).rgb;
    ivec2 end = textureSize(picture, 0) - 1;
    vec3 n = texelFetch(picture, min(p + ivec2(0, 1), end), 0).rgb, s = texelFetch(picture, max(p - ivec2(0, 1), 0), 0).rgb;
    vec3 e = texelFetch(picture, min(p + ivec2(1, 0), end), 0).rgb, w = texelFetch(picture, max(p - ivec2(1, 0), 0), 0).rgb;
    vec3 low = min(min(n, s), min(e, w)), high = max(max(n, s), max(e, w));
    vec3 room = min(low, 1. - high) / max(high, 1e-4);
    float more = -.17 * sqrt(clamp(min(room.r, min(room.g, room.b)), 0., 1.));
    return clamp((c + more * (n + s + e + w)) / (1. + 4. * more), min(low, c), max(high, c));
  }
  void main() {
    vec3 c = free(crisp(ivec2(gl_FragCoord.xy)));
    vec4 glow = textureLod(glare, at, 0.);
    c = mix(c, glow.rgb, .035);
    // open up in a deep street or a tunnel and close a little before a bright wall, but not
    // all the way: a dark place has to stay darker than a bright one.
    c = film(c * exp2(clamp(.55 * (mix(-2.6, -4.6, lamplight) - glow.a), -.5, 1.3)));
    c = mix(1.055 * pow(c, vec3(1. / 2.4)) - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308))));
    // half a step of grain hides the steps of a slow gradient.
    float grain = noise(gl_FragCoord.xy + 5.588238 * turn);
    gl_FragColor = vec4(c + (grain - .5) / 255., 1.);
  }`;

// a dark corner sees less of the sky and of the street. half of the pixels are enough.
const corners = `
  uniform highp sampler2D depth;
  uniform highp vec4 frame, lens;
  uniform float turn;
  uniform highp float near, far;
  varying vec2 at;
  highp float reach(ivec2 p) {
    highp float z = texelFetch(depth, clamp(p, ivec2(0), ivec2(frame.xy) - 1), 0).r;
    return near * far / (far - z * (far - near));
  }
  vec3 place(vec2 p, float d) { return vec3((p / frame.xy * 2. - 1. + lens.zw) * lens.xy * d, d); }
  void main() {
    ivec2 mid = ivec2(gl_FragCoord.xy) * 2;
    float d = reach(mid);
    if (d > 160.) { gl_FragColor = vec4(1.); return; }
    vec2 here = vec2(mid) + .5;
    vec3 p = place(here, d);
    vec3 e = place(here + vec2(2., 0.), reach(mid + ivec2(2, 0))) - p, w = p - place(here - vec2(2., 0.), reach(mid - ivec2(2, 0)));
    vec3 n = place(here + vec2(0., 2.), reach(mid + ivec2(0, 2))) - p, s = p - place(here - vec2(0., 2.), reach(mid - ivec2(0, 2)));
    vec3 face = normalize(cross(abs(e.z) < abs(w.z) ? e : w, abs(n.z) < abs(s.z) ? n : s));
    if (dot(face, p) > 0.) face = -face;
    float phase = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * turn, vec2(.06711056, .00583715))));
    float size = clamp(.5 * frame.y / (lens.y * d) * .9, 3., 60.);
    float dark = 0.;
    for (int i = 0; i < 8; i++) {
      float r = (float(i) + phase) / 8.;
      float angle = (float(i) * 2.4 + phase * 6.2832);
      ivec2 q = mid + ivec2(vec2(cos(angle), sin(angle)) * (r * r * size + 1.5));
      vec3 v = place(vec2(q) + .5, reach(q)) - p;
      float l2 = dot(v, v), up = dot(v, face);
      dark += max(0., up - .012 * d * .1 - .02) / (l2 + .06) * max(0., 1. - l2 / 1.4);
    }
    gl_FragColor = vec4(clamp(1. - dark * .42, 0., 1.));
  }`;

// bright things glow a little in the eye and in a lens.
const first = `
  uniform sampler2D picture;
  uniform highp sampler2D depth;
  uniform highp vec4 frame;
  uniform highp float near, far;
  varying vec2 at;
  ${squeeze}
  void main() {
    vec2 texel = 1. / vec2(textureSize(picture, 0));
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++) c += textureLod(picture, at + texel * (vec2(i & 1, i >> 1) * 2. - 1.), 0.).rgb;
    // the wet road and the car mirror this picture, and have to know how far away things are.
    highp float z = texelFetch(depth, ivec2(at * frame.xy + frame.zw), 0).r;
    gl_FragColor = vec4(min(free(c * .25), vec3(40.)), min(near * far / (far - z * (far - near)), 60000.));
  }`;
// the same picture ever smaller lies in the levels of its texture. add them up, each one
// through a wide and soft filter, because it has few pixels.
const spreadOut = `
  uniform sampler2D picture;
  varying vec2 at;
  flat varying highp float met;
  vec3 wide(int level) {
    vec2 size = vec2(textureSize(picture, level)), p = at * size - .5, c = floor(p), f = p - c, g = 1. - f;
    vec2 a = g * g * g / 6., d = f * f * f / 6., b = 2. / 3. - f * f * (1. - .5 * f), s = a + b, u = 1. - s;
    vec4 o = vec4(c - .5 + b / s, c + 1.5 + d / u) / size.xyxy;
    float l = float(level);
    return s.y * (s.x * textureLod(picture, o.xy, l).rgb + u.x * textureLod(picture, o.zy, l).rgb)
      + u.y * (s.x * textureLod(picture, o.xw, l).rgb + u.x * textureLod(picture, o.zw, l).rgb);
  }
  void main() {
    vec3 c = .5 * textureLod(picture, at, 0.).rgb + .25 * wide(1) + .125 * wide(2) + .0625 * (wide(3) + wide(4));
    gl_FragColor = vec4(c, met);
  }`;
// how bright the view is, for the eye. a mean of logarithms, so that one lamp or a piece of
// sky does not blind it. the road ahead counts most. the alpha of the glow remembers it.
const measure = `
  uniform sampler2D picture, last;
  uniform highp vec2 pace;
  varying vec2 at;
  flat varying highp float met;
  void main() {
    at = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
    float sum = 0., total = 0.;
    for (int i = 0; i < 70; i++) {
      vec2 p = (vec2(i % 10, i / 10) + .5) / vec2(10., 7.), d = (p - vec2(.5, .34)) / vec2(.42, .24);
      float w = exp(-dot(d, d));
      sum += w * log2(max(dot(textureLod(picture, p, 4.).rgb, vec3(.2126, .7152, .0722)), .002));
      total += w;
    }
    highp float was = texelFetch(last, ivec2(0), 0).a, now = sum / total;
    met = mix(was, now, now > was ? pace.x : pace.y);
  }`;

// a point between the samples, evenly spread over a few frames.
function shift(i, base) {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r - 0.5;
}

// every picture of the scene has this format, also the one in the mirrors. a graphics driver
// builds all the shaders again for any other.
export const plain = { type: T.HalfFloatType };

export function createPicture(renderer) {
  const triangle = new T.BufferGeometry();
  triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const flat = new T.Camera();
  const passes = [];
  const plain = `
    varying vec2 at;
    void main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
  function pass(uniforms, fragmentShader, vertexShader = plain) {
    const material = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false });
    const mesh = new T.Mesh(triangle, material);
    mesh.frustumCulled = false;
    passes.push(mesh);
    return (target) => {
      renderer.setRenderTarget(target);
      renderer.render(mesh, flat);
    };
  }
  const targets = [];
  const buffer = (filter, more) => {
    const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, magFilter: filter, minFilter: filter, depthBuffer: false, ...more });
    targets.push(target);
    return target;
  };
  const drawn = buffer(T.NearestFilter, { depthBuffer: true, depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType) });
  const history = [buffer(T.LinearFilter), buffer(T.LinearFilter)];
  const motion = buffer(T.NearestFilter);
  const shade = buffer(T.LinearFilter, { type: T.UnsignedByteType, format: T.RedFormat });
  const bright = buffer(T.LinearFilter, { minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true }), glows = [buffer(T.LinearFilter), buffer(T.LinearFilter)];
  light.lastPicture.value = bright.texture;

  const shared = {
    depth: { value: drawn.depthTexture }, frame: { value: new Float32Array(4) },
    turn: light.turn,
  };
  const lens = { now: new T.Matrix4(), last: new T.Matrix4(), inverse: new T.Matrix4() }, flown = new T.Matrix4();
  const unlens = { value: lens.inverse };
  const given = {
    ...shared,
    light: { value: drawn.texture }, past: { value: null }, motion: { value: motion.texture }, contact: { value: shade.texture },
    back: { value: new T.Matrix4() },
  };
  const add = pass(given, gather);
  // a flight needs more of this pass, but only where the shadow of the aircraft and the ground
  // close below it are. boxes around them pick these pixels. in a cloud the box stands around
  // the eye and picks all. until the shader is built, the plain pass goes on.
  let aloft, ready = false;
  const reach = { whole: { value: false }, lens: { value: lens.now }, flyerHome: { value: new T.Matrix4() } };
  function fly() {
    if (!aloft) {
      aloft = new T.Mesh(new T.InstancedBufferGeometry().copy(new T.BoxGeometry(2, 2, 2)), new T.ShaderMaterial({
        uniforms: { ...light, ...given, ...flyer, ...mist, ...reach, unlens },
        vertexShader: aloftVertex, fragmentShader: "#define ALOFT\n" + gather, side: T.BackSide, depthTest: false, depthWrite: false,
      }));
      aloft.frustumCulled = false;
      renderer.compileAsync(aloft, flat).then(() => { ready = true; });
    }
    flyer.flyerLens.value.multiplyMatrices(flyerFrom, lens.inverse);
    flyer.flyerBack.value.multiplyMatrices(lens.last, flown).multiply(flyer.flyerLens.value);
    reach.flyerHome.value.copy(flown.copy(flyerFrom).invert());
  }
  const seen = { ...shared, lens: { value: new Float32Array(4) }, near: { value: 0 }, far: { value: 0 } };
  const darken = pass(seen, corners);
  const shown = { picture: { value: null }, glare: { value: null }, turn: light.turn, lamplight: light.lamplight };
  const finish = pass(shown, develop);
  const source = { ...shared, near: seen.near, far: seen.far, picture: { value: null } };
  const start = pass(source, first);
  const eye = { picture: { value: bright.texture }, last: { value: null }, pace: { value: new T.Vector2() } };
  const spread = pass(eye, spreadOut, measure);

  // the boxes of the things that move.
  const boxes = new T.InstancedBufferGeometry().copy(new T.BoxGeometry(2, 2, 2));
  const numbers = new T.InstancedInterleavedBuffer(moving.boxes, 24, 1).setUsage(T.DynamicDrawUsage);
  ["nowA", "nowB", "nowC", "lastA", "lastB", "lastC"].forEach((name, i) =>
    boxes.setAttribute(name, new T.InterleavedBufferAttribute(numbers, 4, i * 4)));
  const rides = new T.Mesh(boxes, new T.ShaderMaterial({
    uniforms: { ...shared, lens: { value: lens.now }, lastLens: { value: lens.last }, unlens },
    vertexShader: followVertex, fragmentShader: followFragment, side: T.BackSide, depthTest: false, depthWrite: false,
  }));
  rides.frustumCulled = false;
  passes.push(rides);

  let turn = 0, width = 0, height = 0, scale = 1, size = 0, from, still = 0, moved = false, clock = 0;
  function resize() {
    const { width: w, height: h } = renderer.domElement;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      for (const target of history) target.setSize(w, h);
      for (const target of [bright, ...glows]) target.setSize(w >> 2, h >> 2);
      from = null;
    }
    size = share * scale;
    const x = Math.ceil(w * size), y = Math.ceil(h * size);
    drawn.setSize(x, y);
    motion.setSize(x, y);
    shade.setSize(x >> 1, y >> 1);
    still = 0;
  }

  const view = {
    // a slow device draws fewer pixels while it moves. the size of the screen stays.
    scale(value) {
      scale = value;
    },
    // whether the last pictures still add up and the eye still adapts. a scene at rest has
    // to be drawn until then.
    get settling() {
      return still < 6 * rounds;
    },
    // a first picture of nothing gets all passes ready.
    prepare: (pass) => pass(passes, () => {
      moving.count = 1;
      view.draw(new T.Scene(), new T.PerspectiveCamera());
    }),
    draw(scene, camera, busy = true) {
      if (share * scale !== size || renderer.domElement.width !== width || renderer.domElement.height !== height) resize();
      // a jump to another place has nothing to do with the last picture.
      still = busy || from !== scene ? 0 : still + 1;
      const { width: w, height: h } = drawn;
      const k = ++turn & 1, x = shift((turn % rounds) + 1, 2), y = shift((turn % rounds) + 1, 3);
      light.turn.value = turn % 64;
      const { elements } = camera.projectionMatrix;
      camera.updateMatrixWorld();
      lens.last.copy(lens.now);
      lens.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      lens.inverse.copy(lens.now).invert();
      shared.frame.value.set([w, h, x, y]);
      elements[8] -= (2 * x) / w;
      elements[9] -= (2 * y) / h;
      // what mirrors the last picture must not see one of another place.
      if (from === scene) light.lastLens.value.copy(lens.last);
      else light.lastLens.value.multiplyScalar(0);
      renderer.setRenderTarget(drawn);
      renderer.render(scene, camera);
      elements[8] += (2 * x) / w;
      elements[9] += (2 * y) / h;

      if (moving.count || moved) {
        numbers.needsUpdate = true;
        boxes.instanceCount = moving.count;
        renderer.setRenderTarget(motion);
        renderer.setClearColor(0, 0);
        if (moving.count) renderer.render(rides, flat);
        else renderer.clear();
        moved = moving.count > 0;
      }
      moving.count = 0;
      moving.frame++;

      seen.lens.value.set([1 / elements[0], 1 / elements[5], elements[8], elements[9]]);
      seen.near.value = camera.near;
      seen.far.value = camera.far;
      darken(shade);

      given.back.value.multiplyMatrices(lens.last, lens.inverse);
      given.past.value = history[1 - k].texture;
      const fresh = from !== scene;
      if (fresh) {
        renderer.setRenderTarget(history[1 - k]);
        renderer.setClearColor(0, 0);
        renderer.clear();
      }
      from = scene;
      const misty = findMist(camera);
      if (misty || flyer.flyerThere.value > 0) fly();
      if (!misty || !ready) add(history[k]);
      if (ready && (misty || flyer.flyerThere.value > 0)) {
        reach.whole.value = misty;
        // the ground matters only when the aircraft is low.
        aloft.geometry.instanceCount = misty || reach.flyerHome.value.elements[13] > 60 ? 1 : 2;
        renderer.autoClear = false;
        renderer.setRenderTarget(history[k]);
        renderer.render(aloft, flat);
        renderer.autoClear = true;
      }

      source.picture.value = shown.picture.value = history[k].texture;
      start(bright);
      const now = performance.now(), passed = Math.min(0.1, (now - clock) / 1000);
      clock = now;
      if (fresh) eye.pace.value.set(1, 1);
      else eye.pace.value.set(1 - Math.exp(-passed / blinded), 1 - Math.exp(-passed / opened));
      eye.last.value = glows[1 - k].texture;
      shown.glare.value = glows[k].texture;
      spread(glows[k]);
      finish(null);
    },
    dispose() {
      for (const target of targets) target.dispose();
      for (const { material } of passes) material.dispose();
      triangle.dispose();
      boxes.dispose();
      aloft?.geometry.dispose();
      aloft?.material.dispose();
    },
  };
  return view;
}
