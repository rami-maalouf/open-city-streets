import { place } from "./location.js";
import { driverReward } from "./driver-rewards.js";
import { drawNumberPlate } from "./number-plate.js";
import { surfaceHeight } from "./spatial.js";
import * as T from "./three.js";
import { darkens } from "./air.js";
import { aroundEye, follow } from "./motion.js";
import { canvasMap } from "./surfaces.js";
import { vehicleShadow } from "./vehicle-shadow.js";
import { tyreEffects } from "./tyre-effects.js";
import { packs } from "./character-packs.js";
import { motor } from "./vector.js";
import { createRide } from "./ride.js";
import { puddles, underfoot } from "./street-finish.js";

const fleet = new WeakMap();

function plate() {
  const map = canvasMap(512, 256, (ctx, w, h) => {
    ctx.fillStyle = "#14212c";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f5f7ee";
    ctx.fillRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = "#143362";
    ctx.textAlign = "center";
    ctx.font = "bold 42px Arial";
    ctx.fillText(place.plate, 256, 57);
    ctx.font = "bold 138px Arial";
    ctx.fillText("EXACT", 256, 184, 426);
    ctx.font = "27px Arial";
    ctx.fillText(place.slogan, 256, 227);
  });
  map.flipY = true;
  const panel = new T.Mesh(
    new T.PlaneGeometry(0.35, 0.175),
    new T.MeshStandardMaterial({ map, roughness: 0.48 }),
  );
  panel.name = "driver-plate";
  panel.rotation.y = Math.PI;
  panel.receiveShadow = true;
  return panel;
}

// a slot owns one canvas even when a driver changes cars. remote plates use
// fewer texels since they're rarely close enough to fill the chase camera.
function numberPlate(remote) {
  const width = remote ? 256 : 512;
  const map = canvasMap(width, width / 2, () => {});
  map.flipY = true;
  const material = new T.MeshStandardMaterial({
    map,
    roughness: 0.55,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 0.15,
  });
  const ctx = map.image.getContext("2d");
  ctx.scale(width / 512, width / 512);
  function paint(reward) {
    drawNumberPlate(ctx, reward);
    map.needsUpdate = true;
  }
  return { material, paint };
}

function contactShadow() {
  const map = canvasMap(192, 384, (ctx, w, h) => {
    ctx.filter = "blur(11px)";
    ctx.fillStyle = "#000b";
    ctx.beginPath();
    ctx.roundRect(37, 63, w - 74, h - 126, 31);
    ctx.fill();
    ctx.filter = "blur(5px)";
    ctx.fillStyle = "#000d";
    ctx.beginPath();
    ctx.roundRect(47, 78, w - 94, h - 156, 22);
    ctx.fill();
    ctx.filter = "blur(3px)";
    for (const x of [49, 143]) {
      for (const y of [112, 282]) ctx.fillRect(x - 9, y - 15, 18, 30);
    }
  });
  map.flipY = true;
  const patch = new T.Mesh(
    new T.PlaneGeometry(3.1, 6.2).rotateX(-Math.PI / 2),
    darkens(new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })),
  );
  patch.position.y = 0.02;
  return patch;
}

// the folded surface and its fittings move together. work in metres, in the
// chassis' local frame, so even a repaired car returns to the original vertices.
function bend(out, x, y, z, level) {
  const crush = Math.max(0, Math.abs(z) - 1.68) * level;
  if (!crush) return out.set(x, y, z);
  const fold = Math.sin(z * 37 + Math.cos(x * 6.5));
  return out.set(x, y + crush * (0.08 + 0.1 * fold), z - Math.sign(z) * crush * (0.37 + 0.04 * fold));
}

// copy affected positions only on first impact. the rest of each buffer
// stays shared, including when a driver joins after the player crashes.
function crumple(body, tag) {
  const sections = [];
  const point = new T.Vector3();
  let last = 0;
  return (level) => {
    if (level === last) return;
    last = level;
    bend(tag.position, ...body.userData.plate, level);
    if (!sections.length) {
      for (const mesh of body.children) {
        if (mesh === tag || !mesh.isMesh || mesh.isInstancedMesh) continue;
        const source = mesh.geometry;
        if (!source.boundingBox) source.computeBoundingBox();
        if (source.boundingBox.min.z >= -1.68 && source.boundingBox.max.z <= 1.68) continue;
        const base = source.attributes.position;
        const bent = new T.Float32BufferAttribute(base.count * 3, 3);
        mesh.geometry = new T.BufferGeometry().setIndex(source.index);
        Object.assign(mesh.geometry.attributes, source.attributes, { position: bent });
        sections.push([bent, base]);
      }
    }
    for (const [p, base] of sections) {
      for (let i = 0; i < p.count; i++) {
        bend(point, base.getX(i), base.getY(i), base.getZ(i), level);
        p.setXYZ(i, point.x, point.y, point.z);
      }
      p.needsUpdate = true;
    }
  };
}

export function createVehicle(scene, cars, camera, gt, { remote = false, renderer } = {}) {
  const models = {};
  const ground = surfaceHeight(scene);
  const car = new T.Object3D();
  car.name = "player-car";
  if (!fleet.has(scene)) fleet.set(scene, {});
  const shared = fleet.get(scene);
  // only the default remote plate is shared. rivals need their own canvas
  // for liveries and each numbered driver needs one for all their cars.
  const standard = remote ? (shared.plate ??= plate()) : plate();
  let assigned,
    number,
    plateMaterial = standard.material;
  function setDriverNumber(next) {
    if (number === next || place.key !== "toronto-drive") return;
    number = next;
    const reward = driverReward(next);
    if (reward) {
      assigned ??= numberPlate(remote);
      assigned.paint(reward);
    }
    plateMaterial = reward ? assigned.material : standard.material;
    for (const model of Object.values(models)) model.tag.material = plateMaterial;
  }
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  function select(name, character) {
    const custom = character && packs.model(character);
    const key = custom ? character : name === "gt" && gt ? "gt" : name === "trail" && cars[1] ? "trail" : "sedan";
    if (models[key]) return models[key];
    const tag = standard.clone();
    tag.material = plateMaterial;
    const source = custom || (key === "gt" ? gt : cars[key === "trail" ? 1 : 0].parent);
    const model = motor(source, tag);
    model.tag = tag;
    model.root = new T.Group();
    model.root.add(model.body, ...model.wheels);
    if (remote) model.root.add(model.tyres);
    else {
      model.shadow = vehicleShadow(scene, model);
      model.root.add(model.shadow);
    }
    if (custom) {
      const eyes = model.body.getObjectByName("Eyes");
      eyes.geometry.computeBoundingBox();
      const { min, max } = eyes.geometry.boundingBox;
      const centre = (min.y + max.y) / 2;
      let clock = 0;
      model.blink = (dt) => {
        clock = (clock + dt) % 4.2;
        const t = Math.max(0, 1 - Math.abs(clock - 2.9) / 0.105);
        eyes.scale.y = reducedMotion?.matches ? 1 : 1 - 0.9 * t * t * (3 - 2 * t);
        eyes.position.y = centre * (1 - eyes.scale.y);
      };
      custom.addEventListener("uninstall", () => {
        car.remove(model.root);
        model.paint.dispose();
        model.lights.dispose();
        model.shadow?.geometry.dispose();
        model.shadow?.material.dispose();
        delete models[key];
      });
    }
    model.root.visible = false;
    model.crumple = crumple(model.body, tag);
    car.add(model.root);
    models[key] = model;
    return model;
  }
  let current = remote ? null : select(gt ? "gt" : "sedan");
  if (remote) car.add((shared.shadow ??= contactShadow()).clone());
  scene.add(car);
  const effects = !remote && camera ? tyreEffects(scene, camera) : null;
  // the wheels of the player's car roll over the road one by one.
  const ride = remote ? null : createRide(underfoot(), puddles());
  // how far the body leans when the car brakes and turns, and where it is with that.
  const lean = { x: 0, z: 0 }, sprung = new T.Matrix4();
  let dent = 0;
  let velocity = 0,
    acceleration = 0,
    pitchRate = 0,
    rollRate = 0,
    lastHeading,
    spin = 0,
    rearSpin = 0,
    elevation = 0;

  function updateVehicle(pose, dt, visible, distance = 0) {
    const { carX, carZ, carHeading, steering, walking, impact, brake = 0 } = pose;
    if (current) current.root.visible = false;
    current = select(pose.vehicle, pose.character);
    current.blink?.(dt);
    current.root.visible = true;
    if (remote) current.distance(distance);
    else current.shadow.userData.indoors = pose.room === "garage";
    if (current.driver) current.driver.visible = !walking && !current.tyres.visible;
    const { body, wheels, paint, lights, radius } = current;
    paint.color.set(pose.paint || "#8eacc5");
    if (current.wing) current.wing.visible = !!pose.track;
    current.crumple(pose.damage || 0);
    const bent = Math.abs((pose.damage || 0) - dent) > 0.02;
    dent = pose.damage || 0;
    const speed = walking ? 0 : pose.speed;
    const delta = (speed - velocity) / Math.max(dt, 1 / 120);
    velocity = speed;
    acceleration += (Math.max(-16, Math.min(16, delta)) - acceleration) * (1 - Math.exp(-12 * dt));
    const wheelTravel = (speed * dt) / radius;
    spin = (spin + wheelTravel) % (Math.PI * 2);
    // rear wheel speed drops under lock, then flares as power comes back.
    const slide = Math.min(1, (pose.slip || 0) * 1.8);
    const lock = pose.rearLock ?? slide * brake;
    const drive = (1 - lock) * (1 + 0.35 * slide * (pose.throttle || 0));
    rearSpin = (rearSpin + wheelTravel * drive) % (Math.PI * 2);
    // a road with a height of its own carries the whole car.
    const height = pose.carY ?? pose.roadY;
    const surface = height ?? ground(carX, carZ);
    elevation = height ?? elevation + (surface - elevation) * (1 - Math.exp(-22 * dt));
    // the player's own car is around the eye in the cockpit.
    car.visible =
      visible && (!!camera || !aroundEye(carX, elevation, carZ, Math.sin(carHeading), -Math.cos(carHeading), 2.6, 1.15));
    car.position.set(carX, 0.016 + elevation, carZ);
    car.rotation.set(-(pose.roadPitch || 0), Math.PI - carHeading, 0, "YXZ");
    car.updateMatrix();
    const rack = pose.rack ?? (0.49 * steering) / (1 + 0.014 * speed * speed);
    const axle = wheels[2].position.z - wheels[0].position.z;
    for (const pivot of wheels) {
      const front = pivot.position.z > 0;
      const steer = front ? -rack / (1 + (0.83 * rack * pivot.position.x) / axle) : 0;
      const rotation = front ? spin : rearSpin;
      pivot.rotation.y = steer;
      pivot.userData.hub.rotation.x = rotation;
    }
    const softness = pose.vehicle === "gt" ? 0.8 : pose.vehicle === "trail" ? 1.33 : 1;
    const yaw = carHeading - (lastHeading ?? carHeading);
    lastHeading = carHeading;
    const lateral = pose.lateral ?? (Math.abs(yaw) < 0.25 && dt > 0 ? (speed * yaw) / dt : 0);
    const pitch = softness * (-0.0026 * (pose.longitudinal ?? acceleration) + impact * 0.028);
    const roll = -softness * Math.max(-0.054, Math.min(0.054, lateral * 0.0036));
    // damped springs let the sprung mass settle after braking or changing direction.
    // bound the step on slow frames, leaving wheels planted at the road surface.
    const frequency = 16 / softness;
    const steps = Math.max(1, Math.ceil(dt * 90));
    const step = dt / steps;
    for (let i = 0; i < steps; i++) {
      pitchRate += ((pitch - lean.x) * frequency - 1.36 * pitchRate) * frequency * step;
      rollRate += ((roll - lean.z) * frequency - 1.28 * rollRate) * frequency * step;
      lean.x += pitchRate * step;
      lean.z += rollRate * step;
    }
    body.rotation.set(lean.x, 0, lean.z);
    if (ride) {
      const deck = pose.deck ?? (height > 5 ? 1 : 0), base = height == null ? elevation : 0;
      ride.advance({ x: carX, y: base, z: carZ, heading: carHeading, ticks: pose.ticks, deck }, wheels, dt, height == null ? ground : undefined);
      wheels.forEach((pivot, i) => (pivot.position.y = radius + ride.corners[i].lift - base));
      body.position.y = ride.heave;
      body.rotation.x += ride.pitch;
      body.rotation.z += ride.roll;
    }
    // the picture has to know how the body shakes on its springs too, or it breaks into dots on a
    // rough road. the cabin that the driver sees is inside the same box.
    sprung.makeRotationFromEuler(body.rotation).setPosition(0, body.position.y, 0).premultiply(car.matrix);
    follow(car, sprung, [0, 0.97, 0], [1.15, 0.92, 2.6], bent, car.matrix);
    const wading = wheels.filter((_, i) => ride?.corners[i].wading).map((wheel) => wheel.position);
    const smoking = effects?.update(pose, dt, surface, wheels[0].position, wading);
    const braking = brake > 0.02 || impact > 0.08;
    lights.emissiveIntensity = braking ? 4 : 0.65;
    return (
      smoking ||
      ride?.moving ||
      Math.abs(rollRate) + Math.abs(pitchRate) > 0.001 ||
      Math.abs(acceleration) > 0.02 ||
      Math.abs(surface - elevation) > 0.001 ||
      Math.abs(lean.x - pitch) + Math.abs(lean.z - roll) > 0.0001
    );
  }
  function reset() {
    velocity = acceleration = spin = rearSpin = elevation = rollRate = pitchRate = lean.x = lean.z = 0;
    lastHeading = undefined;
    ride?.reset();
    for (const model of Object.values(models)) model.body.rotation.set(0, 0, 0);
    effects?.reset();
  }
  return {
    root: car,
    update: updateVehicle,
    setDriverNumber,
    reset,
    lean,
    ride,
    get body() {
      return current.body;
    },
    get elevation() {
      return elevation;
    },
  };
}
