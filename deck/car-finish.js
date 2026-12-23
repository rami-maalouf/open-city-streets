import * as T from "./three.js";
import { light } from "./air.js";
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

  vec2 spray = smoothstep(vec2(.6), vec2(.1), abs(position.z - axles + .6));
  float low = smoothstep(.8, .15, position.y), back = max(0., -normal.z) * smoothstep(1.3, .4, position.y);
  vDirt = traits.z > 0. ? .5 : min(1., low * (.25 + max(spray.x, spray.y)) + .8 * back);

  vec3 at = ((modelMatrix * vec4(transformed, 1.)).xyz - frame[3].xyz) * mat3(frame), beam = sun * mat3(frame);
  vec3 walls = (sign(beam) * hull - at) / beam;
  vSunny = smoothstep(.4, .05, min(min(walls.x, walls.y), walls.z));
`;

const mirrors = `
  varying vec3 vPanel, vAway;
  varying float vDirt, vSunny;
  uniform mat4 frame;
  uniform sampler2D roofline;
  uniform vec4 traits, dirt;
  uniform vec3 lensAt, lensSize, hull, profileCentre, carLamps[4], carLampTints[4];
  uniform float carLights;
  uniform bool carIndoors;
  // the share of the light that gets into gaps, wheel wells and grilles, and the dirt here.
  float open = 1., dust = 0.;

  // the light that a piece of the road sends back, in the shade of the car and of the street.
  // close to the car it sees less of the sky.
  vec3 roadLight(highp vec3 spot, float solar, float hidden) {
    vec3 at = (spot - frame[3].xyz) * mat3(frame), beam = sun * mat3(frame);
    vec2 shade = at.xz + .55 * beam.xz / max(.2, beam.y);
    float lit = max(smoothstep(hull.x - .1, hull.x + .3, abs(shade.x)), smoothstep(hull.z - .3, hull.z + .3, abs(shade.y)));
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      if (lit * solar > 0.) {
        highp vec4 p = directionalShadowMatrix[0] * vec4(spot, 1.);
        p.xyz /= p.w;
        if (all(lessThan(abs(p.xy - .5), vec2(.5)))) lit *= texture(directionalShadowMap[0], vec3(p.xy, p.z - .0004));
      }
    #endif
    float away = length(max(abs(at.xz) - hull.xz + .2, 0.));
    return (.12 + .88 * smoothstep(0., 1.1, away)) * ambient(frame[1].xyz, hidden) + sunlight * max(dot(sun, frame[1].xyz), 0.) * lit * solar;
  }

  // the road with its lines and its kerb, and where the last picture shows the same piece of
  // it, with every repair.
  vec3 roadAt(highp vec3 spot, vec3 shine) {
    vec3 road = streetTone(spot.xz, spot.y > 5. ? 1 : 0) * shine;
    highp vec4 p = lastLens * vec4(spot, 1.);
    if (p.w > .2) {
      highp vec2 uv = p.xy / p.w * .5 + .5, size = vec2(textureSize(lastPicture, 0));
      vec2 margin = smoothstep(vec2(0.), vec2(.04), min(uv, 1. - uv));
      float sure = margin.x * margin.y;
      if (sure > 0.) {
        vec4 seen = textureLod(lastPicture, uv, max(0., log2(length(fwidth(uv) * size))));
        road = mix(road, seen.rgb, sure * smoothstep(.09, .03, abs(seen.a / p.w - 1.)));
      }
    }
    return road;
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

  // the street lamps next to the car, as points with a soft halo.
  vec3 lampsAlong(vec3 world, vec3 ray) {
    vec3 sum = vec3(0.);
    if (carLights > 0.) for (int i = 0; i < 4; ++i) {
      vec3 emitter = carLamps[i] - world;
      float power = 1. - smoothstep(13., 32., length(emitter)), aim = max(0., dot(ray, normalize(emitter)));
      sum += power * carLampTints[i] * (15. * pow(aim, 260.) + 1.65 * pow(aim, 44.));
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
  open *= 1. - (.5 - .5 * dot(facing, up)) * .85 * smoothstep(.9, 0., high);
  iblIrradiance += PI * open * ambient(facing, hidden);

  vec3 look = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  float rise = dot(look, up);
  highp vec3 spot = herePoint + look * min(high / max(-rise, .004), 60.);
  vec3 shine = rise < material.roughness && !carIndoors ? roadLight(spot, solar, hidden) : vec3(0.);
  if (carIndoors) radiance += .08 * open * strips(herePoint, look);
  else radiance += open * (mix(.115 * shine, mirrored(openPoint, look, material.roughness), smoothstep(-material.roughness, material.roughness, rise)) + .16 * lampsAlong(herePoint, look));
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= seen;
    look = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix);
    // what stands ahead of the car shows on its roof and its windows as it is.
    vec4 ahead = seenAlong(herePoint, look, .05);
    vec3 there = vec3(0.);
    if (carIndoors) there = strips(herePoint, look);
    else if (ahead.a < 1.) {
      float edge = max(.004, fwidth(rise)), falls = smoothstep(edge, -edge, rise);
      there = lampsAlong(herePoint, look);
      if (falls < 1.) there += (1. - falls) * wallsAt(herePoint, look);
      if (falls > 0.) there += falls * roadAt(spot, shine);
    }
    clearcoatRadiance += open * mix(there, ahead.rgb, ahead.a);
  #else
    // clear glass stands over the lamps.
    float glass = max(traits.w, smoothstep(1., .93, length((vec3(abs(vPanel.x), vPanel.yz) - lensAt) / lensSize)));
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
    metalnessFactor *= smoothstep(.5, .4, max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, dirt.rgb, .85 * dust);
  metalnessFactor *= 1. - dust;
  roughnessFactor = mix(roughnessFactor, .8, dust);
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
// the spokes. the rear lamps are rows of small lights two centimetres behind their glass.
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
    vec2 cell = (vPanel.xy - .02 * eye.xy / max(.25, abs(eye.z))) / .021, from = fract(cell) - .5;
    float near = 1. - smoothstep(.3, .9, max(length(dFdx(cell)), length(dFdy(cell))));
    totalEmissiveRadiance *= mix(1., .2 + 1.7 * exp(-6.5 * dot(from, from)), near);
  }
`;

// a window has two faces that send light back.
const window = `
  #include <lights_physical_fragment>
  material.clearcoatF0 = vec3(.08);
`;

// the middle and the size of the glass over the left headlamp, in metres.
const lenses = {
  gt3: [[0.66, 0.67, 2], [0.175, 0.175, 0.2]],
  m3: [[0.6, 0.675, 2.3], [0.21, 0.08, 0.16]],
  g63: [[0.645, 0.905, 2.23], [0.14, 0.14, 0.12]],
};

// paint and brake lamps belong to one car already. the rest of the metal, glass and rubber is
// shared with other drivers, so the player gets copies.
const owned = new Set(["Paint", "Brakelight"]);

export function finishCar(body, place) {
  const { model, axles, radius } = body.userData;
  const { min, max } = body.getObjectByName("Paint").geometry.boundingBox;
  const [middle, size] = lenses[model] ?? [[0, 0, 0], [0.001, 0.001, 0.001]];
  const shared = {
    ...light, ...place,
    axles: { value: axles },
    hull: { value: new T.Vector3((max.x - min.x) / 2 - 0.2, 2 * radius + 0.06, 2.15) },
    lensAt: { value: new T.Vector3(...middle) },
    lensSize: { value: new T.Vector3(...size) },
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
    const carbon = name === "Wing", paint = name === "Paint" || carbon, glass = name === "Glass";
    if (name === "Rim") mesh.geometry.computeBoundingBox();
    const traits = [
      +(carbon || (model !== "g63" && (name === "Trim" || name === "Metal"))),
      name === "Rim" ? mesh.geometry.boundingBox.max.x : 0,
      +wheel,
      +(name === "Brakelight"),
    ];
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey() + "-car" + (paint ? "-paint" : glass ? "-glass" : "");
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, shared, { traits: { value: traits } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>" + knows)
        .replace("#include <project_vertex>", paint ? corner + "vSunny = 1.;" : corner);
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "#include <seen>" + mirrorStreet(shader) + mirrors + "void main() {")
        .replace("#include <lights_fragment_maps>", lights)
        .replace(...(paint ? ["#include <normal_fragment_maps>", skin] : ["#include <emissivemap_fragment>", parts]))
        .replace("#include <lights_physical_fragment>", paint ? layers : glass ? window : "#include <lights_physical_fragment>");
    };
    if (paint || glass) {
      material.clearcoat = 1;
      material.clearcoatRoughness = glass ? 0.045 : 0.02;
    }
    if (name === "Paint") {
      material.metalness = 0.6;
      material.roughness = 0.4;
    }
    material.needsUpdate = true;
  }
  for (const part of body.parent?.children ?? [body]) part.traverse((mesh) => mesh.isMesh && finish(mesh, !!part.userData.hub));
}
