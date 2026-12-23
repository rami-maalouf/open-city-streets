// the last steps between the light of the scene and the screen.
//
// the scene draws linear light into a target with fewer pixels than the screen. each
// frame looks between the samples of the frame before it, and the frames add up to one
// calm and sharp picture. the last pass sets the exposure and turns light into colours.
import * as T from "./three.js";
import { light } from "./air.js";
import { mobile } from "./mobile.js";
import { capacity, moving } from "./motion.js";

// the scene has this share of the width and height of the screen. every picture looks at
// another point between its samples, and `rounds` of them fill the gaps.
const share = mobile ? 0.75 : 0.67, rounds = 16;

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

const gather = `
  uniform sampler2D light, past, motion, contact;
  uniform highp sampler2D depth, pastDepth;
  uniform vec4 frame, pastFrame;
  uniform highp mat4 back;
  varying vec2 at;
  // how many frames count, how far the past may differ from what stands around the pixel
  // now, how narrow the filter over the new samples is and how sharp the one over the old.
  const float memory = 7., slack = 1.25, narrow = 3., cubic = .5;
  ${squeeze}
  vec3 split(vec3 c) { return vec3(dot(c, vec3(.25, .5, .25)), c.r - c.b, c.g - .5 * (c.r + c.b)); }
  vec3 join(vec3 c) { float t = c.x - .5 * c.z; return vec3(t + .5 * c.y, t + c.z, t - .5 * c.y); }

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
    vec2 here = at * frame.xy + frame.zw;
    ivec2 mid = ivec2(here), edge = ivec2(frame.xy) - 1;
    // alpha holds the share of the light that a dark corner cannot take away.
    float open = textureLod(contact, here / frame.xy, 0.).r;
    vec3 colour = vec3(0.), mean = vec3(0.), square = vec3(0.);
    float total = 0., near = 2., trust = 0.;
    ivec2 nearest = mid;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec2 p = clamp(mid + ivec2(x, y), ivec2(0), edge);
      vec4 s = texelFetch(light, p, 0);
      vec3 c = split(tame(s.rgb * mix(open, 1., clamp(s.a, 0., 1.))));
      vec2 d = vec2(p) + .5 - here;
      float w = exp(-dot(d, d) * narrow);
      colour += c * w;
      total += w;
      trust = max(trust, w);
      mean += c;
      square += c * c;
      float z = texelFetch(depth, p, 0).r;
      if (z < near) { near = z; nearest = p; }
    }
    colour /= total;
    mean /= 9.;
    vec3 spread = sqrt(max(square / 9. - mean * mean, 0.));

    // follow the nearest thing around the pixel, so that its edge moves with it.
    vec2 spot = (vec2(nearest) + .5 - frame.zw) / frame.xy;
    highp vec4 was = back * vec4(spot * 2. - 1., near * 2. - 1., 1.);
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
      // what something nearer covered in the last frame has no past.
      if (!rides && pastFrame.x > 0.) {
        ivec2 q = ivec2(last.xy * pastFrame.xy + pastFrame.zw - .5), end = ivec2(pastFrame.xy) - 1;
        float far = 0.;
        for (int i = 0; i < 4; i++) far = max(far, texelFetch(pastDepth, clamp(q + ivec2(i & 1, i >> 1), ivec2(0), end), 0).r);
        if (1. - far > (1. - last.z) * 1.12 + 2e-6) kept = 0.;
      }
      // keep only what the samples around the pixel allow.
      vec3 over = abs(old - mean) / (spread * slack + .002);
      float most = max(over.x, max(over.y, over.z));
      if (most > 1.) old = mean + (old - mean) / most;
    }
    float weight = kept + trust;
    gl_FragColor = vec4(max(join(mix(old, colour, trust / weight)), 0.), min(weight / memory, 1.));
  }`;

const develop = `
  uniform sampler2D picture, glare;
  uniform float turn;
  varying vec2 at;
  ${squeeze}
  // straight in the middle, so that a colour stays what it is. the toe is short: a camera
  // of today sees into the shade. the rest bends into white and loses its colour on the way.
  vec3 film(vec3 c) {
    c = mix(vec3(dot(c, vec3(1. / 3.))), c, .88);
    vec3 toe = .2 * pow(c * 5., vec3(1.22)), shoulder = 1. - .5 * exp(1. - 2. * c);
    c = mix(mix(toe, c, smoothstep(0., .2, c)), shoulder, step(.5, c));
    c = mix(vec3(dot(c, vec3(1. / 3.))), c, 1. / .88);
    return clamp(c, 0., 1.);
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
    c = mix(c, textureLod(glare, at, 0.).rgb, .035);
    c = film(c);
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
const smoothCorners = `
  uniform sampler2D contact;
  varying vec2 at;
  void main() {
    vec2 texel = 1. / vec2(textureSize(contact, 0));
    gl_FragColor = .25 * (textureLod(contact, at + texel * vec2(-.5, -1.), 0.) + textureLod(contact, at + texel * vec2(1., -.5), 0.)
      + textureLod(contact, at + texel * vec2(.5, 1.), 0.) + textureLod(contact, at + texel * vec2(-1., .5), 0.));
  }`;

// bright things glow a little in the eye and in a lens.
const first = `
  uniform sampler2D picture;
  varying vec2 at;
  ${squeeze}
  void main() {
    vec2 texel = 1. / vec2(textureSize(picture, 0));
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++) c += textureLod(picture, at + texel * (vec2(i & 1, i >> 1) * 2. - 1.), 0.).rgb;
    gl_FragColor = vec4(min(free(c * .25), vec3(40.)), 1.);
  }`;
const smaller = `
  uniform sampler2D picture;
  varying vec2 at;
  void main() {
    vec2 texel = 1. / vec2(textureSize(picture, 0));
    vec3 c = textureLod(picture, at, 0.).rgb * 4.;
    for (int i = 0; i < 4; i++) c += textureLod(picture, at + texel * (vec2(i & 1, i >> 1) * 2. - 1.), 0.).rgb;
    gl_FragColor = vec4(c * .125, 1.);
  }`;
const larger = `
  uniform sampler2D picture;
  varying vec2 at;
  void main() {
    vec2 texel = 1. / vec2(textureSize(picture, 0));
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i & 1, i >> 1) * 2. - 1.;
      c += textureLod(picture, at + texel * o * .5, 0.).rgb * 2. + textureLod(picture, at + texel * vec2(i < 2 ? o.x : 0., i < 2 ? 0. : o.x), 0.).rgb;
    }
    gl_FragColor = vec4(c / 12., .5);
  }`;

// a point between the samples, evenly spread over a few frames.
function shift(i, base) {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r - 0.5;
}

export function createPicture(renderer) {
  const triangle = new T.BufferGeometry();
  triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const flat = new T.Camera();
  const passes = [];
  function pass(uniforms, fragmentShader, options) {
    const vertexShader = `
      varying vec2 at;
      void main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
    const material = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, ...options });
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
  const drawn = buffer(T.NearestFilter, { depthBuffer: true });
  const history = [buffer(T.LinearFilter), buffer(T.LinearFilter)];
  const motion = buffer(T.NearestFilter);
  const shade = [0, 1].map(() => buffer(T.LinearFilter, { type: T.UnsignedByteType, format: T.RedFormat }));
  const glares = Array.from({ length: 5 }, () => buffer(T.LinearFilter));
  let depths = [];

  const shared = {
    depth: { value: null }, pastDepth: { value: null },
    frame: { value: new Float32Array(4) }, pastFrame: { value: new Float32Array(4) },
    turn: light.turn,
  };
  const given = {
    ...shared,
    light: { value: drawn.texture }, past: { value: null }, motion: { value: motion.texture }, contact: { value: shade[1].texture },
    back: { value: new T.Matrix4() },
  };
  const add = pass(given, gather);
  const seen = { ...shared, lens: { value: new Float32Array(4) }, near: { value: 0 }, far: { value: 0 } };
  const darken = pass(seen, corners);
  const soften = pass({ contact: { value: shade[0].texture } }, smoothCorners);
  const shown = { picture: { value: null }, glare: { value: glares[0].texture }, turn: light.turn };
  const finish = pass(shown, develop);
  const source = { picture: { value: null } };
  const start = pass(source, first);
  const shrink = pass(source, smaller);
  const grow = pass(source, larger, { transparent: true, blending: T.NormalBlending, premultipliedAlpha: false });

  // the boxes of the things that move.
  const boxes = new T.InstancedBufferGeometry().copy(new T.BoxGeometry(2, 2, 2));
  const numbers = new T.InstancedInterleavedBuffer(moving.boxes, 24, 1).setUsage(T.DynamicDrawUsage);
  ["nowA", "nowB", "nowC", "lastA", "lastB", "lastC"].forEach((name, i) =>
    boxes.setAttribute(name, new T.InterleavedBufferAttribute(numbers, 4, i * 4)));
  const lens = { now: new T.Matrix4(), last: new T.Matrix4(), inverse: new T.Matrix4() };
  const rides = new T.Mesh(boxes, new T.ShaderMaterial({
    uniforms: { ...shared, lens: { value: lens.now }, lastLens: { value: lens.last }, unlens: { value: lens.inverse } },
    vertexShader: followVertex, fragmentShader: followFragment, side: T.BackSide, depthTest: false, depthWrite: false,
  }));
  rides.frustumCulled = false;
  passes.push(rides);

  let turn = 0, width = 0, height = 0, scale = 1, size = 0, from, still = 0, moved = false;
  function resize() {
    const { width: w, height: h } = renderer.domElement;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      for (const target of history) target.setSize(w, h);
      glares.forEach((target, i) => target.setSize(Math.max(1, w >> (i + 2)), Math.max(1, h >> (i + 2))));
      from = null;
    }
    size = share * scale;
    const x = Math.ceil(w * size), y = Math.ceil(h * size);
    drawn.setSize(x, y);
    motion.setSize(x, y);
    for (const target of shade) target.setSize(x >> 1, y >> 1);
    for (const depth of depths) depth.dispose();
    depths = [0, 1].map(() => new T.DepthTexture(x, y, T.UnsignedIntType));
    shared.frame.value.fill(0);
    still = 0;
  }

  return {
    // a slow device draws fewer pixels while it moves. the size of the screen stays.
    scale(value) {
      scale = value;
    },
    // whether the last pictures still add up. a scene at rest has to be drawn until then.
    get settling() {
      return still < rounds;
    },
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
      shared.pastFrame.value.set(shared.frame.value);
      shared.frame.value.set([w, h, x, y]);
      elements[8] -= (2 * x) / w;
      elements[9] -= (2 * y) / h;
      drawn.depthTexture = depths[k];
      renderer.setRenderTarget(drawn);
      renderer.render(scene, camera);
      elements[8] += (2 * x) / w;
      elements[9] += (2 * y) / h;

      shared.depth.value = depths[k];
      shared.pastDepth.value = depths[1 - k];
      if (moving.count || moved) {
        numbers.needsUpdate = true;
        boxes.instanceCount = moving.count;
        renderer.setRenderTarget(motion);
        renderer.setClearColor(0, 0);
        renderer.clear();
        if (moving.count) renderer.render(rides, flat);
        moved = moving.count > 0;
      }
      moving.count = 0;
      moving.frame++;

      seen.lens.value.set([1 / elements[0], 1 / elements[5], elements[8], elements[9]]);
      seen.near.value = camera.near;
      seen.far.value = camera.far;
      darken(shade[0]);
      soften(shade[1]);

      given.back.value.multiplyMatrices(lens.last, lens.inverse);
      given.past.value = history[1 - k].texture;
      if (from !== scene) {
        renderer.setRenderTarget(history[1 - k]);
        renderer.setClearColor(0, 0);
        renderer.clear();
      }
      from = scene;
      add(history[k]);

      source.picture.value = shown.picture.value = history[k].texture;
      start(glares[0]);
      for (let i = 1; i < glares.length; i++) {
        source.picture.value = glares[i - 1].texture;
        shrink(glares[i]);
      }
      const { autoClear } = renderer;
      renderer.autoClear = false;
      for (let i = glares.length - 1; i > 0; i--) {
        source.picture.value = glares[i].texture;
        grow(glares[i - 1]);
      }
      renderer.autoClear = autoClear;
      finish(null);
    },
    dispose() {
      for (const target of targets) target.dispose();
      for (const depth of depths) depth.dispose();
      for (const { material } of passes) material.dispose();
      triangle.dispose();
      boxes.dispose();
    },
  };
}
