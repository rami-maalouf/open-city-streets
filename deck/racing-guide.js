import * as T from "./three.js";
import { planRacingLine, guidance } from "./racing-line.js";
import { surfaceHeight } from "./spatial.js";

export function racingGuide(scene, district, parking, eye) {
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
      plan = planRacingLine(route, district, { vehicle, weather, parking, damage, height });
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
  };
}
