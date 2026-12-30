// the live aircraft as somebody on the street sees them: a shape of a few hundred triangles and a lamp. from
// down here an airliner is some pixels wide, and the model for a flight would bring a picture of four thousand
// points for its paint. nothing of this is there before somebody asks for live aircraft.
//
// the card needs about 50 ms to build a new shader, and every picture waits for it. so these aircraft bring none.
// they are of two kinds that the street has drawn since its start: a plain surface with a picture, and the lamp of
// a car. what else they need are numbers.
import { columns, hazeHeight, light, mistHeight } from "./air.js";
import { aircraftShape } from "./airliner-shapes.js";
import { airlineFor } from "./airlines.js";
import { lensGlow } from "./lenses.js";
import { createLiveAir } from "./live-air.js";
import { follow } from "./motion.js";
import { lobe } from "./sky.js";
import * as T from "./three.js";

// farther than that the street melts into the sky, see air.js, and there its last towers end.
const reach = 1170, last = 1800;

// the skin over rings of points, from the first ring to the last one. its colour is one point of a picture.
function skin(rings, colour) {
  const shape = new T.BufferGeometry(), points = rings.flat(), around = rings[0].length, index = [];
  for (let a = 0; a < points.length - around; a++) {
    const b = a % around === around - 1 ? a + 1 - around : a + 1;
    index.push(a, b, a + around, b, b + around, a + around);
  }
  shape.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
  shape.setAttribute("uv", new T.Float32BufferAttribute(points.flatMap(() => [colour, 0.5]), 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  return shape;
}
const circle = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
// a wing or a tailplane from tip to tip, out of its rows for one side.
const wing = (rows) => [...rows.slice(1).toReversed().map(([x, ...row]) => [-x, ...row]), ...rows]
  .map(([x, front, back, y, thick]) => [[x, y, front], [x, y + thick / 2, front + (back - front) * 0.3], [x, y, back], [x, y - thick / 2, front + (back - front) * 0.3]]);

// the table of the real model gives the sizes, and the colours are those of an aircraft without an airline.
function shapeOf(jet, paint) {
  const { type, tip, pod = 0x3a3f45 } = airlineFor(undefined, jet), spec = aircraftShape(type), { winglet, span } = spec;
  const [, front, , y] = spec.wing.at(-1), end = winglet && [span / 2, front + winglet.sweep, front + winglet.sweep + winglet.chord, y + winglet.rise, 0.1];
  const engine = spec.engine ?? { x: spec.track, y: 2.92, front: -5, radius: 0.7, length: 7.6 };
  const parts = [
    skin(spec.body.map(([z, wide, middle, top, bottom]) => circle.map(([c, s]) => [c * wide, middle + s * (s > 0 ? top - middle : middle - bottom), z])), paint(0xf4f5f3)),
    skin(wing(end ? [...spec.wing, end] : spec.wing), paint(0xc6cbcf)),
    skin(wing(spec.tail), paint(0xe4e7e8)),
    skin(spec.fin.map(([y, front, back, thick]) => [[0, y, back], [thick / 2, y, (front + back) / 2], [0, y, front], [-thick / 2, y, (front + back) / 2]]), paint(tip)),
    ...[-1, 1].map((side) => skin([[0, 0.8], [0.25, 1], [0.6, 0.9], [1, 0.45]].map(([along, r]) =>
      circle.map(([c, s]) => [side * engine.x + c * r * engine.radius, engine.y + s * r * engine.radius, engine.front + along * engine.length])), paint(pod))),
  ];
  return T.mergeGeometries(parts);
}

// the share of its light that the air leaves over on a way between two heights, see passes in air.js.
function passes(out, far, from, to) {
  const mean = (height) => {
    const low = Math.exp(-Math.max(from, 0) / height), high = Math.exp(-Math.max(to, 0) / height), span = (Math.max(to, 0) - Math.max(from, 0)) / height;
    return Math.abs(span) < 0.02 ? (low + high) / 2 : (low - high) / span;
  };
  const thick = light.airThick.value * mean(hazeHeight) + light.airLow.value * mean(mistHeight), { x, y, z } = light.airThin.value;
  return out.setRGB(Math.exp(-far * (x + thick)), Math.exp(-far * (y + thick)), Math.exp(-far * (z + thick)));
}
// the light that the air itself brings from there: the sky just above the ground, in the same direction.
function horizon(out, way) {
  const { data } = light.skyTable.value.image, { x, y } = light.sunFlat.value, side = (way.x * x + way.z * y) / Math.max(Math.hypot(way.x, way.z), 1e-4);
  const at = 4 * Math.round((0.5 - 0.5 * side) * (columns - 1)), read = (c) => T.DataUtils.fromHalfFloat(data[at + c]);
  const glow = read(3) * lobe(way.dot(light.sun.value)), { r, g, b } = light.sunGlow.value;
  return out.setRGB(read(0) + glow * r, read(1) + glow * g, read(2) + glow * b);
}

// it resolves once these aircraft cost no more than a draw. prepare gets surfaces ready beside the game, see warmup.js.
export async function createFarPlanes({ scene, camera, signal, notify, prepare }) {
  const colours = [], paint = (colour) => ((colours.includes(colour) ? colours.indexOf(colour) : colours.push(colour) - 1) + 0.5) / 8;
  const shapes = [shapeOf(false, paint), shapeOf(true, paint)], points = new Uint8Array(32).fill(255);
  colours.forEach((colour, i) => points.set([colour >> 16, (colour >> 8) & 255, colour & 255], 4 * i));
  const map = Object.assign(new T.DataTexture(points, 8, 1), { colorSpace: T.SRGBColorSpace, needsUpdate: true });
  // there are never more than four of them. each has numbers of its own, and all are ready before the first one flies.
  const hangar = Array.from({ length: 4 }, () => {
    const plane = new T.Mesh(shapes[0], new T.MeshStandardMaterial({ map, roughness: 0.5, polygonOffset: true }));
    // one lamp with room for four, as a car has it. with room for one the card builds its shader once more, for 8 ms.
    const lamp = Object.assign(new T.InstancedMesh(new T.PlaneGeometry(), lensGlow(), 4), { count: 1 });
    lamp.setMatrixAt(0, new T.Matrix4());
    lamp.setColorAt(0, new T.Color(1, 0.96, 0.88));
    lamp.material.polygonOffset = true;
    lamp.frustumCulled = false;
    plane.matrixAutoUpdate = lamp.matrixAutoUpdate = lamp.matrixWorldAutoUpdate = false;
    return plane.add(lamp);
  });
  const build = (jet) => Object.assign(hangar.find((plane) => !plane.parent), { geometry: shapes[Number(jet)] });
  const way = new T.Vector3(), place = new T.Vector3(), size = new T.Vector3(), ahead = new T.Vector3(), stands = new T.Matrix4();
  const left = new T.Color(), near = new T.Color(), sky = new T.Color();
  let beat = 0;

  function show(plane) {
    const { material, position, quaternion, children: [lamp] } = plane, eye = camera.position;
    const far = way.subVectors(position, eye).length(), drawn = Math.min(far, reach), deep = Math.min(far, last);
    way.divideScalar(far);
    // the street ends before the sky does. so an aircraft flies nearer and is smaller, at the same place in the picture.
    const put = (matrix, away) => matrix.compose(place.copy(way).multiplyScalar(away).add(eye), quaternion, size.setScalar(away / far));
    put(plane.matrix, drawn);
    plane.matrixWorldNeedsUpdate = true;
    // its depth is the one of its own place, so a tower between the two still hides it.
    const before = ahead.set(0, 0, -1).applyQuaternion(camera.quaternion).dot(way) * drawn;
    material.polygonOffsetUnits = before > 1 ? (2 ** 24 * camera.near * (1 - drawn / deep)) / before : 0;
    follow(plane, put(stands, deep), [0, 5, 0], [20, 14, 20]);
    // the shader knows the air up to the drawn place. the rest of the way takes light and brings light too.
    const { r, g, b } = passes(near, drawn, eye.y, eye.y + way.y * drawn);
    passes(left, far, eye.y, position.y);
    material.color.setRGB(left.r / r, left.g / g, left.b / b);
    horizon(sky, way);
    material.emissive.setRGB(sky.r * (1 - material.color.r), sky.g * (1 - material.color.g), sky.b * (1 - material.color.b));
    material.color.multiplyScalar(0.68);
    // above the clouds of a fair day it comes after the sky and before them, and a closed sky hides it.
    const above = position.y > light.cloudHigh.value;
    plane.visible = !above || light.overcast.value < 0.65;
    plane.renderOrder = above ? 10001 : 0;
    lamp.renderOrder = above ? -1001 : 0;
    material.depthWrite = !above;
    // up to three thousand metres the lamps for the landing burn, and they shine ahead. a white flash comes twice
    // in a second, for each aircraft at a time of its own.
    const facing = position.y < 3000 ? Math.max(0, ahead.set(0, 0, 1).applyQuaternion(quaternion).dot(way)) ** 6 : 0, now = (beat + plane.id * 0.37) % 1;
    lamp.material.polygonOffsetUnits = material.polygonOffsetUnits;
    lamp.material.uniforms.brightness.value = 0.8 * left.g * (0.15 + 2.6 * facing + (now < 0.045 || (now > 0.1 && now < 0.145) ? 1.4 : 0));
    lamp.matrixWorld.compose(place.set(0, 0.4, -9).applyMatrix4(plane.matrix), camera.quaternion, size.setScalar(1));
  }
  // one after the other, so that no picture waits for the work of all four.
  for (const plane of hangar) await prepare([plane, ...plane.children]);
  const fly = createLiveAir(scene, signal, notify, { build, show, away: "On the street and in flight" });
  return (here, seconds, dt, enabled) => {
    beat = (seconds / 1.15) % 1;
    return fly(here ? camera.position : null, dt, enabled);
  };
}
