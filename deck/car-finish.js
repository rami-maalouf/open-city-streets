import * as T from "./three.js";
import { light } from "./air.js";
import { poolsAt } from "./lamps.js";
import { mirrorStreet } from "./street-finish.js";

// what the player's car is made of: paint over metal flakes with a clear coat, glass, carbon,
// rubber and lamps, all of them in the light of the place where the car stands.
//
// frame is the matrix of the car on its road, with x to its left and z ahead. hull is the box
// that the body fills: half the width, the height of the fenders and half the length.

// what every corner of a part knows. dirt settles low on the car, behind the wheels and most
// of all on its back. the body keeps the sun from the parts inside and behind it: that is the
// way of the sun ray through the box of the hull.
const knows = `
  varying vec3 vPanel, vAway;
  varying float vDirt, vSunny;
  uniform highp vec3 sun;
  uniform mat4 frame;
  uniform vec4 traits;
  uniform vec3 lensAt, lensSize, hull;
  uniform vec2 axles;
`;
const corner = `
  #include <project_vertex>
  vPanel = transformed;
  // away from the axle of a wheel, or out of the middle of the nearest lamp.
  vec3 twin = vec3(sign(position.x), 1., 1.);
  vec3 dome = twin * ((position * twin - lensAt) / lensSize + vec3(.3, .45, 1.2));
  vAway = normalMatrix * (traits.z > 0. ? vec3(0., position.yz) : dome);

  vec2 spray = 1. - smoothstep(vec2(.1), vec2(.6), abs(position.z - axles + .6));
  float low = 1. - smoothstep(.15, .8, position.y), back = max(0., -normal.z) * (1. - smoothstep(.4, 1.3, position.y));
  vDirt = traits.z > 0. ? .5 : min(1., low * (.25 + max(spray.x, spray.y)) + .8 * back);

  vec3 at = ((modelMatrix * vec4(transformed, 1.)).xyz - frame[3].xyz) * mat3(frame), beam = sun * mat3(frame);
  vec3 walls = (sign(beam) * hull - at) / beam;
  vSunny = 1. - smoothstep(.05, .4, min(min(walls.x, walls.y), walls.z));
`;

const mirrors = `
  varying vec3 vPanel, vAway;
  varying float vDirt, vSunny;
  uniform mat4 frame;
  uniform sampler2D roofline;
  uniform vec4 traits, dirt;
  uniform vec3 lensAt, lensSize, hull, profileCentre, carLamps[8], carLampTints[8];
  uniform vec4 lines[6];
  uniform float carLights;
  uniform bool carIndoors;
  // the share of the light that gets into gaps, wheel wells and grilles, and the dirt here.
  float open = 1., dust = 0.;
  // the slope of the water on it.
  vec2 drop = vec2(0.);

  ${poolsAt}
  // the light that a piece of the road sends back, in the shade of the car and of the street.
  // close to the car it sees less of the sky and of the lamps.
  vec3 roadLight(highp vec3 spot, float solar, float hidden) {
    vec3 at = (spot - frame[3].xyz) * mat3(frame), beam = sun * mat3(frame);
    vec2 shade = at.xz + .55 * beam.xz / max(.2, beam.y);
    float lit = max(smoothstep(hull.x - .1, hull.x + .3, abs(shade.x)), smoothstep(hull.z - .3, hull.z + .3, abs(shade.y)));
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      if (lit * solar > 0.) {
        highp vec4 p = sunLens * vec4(spot, 1.);
        p.xyz /= p.w;
        if (all(lessThan(abs(p.xy - .5), vec2(.5)))) lit *= texture(directionalShadowMap[0], vec3(p.xy, p.z - .0004));
      }
    #endif
    float away = length(max(abs(at.xz) - hull.xz + .2, 0.));
    vec3 around = ambient(frame[1].xyz, hidden);
    if (carLights > 0.) {
      vec3 pools = poolsAt(spot.xz);
      around += carLights * max(pools.r, pools.g) * mix(warmPool, ledPool, min(1., pools.b / max(.02, pools.r)));
    }
    return (.12 + .88 * smoothstep(0., 1.1, away)) * around + sunlight * max(dot(sun, frame[1].xyz), 0.) * lit * solar;
  }

  // the road with its lines and its kerb, and where the last picture shows the same piece of
  // it, with every repair.
  vec3 roadAt(highp vec3 spot, vec3 shine) {
    vec4 seen = vec4(0.);
    float sure = 0.;
    highp vec4 p = lastLens * vec4(spot, 1.);
    if (p.w > .2) {
      highp vec2 uv = p.xy / p.w * .5 + .5, size = vec2(textureSize(lastPicture, 0));
      vec2 margin = smoothstep(vec2(0.), vec2(.04), min(uv, 1. - uv));
      sure = margin.x * margin.y;
      if (sure > 0.) {
        seen = textureLod(lastPicture, uv, max(0., log2(length(fwidth(uv) * size))));
        sure *= 1. - smoothstep(.03, .09, abs(seen.a / p.w - 1.));
      }
    }
    return sure == 1. ? seen.rgb : mix(streetTone(spot.xz, spot.y > 5. ? 1 : 0) * shine, seen.rgb, sure);
  }

  // what stands around the street: walls below their real roofs, and the sky above them.
  vec3 wallsAt(vec3 world, vec3 ray) {
    // use the first range estimate to correct for the distance from the
    // car centre to this particular point on the windscreen or bodywork.
    float range = texture(roofline, vec2(atan(ray.z, ray.x) * .15915494, .5)).g;
    vec3 hit = ray * max(4., range * 160.) / max(.01, length(ray.xz)) + world - profileCentre;
    vec4 wall = textureLod(roofline, vec2(atan(hit.z, hit.x) * .15915494, .5), 0.);
    float height = max(.001, normalize(hit).y), soft = max(.012, fwidth(height));
    float sky = mix(smoothstep(wall.r - soft, wall.r + soft, height), 1., smoothstep(.68, 1., wall.g));
    float storey = height * wall.g * 48. / max(.1, length(ray.xz));
    float band = mix(1. - smoothstep(.23, .5, abs(fract(storey) - .5)), .74, smoothstep(.18, .75, fwidth(storey)));
    float pane = (.3 + wall.b * .7) * band;
    vec3 tower = streetLight * mix(.45, 1.7, pane * (.4 + .6 * wall.a)) + vec3(.34, .23, .12) * pow(pane, 5.) * lamplight;
    return mix(tower, skyLight(ray, .02), sky);
  }

  // the lamps along the street, as points with a soft halo. a far one is smaller, not weaker,
  // and glass is flatter than paint.
  vec3 lampsAlong(vec3 world, vec3 ray) {
    vec3 sum = vec3(0.);
    if (carLights > 0.) for (int i = 0; i < 8; ++i) {
      vec3 emitter = carLamps[i] - world;
      float far = length(emitter), aim = max(0., dot(ray, emitter) / far), small = tight * min(max(1., far * far / 225.), 5.);
      sum += (1. - smoothstep(50., 75., far)) * carLampTints[i] * (15. * pow(aim, 260. * small) + 1.65 * pow(aim, 44. * small));
    }
    return carLights * sum;
  }

  // the strips over the parking bays of a garage.
  vec3 strips(vec3 world, vec3 ray) {
    vec3 ceiling = world + ray * (profileCentre.y + 2.66 - world.y) / max(.01, ray.y);
    vec2 tile = abs(mod(ceiling.xz + vec2(8006., 3.2), vec2(12., 6.4)) - vec2(6., 3.2));
    float strip = (1. - smoothstep(.09, .39, tile.y)) * (1. - smoothstep(1.4, 1.7, tile.x));
    return vec3(.15, .17, .20) + vec3(3.5, 3.85, 4.) * strip * smoothstep(.12, .45, ray.y);
  }
`;

// the place takes over from the picture that three would mirror.
const lights = `
  float hidden = enclosed(openPoint);
  // the share of the sun that comes past the roofs, the trees, the clouds and the car itself.
  float seen = open * vSunny, solar = directLight.color.r / max(directionalLight.color.r, 1e-4);
  reflectedLight.directDiffuse *= seen;
  reflectedLight.directSpecular *= seen;
  vec3 up = frame[1].xyz, facing = inverseTransformDirection(geometryNormal, viewMatrix);
  float high = max(.02, dot(herePoint - frame[3].xyz, up));
  // what looks down sees the dark road below the car.
  open *= 1. - (.5 - .5 * dot(facing, up)) * .85 * (1. - smoothstep(0., .9, high));
  iblIrradiance += PI * open * ambient(facing, hidden);

  // the nearest lamps of the street stand above the car. they give the paint its colour back,
  // and its flakes draw them out into soft lines along the roof, the shoulders and the flanks.
  if (carLights > 0. && !carIndoors) for (int i = 0; i < 4; ++i) {
    vec3 to = carLamps[i] - herePoint;
    float far = length(to);
    to /= far;
    float falls = dot(facing, to);
    if (falls <= 0.) continue;
    vec3 lit = carLights * open * falls * min(1., 81. / (far * far)) * (1. - smoothstep(24., 34., far)) * PI * 1.84 * carLampTints[i] * carLampTints[i];
    reflectedLight.directDiffuse += lit * BRDF_Lambert(material.diffuseColor);
    reflectedLight.directSpecular += lit * BRDF_GGX(mat3(viewMatrix) * to, geometryViewDir, geometryNormal, material);
  }

  vec3 look = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  float rise = dot(look, up);
  highp vec3 spot = herePoint + look * min(high / max(-rise, .004), 60.);
  vec3 shine = rise < material.roughness && !carIndoors ? roadLight(spot, solar, hidden) : vec3(0.);
  if (carIndoors) radiance += .08 * open * strips(herePoint, look);
  else radiance += open * (mix(.115 * shine, mirrored(openPoint, look, material.roughness), smoothstep(-material.roughness, material.roughness, rise)));
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= seen;
    look = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
    // what stands ahead of the car shows on its roof and its windows as it is. nothing is closer than two metres.
    vec4 ahead = seenAlong(herePoint, look, .02, 2., 12);
    vec3 there = vec3(0.);
    if (carIndoors) there = strips(herePoint, look);
    else if (ahead.a < 1.) {
      float edge = max(.004, fwidth(rise)), falls = 1. - smoothstep(-edge, edge, rise);
      if (falls < 1.) there += (1. - falls) * wallsAt(herePoint, look);
      if (falls > 0.) there += falls * roadAt(spot, shine);
    }
    there = mix(there, ahead.rgb, ahead.a);
    if (!carIndoors) there += lampsAlong(herePoint, look);
    clearcoatRadiance += open * there * max(0., 1. - 1.2 * drop.y - .8 * drop.x);
  #else
    // clear glass stands over the lamps.
    float glass = max(traits.w, 1. - smoothstep(.93, 1., length((vec3(abs(vPanel.x), vPanel.yz) - lensAt) / lensSize)));
    if (glass > 0. && !carIndoors) {
      vec3 dome = traits.w > 0. ? geometryNormal : normalize(vAway);
      float edge = .06 + .8 * pow(1. - saturate(dot(dome, geometryViewDir)), 5.);
      look = inverseTransformDirection(reflect(-geometryViewDir, dome), viewMatrix);
      totalEmissiveRadiance += glass * edge * (look.y > 0. ? wallsAt(herePoint, look) : .115 * shine);
    }
  #endif
`;

// dark and grey paint carries small metal flakes that lean every way, a strong light colour
// is solid. dust dulls the coat. carbon shows its twill, where each tow of 4 mm runs over two
// others and then under two.
const skin = `
  #include <normal_fragment_maps>
  vec3 facet = abs(cross(dFdx(vPanel), dFdy(vPanel)));
  vec2 skin = facet.y > max(facet.x, facet.z) ? vPanel.xz : facet.x > facet.z ? vPanel.zy : vPanel.xy;
  float pixel = max(length(dFdx(skin)), length(dFdy(skin)));
  if (vDirt * dirt.a > .01) {
    float blotch = sin(skin.x * 9. + 2. * sin(skin.y * 7.)) * sin(skin.y * 11. + 1.7 * sin(skin.x * 5.));
    dust = vDirt * dirt.a * (1.1 + .3 * blotch);
    dust = min(1., dust * dust * 1.3);
  }
  if (traits.x > 0.) {
    vec2 tow = skin / .004, bow = fract(tow) - .5;
    float near = 1. - smoothstep(.2, .7, pixel / .004);
    float over = step(2., mod(floor(tow.x) - floor(tow.y), 4.));
    normal = normalize(normal + vec3(bow * vec2(over, 1. - over), 0.) * near);
    diffuseColor.rgb = (diffuseColor.rgb + .012) * (1. + near * (1.4 * over - .7));
  } else {
    open = smoothstep(.12, .75, vColor.g);
    diffuseColor.rgb = .8 * pow(diffuseColor.rgb, vec3(1.2));
    metalnessFactor *= 1. - smoothstep(.4, .5, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, dirt.rgb, .85 * dust);
  // a powder of snow stays on what lies flat, where the wind of the drive leaves it.
  if (snowfall > .5) {
    float torn = sin(skin.x * 5. + 1.3 * sin(skin.y * 4.)) * sin(skin.y * 6. + 1.7 * sin(skin.x * 3.)) + .25 * sin(skin.x * 61.) * sin(skin.y * 53. + 2. * sin(skin.x * 41.));
    float cover = .75 * smoothstep(.92, .99, facet.y / max(1e-9, length(facet))) * smoothstep(-.4, .9, torn);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .77, .83), cover);
    dust = max(dust, cover);
  }
  metalnessFactor *= 1. - dust;
  roughnessFactor = mix(roughnessFactor, .8, dust);
`;

// rain stands on the coat and on the glass in beads, and runs over them in threads: down the
// sides, and backwards over the roof with the way that the car has driven. each drop is a small
// lens that shows the place upside down, so its lower half is the bright one.
const water = `
  uniform float driven;
  vec2 beads(vec2 at, float size, float pixel) {
    float near = 1. - smoothstep(.3, .8, pixel / size);
    if (near <= 0.) return vec2(0.);
    vec3 roll = fract(sin(dot(floor(at / size), vec2(12.9898, 78.233)) + vec3(0., 1.7, 3.1)) * 43758.5453);
    vec2 from = (fract(at / size) - .5 + (roll.xy - .5) * .5) / (.1 + .22 * roll.z);
    return near * step(roll.z, wetness) * step(dot(from, from), 1.) * from;
  }
  vec2 threads(vec2 at, float pixel) {
    float wide = .017, column = floor(at.x / wide + .4 * sin(at.y * 23.));
    vec3 roll = fract(sin(column * 12.9898 + vec3(0., 1.7, 3.1)) * 43758.5453);
    float across = (at.x / wide + .4 * sin(at.y * 23.) - column - .5) / (.16 + .2 * roll.x);
    float along = fract((at.y + driven * (.6 + .8 * roll.y)) * 2.1 + roll.z * 7.);
    float run = step(1. - .4 * wetness, roll.y) * step(abs(across), 1.) * step(along, .3 + .5 * roll.z) * smoothstep(0., .02, along);
    return (1. - smoothstep(.3, .9, pixel / wide)) * run * vec2(across, 0.);
  }
`;
const wet = `
  #include <clearcoat_normal_fragment_begin>
  if (wetness > .01) {
    vec3 face = abs(cross(dFdx(vPanel), dFdy(vPanel)));
    bool top = face.y > .7 * length(face), side = face.x > face.z;
    vec2 at = top ? vPanel.xz : side ? vPanel.zy : vPanel.xy;
    float pixel = max(length(dFdx(at)), length(dFdy(at)));
    drop = beads(at, .011, pixel) + beads(at + 3.7, .027, pixel) + threads(at, pixel);
    clearcoatNormal = normalize(clearcoatNormal + .6 * mat3(viewMatrix) * mat3(frame) * (top ? vec3(drop.x, 0., drop.y) : side ? vec3(0., drop.yx) : vec3(drop, 0.)));
  }
`;

// the flakes send their colour back like a soft mirror, and the coat lies over them. solid
// paint under a coat has no mirror of its own.
const layers = `
  #include <lights_physical_fragment>
  material.specularColor = min(diffuseColor.rgb * 2.5, vec3(.9)) * metalnessFactor;
  material.specularF90 = metalnessFactor;
  material.clearcoat *= 1. - .8 * dust;
  material.clearcoatF0 = vec3(.04 + .24 * metalnessFactor * (1. - traits.x));
  material.clearcoatF90 = .8;
`;

// black parts are the holes of the car: pipes, grilles and gaps. the brake lies deep behind
// the spokes. a rear lamp is a line of small lights two centimetres behind dark red glass, and
// only the brake lights all of it, with the lamp above the others.
const parts = `
  #include <emissivemap_fragment>
  dust = .4 * vDirt * dirt.a;
  #ifdef USE_COLOR
    if (traits.x > 0.) open = smoothstep(.005, .01, vColor.r);
  #endif
  if (traits.z > 0. && traits.y > 0.) open = 1. - .92 * smoothstep(.02, .12, traits.y - vPanel.x);
  diffuseColor.rgb = mix(diffuseColor.rgb, dirt.rgb, dust);
  roughnessFactor = mix(roughnessFactor, .8, dust);
  if (traits.w > 0.) {
    vec3 eye = normalize(vViewPosition * mat3(viewMatrix)) * mat3(frame);
    vec2 at = vPanel.xy - .02 * eye.xy / max(.25, abs(eye.z));
    float pixel = max(length(dFdx(at)), length(dFdy(at))), off = 1., brake = step(1., emissive.r);
    at.x = abs(at.x);
    for (int i = 0; i < 6; ++i) {
      vec2 way = lines[i].zw - lines[i].xy, from = at - lines[i].xy;
      off = min(off, length(from - way * saturate(dot(from, way) / dot(way, way))));
    }
    float core = min(1., .006 / pixel) * saturate(.5 + (.003 - off) / pixel);
    core *= mix(1., .3 + 1.4 * pow(.5 + .5 * cos(at.x * 520.), 2.), 1. - smoothstep(.002, .006, pixel));
    totalEmissiveRadiance *= mix(step(off, .06) * (.1 + exp(-80. * off)), 1., brake);
    totalEmissiveRadiance += emissive.r * core * vec3(1.5, .45, .3);
  }
`;

// the name on the side wall in worn white letters, the same way round on both sides of the
// car, and the fine rings that the mould leaves beside the rim and below the tread.
const wall = `
  #include <roughnessmap_fragment>
  float tall = (.965 - vMapUv.x) / .075, ring = tall * 11.;
  {
    vec2 at = vec2(2. * vMapUv.y, tall), dx = dFdx(vMapUv), dy = dFdy(vMapUv);
    at.x *= sign(dx.x * dy.y - dx.y * dy.x);
    float ink = texture(walls, at).r * smoothstep(0., .1, tall) * (1. - smoothstep(.9, 1., tall));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.4, .39, .37), ink);
  }
`;
const rings = `
  ring = (1. - smoothstep(.2, .6, fwidth(ring))) * sin(6.2832 * ring);
  ring *= step(-.4, tall) * (1. - smoothstep(.1, .2, tall)) + smoothstep(.88, .95, tall) * step(tall, 1.4);
  normal = normalize(normal + .5 * ring * normalize(vAway));
`;

function lettering() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.font = "italic 900 50px Arial";
  ctx.letterSpacing = "14px";
  ctx.fillText("EXACT", 150, 50);
  ctx.font = "700 24px Arial";
  ctx.letterSpacing = "9px";
  ctx.fillText("SPORT", 560, 40);
  const map = new T.CanvasTexture(canvas);
  map.wrapS = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  return map;
}
// painted when the first tyre needs it.
const walls = { value: null };

// a window has two faces that send light back.
const window = `
  #include <lights_physical_fragment>
  material.clearcoatF0 = vec3(.08);
`;

// the lamps on the left of each car, in metres: the middle and the size of the glass in front,
// and the corners of the lines of light at the back, seen from behind.
const lamps = {
  gt3: {
    lens: [[0.66, 0.67, 2], [0.175, 0.175, 0.2]],
    lines: [[0, 0.7135, 0.33, 0.7125, 0.52, 0.7018, 0.67, 0.6935, 0.775, 0.6915], [0.54, 0.681, 0.715, 0.662]],
  },
  m3: {
    lens: [[0.6, 0.675, 2.3], [0.21, 0.08, 0.16]],
    lines: [[0.25, 0.8, 0.6, 0.796, 0.74, 0.815, 0.84, 0.85, 0.912, 0.862], [0.8, 0.885, 0.91, 0.9]],
  },
  g63: {
    lens: [[0.645, 0.905, 2.23], [0.14, 0.14, 0.12]],
    lines: [[0.6, 0.702, 0.808, 0.702, 0.823, 0.718, 0.823, 0.76, 0.808, 0.776, 0.6, 0.776]],
  },
};
const none = { lens: [[0, 0, 0], [0.001, 0.001, 0.001]], lines: [[0, 0, 0, 0.001]] };
// a path of corners as pieces from corner to corner. there is room for six.
const pieces = (paths) => {
  const all = paths.flatMap((path) => Array.from({ length: path.length / 2 - 1 }, (_, i) => path.slice(2 * i, 2 * i + 4)));
  return Array.from({ length: 6 }, (_, i) => all[Math.min(i, all.length - 1)]).flat();
};

// paint and brake lamps belong to one car already. the rest of the metal, glass and rubber is
// shared with other drivers, so the player gets copies.
const owned = new Set(["Paint", "Brakelight"]);

export function finishCar(body, place) {
  const { model, axles, radius } = body.userData;
  const { min, max } = body.getObjectByName("Paint").geometry.boundingBox;
  const { lens, lines } = lamps[model] ?? none;
  const shared = {
    ...light, ...place,
    axles: { value: axles },
    hull: { value: new T.Vector3((max.x - min.x) / 2 - 0.2, 2 * radius + 0.06, 2.15) },
    lensAt: { value: new T.Vector3(...lens[0]) },
    lensSize: { value: new T.Vector3(...lens[1]) },
    lines: { value: pieces(lines) },
  };
  const copies = new Map();
  function finish(mesh, wheel) {
    const source = mesh.material, { name } = source;
    if (!source.isMeshStandardMaterial || !source.vertexColors) return;
    if (copies.has(source)) {
      mesh.material = copies.get(source);
      return;
    }
    const material = owned.has(name) ? source : source.clone();
    copies.set(source, (mesh.material = material));
    const carbon = name === "Wing", paint = name === "Paint" || carbon, glass = name === "Glass", tyre = name === "Rubber" && wheel;
    if (name === "Rim") mesh.geometry.computeBoundingBox();
    const traits = [
      +(carbon || (model !== "g63" && (name === "Trim" || name === "Metal"))),
      name === "Rim" ? mesh.geometry.boundingBox.max.x : 0,
      +wheel,
      +(name === "Brakelight"),
    ];
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey() + "-car" + (paint ? "-paint" : glass ? "-glass" : tyre ? "-tyre" : "");
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, shared, { traits: { value: traits } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>" + knows)
        .replace("#include <project_vertex>", paint ? corner + "vSunny = 1.;" : corner);
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "#include <seen>" + mirrorStreet(shader) + `const float tight = ${glass ? 4 : 1}.;` + mirrors + (paint || glass ? water : "") + "void main() {")
        .replace("#include <clearcoat_normal_fragment_begin>", paint || glass ? wet : "#include <clearcoat_normal_fragment_begin>")
        .replace("#include <lights_fragment_maps>", lights)
        .replace(...(paint ? ["#include <normal_fragment_maps>", skin] : ["#include <emissivemap_fragment>", parts]))
        .replace("#include <lights_physical_fragment>", paint ? layers : glass ? window : "#include <lights_physical_fragment>");
      if (!tyre) return;
      walls.value ??= lettering();
      shader.uniforms.walls = walls;
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform sampler2D walls;\nvoid main() {")
        .replace("#include <roughnessmap_fragment>", wall)
        .replace("#include <emissivemap_fragment>", rings + "#include <emissivemap_fragment>");
    };
    if (paint || glass) {
      material.clearcoat = 1;
      material.clearcoatRoughness = glass ? 0.045 : 0.02;
    }
    if (name === "Paint") {
      material.metalness = 0.6;
      material.roughness = 0.4;
    }
    // letters and pipes are of brushed metal, and rubber is nearly black.
    if (name === "Metal") material.roughness = 0.36;
    if (tyre) material.color.multiplyScalar(0.4);
    material.needsUpdate = true;
  }
  for (const part of body.parent?.children ?? [body]) part.traverse((mesh) => mesh.isMesh && finish(mesh, !!part.userData.hub));
}
