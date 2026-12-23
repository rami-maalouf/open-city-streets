import { light } from "./air.js";
import { finishCar } from "./car-finish.js";
import { place } from "./location.js";
import { spatialGrid } from "./spatial.js";
import { cities } from "./street-surface.js";
import * as T from "./three.js";

// a 2 kib angular skyline shared by all finishes replaces a second render
// of the city. store elevation, range and window phase at each bearing.
export function skylineProfile(rooflines) {
  const bins = 512,
    scale = bins / (Math.PI * 2),
    range = 160;
  const data = new Uint8Array(bins * 4);
  const texture = new T.DataTexture(data, bins, 1);
  texture.wrapS = T.RepeatWrapping;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  const sin = Float32Array.from({ length: bins }, (_, i) => Math.sin((i + 0.5) / scale));
  const cos = Float32Array.from({ length: bins }, (_, i) => Math.cos((i + 0.5) / scale));
  const centre = new T.Vector3(Infinity, 0, 0);
  let version;
  function update(position) {
    if (centre.distanceToSquared(position) < 0.25 && version === rooflines.version) return;
    centre.copy(position);
    version = rooflines.version;
    const { x, y, z } = position;
    data.fill(0);
    rooflines.near(x, z, range, (edges, at) => {
      const rise = edges[at + 4] - y - 1, length = edges[at + 5];
      if (rise <= 0) return;
      const ax = edges[at] - x,
        az = edges[at + 1] - z,
        dx = edges[at + 2] - edges[at],
        dz = edges[at + 3] - edges[at + 1];
      const area = ax * dz - az * dx;
      if (Math.abs(area) > length * range || Math.abs(area) < 0.001) return;
      const start = Math.atan2(az, ax) * scale;
      const end = start + Math.atan2(area, ax * (ax + dx) + az * (az + dz)) * scale;
      for (let j = Math.ceil(Math.min(start, end) - 0.5); j < Math.max(start, end) - 0.5; j++) {
        const k = (j + bins) % bins;
        const d = area / (cos[k] * dz - sin[k] * dx);
        if (d < 0.5 || d > range) continue;
        const elevation = Math.round((255 * rise) / Math.sqrt(d * d + rise * rise));
        const offset = 4 * k;
        if (elevation <= data[offset]) continue;
        const along = ((d * cos[k] - ax) * dx + (d * sin[k] - az) * dz) / length;
        data[offset] = elevation;
        data[offset + 1] = Math.round((d / range) * 255);
        data[offset + 2] = Math.round(127 + 127 * Math.cos(along * 2.6));
        data[offset + 3] = Math.round((255 * Math.abs(dx)) / length);
      }
    });
    texture.needsUpdate = true;
  }
  return { update, texture, centre };
}

// what the road throws at a car, and how much of it stays: grey dust, the sand of a desert, or
// salt and slush.
const dust = cities[place.key]?.sand ? [0.36, 0.27, 0.18, 0.4] : [0.13, 0.115, 0.1, 0.3];
const slush = [0.42, 0.42, 0.43, 0.42];

export function vehicleReflections(rooflines, lamps, car) {
  const profile = skylineProfile(rooflines);
  const points = Array.from({ length: 4 }, () => new T.Vector3());
  const tints = points.map(() => new T.Color());
  const centre = new T.Vector3();
  const uniforms = {
    roofline: { value: profile.texture },
    profileCentre: { value: centre },
    carLamps: { value: points },
    carLampTints: { value: tints },
    carLights: lamps.material.uniforms.brightness,
    carIndoors: { value: false },
    frame: { value: car.matrixWorld },
    dirt: { value: [0, 0, 0, 0] },
    driven: { value: 0 },
  };
  const before = new T.Vector3();
  lamps.material.addEventListener("dispose", () => profile.texture.dispose());
  const seen = new WeakSet();
  const near = [];
  let lastVersion, lastProfile, grid;
  return (body, position, indoors) => {
    if (!body) return;
    if (!seen.has(body)) {
      finishCar(body, uniforms);
      seen.add(body);
    }
    uniforms.carIndoors.value = indoors;
    // rain washes a car. drops take ten metres of road to run one hand wide.
    const [r, g, b, much] = light.snowfall.value ? slush : dust;
    uniforms.dirt.value = [r, g, b, much * (1 - 0.8 * light.wetness.value)];
    uniforms.driven.value = (uniforms.driven.value + 0.01 * Math.min(2, before.distanceTo(position))) % 100;
    before.copy(position);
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
