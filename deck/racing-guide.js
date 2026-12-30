import * as T from "./three.js";
import { planRacingLine, guidance } from "./racing-line.js";
import { surfaceHeight } from "./spatial.js";
import { canvasMap } from "./surfaces.js";

// a continuous strip follows the road around corners. the chevrons tilt up
// so that the driver can still read them at a shallow viewing angle.
export function streetGuide(scene) {
  const height = surfaceHeight(scene);
  const map = canvasMap(128, 4, (ctx, w, h) => {
    ctx.fillStyle = "#003b40dc";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#40ffd2";
    ctx.fillRect(4, 0, w - 8, h);
    ctx.clearRect(14, 0, w - 28, h);
    ctx.fillStyle = "#00bf9385";
    ctx.fillRect(14, 0, w - 28, h);
  });
  const style = { transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false, fog: false };
  const segments = 144;
  const strip = new T.PlaneGeometry(1, 1, 1, segments);
  const ribbon = new T.Mesh(strip, new T.MeshBasicMaterial({ ...style, map }));
  const arrow = new T.BufferGeometry();
  arrow.setAttribute("position", new T.Float32BufferAttribute([
    -.76, 0, 0, 0, .27, -.96, .76, 0, 0,
    .76, .12, -.44, 0, .39, -1.4, -.76, .12, -.44,
  ], 3));
  arrow.setIndex([0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4]);
  const markers = new T.InstancedMesh(arrow, new T.MeshBasicMaterial({ ...style, color: 0xaffff0, opacity: .93 }), segments / 4);
  ribbon.renderOrder = -3;
  markers.renderOrder = -2;
  for (const mesh of [ribbon, markers]) {
    mesh.material.forceSinglePass = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
  }
  const frame = new T.Object3D();
  const positions = strip.attributes.position;
  let lastPath, lastStart, version;
  return (route, along, plan) => {
    ribbon.visible = markers.visible = !!route;
    if (!route) return;
    const start = Math.floor(along / 2) * 2;
    const path = plan ?? route;
    if (path === lastPath && start === lastStart && version === height.version) return;
    lastPath = path;
    lastStart = start;
    version = height.version;
    markers.count = 0;
    const count = Math.min(segments, Math.ceil((route.length - start) / 2));
    for (let i = 0; i <= count; i++) {
      const m = Math.min(route.length, start + i * 2);
      // solo trials already have coloured braking panels along their own optimized path.
      const sample = plan?.sample(m);
      const [x, z] = sample ? [sample.x, sample.z] : route.at(m);
      const h = sample?.heading ?? route.heading(m);
      const y = height(x, z) + .12, dx = Math.cos(h), dz = Math.sin(h);
      positions.setXYZ(2 * i, x - dx, y, z - dz);
      positions.setXYZ(2 * i + 1, x + dx, y, z + dz);
      if (!plan && i >= 2 && i < count && m % 8 === 0 && m + 1.5 < route.length) {
        frame.position.set(x, y + .04, z);
        frame.rotation.y = -h;
        frame.updateMatrix();
        markers.setMatrixAt(markers.count++, frame.matrix);
      }
    }
    strip.setDrawRange(0, count * 6);
    positions.needsUpdate = markers.instanceMatrix.needsUpdate = true;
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
    sign.position.set(x, height(x, z) + 2.65 + size, z);
    sign.rotation.y = -route.heading(turn.m - 10);
    sign.scale.set(Math.sign(turn.bend) * size, size, 1);
  };
}

export function racingGuide(scene, eye) {
  // the trailing edge stays on the asphalt. pitching each panel independently
  // preserves a clear gap even under full braking.
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([
    -.85, 0, 0, .85, 0, 0, .85, 0, -.76, 0, 0, -.88, -.85, 0, -.76,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
  const material = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
    opacity: .8,
  });
  material.forceSinglePass = true;
  const markers = new T.InstancedMesh(geometry, material, 48);
  // draw the guide behind the tinted glass even when the camera is close.
  markers.renderOrder = -2;
  markers.frustumCulled = false;
  markers.visible = false;
  scene.add(markers);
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
    const horizon = Math.min(route.length, along + Math.max(72, speed * 1.7 + speed ** 2 / (2 * plan.brake)));
    const first = Math.ceil((along + 2) / 5) * 5;
    markers.count = 0;
    for (let s = first; s < horizon && markers.count < 48; s += 5) {
      const p = guidance(plan, s, speed, pose.throttle * (s - along));
      if (mode === "corners" && !p.corner) continue;
      frame.position.set(p.x, height(p.x, p.z) + .055, p.z);
      const pitch = p.strength * .91;
      frame.rotation.set(pitch, -p.heading, 0, "YXZ");
      // limit foreshortened panels to about two thirds of the projected gap.
      // a low cockpit camera needs a shorter panel than a high chase camera.
      if (eye) {
        const rise = Math.max(.5, eye.y - frame.position.y);
        const distance = frame.position.distanceTo(eye);
        const span = .88 * (Math.cos(pitch) + (distance + 5) * Math.sin(pitch) / rise);
        frame.scale.z = Math.min(1, 3.3 / span);
      }
      frame.updateMatrix();
      color.setHSL(p.strength < .35 ? .36 - .23 * p.strength / .35 : .13 * (1 - p.strength) / .65, .96, .48);
      markers.setColorAt(markers.count, color);
      markers.setMatrixAt(markers.count++, frame.matrix);
    }
    if (!markers.count) return;
    markers.visible = true;
    markers.instanceMatrix.needsUpdate = true;
    markers.instanceColor.needsUpdate = true;
    if (mode === "full") return plan;
  };
}
