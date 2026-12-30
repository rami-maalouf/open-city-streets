import { courseHeight } from "./course-file.js";
import * as T from "./three.js";
import { planRacingLine, guidance } from "./racing-line.js";
import { surfaceHeight } from "./spatial.js";
import { canvasMap } from "./surfaces.js";

// open chevrons leave the road surface visible. the shallow tilt keeps the
// tips readable at eye level, with shorter wings toward the horizon.
const mint = 0x9df6e2;
const tipLength = 1.37;
const lookAhead = 280;

function arrows(scene, capacity) {
  const geometry = new T.BufferGeometry();
  // a narrow shadow under the arrow gives contrast on sunlit roads.
  const points = [], colors = [], indices = [];
  function band(back, front, color) {
    const i = points.length / 3;
    for (const [wing, tip] of [back, front]) {
      points.push(-.72, 0, -wing, 0, 0, -tip, .72, 0, -wing);
      colors.push(...color, ...color, ...color);
    }
    indices.push(i, i + 1, i + 4, i, i + 4, i + 3, i + 1, i + 2, i + 5, i + 1, i + 5, i + 4);
  }
  const seam = [.16, 1.04];
  band([0, .84], seam, [.008, .023, .03, .85]);
  band(seam, [.36, tipLength], [1, 1, 1, 1]);
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const material = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
    vertexColors: true,
    opacity: .72,
  });
  material.forceSinglePass = true;
  const markers = new T.InstancedMesh(geometry, material, capacity);
  markers.renderOrder = -2;
  markers.frustumCulled = false;
  markers.visible = false;
  scene.add(markers);
  return markers;
}

export function streetGuide(scene) {
  const height = surfaceHeight(scene);
  const spacing = 12;
  const markers = arrows(scene, Math.ceil(lookAhead / spacing));
  markers.material.color.setHex(mint);
  const frame = new T.Object3D();
  return (route, along) => {
    markers.visible = false;
    if (!route) return;
    markers.count = 0;
    const first = Math.ceil((along + 4) / spacing) * spacing;
    const end = Math.min(route.length - 1, along + lookAhead);
    for (let m = first; m < end; m += spacing) {
      const [x, z] = route.at(m);
      const ahead = m - along;
      const scale = Math.min(1, (ahead - 4) / 8, 85 / ahead);
      frame.position.set(x, (route.regional ? courseHeight(route, m) : height(x, z)) + .11, z);
      frame.rotation.set(.34, -route.heading(m), 0, "YXZ");
      frame.scale.set(scale, 1, scale * Math.min(1, 48 / ahead));
      frame.updateMatrix();
      markers.setMatrixAt(markers.count++, frame.matrix);
    }
    markers.visible = markers.count > 0;
    markers.instanceMatrix.needsUpdate = true;
  };
}

// place the sign over the junction, facing traffic coming into the bend.
export function turnSign(scene) {
  const height = surfaceHeight(scene);
  const map = canvasMap(256, 112, (ctx) => {
    ctx.fillStyle = "#061926ed";
    ctx.beginPath();
    ctx.roundRect(4, 4, 248, 104, 20);
    ctx.fill();
    ctx.strokeStyle = "#ffce63";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.lineWidth = 21;
    for (const x of [44, 111, 178]) {
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.lineTo(x + 34, 56);
      ctx.lineTo(x, 90);
      ctx.stroke();
    }
  });
  const sign = new T.Mesh(new T.PlaneGeometry(4, 1.75), new T.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, fog: false, toneMapped: false,
  }));
  sign.visible = false;
  sign.renderOrder = -1;
  scene.add(sign);
  return (route, turn, along) => {
    sign.visible = !!turn && turn.m - along > 7;
    if (!sign.visible) return;
    const [x, z] = route.at(turn.m);
    const distance = turn.m - along;
    const size = Math.min(1, distance / 20) * Math.max(1, distance / 60);
    sign.position.set(x, (route.regional ? courseHeight(route, turn.m) : height(x, z)) + 2.65 + size, z);
    sign.rotation.y = -route.heading(turn.m - 10);
    sign.scale.set(Math.sign(turn.bend) * size, size, 1);
  };
}

export function racingGuide(scene, eye) {
  const markers = arrows(scene, 48);
  const frame = new T.Object3D();
  const color = new T.Color();
  const height = surfaceHeight(scene);
  let lastRoute, lastWeather, lastVehicle, lastDamage, plan;

  return (route, pose, along, off, mode, weather) => {
    markers.visible = false;
    if (!route || mode === "off" || off > 8 || pose.speed < -.5) return;
    const vehicle = pose.track ? "track" : pose.vehicle;
    const damage = pose.damage || 0;
    if (route !== lastRoute || weather !== lastWeather || vehicle !== lastVehicle || damage !== lastDamage) {
      plan = planRacingLine(route, { vehicle, weather, damage });
      lastDamage = damage;
      lastRoute = route;
      lastVehicle = vehicle;
      lastWeather = weather;
    }
    const alignment = Math.cos(pose.heading - plan.sample(along).heading);
    if (alignment < -.25) return;
    const speed = Math.max(0, pose.speed);
    const brakingDistance = speed * 1.7 + speed ** 2 / (2 * plan.brake);
    const horizon = Math.min(route.length, along + Math.max(mode === "full" ? lookAhead : 72, brakingDistance));
    const first = Math.ceil((along + 4) / 10) * 10;
    markers.count = 0;
    for (let s = first; s < horizon && markers.count < 48; s += 10) {
      const p = guidance(plan, s, speed, pose.throttle * (s - along));
      if (mode === "corners" && !p.corner) continue;
      frame.position.set(p.x, height(p.x, p.z) + .055, p.z);
      const pitch = .29 + p.strength * .62;
      frame.rotation.set(pitch, -p.heading, 0, "YXZ");
      // limit foreshortened arrows to about two thirds of the projected gap.
      // a low cockpit camera needs a shorter arrow than a high chase camera.
      const scale = Math.min(1, (s - along) / 8, 85 / (s - along));
      frame.scale.set(scale, 1, scale);
      if (eye) {
        const rise = Math.max(.5, eye.y - frame.position.y);
        const distance = frame.position.distanceTo(eye);
        const span = tipLength * (Math.cos(pitch) + (distance + 10) * Math.sin(pitch) / rise);
        frame.scale.z = Math.min(scale, 6.6 / span);
      }
      frame.updateMatrix();
      color.setHex(mint);
      if (p.strength > 0) color.setHSL(.14 * (1 - p.strength), .86, .62);
      markers.setColorAt(markers.count, color);
      markers.setMatrixAt(markers.count++, frame.matrix);
    }
    if (!markers.count) return;
    markers.visible = true;
    markers.instanceMatrix.needsUpdate = true;
    markers.instanceColor.needsUpdate = true;
  };
}
