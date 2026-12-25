// fair weather clouds: one layer that drifts with the wind, takes the light of the hour and
// throws its shade on the land. air.js holds the part that every shader asks for.
import * as T from "./three.js";
import { cloudDepth, light } from "./air.js";
import { mobile } from "./mobile.js";

// the shape comes from noise that repeats without a seam: large bodies in red, their bumps
// in green, the same bumps one slice higher in blue and long high streaks in alpha.
const slice = "vec2(.37, .17)";
const pattern = `
  varying vec2 at;
  vec2 spot(vec2 p, vec2 n) {
    p = mod(p, n);
    vec3 v = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
    v += dot(v, v.yzx + 33.33);
    return fract((v.xx + v.yz) * v.zy);
  }
  float cells(vec2 p, float n) {
    p *= n;
    vec2 i = floor(p), f = p - i;
    float near = 1.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), d = g + spot(i + g, vec2(n)) - f;
      near = min(near, dot(d, d));
    }
    return 1. - sqrt(near);
  }
  float waves(vec2 p, vec2 n) {
    p *= n;
    vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6. - 15.) + 10.);
    float c[4];
    for (int k = 0; k < 4; k++) {
      vec2 g = vec2(k & 1, k >> 1);
      float a = 6.2831853 * spot(i + g, n).x;
      c[k] = dot(vec2(cos(a), sin(a)), f - g);
    }
    return mix(mix(c[0], c[1], u.x), mix(c[2], c[3], u.x), u.y);
  }
  float cellSum(vec2 p, float n) { return .62 * cells(p, n) + .26 * cells(p, n * 2.) + .12 * cells(p, n * 4.); }
  void main() {
    float body = 0., size = .5, streaks = 0.;
    for (int i = 0; i < 5; i++) { body += size * waves(at, vec2(5. * exp2(float(i)))); size *= .55; }
    for (int i = 0; i < 5; i++) streaks += exp2(-.8 * float(i) - 1.) * waves(at + .013 * float(i), vec2(3., 17.) * exp2(float(i)));
    body = clamp(.5 + .95 * body, 0., 1.);
    float bumps = cellSum(at, 8.);
    // round bodies that swell out of the soft field.
    body = clamp((body - (1. - bumps) * .42) / (1. - (1. - bumps) * .42), 0., 1.);
    gl_FragColor = vec4(body, cellSum(at, 22.), cellSum(at + ${slice}, 22.), clamp(.5 + 1.1 * streaks, 0., 1.));
  }`;

// the pattern of the clouds. draw paints it, and once is enough.
export function cloudPattern(renderer) {
  const shape = new T.WebGLRenderTarget(512, 512, {
    depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter,
    wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping,
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, fragmentShader: pattern,
    vertexShader: "varying vec2 at;\nvoid main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }",
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  light.cloudShape.value = shape.texture;
  function draw() {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(shape);
    renderer.render(mesh, new T.Camera());
    renderer.setRenderTarget(target);
    geometry.dispose();
    material.dispose();
  }
  return { mesh, draw, dispose: () => shape.dispose() };
}

// the form and the light of a cloud at one place of the layer. h is the height in it from
// nought to one, and level the one of the pattern.
export const cloudForm = `
  // bumps are volumes: a place lies between two slices of the pattern. level slices would hang
  // down from the edge of a cloud like a curtain, so these lean, each size in its own way.
  const highp mat3 largeLean = mat3(.8, -.6, 0., .36, .48, -.8, .48, .64, .6);
  const highp mat3 smallLean = mat3(.6, 0., .8, .48, .8, -.36, -.64, .6, .48);
  float bumpsAt(highp vec3 p, float size, float level) {
    highp float z = p.z / size, i = floor(z);
    float f = z - i;
    vec2 s = textureLod(cloudShape, p.xy / (size * 22.) + i * ${slice}, level).gb;
    return mix(s.x, s.y, f * f * (3. - 2. * f));
  }
  // flat below, round above, and thin where it frays.
  float cloudBody(highp vec2 p, float h, float level, float gathered) {
    return textureLod(cloudShape, p / 9600., level).r + gathered - .5 * h * h - .2 * (1. - smoothstep(0., .1, h));
  }
  float cloudThick(float body, highp vec2 p, highp float high, float level) {
    highp vec3 at = vec3(p, high);
    // the large bumps push the small ones about, and where the field is low no crumbs stay.
    float large = bumpsAt(at * largeLean, 210., level + 1.);
    float small = bumpsAt(at * smallLean + 45. * large, 66., level + 1.);
    return clamp((1.35 * body - .06 - .17 * (1. - large) - .085 * (1. - small)) * 7., 0., 1.);
  }
  // light goes on through a thin cloud, and a thick one sends it back.
  float cloudAhead(float facing) { return .16 + 1.5 * pow(max(0., facing), 9.) + .3 * pow(max(0., facing), 2.); }
  vec3 cloudLight(highp vec2 p, float h, float level, float gathered, float ahead) {
    // how much cloud lies towards the sun.
    float up = h + sun.y * 200. / ${cloudDepth}.;
    float deep = 420. * clamp((textureLod(cloudShape, (p + sun.xz * 200.) / 9600., level + 1.).r + gathered - .5 * up * up) * 5., 0., 1.) * step(up, 1.);
    float reach = .72 * exp(-deep * .011) + .28 * exp(-deep * .0022);
    return cloudSun * reach * (.55 + ahead) + cloudShade * (.5 + .65 * h);
  }`;

// what a ray meets on its way through the layer. rgb is light, alpha what it hides, and
// cloudMet how far away that is in the middle, or nought where the ray meets nothing.
export const cloudsAlong = `
  ${cloudForm}
  highp float cloudMet = 0.;
  // how far away a ray reaches a height above or below the eye, over the round earth.
  highp float heightAlong(highp float rise, highp float up) {
    return 2. * abs(up) / (abs(rise) + sqrt(max(rise * rise + up * 3.14e-7, 0.)));
  }

  vec4 cloudsAlong(vec3 ray, highp float eye, int steps, float jitter) {
    if (cloudAmount <= 0.) return vec4(0.);
    highp float under = cloudHigh - eye, over = under + ${cloudDepth}., start, end;
    if (under > 0.) {
      if (ray.y <= 0.) return vec4(0.);
      start = heightAlong(ray.y, under);
      end = heightAlong(ray.y, over);
    } else if (over < 0.) {
      if (ray.y >= 0.) return vec4(0.);
      start = heightAlong(ray.y, over);
      end = heightAlong(ray.y, under);
    } else {
      start = 0.;
      end = heightAlong(ray.y, ray.y > 0. ? over : under);
    }
    // what is nearer belongs to mist.js.
    start = max(start, 150.);
    float shown = 1. - smoothstep(38000., 60000., start);
    if (shown <= 0. || end <= start) return vec4(0.);
    end = min(end, start + 5200.);
    // long steps look for a cloud. where one begins, the last of them is walked again in short
    // ones, so that its edge is sharp and calm.
    highp float wide = (end - start) / 8., small = wide / 7., last = wide, t = start + wide * jitter;
    bool close = false;
    int misses = 0;
    float level = max(log2(start / 16000.), 0.), facing = dot(ray, sun);
    // clouds gather in some parts of the sky and leave others open. this changes slowly.
    float gathered = cloudGathered(cameraPosition.xz + ray.xz * .5 * (start + end));
    float ahead = cloudAhead(facing);
    vec3 sum = vec3(0.);
    float left = 1.;
    highp float met = 0.;
    for (int i = 0; i < steps && left > .03 && t < end + small; i++) {
      highp vec2 p = cameraPosition.xz + ray.xz * t + cloudDrift;
      highp float high = eye + ray.y * t + t * t * 7.86e-8 - cloudHigh;
      float h = clamp(high / ${cloudDepth}., 0., 1.);
      float body = cloudBody(p, h, level, gathered);
      if (body <= 0.) {
        if (close && ++misses > 3) close = false;
        // the field rises slowly, so a low value says that the next cloud is far away. with
        // steps of one length the grain would hit a thin edge here and miss it beside.
        last = close ? small : clamp(-1200. * body, small, wide);
        t += last;
        continue;
      }
      if (!close) {
        close = true;
        misses = 0;
        t = max(t - last, start) + small * jitter;
        continue;
      }
      float thick = cloudThick(body, p, high, level);
      if (thick > 0.) {
        float gone = 1. - exp(-thick * small * .03);
        sum += left * gone * cloudLight(p, h, level, gathered, ahead);
        met += left * gone * t;
        left *= 1. - gone;
      }
      t += small;
    }
    if (left < .98) cloudMet = met / (1. - left);
    float alpha = (1. - left) / .97;
    sum /= .97;
    alpha = min(alpha, 1.);
    // far clouds melt into the air in front of them.
    vec3 through = passes(start, eye, cloudHigh);
    vec4 edge = textureLod(skyTable, skySpot(vec3(ray.x, 0., ray.z)), 0.);
    return vec4(sum * through + (edge.rgb + edge.a * glowAround(facing) * sunGlow) * alpha * (1. - through), alpha) * shown;
  }
`;

// the clouds of a whole view. they are soft, so picture.js draws them small before the scene.
// each time only a quarter of the squares gets new ones, and the others move along.
export const cloudRays = {
  vertexShader: `
    varying highp vec3 way;
    varying highp vec2 at;
    void main() {
      at = position.xy * .5 + .5;
      gl_Position = vec4(position.xy, 0., 1.);
      way = vec3(position.xy / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -1.) * mat3(viewMatrix);
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    ${cloudsAlong}
    // the clouds of the time before and how far away they were, what brings a place in the
    // world onto them, and which squares are new.
    layout(location = 0) out vec4 cloud;
    layout(location = 1) out highp float far;
    uniform sampler2D before;
    uniform highp sampler2D beforeFar;
    uniform highp mat4 beforeLens;
    uniform int fresh;
    varying highp vec3 way;
    varying highp vec2 at;
    void main() {
      highp vec3 ray = normalize(way);
      highp float eye = max(cameraPosition.y, 2.), under = cloudHigh - eye, over = under + ${cloudDepth}.;
      // from one of these pictures to the next the view moves so little that the distance at
      // the same spot leads to the right place.
      highp vec4 was = beforeLens * vec4(cameraPosition + ray * textureLod(beforeFar, at, 0.).r, 1.);
      was.xy /= was.w;
      bool known = was.w > 0. && all(lessThan(abs(was.xy - .5), vec2(.5)));
      if (known) {
        cloud = textureLod(before, was.xy, 0.);
        far = textureLod(beforeFar, was.xy, 0.).r;
        // in the layer and just beside it a cloud passes too fast to wait for its turn.
        ivec2 square = ivec2(gl_FragCoord.xy) >> 4 & 1;
        if (square.x + 2 * square.y != fresh && max(under, -over) > 100.) return;
      }
      // the grain goes away when a few of them add up.
      vec4 now = cloudsAlong(ray, eye, ${mobile ? 18 : 30}, grain(gl_FragCoord.xy));
      cloud = known ? mix(now, cloud, .7) : now;
      // the open sky between the clouds moves with the middle of the layer.
      far = cloudMet > 0. ? cloudMet : min(heightAlong(ray.y, under + 300.), 60000.);
    }`,
};

// the layer as a thing in the world: a sheet where each ray meets it first, so that a
// mountain, a tower or the own aircraft can stand in front of a cloud or behind it.
export function cloudLayer() {
  const across = 48, down = 12, points = [], faces = [];
  for (let j = 0; j <= down; j++) for (let i = 0; i <= across; i++) {
    points.push((i / across) * Math.PI * 2, j / down, 0);
    const a = j * (across + 1) + i;
    if (i < across && j < down) faces.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(faces);
  const material = new T.ShaderMaterial({
    uniforms: { ...light },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      #include <common>
      #include <light>
      varying highp vec3 way;
      highp float heightAlong(highp float rise, highp float up) {
        return 2. * abs(up) / (abs(rise) + sqrt(max(rise * rise + up * 3.14e-7, 0.)));
      }
      void main() {
        highp float eye = max(cameraPosition.y, 2.), under = cloudHigh - eye, over = under + ${cloudDepth}.;
        bool inside = under <= 0. && over >= 0.;
        // the rows crowd at the horizon.
        highp float v = position.y * position.y, rise = 2. * position.y - 1., far = 150.;
        if (under > 0.) far = heightAlong(rise = mix(.012, 1., v), under);
        else if (!inside) far = heightAlong(rise = -mix(sqrt(-over * 3.14e-7) + 1e-4, 1., v), over);
        float level = sqrt(max(0., 1. - rise * rise));
        way = vec3(cos(position.x) * level, rise, sin(position.x) * level) * max(far, 150.);
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * way, 1.);
        // the layer lies beyond the last piece of land, but nothing may cut it off.
        gl_Position.z = min(gl_Position.z, gl_Position.w * .999999);
      }`,
    fragmentShader: `
      #include <common>
      #include <light>
      varying highp vec3 way;
      void main() {
        float shown = cloudAmount > 0. ? 1. - smoothstep(.4, .9, overcast) : 0.;
        if (shown <= 0.) discard;
        highp vec4 p = cloudLens * vec4(way, 0.);
        vec2 spot = p.xy / p.w;
        // a mirror looks to another side. the small picture of the whole sky is enough for it.
        bool here = p.w > 0. && all(lessThan(abs(spot - .5), vec2(.51)));
        gl_FragColor = (here ? textureLod(cloudPicture, spot, 0.) : vec4(skyLight(normalize(way)), 1.)) * shown;
      }`,
  });
  const layer = new T.Mesh(geometry, material);
  layer.name = "clouds";
  layer.frustumCulled = false;
  layer.renderOrder = -1000;
  return layer;
}
