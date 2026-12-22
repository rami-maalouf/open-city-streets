import * as T from "./three.js";
import { canvasMap, randomStream } from "./surfaces.js";

const capacity = 16;
const clamp = n => Math.min(1, Math.max(0, n));

// reuse the same soft-edged texture, rotating and stretching each puff independently.
function haze(ctx, size) {
  const random = randomStream(905);
  for (let i = 0; i < 80; i++) {
    const r = (i < 12 ? 0.25 : 0.06 + random() * 0.13) * size;
    const a = random() * Math.PI * 2;
    const d = random() * (size / 2 - r);
    const x = size / 2 + d * Math.cos(a), y = size / 2 + d * Math.sin(a);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "#fff6");
    g.addColorStop(1, "#fff0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
}

// one draw for all airborne particles. four vertices per puff share the
// camera basis, with separate opacity so no material needs cloning.
function mistBatch(texture) {
  const geometry = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute(capacity * 12, 3);
  const color = new T.Float32BufferAttribute(capacity * 16, 4);
  const indices = [], uv = [];
  for (let i = 0; i < capacity * 4; i += 4) {
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", color);
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  const mist = new T.Mesh(geometry, new T.MeshBasicMaterial({
    map: texture, vertexColors: true, transparent: true, depthWrite: false,
  }));
  mist.name = "tyre-mist";
  mist.frustumCulled = false;
  mist.visible = false;
  return mist;
}

const exhaust = {
  pip: [0.42, 0.24, 2.04],
  tide: [0.485, 0.311, 2.246],
  fern: [0.55, 0.29, 2.16],
  gt: [0.073, 0.209, 2.304],
  trail: [0.996, 0.304, 0.727],
  sedan: [0.421, 0.242, 2.404],
};

export function tyreEffects(scene, camera, renderer, texture = canvasMap) {
  const random = randomStream(262);
  const mist = mistBatch(texture(128, 128, haze));
  const clouds = Array.from({ length: capacity }, () => ({ life: 0 }));
  const rubber = texture(64, 64, ctx => {
    for (let x = 0; x < 64; x++) {
      if (x % 13 > 10) continue;
      const edge = Math.min(1, x / 6, (63 - x) / 6);
      for (let y = 0; y < 64; y += 2) {
        ctx.fillStyle = "rgba(255,255,255," + edge * (0.55 + random() * 0.45) + ")";
        ctx.fillRect(x, y, 1, 2);
      }
    }
  });
  const marks = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: rubber, transparent: true, opacity: 0.8, depthWrite: false }),
    512,
  );
  marks.name = "tyre-marks";
  marks.frustumCulled = false;
  marks.count = 0;
  marks.setColorAt(0, new T.Color());
  const group = new T.Group();
  group.add(marks, mist);
  scene.add(group);
  // compile the two variants while loading, before the first handbrake turn.
  renderer?.compileAsync(group, camera, scene);
  const previous = [new T.Vector3(), new T.Vector3()];
  const point = new T.Vector3(), stamp = new T.Object3D(), shade = new T.Color();
  const right = new T.Vector3(), up = new T.Vector3();
  let bank = 1;
  let cursor = 0, plume = 0, wait = 0, vent = 0, marking = false, weather;
  function reset() {
    for (const cloud of clouds) cloud.life = 0;
    marks.count = cursor = plume = wait = vent = 0;
    mist.visible = marking = false;
  }

  function mark(from, pressure) {
    const length = from.distanceTo(point);
    if (!marking || length > 4) return from.copy(point);
    if (length < 0.1) return;
    stamp.position.lerpVectors(from, point, 0.5);
    stamp.rotation.y = Math.atan2(point.x - from.x, point.z - from.z);
    stamp.rotation.order = "YXZ";
    stamp.rotation.x = -Math.atan2(point.y - from.y, Math.hypot(point.x - from.x, point.z - from.z));
    stamp.scale.set(0.14 + pressure * 0.11, 1, length + 0.025);
    stamp.updateMatrix();
    marks.setMatrixAt(cursor, stamp.matrix);
    marks.setColorAt(cursor, shade.setScalar(0.004 + 0.07 * (1 - pressure) ** 2));
    cursor = (cursor + 1) % marks.instanceMatrix.count;
    marks.count = Math.min(marks.count + 1, marks.instanceMatrix.count);
    marks.instanceMatrix.needsUpdate = marks.instanceColor.needsUpdate = true;
    from.copy(point);
  }

  function emit(x, y, z, vx, vy, vz, alpha, size, life, stretch, tint) {
    const cloud = clouds[plume];
    plume = (plume + 1) % capacity;
    Object.assign(cloud, {
      x, y, z, vx, vy, vz, alpha, size, life, stretch, tint,
      age: 0, angle: random() * 6.28, spin: random() * 2.6 - 1.3,
    });
  }

  function animate(dt, windX, windZ, light) {
    const { position, color } = mist.geometry.attributes;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    let count = 0;
    for (const cloud of clouds) {
      if (!cloud.life || (cloud.age += dt) >= cloud.life) {
        cloud.life = 0;
        continue;
      }
      const t = cloud.age / cloud.life;
      cloud.x += dt * (cloud.vx * (1 - t) + windX * t);
      cloud.z += dt * (cloud.vz * (1 - t) + windZ * t);
      cloud.y += dt * cloud.vy;
      const width = cloud.size * (0.32 + t);
      const height = width * cloud.stretch;
      const angle = cloud.angle + cloud.age * cloud.spin;
      const c = Math.cos(angle), s = Math.sin(angle);
      const alpha = cloud.alpha * (1 - t) ** 1.45;
      const value = cloud.tint * light;
      for (let i = 0; i < 4; i++) {
        const u = i === 0 || i === 3 ? -1 : 1, v = i < 2 ? -1 : 1;
        const x = (u * c - v * s) * width, y = (u * s + v * c) * height;
        position.setXYZ(count, cloud.x + right.x * x + up.x * y,
          cloud.y + right.y * x + up.y * y, cloud.z + right.z * x + up.z * y);
        color.setXYZW(count++, value * 0.91, value * 0.96, value, alpha);
      }
    }
    mist.visible = count > 0;
    if (count) {
      mist.geometry.setDrawRange(0, count * 1.5);
      color.needsUpdate = position.needsUpdate = true;
    }
    return mist.visible;
  }

  function update(pose, dt, surface, axle) {
    const { carX, carZ, carHeading, slip = 0, sky, speed, brake, throttle } = pose;
    if (weather !== sky || dt === 0) reset();
    weather = sky;
    const snow = sky === "snow", rain = sky === "rain";
    const moving = !pose.walking && !pose.room && dt > 0;
    const pace = Math.abs(speed);
    const sliding = moving && pace > 4 && slip > 0.35 && pose.impact < 0.12;
    const spray = moving && (rain || snow) && pace > 5;
    const ink = sliding && !snow && !rain;
    const cold = moving && pose.cold && !spray && !ink && pace < 9 && pose.rpm > 0;
    if (!ink && !spray && !cold && !mist.visible) {
      marking = false;
      wait = 0;
      return false;
    }
    const s = Math.sin(carHeading), c = Math.cos(carHeading);
    const pressure = clamp((slip - 0.27) * 1.7 + 0.16 * (brake || 0));
    if (ink || spray) {
      wait -= dt;
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        const offset = side * Math.abs(axle.x);
        point.set(carX + s * axle.z + c * offset, surface + 0.033 + axle.z * (pose.roadPitch || 0),
          carZ - c * axle.z + s * offset);
        if (ink) mark(previous[i], pressure);
        if (wait > 0) continue;
        const strength = ink ? pressure : clamp((pace - 5) / 26 + slip * 0.75);
        const along = ink ? speed * 0.15 : -speed * 0.12;
        const outward = side * (ink ? 0.32 : 1.3 + strength);
        const size = (0.64 + strength * 1.05) * (0.85 + random() * 0.3);
        emit(point.x, point.y + 0.15, point.z, along * s + outward * c,
          (rain ? 0.32 : 0.72) + 0.48 * strength, -along * c + outward * s,
          strength * (rain ? 0.58 : 0.85), size, rain ? 0.42 : snow ? 0.58 : 0.72,
          rain ? 0.48 : snow ? 0.7 : 0.88, snow ? 1.1 : rain ? 0.6 : 0.8);
      }
      if (wait <= 0) wait += rain ? 0.057 : snow ? 0.076 : 0.093;
    } else wait = 0;
    marking = ink;

    // short bursts of water vapour at cold idle. tyre spray takes priority.
    if (cold) {
      vent -= dt;
      if (vent <= 0) {
        const load = throttle || 0;
        const [offset, height, back] = exhaust[pose.character ?? pose.vehicle] ?? exhaust.sedan;
        // alternate banks so twin outlets keep the same particle budget.
        const side = !pose.character && pose.vehicle === "trail";
        const vx = side ? c * bank : -s;
        const vz = side ? s * bank : c;
        emit(carX - s * back + c * offset * bank, surface + height - back * (pose.roadPitch || 0),
          carZ + c * back + s * offset * bank, vx * (1.1 + load), 0.58, vz * (1.1 + load),
          (0.27 + 0.18 * load) * (1 - pace / 9), 0.58, 0.78, 0.86, 0.9);
        bank *= -1;
        vent = 0.15 - 0.05 * load;
      }
    }
    return animate(dt, pose.windX ?? 0.4, pose.windZ ?? -0.2, pose.ambient ?? 1);
  }
  return { update, reset };
}
