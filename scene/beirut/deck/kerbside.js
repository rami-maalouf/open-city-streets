// cars that stand at the kerb of a street all day. the closest ones are the models that also drive, and those further
// away are a plain shape of the same size and colour.
import { mobile } from "./mobile.js";
import * as T from "./three.js";
import { trafficPaint } from "./wheels.js";

const colours = [0xf2f3f4, 0xaeb4b8, 0x23272b, 0x8f1f1c, 0x5d656b, 0x22344f, 0xc9a53c].map((colour) => new T.Color(colour));
const close = mobile ? 8 : 26, reach = mobile ? 60 : 110;

// a body of a few faces: the paint is white here, and each car brings its colour.
function plain() {
  const points = [], tints = [];
  const face = (corners, tint) => {
    for (const k of [0, 1, 2, 0, 2, 3]) points.push(...corners[k]), tints.push(tint, tint, tint);
  };
  // two outlines of a car from above, one over the other: half its width, its nose and its tail.
  const ring = ([half, nose, tail, y]) => [[half, y, -nose], [half, y, tail], [-half, y, tail], [-half, y, -nose]];
  const wrap = (a, b, tint, lid) => {
    const [p, r] = [ring(a), ring(b)];
    for (let k = 0; k < 4; k++) face([p[k], p[(k + 1) % 4], r[(k + 1) % 4], r[k]], tint);
    if (lid) face([r[0], r[1], r[2], r[3]], lid);
  };
  wrap([0.84, 2.2, 2.15, 0.24], [0.9, 2.28, 2.2, 0.56], 0.8);
  wrap([0.9, 2.28, 2.2, 0.56], [0.84, 2.1, 2.12, 0.88], 1, 1);
  wrap([0.8, 1.02, 1.62, 0.88], [0.62, 0.32, 1.0, 1.4], 0.035, 1);
  for (const x of [-0.8, 0.8]) for (const z of [-1.36, 1.36]) wrap([0.11, 0.32, 0.32, 0.02], [0.11, 0.32, 0.32, 0.62], 0.02);
  // the wheels were made in the middle: each pair of sides goes to its place.
  const each = 4 * 6 * 3;
  for (let w = 0; w < 4; w++)
    for (let k = 0; k < each; k += 3) {
      const at = points.length - (4 - w) * each + k;
      points[at] += [-0.8, -0.8, 0.8, 0.8][w];
      points[at + 2] += [-1.36, 1.36, -1.36, 1.36][w];
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function kerbside(rows, sources, height) {
  const group = new T.Group(), unit = new T.Object3D(), own = [plain(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: T.DoubleSide })];
  group.name = "cars at the kerb";
  const cars = rows.map(([x, z, turn, colour], id) => {
    // one car in five is tall. the nose looks along the street or against it.
    unit.position.set(x, height(x, z) + 0.03, z);
    unit.rotation.set(0, Math.PI - Math.atan2(Math.cos(turn), -Math.sin(turn)) + (id % 7 === 3 ? Math.PI : 0), 0);
    unit.updateMatrix();
    return { x, z, matrix: unit.matrix.clone(), colour: colours[colour], model: id % 5 === 2 ? 1 : 0 };
  });
  const crowd = (geometry, material, count) => {
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.setColorAt(0, colours[0]);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const far = crowd(...own, cars.length), paints = (sources ?? []).slice(0, 2).map(trafficPaint), near = paints.map((paint, k) => crowd(sources[k].geometry, paint, close));
  let last;
  return {
    group,
    update(p) {
      if (last && Math.hypot(p.x - last.x, p.z - last.z) < 4) return;
      last = { x: p.x, z: p.z };
      const order = cars.map((car) => [Math.hypot(car.x - p.x, car.z - p.z), car]).sort((a, b) => a[0] - b[0]);
      for (const mesh of [far, ...near]) mesh.count = 0;
      for (const [k, [away, car]] of order.entries()) {
        const mesh = (k < close && away < reach && near[car.model]) || far;
        mesh.setMatrixAt(mesh.count, car.matrix);
        mesh.setColorAt(mesh.count++, car.colour);
      }
      for (const mesh of [far, ...near]) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      for (const mesh of [far, ...near]) mesh.dispose();
      for (const one of [...own, ...paints]) one.dispose();
    },
  };
}
