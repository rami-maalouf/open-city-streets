import { airlineFor } from "./airlines.js";
import { aircraftShape } from "./airliner-shapes.js";
import * as THREE from "./three.js";
import { axis, equipment, layer } from "./airport-geometry.js";
import { trafficAircraft } from "./airframe.js";
import { canvasMap, randomStream } from "./surfaces.js";
import { sunlight } from "./time.js";
import { airside } from "./street-finish.js";

const distance = ([x, z], [u, v]) => Math.hypot(x - u, z - v);
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
function stripAxes([endA, endB, x, z, x2, z2, width]) {
  const a = [x, z],
    b = [x2, z2];
  return { ...axis(a, b), a, b, width, endA, endB };
}
function separation(line, [x, z]) {
  const [a, b] = line.point(0);
  const s = clamp((x - a) * line.dx + (z - b) * line.dz, 0, line.length);
  return distance([x, z], line.point(s));
}

// batch every paved surface and every light type at the airfield. use the local
// street grain where available and leave shared scene textures owned by the city.
function pavement(scene, group, site) {
  const layers = [];
  function flat(name, colour, y) {
    const source = scene.getObjectByName(name)?.material;
    const material = new THREE.MeshStandardMaterial({
      name,
      color: colour,
      roughness: 0.77,
      ...(airside[name] ? { onBeforeCompile: airside[name], vertexColors: true } : { map: source?.map ?? null }),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -Math.round(y * 100),
    });
    const batch = layer(group, material, y, 15);
    layers.push(batch);
    return batch;
  }
  const infield = flat("grass", ["DXB", "DWC"].includes(site.id) ? 0xc0aa84 : 0x849066, 0.005);
  const apron = flat("concrete", 0xb6af9e, 0.024);
  const taxi = flat("asphalt", 0x676560, 0.034);
  const shoulder = flat("asphalt", 0x53514e, 0.044);
  const runway = flat("asphalt", 0x5e5c59, 0.052);
  const rubber = flat("asphalt", 0x33322f, 0.062);
  const white = flat("white", 0xfdfaf1, 0.072);
  const yellow = flat("yellow", 0xffc026, 0.082);
  return {
    infield,
    apron,
    taxi,
    shoulder,
    runway,
    rubber,
    white,
    yellow,
    finish: () => layers.forEach((l) => l.finish()),
  };
}

function markings(group, strips, site) {
  const labels = strips.flatMap((line) => [line.endA, line.endB]);
  const grid = Math.ceil(Math.sqrt(labels.length));
  const map = canvasMap(1024, 1024, (c, w) => {
    const pitch = w / grid;
    c.fillStyle = "#f9f6e8";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = "900 " + pitch * 0.69 + "px Arial";
    for (const [i, name] of labels.entries()) {
      const x = ((i % grid) + 0.5) * pitch,
        y = (Math.floor(i / grid) + 0.52) * pitch;
      c.fillText(name, x, y, 0.91 * pitch);
    }
  });
  const numbers = layer(
    group,
    new THREE.MeshStandardMaterial({
      map,
      alphaTest: 0.4,
      polygonOffset: true,
      polygonOffsetUnits: -9,
      roughness: 0.85,
    }),
    0.094,
  );
  const title = canvasMap(1024, 128, (c, w, h) => {
    c.fillStyle = "#0f2137";
    c.fillRect(0, 0, w, h);
    c.textBaseline = "middle";
    c.textAlign = "center";
    c.fillStyle = "#f7bc42";
    c.fillRect(10, 9, 200, 110);
    c.fillStyle = "#101929";
    c.font = "bold 74px Arial";
    c.fillText(site.id, 110, 69, 184);
    c.fillStyle = "#f6f9fb";
    c.font = "bold 50px Arial";
    c.fillText(site.name.toUpperCase(), 612, 67, 765);
  });
  const header = layer(
    group,
    new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide,
      map: title,
      emissiveMap: title,
      emissive: 0xffffff,
      emissiveIntensity: 0.67,
    }),
    0,
  );
  function end(name, line, width) {
    const index = labels.indexOf(name),
      u = (index % grid) / grid,
      v = Math.floor(index / grid) / grid,
      w = 1 / grid;
    numbers.strip(line, 42, 0, 43, Math.min(width * 0.73, 30), [
      [u, v + w],
      [u, v],
      [u + w, v],
      [u + w, v + w],
    ]);
  }
  return {
    end,
    header,
    finish() {
      numbers.finish();
      header.finish();
    },
  };
}

function runway(line, parts, paint, labels) {
  const { length, width, point } = line;
  const edge = width / 2;
  const random = randomStream(Math.round(length));
  paint.infield.strip(line, -85, 0, length + 170, width + 165);
  paint.shoulder.strip(line, 0, 0, length, width + 9);
  paint.runway.strip(line, 0, 0, length, width);
  for (const side of [-1, 1]) {
    paint.white.strip(line, 2, side * (edge - 0.82), length - 4, 0.41);
    const count = Math.ceil(length / 50);
    for (let i = 0; i <= count; i++) {
      const s = (length * i) / count;
      parts.light(point(s, side * (edge + 1.1)), 0.32, i > count - 10 ? 0xffbc4d : 0xfffae0, 0.74);
    }
  }
  for (let s = 106; s < length - 130; s += 51) {
    paint.white.strip(line, s, 0, 26, 0.64);
    parts.light(point(s, 0.43), 0.12, 0xfff5d8, 0.26);
  }
  for (const [name, end] of [
    [line.endA, line],
    [line.endB, axis(line.b, line.a)],
  ]) {
    labels.end(name, end, width);
    const stripes = Math.floor(width / 8);
    paint.white.strip(end, 3, 0, 1.46, width - 1.8);
    for (const side of [-1, 1]) {
      for (let i = 1; i <= stripes; i++) {
        const step = (edge - 1) / (stripes + 0.5);
        paint.white.strip(end, 9, side * i * step, 26, step * 0.54);
      }
      const offset = Math.min(10, width * 0.24);
      paint.white.strip(end, Math.min(295, 0.17 * length), side * offset, 39, width * 0.104);
      for (const s of [145, 446, 600, 751]) {
        if (s + 24 > length * 0.44) continue;
        for (let i = 0; i < (s < 450 ? 2 : 1); i++)
          paint.white.strip(end, s, side * (offset + i * 2.45), 22, 1.39);
      }
      for (let i = 1; i <= 8; i++) parts.light(end.point(1, (side * i * edge) / 8), 0.21, 0x42f697, 0.48);
      for (let i = 0; i < 75; i++) {
        paint.rubber.strip(
          end,
          91 + random() * 415,
          side * (0.95 + random() ** 2 * 4.2),
          5 + random() * 57,
          0.11 + random() * 0.27,
        );
      }
    }
    for (let i = 1; i <= 10; i++) {
      const span = i % 5 === 0 ? 6 : 1;
      for (let k = -span; k <= span; k++) parts.light(end.point(-i * 28, k * 1.9), 0.46, 0xffebbd, 0.55);
    }
  }
}

// reserve the route from the access point to the gate and both runway approaches.
// the concourse is representative architecture anchored to the game apron.
function* concourse(site, lines, aircraft, parts, paint, labels, roads) {
  const line = lines[0],
    p = line.point,
    angle = line.angle;
  const { box, light } = parts;
  const gate = site.gate ?? p(100, 60);
  const entry = axis(site.access, gate);
  const taxi = axis(p(144, 60), p(317, 0));
  paint.apron.strip(line, 38, 80, 210, 79);
  paint.taxi.strip(line, 50, 60, 109, 25);
  paint.taxi.strip(taxi, 0, 0, taxi.length, 25);
  paint.yellow.strip(line, 77, 60, 67, 0.32);
  paint.yellow.strip(taxi, 0, 0, taxi.length, 0.32);
  for (const side of [-1, 1]) {
    paint.yellow.strip(line, 77, 60 + side * 20, 48, 0.26);
    for (let d = 5; d < taxi.length; d += 21) light(taxi.point(d, side * 11.5), 0.18, 0x3875fc, 0.27);
  }
  // collect only nearby road segments once, when this airfield enters range.
  const nearby = [];
  for (const road of roads) {
    // the country beyond the city brings its roads later.
    if (!road || road[2] < 0) continue;
    const points = road[4];
    for (let i = 2; i < points.length; i += 2) {
      if (Math.abs(points[i] - gate[0]) > 850 || Math.abs(points[i + 1] - gate[1]) > 850) continue;
      nearby.push(axis([points[i - 2], points[i - 1]], [points[i], points[i + 1]]));
    }
  }
  const clear = (q, r) =>
    separation(entry, q) > r + 9 &&
    lines.every((l) => separation(l, q) > l.width / 2 + r + 8) &&
    nearby.every((l) => separation(l, q) > r + 12);
  const { span, length: lengthAtGate } = aircraftShape(airlineFor(site.id, true).type);
  const offset = Math.max(28, span / 2 + 6);
  const clearance = Math.max(23, span / 2, lengthAtGate / 2);
  const parking = (s) => p(s, 113 - lengthAtGate / 2);
  const fits = (s) => distance(parking(s), gate) >= 2 * clearance + 4 && clear(parking(s), clearance);
  // prefer a concourse with room for both aircraft beside the boarding gate.
  const candidates = [186, 268, 330, 416, 483, 607, 735, -80].filter(
    (s) => clear(p(s, 145), 68) && clear(p(s, 96), 30),
  );
  const stand = candidates.find((s) => fits(s - offset) && fits(s + offset)) ?? candidates[0];
  if (stand === undefined) return;
  // an uninterrupted taxi lane keeps distant stands connected to the apron.
  const from = Math.min(stand, 100),
    length = Math.abs(stand - 100);
  paint.taxi.strip(line, from, 60, length, 23);
  paint.yellow.strip(line, from, 60, length, 0.3);
  for (let s = from; s < from + length; s += 24) light(p(s, 71.5), 0.24, 0x3176ff, 0.43);
  const center = p(stand, 145);
  const halfApron = Math.max(77, offset + span / 2 + 4);
  paint.apron.strip(line, stand - halfApron, 111, 2 * halfApron, 124);
  box(center, 6, 34, 12, 105, 0x396378, angle);
  box(center, 2.1, 35.4, 4.2, 106, 0xa39d94, angle);
  box(center, 12.1, 42, 1.35, 111, 0xc8caca, angle);
  for (let i = -10; i <= 10; i++) {
    box(p(stand + i * 5, 127.65), 7.9, 0.51, 8.6, 0.33, 0xdce0df, angle);
    if (i % 2 === 0) light(p(stand + i * 5, 125.4), 11.1, 0xffdba5, 0.48);
  }
  for (let i = -5; i <= 5; i++) {
    const rise = 13.3 + 2.5 * Math.cos(i * 0.31);
    box(p(stand, 145 + i * 3.4), rise, 3.58, 1.49, 109, 0xdde1dd, angle);
  }
  labels.header.wall(p(stand + 19, 122.9), p(stand - 19, 122.9), 10.2, 15);
  for (const side of [-1, 1]) {
    const s = stand + side * offset;
    if (!fits(s)) continue;
    paint.yellow.strip(line, s - 4, 90, 8, 0.33);
    paint.yellow.strip(axis(p(s, 64), p(s, 108)), 0, 0, 44, 0.33);
    box(p(s - 5, 119), 5, 20, 3.2, 3.4, 0xd2d6da, angle);
    box(p(s - 5, 119), 5.1, 20.1, 1.22, 3.55, 0x355065, angle);
    box(p(s - 5, 111), 2.2, 1.6, 4.4, 1.64, 0x757d7d, angle);
    yield* aircraft(parking(s), angle - Math.PI / 2);
  }
  const mast = p(stand - 48, 148);
  box(mast, 22, 6, 22, 6, 0xa5a9aa, angle);
  box(mast, 33, 11, 2, 11, 0xc4c6c4, angle);
  box(mast, 36.1, 10, 4.4, 10, 0x244355, angle);
  box(mast, 38.6, 12.4, 0.85, 12.4, 0xf3eee2, angle);
  box(mast, 42, 0.32, 7, 0.32, 0xdfe3dd, angle);
  light(mast, 45.9, 0xff2020, 0.73);
}

// an airport comes in short steps, see pace.js.
function* createSite(scene, site, roads) {
  const group = new THREE.Group();
  group.name = site.id + " airfield";
  const lines = site.runways.map(stripAxes);
  const parts = equipment(group);
  const paint = pavement(scene, group, site);
  const labels = markings(group, lines, site);
  for (const strip of lines) {
    yield;
    runway(strip, parts, paint, labels);
  }
  function* planeAt([x, z], angle) {
    yield;
    const plane = yield* trafficAircraft(true, site.id);
    plane.position.set(x, 0.078, z);
    plane.rotation.y = angle;
    plane.userData.airfieldTraffic = true;
    group.add(plane);
    return plane;
  }
  const gate = site.gate ?? lines[0].point(100, 60);
  yield* concourse(site, lines, planeAt, parts, paint, labels, roads);
  const parked = yield* planeAt(gate, lines[0].angle);
  parked.name = site.id + " boarding";
  const arrival = lines[1] ?? lines[0];
  const traffic = yield* planeAt(arrival.a, arrival.angle);
  const gear = traffic.getObjectByName("gear");
  yield;
  labels.finish();
  yield;
  paint.finish();
  yield;
  const lighting = parts.finish();
  function animate(player, seconds, dark, flight, live) {
    parked.visible = !flight;
    lighting(dark);
    // disperse local arrivals across the region. live aircraft take priority.
    const t = (seconds + site.id.charCodeAt(0) * 1.7) % 154;
    const along = (t - 62) * 72;
    const altitude = Math.max(0, (185 - along) * 0.052);
    const [x, z] = arrival.point(along);
    const range = Math.hypot(player.x - x, (player.y || 0) - altitude, player.z - z);
    traffic.visible =
      !live &&
      along < Math.min(1450, arrival.length * 0.71) &&
      range > 235 &&
      range < 7200 &&
      (!flight || (player.y ?? 0) > 240 || separation(arrival, [player.x, player.z]) > 480);
    if (!traffic.visible) return;
    traffic.position.set(x, altitude + 0.086, z);
    traffic.rotation.set(altitude > 1 ? 0.035 : 0, arrival.angle, 0, "YXZ");
    if (gear) gear.visible = altitude < 155;
  }
  function dispose() {
    group.removeFromParent();
    for (const child of group.children) {
      // aircraft clones share their geometry and paint with other sites.
      if (child.userData.airfieldTraffic) continue;
      child.geometry?.dispose();
      const mat = child.material;
      if (mat?.map?.isCanvasTexture) mat.map.dispose();
      mat?.dispose();
      if (child.isInstancedMesh) child.dispose();
    }
  }
  return { group, animate, dispose };
}

// settled says that a pause does no harm any more. the first airport with its aircraft needs one.
export function createAirports({ scene, data, signal, schedule, prepare, settled = () => true }) {
  const sites = new Map(), growing = new Map();
  let seconds = 0, coming = false;
  // it grows between the pictures while it is far away, and stands there once the card has what it needs.
  // somebody who comes out of the sky beside it waits for all of it.
  function grow(airport, away) {
    const { id } = airport, urgent = away < 2500 && !scene.early;
    if (!growing.has(id)) growing.set(id, { steps: createSite(scene, airport, data.roads) });
    const at = growing.get(id), end = urgent ? Infinity : performance.now() + 2;
    while (!at.view && performance.now() < end) {
      const { done, value } = at.steps.next();
      if (!done) continue;
      at.view = value;
      prepare(value.group).then(() => (at.ready = true));
    }
    if (!at.view || !(at.ready || urgent)) {
      schedule();
      return null;
    }
    growing.delete(id);
    sites.set(id, at.view);
    scene.add(at.view.group);
    return at.view;
  }
  signal?.addEventListener(
    "abort",
    () => {
      for (const site of sites.values()) site.dispose();
      sites.clear();
      growing.clear();
    },
    { once: true },
  );
  function update(pose, dt, hour, flight, liveCount) {
    if (signal?.aborted) return;
    const player = flight && typeof flight === "object" ? flight : pose;
    if (!player) return;
    seconds += Math.max(0, dt);
    const dark = sunlight(hour).lights;
    coming = false;
    for (const airport of data.airports) {
      const away = Math.hypot(player.x - airport.access[0], player.z - airport.access[1]);
      const near = away < (settled() ? 11600 : 4000);
      const view = sites.get(airport.id) ?? (near ? grow(airport, away) : null);
      if (!view) {
        coming ||= near;
        continue;
      }
      view.group.visible = near;
      if (near) view.animate(player, seconds, dark, flight, liveCount > 0);
    }
  }
  // busy says that an airport close to the player is on its way. one that somebody left half built goes on when they come back.
  return Object.assign(update, { busy: () => coming });
}
