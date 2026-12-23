// the last steps between the light of the scene and the screen.
//
// the scene draws linear light into a target with fewer pixels than the screen. each
// frame looks between the samples of the frame before it, and the frames add up to one
// calm and sharp picture. the last pass sets the exposure and turns light into colours.
import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { moving } from "./motion.js";

const standard = {
  share: mobile ? 0.75 : 0.67,
  memory: 7,
  slack: 1.25,
  narrow: 3,
  cubic: 0.5,
  contact: 1,
  bloom: 0.035,
  exposure: 1,
  steady: 1,
};
const tuned = () => ({ ...standard, ...globalThis.tune });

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
  flat varying vec4 inA, inB, inC, outA, outB, outC;
  varying vec3 far;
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
  uniform sampler2D depth;
  uniform mat4 unlens;
  uniform vec4 frame;
  flat varying vec4 inA, inB, inC, outA, outB, outC;
  void main() {
    vec2 at = (gl_FragCoord.xy - frame.zw) / frame.xy;
    float z = texelFetch(depth, ivec2(gl_FragCoord.xy), 0).r;
    vec4 world = unlens * vec4(at * 2. - 1., z * 2. - 1., 1.);
    world /= world.w;
    vec4 inside = vec4(dot(inA, world), dot(inB, world), dot(inC, world), 1.);
    if (max(abs(inside.x), max(abs(inside.y), abs(inside.z))) > 1.) discard;
    vec2 last = vec2(dot(outA, inside), dot(outB, inside)) / dot(outC, inside);
    gl_FragColor = vec4(last * .5 + .5 - at, 1., 1.);
  }`;

const gather = `
  uniform sampler2D light, depth, past, pastDepth, motion, contact;
  uniform vec4 frame, pastFrame;
  uniform mat4 back;
  uniform float memory, slack, narrow, cubic, dark;
  varying vec2 at;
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
    float open = 1. - dark * (1. - textureLod(contact, here / frame.xy, 0.).r);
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
    vec4 was = back * vec4(spot * 2. - 1., near * 2. - 1., 1.);
    vec3 last = was.xyz / was.w * .5 + .5;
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
      if (!rides) {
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
  uniform sampler2D picture, glare, meter;
  uniform float exposure, bloom, turn;
  varying vec2 at;
  ${squeeze}
  // the fit of a film to light that three.js uses for ACES.
  vec3 film(vec3 c) {
    const mat3 into = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
    const mat3 from = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
    c = into * (c / .6);
    c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
    return clamp(from * c, 0., 1.);
  }
  float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  void main() {
    vec3 c = free(texelFetch(picture, ivec2(gl_FragCoord.xy), 0).rgb);
    c = mix(c, textureLod(glare, at, 0.).rgb, bloom);
    c = film(c * exposure);
    c = mix(1.055 * pow(c, vec3(1. / 2.4)) - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308))));
    // half a step of grain hides the steps of a slow gradient.
    float grain = noise(gl_FragCoord.xy + 5.588238 * turn);
    gl_FragColor = vec4(c + (grain - .5) / 255., 1.);
  }`;

// a dark corner sees less of the sky and of the street. half of the pixels are enough.
const corners = `
  uniform sampler2D depth;
  uniform vec4 frame, lens;
  uniform float turn, near, far;
  varying vec2 at;
  float reach(ivec2 p) {
    float z = texelFetch(depth, clamp(p, ivec2(0), ivec2(frame.xy) - 1), 0).r;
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
  uniform float share;
  varying vec2 at;
  void main() {
    vec2 texel = 1. / vec2(textureSize(picture, 0));
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i & 1, i >> 1) * 2. - 1.;
      c += textureLod(picture, at + texel * o * .5, 0.).rgb * 2. + textureLod(picture, at + texel * vec2(i < 2 ? o.x : 0., i < 2 ? 0. : o.x), 0.).rgb;
    }
    gl_FragColor = vec4(c / 12., share);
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
    turn: { value: 0 },
  };
  const given = {
    ...shared,
    light: { value: drawn.texture }, past: { value: null }, motion: { value: motion.texture }, contact: { value: shade[1].texture },
    back: { value: new T.Matrix4() },
    memory: { value: 0 }, slack: { value: 0 }, narrow: { value: 0 }, cubic: { value: 0 }, dark: { value: 0 },
  };
  const add = pass(given, gather);
  const seen = { ...shared, lens: { value: new Float32Array(4) }, near: { value: 0 }, far: { value: 0 } };
  const darken = pass(seen, corners);
  const soften = pass({ contact: { value: shade[0].texture } }, smoothCorners);
  const shown = {
    picture: { value: null }, glare: { value: glares[0].texture }, meter: { value: null },
    exposure: { value: 1 }, bloom: { value: 0 }, turn: shared.turn,
  };
  const finish = pass(shown, develop);
  const source = { picture: { value: null } };
  const start = pass(source, first);
  const shrink = pass(source, smaller);
  const grown = { ...source, share: { value: 0.5 } };
  const grow = pass(grown, larger, { transparent: true, blending: T.NormalBlending, premultipliedAlpha: false });

  // the boxes of the things that move.
  const box = new T.BoxGeometry(2, 2, 2);
  const lens = { now: new T.Matrix4(), last: new T.Matrix4(), inverse: new T.Matrix4() };
  const rides = new T.Mesh(box, new T.ShaderMaterial({
    uniforms: { ...shared, lens: { value: new T.Matrix4() }, lastLens: { value: lens.last }, unlens: { value: lens.inverse } },
    vertexShader: followVertex, fragmentShader: followFragment, side: T.BackSide, depthTest: false, depthWrite: false,
  }));

  let turn = 0, width = 0, height = 0, share = 0, from, resting = 0;
  function resize() {
    const { width: w, height: h } = renderer.domElement;
    width = w;
    height = h;
    for (const target of history) target.setSize(w, h);
    const x = Math.ceil(w * share), y = Math.ceil(h * share);
    drawn.setSize(x, y);
    motion.setSize(x, y);
    for (const target of shade) target.setSize(x >> 1, y >> 1);
    glares.forEach((target, i) => target.setSize(Math.max(1, w >> (i + 2)), Math.max(1, h >> (i + 2))));
    for (const depth of depths) depth.dispose();
    depths = [0, 1].map(() => new T.DepthTexture(x, y, T.UnsignedIntType));
    from = null;
  }

  return {
    draw(scene, camera) {
      const t = tuned();
      if (t.share !== share || renderer.domElement.width !== width || renderer.domElement.height !== height) {
        share = t.share;
        resize();
      }
      const { width: w, height: h } = drawn;
      const k = ++turn & 1, count = 16;
      const x = t.steady ? shift((turn % count) + 1, 2) : 0, y = t.steady ? shift((turn % count) + 1, 3) : 0;
      shared.turn.value = turn % 64;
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
      if (t.contact) {
        seen.lens.value.set([1 / elements[0], 1 / elements[5], elements[8], elements[9]]);
        seen.near.value = camera.near;
        seen.far.value = camera.far;
        darken(shade[0]);
        soften(shade[1]);
      }
      given.dark.value = t.contact;
      for (const key of ["memory", "slack", "narrow", "cubic"]) given[key].value = t[key];
      given.back.value.multiplyMatrices(lens.last, lens.inverse);
      given.past.value = history[1 - k].texture;
      // nothing to remember after a jump to another place.
      if (from !== scene) {
        renderer.setRenderTarget(history[1 - k]);
        renderer.setClearAlpha(0);
        renderer.clear();
        renderer.setClearAlpha(1);
      }
      from = scene;
      add(history[k]);
      shown.picture.value = history[k].texture;
      shown.bloom.value = t.bloom;
      shown.exposure.value = t.exposure;
      if (t.bloom) {
        source.picture.value = history[k].texture;
        start(glares[0]);
        for (let i = 1; i < glares.length; i++) {
          source.picture.value = glares[i - 1].texture;
          shrink(glares[i]);
        }
        const { autoClear } = renderer;
        renderer.autoClear = false;
        for (let i = glares.length - 1; i > 0; i--) {
          source.picture.value = glares[i].texture;
          grown.share.value = 0.5;
          grow(glares[i - 1]);
        }
        renderer.autoClear = autoClear;
      }
      finish(null);
      moving.count = 0;
    },
    dispose() {
      for (const target of targets) target.dispose();
      for (const depth of depths) depth.dispose();
      for (const { material } of passes) material.dispose();
      triangle.dispose();
    },
  };
}
