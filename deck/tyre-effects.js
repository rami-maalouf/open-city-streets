import * as T from "./three.js";
import { darkens, edit, light } from "./air.js";
import { sendCrowd } from "./crowds.js";
import { canvasMap, randomStream } from "./surfaces.js";

const capacity = 128;
const clamp = n => Math.min(1, Math.max(0, n));

// one picture of smoke, which every puff turns and stretches: small clouds that fade out towards
// the rim, so that no puff shows its outline.
export function haze(ctx, size) {
  const random = randomStream(905), middle = size / 2;
  for (let i = 0; i < 90; i++) {
    const r = (i < 12 ? 0.24 : 0.07 + random() * 0.13) * size;
    const a = random() * Math.PI * 2;
    const d = Math.sqrt(random()) * (middle - r);
    const x = middle + d * Math.cos(a), y = middle + d * Math.sin(a);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "#fff3");
    g.addColorStop(1, "#fff0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const rim = ctx.createRadialGradient(middle, middle, 0, middle, middle, middle);
  for (const [at, amount] of [[0, 1], [0.35, 0.9], [0.6, 0.55], [0.8, 0.2], [1, 0]]) rim.addColorStop(at, "rgba(0,0,0," + amount + ")");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";
}

// water that a wheel throws aside: drops in lines that spread from the road, and the mist
// between them.
function sheet(ctx, size) {
  const random = randomStream(417);
  const at = (a, far) => [size * (0.5 + 0.2 * a + far * Math.sin(a)), size * (0.04 + far * Math.cos(a))];
  const bend = () => (random() + random() - 1) * 0.7;
  for (let i = 0; i < 90; i++) {
    const far = 0.06 + random() ** 1.2 * 0.6, r = size * (0.08 + 0.17 * far), [x, y] = at(bend(), far);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255," + 0.16 * (1 - far) + ")");
    g.addColorStop(1, "#fff0");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  for (let i = 0; i < 420; i++) {
    const near = random() * 0.88, a = bend();
    ctx.globalAlpha = (0.1 + 0.55 * random()) * Math.min(1, near * 5) * (1 - near) ** 0.6;
    ctx.lineWidth = size * (0.004 + 0.012 * random() ** 2);
    ctx.beginPath();
    ctx.moveTo(...at(a, near));
    ctx.lineTo(...at(a, Math.min(0.94, near + 0.01 + 0.07 * random())));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// one draw for all airborne particles. four vertices per puff share the
// camera basis, with separate opacity so no material needs cloning.
function mistBatch(texture) {
  const geometry = new T.BufferGeometry();
  const position = new T.Float32BufferAttribute(capacity * 12, 3);
  const color = new T.Float32BufferAttribute(capacity * 16, 4);
  const indices = [];
  for (let i = 0; i < capacity * 4; i += 4) indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  geometry.setIndex(indices);
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", color);
  geometry.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(capacity * 8), 2));
  geometry.setAttribute("sunny", new T.Float32BufferAttribute(capacity * 4, 1));
  const mist = new T.Mesh(geometry, new T.MeshBasicMaterial({
    map: texture, vertexColors: true, transparent: true, depthWrite: false,
  }));
  // the sky over a place lights a puff from all sides. sunny is the share of the sun that a
  // corner takes, when no roof and no cloud stands in the way.
  mist.material.onBeforeCompile = (shader) => {
    shader.vertexShader = edit(shader.vertexShader, [
      ["#include <common>", "#include <common>\n#include <light>\nattribute float sunny;"],
      ["#include <color_vertex>", `#include <color_vertex>
        vec3 here = (modelMatrix * vec4(position, 1.)).xyz;
        vColor.rgb *= ambient(vec3(0.), here) + sunny * sunlight * sunReach(here);`],
    ]);
  };
  mist.name = "tyre-mist";
  mist.frustumCulled = false;
  mist.visible = false;
  return mist;
}

const exhaust = {
  gt: [0.073, 0.209, 2.304],
  trail: [0.996, 0.304, 0.727],
  sedan: [0.421, 0.242, 2.404],
};

export function tyreEffects(scene, camera, texture = canvasMap) {
  const random = randomStream(262);
  // the left half of the picture is haze and the right half water.
  const mist = mistBatch(texture(256, 128, (ctx) => {
    haze(ctx, 128);
    ctx.translate(128, 0);
    sheet(ctx, 128);
  }));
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
    darkens(new T.MeshBasicMaterial({ map: rubber, transparent: true, opacity: 0.8, depthWrite: false })),
    512,
  );
  marks.name = "tyre-marks";
  marks.frustumCulled = marks.visible = false;
  marks.count = 0;
  marks.setColorAt(0, new T.Color());
  const group = new T.Group();
  group.add(marks, mist);
  scene.add(group);
  const previous = [new T.Vector3(), new T.Vector3()];
  const point = new T.Vector3(), stamp = new T.Object3D(), shade = new T.Color();
  const right = new T.Vector3(), up = new T.Vector3();
  let bank = 1;
  let cursor = 0, plume = 0, wait = 0, vent = 0, next = 0, boil = 0, marking = false, weather;
  function reset() {
    for (const cloud of clouds) cloud.life = 0;
    marks.count = cursor = plume = wait = vent = next = 0;
    marks.visible = mist.visible = marking = false;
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
    sendCrowd(marks);
    from.copy(point);
  }

  // road is the height of the ground under a puff that rolls over it.
  function emit(x, y, z, vx, vy, vz, alpha, size, life, stretch, tint, road = -Infinity) {
    const cloud = clouds[plume];
    plume = (plume + 1) % capacity;
    Object.assign(cloud, {
      x, y, z, vx, vy, vz, alpha, size, life, stretch, tint, road,
      age: 0, angle: random() * 6.28, spin: random() * 2.6 - 1.3, stands: false, dense: false,
    });
    return cloud;
  }

  // a tyre pushes the water aside, and the faster it rolls the higher it climbs. seen from
  // the camera, the sheet leans away from the car.
  function splash({ x, z }, { carX, carZ, carHeading, roadPitch = 0 }, pace, surface) {
    const s = Math.sin(carHeading), c = Math.cos(carHeading), side = Math.sign(-x);
    const tall = Math.min(1.6, (pace / 10) ** 1.5 * (0.45 + 0.4 * random())), lean = side * (0.45 + 0.4 * random());
    const foot = -x + side * (0.1 + 0.14 * random()), ahead = z - 0.3 * random(), out = side * pace * 0.12;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    Object.assign(emit(carX + s * ahead + c * foot, surface + z * roadPitch, carZ - c * ahead + s * foot,
      c * out, 0, s * out, 0.62, tall / 2, 0.36 + 0.4 * tall, 1, 0.95),
      { stands: true, spin: 0, angle: -Math.atan2(Math.sin(lean) * (c * right.x + s * right.z), Math.cos(lean)) });
  }

  function animate(dt, windX, windZ) {
    const { position, color, uv, sunny } = mist.geometry.attributes;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const sunRight = right.dot(light.sun.value), sunUp = up.dot(light.sun.value);
    let count = 0;
    for (const cloud of clouds) {
      if (!cloud.life || (cloud.age += dt) >= cloud.life) {
        cloud.life = 0;
        continue;
      }
      const t = cloud.age / cloud.life;
      cloud.x += dt * (cloud.vx * (1 - t) + windX * t);
      cloud.z += dt * (cloud.vz * (1 - t) + windZ * t);
      // haze turns around its middle, and water stands on the road and shoots up.
      const { stands, dense } = cloud;
      const width = cloud.size * (stands ? 1 - 0.75 * (1 - t) ** 3 : dense ? 0.2 + 0.85 * t : 0.24 + 1.08 * Math.sqrt(t));
      const height = width * cloud.stretch;
      // the road is in the way of a puff that grows, so it grows upwards.
      cloud.y = Math.max(cloud.y + dt * cloud.vy, cloud.road + 0.6 * height);
      const angle = cloud.angle + cloud.age * cloud.spin;
      const c = Math.cos(angle), s = Math.sin(angle);
      // a puff in front of the lens would fill the whole picture, so it thins out there.
      const near = dense ? clamp(point.set(cloud.x, cloud.y, cloud.z).distanceTo(camera.position) / (1.6 * width) - 0.5) : 1;
      const alpha = cloud.alpha * (1 - t) ** 1.45 * near;
      const value = cloud.tint ** 2.2;
      for (let i = 0; i < 4; i++) {
        const u = i === 0 || i === 3 ? -1 : 1, v = i < 2 ? -1 : 1;
        const far = v + (stands ? 1 : 0);
        const x = (u * c - far * s) * width, y = (u * s + far * c) * height;
        position.setXYZ(count, cloud.x + right.x * x + up.x * y,
          cloud.y + right.y * x + up.y * y, cloud.z + right.z * x + up.z * y);
        uv.setXY(count, (stands ? 0.75 : 0.25) + u / 4, (1 + v) / 2);
        // the top of a puff takes the light, and its foot lies in the shade of the rest.
        const lit = stands ? value : value * (0.84 + 0.16 * clamp(0.5 + y / height / 2));
        color.setXYZW(count, lit * 0.91, lit * 0.96, lit, alpha);
        // thick smoke is bright where the sun meets it. thin mist lets the sun through.
        sunny.setX(count++, dense ? 0.72 * clamp(0.5 + 0.55 * ((x / width) * sunRight + (y / height) * sunUp)) : 0.3);
      }
    }
    mist.visible = count > 0;
    if (count) {
      mist.geometry.setDrawRange(0, count * 1.5);
      color.needsUpdate = position.needsUpdate = uv.needsUpdate = sunny.needsUpdate = true;
    }
    return mist.visible;
  }

  // wading holds the places of the wheels that roll through standing water.
  function update(pose, dt, surface, axle, wading = []) {
    const { carX, carZ, carHeading, slip = 0, sky, speed, brake, throttle } = pose;
    if (weather !== sky || dt === 0) reset();
    weather = sky;
    const snow = sky === "snow", rain = sky === "rain";
    const moving = !pose.walking && !pose.room && dt > 0;
    const pace = Math.abs(speed);
    const sliding = moving && pace > 4 && slip > 0.35 && pose.impact < 0.12;
    const spray = moving && (rain || snow) && pace > 5;
    const ink = sliding && !snow && !rain;
    const pool = moving && pace > 2 && wading.length > 0;
    const cold = moving && pose.cold && !spray && !ink && pace < 9 && pose.rpm > 0;
    const { steam } = pose;
    if (!ink && !spray && !cold && !pool && !steam && !mist.visible) {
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
        point.set(carX + s * axle.z + c * offset, surface + 0.033 + axle.z * (pose.roadPitch || 0) + offset * (pose.roadRoll || 0),
          carZ - c * axle.z + s * offset);
        if (ink) mark(previous[i], pressure);
        if (wait > 0) continue;
        const strength = ink ? pressure : clamp((pace - 5) / 26 + slip * 0.75);
        const along = ink ? speed * 0.15 : -speed * 0.12;
        const outward = side * (ink ? 0.5 + 0.9 * random() : 1.3 + strength);
        const size = (0.64 + strength * 1.05) * (0.85 + random() * 0.3);
        // burnt rubber is white and dense at the tyre and hangs in the air. water and snow fall down again.
        emit(point.x, point.y + 0.15, point.z, along * s + outward * c,
          (rain ? 0.32 : snow ? 0.72 : 0.35) + 0.48 * strength, -along * c + outward * s,
          strength * (rain ? 0.58 : 0.85), size, rain ? 0.42 : snow ? 0.58 : 1.3 + 0.7 * random(),
          rain ? 0.48 : snow ? 0.7 : 0.85, snow ? 1.1 : rain ? 0.6 : 0.97, point.y).dense = ink;
      }
      if (wait <= 0) wait += rain ? 0.057 : snow ? 0.076 : 0.036;
    } else wait = 0;
    marking = ink;
    if (pool) {
      next -= dt;
      if (next <= 0) for (const wheel of wading) splash(wheel, pose, pace, surface);
      if (next <= 0) next += 0.04;
    } else next = 0;

    // a car that broke down steams, high enough to be seen over the traffic.
    if (steam && dt > 0) {
      boil -= dt;
      if (boil <= 0) {
        boil = 0.1;
        const r = random();
        emit(steam.x + 0.5 * (random() - 0.5), 0.95, steam.z + 0.5 * (random() - 0.5),
          0.3 * (random() - 0.5), 1 + 0.8 * r, 0.3 * (random() - 0.5), 0.5, 0.75 + 0.35 * r, 2.3 + r, 1.15, 0.97);
      }
    }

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
    return animate(dt, pose.windX ?? 0.4, pose.windZ ?? -0.2);
  }
  return { update, reset };
}
