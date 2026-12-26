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
import { characters } from "./vehicle-options.js";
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
    for (const model of Object.values(models)) if (model.tag) model.tag.material = plateMaterial;
  }
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  function select(name, character) {
    const definition = characters.find((entry) => entry.id === character);
    const custom = definition && packs.model(character);
    const fixedLivery = !!custom && !!definition.fixedLivery;
    const key = custom ? character : name === "gt" && gt ? "gt" : name === "trail" && cars[1] ? "trail" : "sedan";
    if (models[key]) return models[key];
    const tag = standard.clone();
    tag.material = plateMaterial;
    const source = custom || (key === "gt" ? gt : cars[key === "trail" ? 1 : 0].parent);
    const model = motor(source, fixedLivery ? null : tag, null, fixedLivery);
    model.tag = fixedLivery ? null : tag;
    model.fixedLivery = fixedLivery;
    model.root = new T.Group();
    model.root.add(model.body, ...model.wheels);
    const bounds = new T.Box3().setFromObject(model.root), { min, max } = bounds;
    const size = bounds.getSize(new T.Vector3());
    model.frame = {
      custom: !!custom,
      length: size.z,
      height: size.y,
      roof: max.y,
      centre: (min.y + max.y) / 2,
    };
    // the room of the whole car for the picture, also while it leans on its springs. it ends above the road.
    model.room = [[(min.x + max.x) / 2, max.y / 2 + 0.125, (min.z + max.z) / 2], [size.x / 2 + 0.11, max.y / 2 + 0.075, size.z / 2 + 0.2]];
    if (remote) model.root.add(model.tyres);
    else {
      model.shadow = vehicleShadow(scene, model);
      model.root.add(model.shadow);
    }
    if (custom) {
      const eyes = model.body.getObjectByName("Eyes") || model.driver;
      if (eyes?.geometry) {
        eyes.geometry.computeBoundingBox();
        const { min, max } = eyes.geometry.boundingBox;
        const centre = (min.y + max.y) / 2;
        const mount = eyes.position.y, scale = eyes.scale.y;
        let clock = 0;
        model.blink = (dt) => {
          clock = (clock + dt) % 4.2;
          const t = Math.max(0, 1 - Math.abs(clock - 2.9) / 0.105);
          const factor = reducedMotion?.matches ? 1 : 1 - 0.9 * t * t * (3 - 2 * t);
          eyes.scale.y = scale * factor;
          eyes.position.y = mount + centre * scale * (1 - factor);
        };
      }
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
    car.add(model.root);
    models[key] = model;
    return model;
  }
  let current = remote ? null : select(gt ? "gt" : "sedan");
  if (remote) car.add((shared.shadow ??= contactShadow()).clone());
  scene.add(car);
  car.userData.own = !!camera;
  const effects = !remote && camera ? tyreEffects(scene, camera) : null;
  // the wheels of the player's car roll over the road one by one.
  const ride = remote ? null : createRide(underfoot(), puddles());
  // how far the body leans when the car brakes and turns, and where it is with that.
  const lean = { x: 0, z: 0 }, sprung = new T.Matrix4();
  let velocity = 0,
    acceleration = 0,
    pitchRate = 0,
    rollRate = 0,
    lastHeading,
    spin = 0,
    rearSpin = 0,
    elevation = 0,
    bank = 0;

  function updateVehicle(pose, dt, visible, distance = 0) {
    const { carX, carZ, carHeading, steering, walking, impact, brake = 0 } = pose;
    if (current) current.root.visible = false;
    current = select(pose.vehicle, pose.character);
    current.blink?.(dt);
    current.root.visible = true;
    if (remote) current.distance(distance);
    else current.shadow.userData.indoors = pose.room === "garage";
    if (current.driver) current.driver.visible = current.fixedLivery || (!walking && !current.tyres.visible);
    const { body, wheels, paint, lights, radius } = current;
    paint.color.set(current.fixedLivery ? "#ffffff" : pose.paint || "#8eacc5");
    if (current.wing) current.wing.visible = !!pose.track;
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
    // on a road that leans, the car stands with all wheels on it. the edge of a pavement comes softly.
    const banked = pose.roadRoll || 0;
    bank += (banked - bank) * (1 - Math.exp(-22 * dt));
    car.rotation.set(-(pose.roadPitch || 0), Math.PI - carHeading, -bank, "YXZ");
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
    // the picture has to know how the body shakes on its springs too, or it breaks into dots on a rough road.
    sprung.makeRotationFromEuler(body.rotation).setPosition(0, body.position.y, 0).premultiply(car.matrix);
    follow(car, sprung, ...current.room, car.matrix);
    const wading = wheels.filter((_, i) => ride?.corners[i].wading).map((wheel) => wheel.position);
    const smoking = effects?.update(pose, dt, surface, wheels[0].position, wading);
    const braking = brake > 0.02 || impact > 0.08;
    lights.emissiveIntensity = braking ? 4 : 0.65;
    return (
      smoking ||
      ride?.moving ||
      Math.abs(rollRate) + Math.abs(pitchRate) > 0.001 ||
      Math.abs(acceleration) > 0.02 ||
      Math.abs(surface - elevation) + Math.abs(banked - bank) > 0.001 ||
      Math.abs(lean.x - pitch) + Math.abs(lean.z - roll) > 0.0001
    );
  }
  function reset() {
    velocity = acceleration = spin = rearSpin = elevation = bank = rollRate = pitchRate = lean.x = lean.z = 0;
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
    get frame() {
      return current.frame;
    },
    get body() {
      return current.body;
    },
    get elevation() {
      return elevation;
    },
  };
}
