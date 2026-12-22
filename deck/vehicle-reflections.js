import { spatialGrid } from "./spatial.js";
import * as T from "./three.js";

// keep just the horizontal top edges of the city's vertical facades. the
// street meshes are in district coordinates and stay loaded between tiles.
const walls = new Set(["facade", "balcony", "sand", "slate", "masonry", "brick", "glass"]);
function rooflines(scene) {
  const grid = spatialGrid(64);
  scene.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh || !walls.has(mesh.material.name)) return;
    const {
      index,
      attributes: { position: p },
    } = mesh.geometry;
    const ids = index?.array;
    const count = index?.count ?? p.count;
    for (let i = 0; i < count; i += 3) {
      let a = ids ? ids[i] : i,
        b = ids ? ids[i + 1] : i + 1,
        c = ids ? ids[i + 2] : i + 2;
      if (p.getY(a) < p.getY(b)) [a, c] = [c, a];
      if (p.getY(b) < p.getY(a)) [b, c] = [c, b];
      const y = p.getY(a);
      if (y < 3 || y !== p.getY(b) || y - p.getY(c) < 1) continue;
      const x = p.getX(a),
        z = p.getZ(a),
        u = p.getX(b),
        v = p.getZ(b);
      const length = Math.hypot(x - u, z - v);
      if (length < 1) continue;
      grid.add(Math.min(x, u), Math.min(z, v), Math.max(x, u), Math.max(z, v), { x, z, u, v, y, length });
    }
  });
  return grid;
}

// a 2 kib angular skyline shared by all finishes replaces a second render
// of the city. store elevation, range and window phase at each bearing.
export function skylineProfile(scene) {
  const bins = 512,
    scale = bins / (Math.PI * 2),
    range = 160;
  const data = new Uint8Array(bins * 4);
  const texture = new T.DataTexture(data, bins, 1);
  texture.wrapS = T.RepeatWrapping;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  const grid = rooflines(scene);
  const sin = Float32Array.from({ length: bins }, (_, i) => Math.sin((i + 0.5) / scale));
  const cos = Float32Array.from({ length: bins }, (_, i) => Math.cos((i + 0.5) / scale));
  const nearby = new Set();
  const centre = new T.Vector3(Infinity, 0, 0);
  function update(position) {
    if (centre.distanceToSquared(position) < 0.25) return;
    centre.copy(position);
    const { x, y, z } = position;
    data.fill(0);
    nearby.clear();
    for (const wall of grid.overlap(x - range, z - range, x + range, z + range)) {
      if (nearby.has(wall) || wall.y <= y + 1) continue;
      nearby.add(wall);
      const ax = wall.x - x,
        az = wall.z - z,
        dx = wall.u - wall.x,
        dz = wall.v - wall.z;
      const area = ax * dz - az * dx;
      if (Math.abs(area) > wall.length * range || Math.abs(area) < 0.001) continue;
      const start = Math.atan2(az, ax) * scale;
      const end = start + Math.atan2(area, ax * (ax + dx) + az * (az + dz)) * scale;
      for (let j = Math.ceil(Math.min(start, end) - 0.5); j < Math.max(start, end) - 0.5; j++) {
        const k = (j + bins) % bins;
        const d = area / (cos[k] * dz - sin[k] * dx);
        if (d < 0.5 || d > range) continue;
        const height = wall.y - y - 1;
        const elevation = Math.round((255 * height) / Math.sqrt(d * d + height * height));
        const offset = 4 * k;
        if (elevation <= data[offset]) continue;
        const along = ((d * cos[k] - ax) * dx + (d * sin[k] - az) * dz) / wall.length;
        data[offset] = elevation;
        data[offset + 1] = Math.round((d / range) * 255);
        data[offset + 2] = Math.round(127 + 127 * Math.cos(along * 2.6));
        data[offset + 3] = Math.round((255 * Math.abs(dx)) / wall.length);
      }
    }
    texture.needsUpdate = true;
  }
  return { update, texture, centre };
}

const reflection = `
  vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  vec3 point = cameraPosition - vViewPosition * mat3(viewMatrix);
  // use the first range estimate to correct for the distance from the
  // car centre to this particular point on the windscreen or bodywork.
  float bearing = atan(ray.z,ray.x) / (2. * PI);
  float range = texture2D(roofline,vec2(bearing,.5)).g;
  vec3 hit = ray * max(4.,range * 160.) / max(.01,length(ray.xz)) + point - profileCentre;
  vec4 wall = texture2D(roofline,vec2(atan(hit.z,hit.x) / (2. * PI),.5));
  float height = max(.001,normalize(hit).y);
  float glassEdge = smoothstep(wall.r-.036,wall.r+.036,height);
  float openSky = mix(glassEdge,1.,smoothstep(.68,1.,wall.g));
  vec3 clouds = min(vec3(2.),texture2D(carSky,equirectUv(ray)).rgb);
  vec3 overhead = mix(clouds * 1.72,vec3(.57,.64,.74),carOvercast);
  overhead = mix(overhead,vec3(.87,.39,.21) * (.55+clouds.r),carDusk);
  overhead = mix(vec3(.018,.032,.065),overhead,carDaylight);
  float storey = height * wall.g * 48. / max(.1,length(ray.xz));
  float floorBand = 1. - smoothstep(.23,.5,abs(fract(storey) - .5));
  floorBand = mix(floorBand,.74,smoothstep(.18,.75,fwidth(storey)));
  float pane = (.3 + wall.b * .7) * floorBand;
  vec3 tower = mix(vec3(.062,.09,.13),vec3(.4,.46,.51),pane * (.4+.6*wall.a));
  tower = mix(vec3(.01,.015,.026) + vec3(.34,.23,.12)*pow(pane,5.),tower,carDaylight);
  vec3 street = mix(tower,overhead,openSky);
  float above = smoothstep(-.05,.12,ray.y);
  // low panels see the pavement. intersect the reflection with the local
  // road plane so passing pools of street light slide over the rear apron.
  float roadDistance = clamp((point.y - profileCentre.y + 1.) / max(.035,-ray.y),0.,24.);
  vec3 pavement = point + ray * roadDistance;
  vec3 asphalt = mix(vec3(.009,.013,.021),vec3(.145,.148,.153),carDaylight);
  asphalt *= .48 + .52 * smoothstep(.36,2.8,roadDistance);
  vec3 lamps = vec3(0.);
  if (carIndoors) {
    // intersect the reflected ray with the strips over the parking bays.
    vec3 ceiling = point + ray * (profileCentre.y + 2.66 - point.y) / max(.01,ray.y);
    vec2 tile = abs(mod(ceiling.xz + vec2(8006.,3.2),vec2(12.,6.4)) - vec2(6.,3.2));
    float strip = 1. - smoothstep(.09,.39,tile.y);
    strip *= (1. - smoothstep(1.4,1.7,tile.x)) * smoothstep(.12,.45,ray.y);
    street = vec3(.15,.17,.20) + vec3(3.5,3.85,4.) * strip;
  } else if (carLights > 0.) {
    for (int i = 0; i < 4; ++i) {
      vec3 emitter = carLamps[i] - point;
      float power = 1. - smoothstep(13.,32.,length(emitter));
      float alignment = max(0.,dot(ray,normalize(emitter)));
      vec3 path = carLamps[i] - pavement;
      float spill = max(0.,path.y) * inversesqrt(1. + dot(path,path));
      asphalt += carLights * carLampTints[i] * (.23 * spill * spill * spill);
      lamps += carLights * power * carLampTints[i] * (15.*pow(alignment,260.) + 1.65*pow(alignment,44.));
    }
  }
  // retain the broad street irradiance under the coloured base coat. the
  // clear layer catches much sharper roof edges and passing light fixtures.
  radiance *= carIndoors ? .08 : .65 + .32 * carDaylight;
  vec3 surroundings = mix(asphalt,street,above);
  radiance += .16 * (surroundings + lamps);
  #ifdef USE_CLEARCOAT
    clearcoatRadiance = carIndoors ? street : mix(clearcoatRadiance,surroundings * 1.55,.86) + lamps;
  #endif
`;

function polish(material, uniforms) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey() + "-city-reflections";
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader =
      `
      uniform sampler2D roofline, carSky;
      uniform float carDaylight, carDusk, carLights, carOvercast;
      uniform vec3 profileCentre, carLamps[4], carLampTints[4];
      uniform bool carIndoors;
    ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        diffuseColor.rgb *= .54 + .25 * carDaylight;
      `,
        )
        .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n" + reflection);
  };
  material.clearcoat = 1;
  material.clearcoatRoughness = material.name === "Glass" ? 0.045 : 0.078;
  material.needsUpdate = true;
}

export function vehicleReflections(scene, sky, daylight, dusk, lamps) {
  const profile = skylineProfile(scene);
  const points = Array.from({ length: 4 }, () => new T.Vector3());
  const tints = points.map(() => new T.Color());
  const centre = new T.Vector3();
  const uniforms = {
    carSky: { value: sky },
    roofline: { value: profile.texture },
    carDaylight: daylight,
    carDusk: dusk,
    profileCentre: { value: centre },
    carLamps: { value: points },
    carLampTints: { value: tints },
    carLights: lamps.material.uniforms.brightness,
    carOvercast: { value: 0 },
    carIndoors: { value: false },
  };
  lamps.material.addEventListener("dispose", () => profile.texture.dispose());
  const seen = new WeakSet();
  const near = [];
  let lastVersion, lastProfile, grid;
  return (body, position, diffuse, indoors) => {
    if (!body) return;
    if (!seen.has(body)) {
      const glass = body.getObjectByName("Glass");
      if (glass) {
        glass.material = glass.material.clone();
        polish(glass.material, uniforms);
      }
      polish(body.getObjectByName("Paint").material, uniforms);
      seen.add(body);
    }
    uniforms.carOvercast.value = diffuse ? 1 : 0;
    uniforms.carIndoors.value = indoors;
    if (indoors) {
      centre.copy(position);
      centre.y += 1;
      return;
    }
    profile.update(position);
    centre.copy(profile.centre);
    centre.y += 1;
    if (
      uniforms.carLights.value === 0 ||
      (lastVersion === lamps.instanceMatrix.version && lastProfile === profile.texture.version)
    )
      return;
    // rebuild only when the set of working streetlights changes.
    if (lastVersion !== lamps.instanceMatrix.version) {
      lastVersion = lamps.instanceMatrix.version;
      grid = spatialGrid(32);
      for (let i = 0; i < lamps.count; i++) {
        const point = new T.Vector3().fromArray(lamps.instanceMatrix.array, i * 16 + 12);
        grid.add(point.x, point.z, point.x, point.z, { i, point });
      }
    }
    lastProfile = profile.texture.version;
    near.length = 0;
    const { x, z } = position;
    for (const lamp of grid.overlap(x - 34, z - 34, x + 34, z + 34)) {
      lamp.distance = position.distanceToSquared(lamp.point);
      if (lamp.distance < 34 * 34) near.push(lamp);
    }
    near.sort((a, b) => a.distance - b.distance);
    for (let i = 0; i < points.length; i++) {
      if (near[i]) {
        points[i].copy(near[i].point);
        lamps.getColorAt(near[i].i, tints[i]);
      } else tints[i].setRGB(0, 0, 0);
    }
  };
}
