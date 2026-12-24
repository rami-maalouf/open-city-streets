// one mesh, one shader and one picture for the whole outside of an aircraft. this file moves
// it: the controls, the gear, the wings and the propellers, and it draws the light, the shadow
// and the smoke around it.
import * as T from "./three.js";
import { light } from "./air.js";
import { airlineFor } from "./airlines.js";
import { aircraftShape } from "./airliner-shapes.js";
import { flyer, flyerFrom } from "./airliner-ground.js";
import { createLamps, lampsOf, switches } from "./airliner-lamps.js";
import { liverySteps } from "./airliner-paint.js";
import { mist } from "./mist.js";
import { follow } from "./motion.js";
import { aircraftParts } from "./airliner-parts.js";
import { createShade } from "./airliner-shade.js";
import { depthMaterial, jointCount, skinMaterial, skinUniforms } from "./airliner-skin.js";
import { createThreads, createWake } from "./airliner-wake.js";
import { whole } from "./pace.js";
import { smokeBuoy } from "./crosswind.js";
import { createPropellerDisc } from "./propeller-disc.js";

const tau = 2 * Math.PI;
const clamp = (t, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, t));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const reachOf = (spec) => Math.hypot(spec.length, spec.span, spec.height) / 2 + 2;

// all aircraft of a type share their points and what each point sees of the sky.
const types = new Map();
function* typeSteps({ type, jet }) {
  if (!types.has(type)) {
    const spec = aircraftShape(type), built = yield* aircraftParts(spec, jet);
    built.geometry.computeBoundingBox();
    built.geometry.computeBoundingSphere();
    // the wings bend and the wheels move, so leave them some room.
    built.geometry.boundingSphere.radius += 3;
    types.set(type, { spec, ...built });
  }
  return types.get(type);
}
const typeOf = (profile) => whole(typeSteps(profile));

// the parked aircraft of an airline wears the same picture as the one that you fly.
const liveries = new Map();
function* dressSteps(profile, spec) {
  if (!liveries.has(profile)) liveries.set(profile, yield* liverySteps(profile, spec));
  const material = skinMaterial(skinUniforms(liveries.get(profile), spec, profile.jet));
  const { joints, bend, shadeCentre } = material.uniforms;
  for (let i = 0; i < jointCount; i++) for (let k = 0; k < 3; k++) joints.value[i * 12 + k * 5] = 1;
  // the wings bend outside the body and the tail stays as it is.
  const reach = spec.span / 2 - spec.fuselageRadius;
  bend.value.set([spec.fuselageRadius, 1 / reach, 0, spec.tail[0][1] - 0.5]);
  shadeCentre.value.set(0, spec.height / 2, 0);
  return material;
}

// one part of the type, from one section to another. from far away, where the difference stays
// below half a pixel, a quarter of the triangles is enough.
const eye = new T.Vector3(), here = new T.Vector3();
function part(type, material, sections) {
  const { geometry, ranges } = type, own = new T.BufferGeometry();
  for (const [name, list] of Object.entries(geometry.attributes)) own.setAttribute(name, list);
  own.setIndex(geometry.index);
  own.boundingSphere = geometry.boundingSphere;
  const mesh = new T.Mesh(own, material);
  const choose = (level) => {
    const [start] = ranges[level + sections[0]], [last, count] = ranges[level + sections.at(-1)];
    own.setDrawRange(start, last + count - start);
  };
  mesh.show = (...names) => (sections = names);
  mesh.onBeforeRender = (renderer, scene, camera) => {
    material.uniforms.openness.value = type.openness ??= measureOpenness(renderer, type, material.uniforms);
    const { height } = renderer.getRenderTarget() ?? renderer.domElement;
    const far = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(here.setFromMatrixPosition(mesh.matrixWorld));
    choose((camera.projectionMatrix.elements[5] * height) / 2 / far > 28 ? "near " : "far ");
  };
  mesh.onBeforeShadow = () => choose("far ");
  return mesh;
}
// how much sky and ground each point of the skin sees. the spoilers stand up for it, so that
// their lower side and the wing below them have light when they open after the touchdown.
function measureOpenness(renderer, { geometry, ranges, joints, spec }, uniforms) {
  const table = uniforms.joints.value, kept = table.slice();
  for (const [i, { kind, at, axis }] of joints.entries()) if (kind === "spoiler") store(table, i, turned(new T.Matrix4(), at, axis, -0.6));
  const openness = shadeOf(renderer).open(geometry, ranges.far, uniforms, reachOf(spec));
  table.set(kept);
  return openness;
}
const shades = new WeakMap();
function shadeOf(renderer) {
  if (!shades.has(renderer)) shades.set(renderer, createShade(renderer));
  return shades.get(renderer);
}

// what a flight draws before its first picture.
export const prepareAircraft = (renderer) => shadeOf(renderer).prepare();

function build(profile) {
  const type = typeOf(profile), { spec, joints, ranges, geometry } = type, { jet } = profile;
  const mesh = part(type, whole(dressSteps(profile, spec)), ["body", "gear"]), { uniforms } = mesh.material, { min, max } = geometry.boundingBox;
  mesh.name = profile.name + " " + profile.model;
  // vapour leaves the wing at its outermost point, or at the outer end of the flaps.
  const { position } = geometry.attributes, [out] = spec.flaps.at(-1).slice(1), row = spec.wing.find(([x]) => x >= out);
  let tip = 0;
  for (let i = 0; i < position.count; i++) if (position.getX(i) > position.getX(tip)) tip = i;
  const ends = [new T.Vector3().fromBufferAttribute(position, tip), new T.Vector3(out, row[3] - 0.15, row[2])];
  const list = lampsOf(spec, jet), lamps = createLamps(uniforms, list), of = (name) => list.filter(({ by }) => by === name);
  mesh.add(lamps.mesh);
  const model = {
    spec, jet, profile, mesh, joints, ranges, uniforms, ends,
    // what moves along: the aircraft to the back of the wing, and its tail.
    boxes: [[min.z - 0.3, spec.length * 0.22], [spec.length * 0.22, max.z + 0.3]].map(([from, to]) => ({
      low: Math.min(...spec.body.filter(([z]) => z >= from && z <= to).map((row) => row[4])) + 0.12, high: max.y + 0.4, from, to, wide: max.x + 0.3,
    })),
    lamps: lamps.level,
    // the lamps that a cloud shows: two flashes, the beacon and the light ahead.
    glows: [...of("strobe"), of("beacon")[0], { ...of("taxi")[0], by: "landing", size: 9 }],
    state: { aileron: 0, elevator: 0, rudder: 0, flap: 0, spoiler: 0, bend: 0, bendSpeed: 0, dip: 0, dipSpeed: 0, spin: 0, wheel: 0, turn: 0, power: 0 },
  };
  const roof = Math.max(...spec.body.map((row) => row[3])), [reach, front, , high] = spec.tail[0].map((value, i) => value + (spec.tail[1][i] - value) * 0.3);
  uniforms.lamps.value.set([0, roof + 0.25, -3.3 * spec.length / 38.7, 0, -reach, high - 0.15, front + 0.5, 0, reach, high - 0.15, front + 0.5, 0]);
  uniforms.lampColour.value.set([1, 0.06, 0.03, 1, 0.93, 0.8, 1, 0.93, 0.8]);
  if (!jet) {
    model.disc = createPropellerDisc(joints.filter(({ kind }) => kind === "propeller").map(({ at }) => at));
    mesh.add(model.disc);
  }
  return model;
}

const move = new T.Matrix4(), about = new T.Matrix4(), turnAxis = new T.Vector3();
const poses = Array.from({ length: jointCount }, () => new T.Matrix4());
// turn a joint about its own place.
function turned(target, at, axis, angle) {
  target.makeRotationAxis(axis, angle);
  const [x, y, z] = at, e = target.elements;
  e[12] = x - (e[0] * x + e[4] * y + e[8] * z);
  e[13] = y - (e[1] * x + e[5] * y + e[9] * z);
  e[14] = z - (e[2] * x + e[6] * y + e[10] * z);
  return target;
}
const plain = new T.Color(1, 1, 1), lampPlace = new T.Vector3();
const [axisX, axisZ] = [new T.Vector3(1, 0, 0), new T.Vector3(0, 0, 1)];

function moveJoints({ joints, uniforms, state, jet }, extension, drop) {
  const table = uniforms.joints.value;
  for (const [i, joint] of joints.entries()) {
    const { kind, at, axis, side } = joint, m = poses[i];
    if (!i) m.identity();
    else if (kind === "aileron") turned(m, at, axis, -side * state.aileron * 0.36);
    else if (kind === "elevator") turned(m, at, axis, -state.elevator * 0.34);
    else if (kind === "rudder") turned(m, at, axis, state.rudder * 0.32);
    else if (kind === "flap") turned(m, at, axis, state.flap);
    // the panels on top stand up after the landing, and a little on the inner wing of a turn.
    else if (kind === "spoiler") turned(m, at, axis, -Math.max(state.spoiler, side * state.aileron * 0.4 - 0.12, 0));
    else if (kind === "leg") {
      const away = 1 - smooth(0.12, 1, extension);
      if (joint.fold === "side") turned(m, at, axisZ, -Math.sign(joint.x) * away * 1.57);
      else turned(m, at, axisX, joint.fold * away);
    } else if (kind === "slide") {
      m.copy(poses[joint.parent]).multiply(about.makeTranslation(0, joint.nose ? drop.nose : drop.main, 0));
    } else if (kind === "wheel") m.multiplyMatrices(poses[joint.parent], turned(about, at, axisX, state.wheel / joint.r));
    else if (kind === "door") turned(m, at, axisZ, joint.turn * (1 - smooth(0, 0.3, extension)));
    // a propeller at speed is the disc. its blades shrink away until it slows down.
    else if (kind === "propeller" || kind === "fan") turned(m, at, axisZ, -state.turn);
    store(table, i, m);
  }
}
// the shader reads three rows of each matrix.
function store(table, i, { elements: e }) {
  for (let k = 0; k < 3; k++) for (let n = 0; n < 4; n++) table[i * 12 + k * 4 + n] = e[n * 4 + k];
}

export function makeAirframe(scene, parent = scene, renderer) {
  const models = new Map(), plane = new T.Object3D(), shade = shadeOf(renderer), wake = createWake(), threads = createThreads(), buoy = smokeBuoy(wake);
  plane.name = "player-aircraft";
  parent.add(plane, wake.mesh, threads);
  const offset = new T.Vector3(), towards = new T.Vector3(), lastSun = new T.Vector3(), place = new T.Vector3(), speedOf = new T.Vector3(), wingEnds = [new T.Vector3(), new T.Vector3()];
  let active, time = 0, extension = 1, wasAirborne = false, moved = "", jumped = true, fall = 0, slip = 0;
  // where the parts stand, for the sounds. contact is the sink rate in the frame of the touchdown.
  const parts = { gear: 1, flap: 0, spoiler: 0, contact: 0, nose: 0, jumped: true };
  function hide() {
    if (active) active.mesh.visible = false;
    wake.mesh.visible = threads.visible = false;
    flyer.flyerThere.value = 0;
    active = null;
    plane.visible = false;
  }
  function update(pose, dt, inside) {
    const { x, y, z, heading, bank, pitch, state, speed, throttle, jet, airline: profile } = pose;
    const target = pose.gear == null ? clamp((65 - y) / 24) : clamp(+pose.gear);
    const fresh = jumped || active?.profile !== profile;
    if (active?.profile !== profile) {
      hide();
      if (!models.has(profile)) {
        models.set(profile, build(profile));
        plane.add(models.get(profile).mesh);
      }
      active = models.get(profile);
      moved = "";
      const { spec, uniforms } = active, middle = spec.wing[Math.floor(spec.wing.length / 2)];
      flyer.flyerThere.value = 1;
      flyer.flyerFrame.value = uniforms.shadeFrame.value;
      flyer.flyerCentre.value = uniforms.shadeCentre.value;
      flyer.flyerBody.value.set(spec.center, spec.fuselageRadius, spec.length / 2);
      flyer.flyerWing.value.set(spec.span / 2, (middle[1] + middle[2]) / 2, (middle[2] - middle[1]) / 2, middle[3]);
    }
    const { spec, mesh, uniforms, ranges, state: now, lamps, disc } = active;
    jumped = false;
    if (fresh) {
      extension = target;
      slip = 0;
      wasAirborne = state === 2 || state === 3;
    }
    time += dt;
    plane.visible = true;
    // the captain sees no part of the skin. the flight deck is a room of its own.
    mesh.visible = !inside;
    extension += clamp(target - extension, -dt * 0.44, dt * 0.52);
    mesh.show("body", extension > 0.02 ? "gear" : "back");

    const airborne = state === 2 || state === 3, sink = pose.verticalSpeed ?? 0, load = pose.gLoad ?? 1;
    // the legs hang down in the air. the ground pushes them in, and the body sinks and rises again.
    const touched = wasAirborne && !airborne;
    wasAirborne = airborne;
    // on the runway the simulation has no sink rate any more, so the last one in the air counts.
    if (airborne) fall = sink;
    if (touched) now.dipSpeed = clamp(fall, -3, -0.7);
    now.dipSpeed += (-62 * now.dip - 8.5 * now.dipSpeed) * dt;
    now.dip = clamp(now.dip + now.dipSpeed * dt, -0.22, 0.1);
    const hang = spec.radius * 0.55, drop = { main: -Math.min(hang, y) - now.dip, nose: -Math.min(hang * 0.7, y) - now.dip };
    plane.rotation.set(pitch, -heading, -bank, "YXZ");
    offset.set(0, spec.center, 0).applyQuaternion(plane.quaternion);
    plane.position.set(x, y + spec.center + now.dip, z).sub(offset);
    plane.updateMatrix();
    for (const box of active.boxes) {
      // the ground does not move along, so near the ground a box ends at the belly.
      const { from, to, wide, high } = box, low = y > 3 ? -0.3 : box.low;
      follow(box, plane.matrix, [0, (low + high) / 2, (from + to) / 2], [wide, (high - low) / 2, (to - from) / 2]);
    }

    now.aileron = damp(now.aileron, pose.aileron ?? 0, 14, dt);
    now.elevator = damp(now.elevator, pose.elevator ?? 0, 14, dt);
    now.rudder = damp(now.rudder, pose.rudder ?? 0, 12, dt);
    const flap = extension * (0.2 + 0.38 * clamp(-sink * 0.24)) * (state === 4 && speed < 12 ? 0 : 1);
    const dump = state === 4 && speed > 14 ? 1 : 0;
    now.flap = fresh ? flap : now.flap + clamp(flap - now.flap, -0.13 * dt, 0.13 * dt);
    now.spoiler = fresh ? dump : damp(now.spoiler, dump, 6, dt);
    Object.assign(parts, { gear: extension, flap: now.flap, spoiler: now.spoiler, contact: touched ? Math.max(0.1, -fall) : 0, nose: airborne ? 1 : Math.max(0, pitch), jumped: fresh });
    // wheels take up the speed of the ground in a moment and keep turning after the take-off.
    now.spin = damp(now.spin, airborne ? 0 : speed, airborne ? 0.25 : 9, dt);
    now.wheel = (now.wheel - now.spin * dt) % (tau * 1000);
    // the wings carry the aircraft: a spring that load, gusts and the touchdown pull.
    const lift = clamp((speed - 20) / 45) * (airborne ? load : 0.45) - 0.12;
    now.bendSpeed += ((spec.flex * lift - now.bend) * 90 - 5.5 * now.bendSpeed + (touched ? fall * 3 / Math.max(dt, 0.004) : 0)) * Math.min(dt, 0.03);
    now.bend = clamp(now.bend + now.bendSpeed * Math.min(dt, 0.03), -spec.flex, spec.flex * 2.4);
    uniforms.bend.value[2] = now.bend;

    now.power = damp(now.power, state === 5 ? 0 : 0.35 + 0.65 * throttle, 1.6, dt);
    if (disc) {
      // the turns stay almost the same. the pitch of the blades follows the speed and the power.
      const turns = state === 5 ? now.power * 12 : 11 + 6 * smooth(0.35, 0.8, now.power), fast = turns > 7;
      const angle = Math.atan2(speed + 6 * throttle, turns * blades07) + 0.05 + 0.07 * throttle;
      uniforms.bladePitch.value = angle;
      disc.visible = fast;
      uniforms.solidBlades.value = Number(!fast);
      const look = disc.material.uniforms;
      look.pitch.value = angle;
      look.phase.value = (look.phase.value + dt * (0.7 + (turns - 14.2) * 0.9)) % tau;
      look.lamp.value.setScalar(0.35 * light.lamplight.value * Number(extension > 0.9));
      disc.solid(mist.mistFar.value > 0);
      now.turn = (now.turn + (fast ? 0 : turns * tau * dt)) % tau;
    } else now.turn = (now.turn + dt * (7 + now.power * 54) * Number(state !== 5)) % tau;
    moveJoints(active, extension, drop);

    // which lamps burn, and their light on the skin.
    const flash = time % 1.15, out = extension > 0.9, burning = state !== 5 && (airborne || speed > 1 || throttle > 0);
    lamps[switches.position] = 1;
    lamps[switches.beacon] = flash > 0.5 && flash < 0.62 ? 1 : 0;
    lamps[switches.strobe] = airborne || speed > 20 ? Number(flash < 0.05 || (flash > 0.12 && flash < 0.16)) : 0;
    // a scheduled arrival has the lights of the wing on from far away. the one on the nose leg needs the leg.
    lamps[switches.landing] = Number((out || Boolean(pose.expected)) && burning);
    lamps[switches.taxi] = Number(out && burning);

    // the red flash runs over the roof, and two lamps under the tailplane light the fin. by day
    // the sun is far stronger than the flash.
    const table = uniforms.lamps.value, red = ((1 + 15 * light.lamplight.value ** 2) / (16 + 160 * light.sunlight.value.r)) * lamps[switches.beacon];
    table[3] = 5 * red;
    table[7] = table[11] = 2.2 * light.lamplight.value;
    uniforms.glow.value[9] = 24 * red;
    if (mist.mistFar.value > 0) for (const [i, { at, colour, by, size }] of active.glows.entries()) {
      const { x, y, z } = lampPlace.set(...at).applyMatrix4(plane.matrix), dark = light.lamplight.value;
      mist.mistLamps.value.set([x, y, z, lamps[switches[by]] * size * (by === "landing" ? dark : 7 - 4 * dark)], i * 4);
      mist.mistTints.value.set(colour, i * 3);
    }

    towards.copy(light.sun.value).applyQuaternion(plane.quaternion.clone().invert());
    if (towards.y < -0.05 && light.sun.value.y < -0.05) towards.negate();
    // the bright top of the wing throws light up at the panels that stand on it.
    const { sunlight, skyAbove } = light, high = 0.24 * Math.max(0, towards.y);
    for (const [k, c] of ["r", "g", "b"].entries()) uniforms.glow.value[12 + k] = now.spoiler * (high * sunlight.value[c] + 0.15 * skyAbove.value[c]);
    // the shadow on its own skin needs a new picture only when something has moved.
    const key = [now.aileron, now.elevator, now.rudder, now.flap, now.spoiler, now.bend * 4, extension, drop.main].map((v) => Math.round(v * 24)).join();
    if (key !== moved || lastSun.distanceToSquared(towards) > 1.2e-5) {
      shade.cast(mesh, towards, reachOf(spec), ranges["far body"][0], ranges["far"][1] - (extension > 0.02 ? 0 : ranges["far gear"][1]));
      flyer.flyerShade.value = uniforms.shade.value;
      lastSun.copy(towards);
      moved = key;
    }
    // the shadow that runs over the land, down to forty metres below the lake.
    flyerFrom.copy(plane.matrix).invert();
    flyer.flyerFar.value = light.sunlight.value.r > 0 ? (y + 40) / Math.max(light.sun.value.y, 0.02) / reachOf(spec) : 0;
    for (const c of ["r", "g", "b"]) {
      const direct = light.sunlight.value[c] * Math.max(0, light.sun.value.y);
      flyer.flyerSun.value[c] = direct / (direct + light.skyAbove.value[c] + 1e-4);
    }
    uniforms.below.value.setRGB(1.75, 1.66, 1.52).lerp(plain, smooth(4, 90, y));

    // the wheels stand still in the air, so they smoke along the runway until they turn as fast as
    // it passes. on a wet runway they throw up spray.
    speedOf.set(Math.sin(heading) * speed, 0, -Math.cos(heading) * speed);
    slip = touched && speed > 20 ? 1 : Math.max(0, slip - dt / 0.5);
    for (const { kind, at, r, nose } of active.joints) {
      if (kind !== "wheel" || airborne || state === 5) continue;
      const wet = light.wetness.value, smoke = slip > 0 && !nose;
      if (!smoke && !(wet > 0.3 && speed > 14 && Math.random() < dt * 26)) continue;
      for (let i = smoke ? Math.floor(dt * 34 + Math.random()) : 1; i > 0; i--) {
        // a puff begins somewhere on the way since the last picture.
        const age = smoke ? dt * Math.random() : 0;
        place.set(at[0] + (Math.random() - 0.5) * 0.9, r * 0.35, at[2] + r + Math.random()).applyQuaternion(plane.quaternion).add(plane.position).addScaledVector(speedOf, -age);
        place.y = smoke ? 0.3 + 0.3 * Math.random() : 0.2;
        const share = smoke ? 0.3 * Math.random() : 0.45 + 0.25 * Math.random();
        const push = { x: speedOf.x * share + (Math.random() - 0.5) * 3, y: smoke ? 0.6 + Math.random() : 2.4 + Math.random() * 2, z: speedOf.z * share + (Math.random() - 0.5) * 3 };
        wake.puff(place, push, smoke
          ? { age, drag: 2.6, life: 1.1 + Math.random(), from: 0.3, to: 2.2 + Math.random() * 1.6, strength: (wet > 0.5 ? 0.24 : 0.34) * (0.3 + 0.7 * slip) }
          : { drag: 2.2, life: 0.7 + Math.random() * 0.5, from: 0.25, to: 2.2, strength: 0.3 * wet });
      }
    }
    buoy(pose, dt);
    wake.update(dt);
    // damp air shows its threads behind every slow wing, dry air only in a hard pull.
    const moist = clamp(light.wetness.value + 0.75 * light.overcast.value + Number(mist.mistFar.value > 0)), work = load * ((jet ? 74 : 64) / Math.max(speed, 30)) ** 2;
    const least = 1.9 - 1.25 * moist, [bent, per, rise] = uniforms.bend.value;
    for (const [i, end] of wingEnds.entries()) {
      end.copy(active.ends[0]).lerp(active.ends[1], smooth(0.12, 0.3, now.flap));
      end.y += rise * (Math.max(0, end.x - bent) * per) ** 2;
      end.x *= i ? 1 : -1;
      end.applyMatrix4(plane.matrix);
    }
    threads.follow(wingEnds, airborne ? smooth(least, least + 0.5, work) : 0, dt);
    return spec;
  }
  // after a jump in time every part stands at once where it belongs.
  const settle = () => void (jumped = true);
  return { plane, update, hide, settle, parts };
}
// the speed of a blade at seven tenths of its length, for one turn a second.
const blades07 = 0.7 * 4.11 * Math.PI;

// the other aircraft: nothing moves on them but the gear, which can go.
const clothes = new Map();
export const createTrafficAircraft = (jet, airport) => whole(trafficAircraft(jet, airport));
// the same in short steps, see pace.js.
export function* trafficAircraft(jet, airport) {
  const profile = airlineFor(airport, jet), type = yield* typeSteps(profile);
  yield;
  if (!clothes.has(profile)) {
    clothes.set(profile, yield* dressSteps(profile, type.spec));
    yield;
  }
  const plane = part(type, clothes.get(profile), ["body", "back"]), gear = part(type, clothes.get(profile), ["gear"]);
  plane.name = profile.name + " " + profile.model;
  gear.name = "gear";
  plane.add(gear);
  for (const mesh of [plane, gear]) {
    mesh.castShadow = true;
    mesh.customDepthMaterial = depthMaterial(mesh.material.uniforms);
  }
  return plane;
}
