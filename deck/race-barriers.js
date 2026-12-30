import { courseHeight } from "./course-file.js";
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { chassis } from "./vehicle-data.js";

const width = 2.4, depth = 0.54;

// close the unused exit at a turn, and line the grid and the two runs along lake shore.
// every block must clear the return leg as well as the road it faces.
export function circuitBarriers({ route, laps, id }) {
  const blocks = [];
  const lap = route.length / laps;
  function row(m, ahead, side, count, across = false) {
    const [x, z] = route.at(m);
    const h = route.heading(m), dx = Math.sin(h), dz = -Math.cos(h);
    const u = across ? -dz : dx, v = across ? dx : dz;
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * width;
      const a = x + ahead * dx - side * dz + offset * u;
      const b = z + ahead * dz + side * dx + offset * v;
      if (route.closest([a, b], 0, lap).d < 5.3) continue;
      const at = across ? m + ahead : m + ahead + offset;
      const y = courseHeight(route, (at + lap) % lap);
      blocks.push({ x: a, y, z: b, u, v, red: i % 2 === 0 });
    }
  }
  for (const sign of [-1, 1]) {
    row(0, 25, sign * 6, 44);
    if (id === "tower") for (const m of [1620, 1920, 2300, 2540, 2810, 3070, 3410]) {
      row(m, 0, sign * 5.8, 24);
    }
  }
  for (const { m, bend } of route.turns) {
    if (m >= lap || Math.abs(bend) < 1.2) continue;
    row(m - 18, 27, 0, 6, true);
  }
  return blocks;
}

// test the nose, body and tail against the segment. a hit knocks the light barrier
// out of play and sends a stationary contact to the same simulation as a rival hit.
export function barrierHit(block, pose) {
  const { x, z, u, v } = block;
  const dx = Math.sin(pose.carHeading), dz = -Math.cos(pose.carHeading);
  const car = chassis[pose.track ? "track" : pose.vehicle] ?? chassis.gt;
  const reach = car.halfLength - car.halfWidth;
  for (const arm of [reach, 0, -reach]) {
    const a = pose.carX + arm * dx, b = pose.carZ + arm * dz;
    const t = Math.max(-width / 2, Math.min(width / 2, (a - x) * u + (b - z) * v));
    const nx = x + t * u - a, nz = z + t * v - b, d = Math.hypot(nx, nz);
    if (d > car.halfWidth + depth / 2 || d < 0.001) continue;
    const closing = (pose.velocityX ?? dx * pose.speed) * nx + (pose.velocityZ ?? dz * pose.speed) * nz;
    if (closing > 0.2 * d) return [x, z, nx / d, nz / d, 0, 0];
  }
}

export function raceBarriers(scene, course, report) {
  const blocks = circuitBarriers(course);
  const texture = canvasMap(256, 96, (ctx) => {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = "#999";
    ctx.fillRect(0, 73, 256, 5);
    ctx.fillStyle = "#41464b";
    for (const x of [38, 182]) ctx.fillRect(x, 83, 36, 13);
  });
  const wall = new T.InstancedMesh(
    new T.BoxGeometry(width - 0.03, 0.9, depth),
    new T.MeshStandardMaterial({ map: texture, emissive: 0x181818, roughness: 0.42 }),
    blocks.length,
  );
  wall.name = course.name + " barriers";
  const matrix = new T.Matrix4();
  for (const [i, { x, y, z, u, v, red }] of blocks.entries()) {
    wall.setMatrixAt(i, matrix.makeRotationY(-Math.atan2(v, u)).setPosition(x, y + 0.45, z));
    wall.setColorAt(i, new T.Color(red ? 0xed2439 : 0xf2f6ff));
  }
  scene.add(wall);
  return {
    update(pose) {
      if (pose.walking || pose.replay || pose.carriageway) return;
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.hit || Math.abs(b.y - (pose.roadY ?? 0)) > 1 || Math.abs(b.x - pose.carX) > 5 || Math.abs(b.z - pose.carZ) > 5) continue;
        const hit = barrierHit(b, pose);
        if (!hit) continue;
        b.hit = true;
        wall.setMatrixAt(i, matrix.makeScale(0, 0, 0));
        wall.instanceMatrix.needsUpdate = true;
        report(hit);
        return;
      }
    },
    dispose() {
      scene.remove(wall);
      wall.dispose();
      wall.geometry.dispose();
      wall.material.dispose();
      texture.dispose();
    },
  };
}
