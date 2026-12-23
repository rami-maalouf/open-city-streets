// one mesh, one shader and one picture for the whole outside of an aircraft. this file moves
// it: the controls, the gear, the wings and the propellers, and it draws the light, the shadow
// and the smoke around it.
import * as T from "./three.js";
import { light } from "./air.js";
import { airlineFor } from "./airlines.js";
import { aircraftShape } from "./airliner-shapes.js";
import { createGroundShadow } from "./airliner-ground.js";
import { createLamps, lampsOf, switches } from "./airliner-lamps.js";
import { liveryPaint } from "./airliner-paint.js";
import { buildAircraft } from "./airliner-parts.js";
import { createShade } from "./airliner-shade.js";
import { jointCount, skinMaterial, skinUniforms } from "./airliner-skin.js";
import { createWake } from "./airliner-wake.js";
import { createPropellerDisc } from "./propeller-disc.js";

const tau = 2 * Math.PI;
const clamp = (t, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, t));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// the parked aircraft of an airline wears the same picture as the one that you fly.
const liveries = new Map();
function dress(profile, spec) {
  if (!liveries.has(profile)) liveries.set(profile, liveryPaint(profile, spec));
  const material = skinMaterial(skinUniforms(liveries.get(profile), spec, profile.jet));
  const { joints, bend, shadeCentre } = material.uniforms;
  for (let i = 0; i < jointCount; i++) for (let k = 0; k < 3; k++) joints.value[i * 12 + k * 5] = 1;
  // the wings bend outside the body and the tail stays as it is.
  const reach = spec.span / 2 - spec.fuselageRadius;
  bend.value.set([spec.fuselageRadius, 1 / reach, 0, spec.tail[0][1] - 0.5]);
  shadeCentre.value.set(0, spec.height / 2, 0);
  return material;
}

const reachOf = (spec) => Math.hypot(spec.length, spec.span, spec.height) / 2 + 2;

function build(profile, shade) {
  const spec = aircraftShape(profile.type), { jet } = profile;
  const { geometry, joints, backFrom } = buildAircraft(spec, jet);
  const mesh = new T.Mesh(geometry, dress(profile, spec)), uniforms = mesh.material.uniforms;
  mesh.name = profile.name + " " + profile.model;
  geometry.computeBoundingSphere();
  // the wings bend and the wheels move, so leave them some room.
  geometry.boundingSphere.radius += 3;
  shade.open(mesh, reachOf(spec));
  const wheels = joints.filter(({ kind }) => kind === "wheel").map(({ at: [x, , z], r }) => [x, z, r * 0.95]);
  const lamps = createLamps(uniforms, lampsOf(spec, jet));
  mesh.add(lamps.mesh);
  const model = {
    spec, jet, profile, mesh, joints, backFrom, uniforms,
    lamps: lamps.level,
    shadow: createGroundShadow(uniforms, spec, wheels),
    state: { aileron: 0, elevator: 0, rudder: 0, flap: 0, spoiler: 0, bend: 0, bendSpeed: 0, dip: 0, dipSpeed: 0, spin: 0, wheel: 0, turn: 0, power: 0 },
  };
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
    const e = m.elements;
    for (let k = 0; k < 3; k++) for (let n = 0; n < 4; n++) table[i * 12 + k * 4 + n] = e[n * 4 + k];
  }
}

export function makeAirframe(scene, parent = scene, renderer) {
  const models = new Map(), plane = new T.Object3D(), shade = createShade(renderer), wake = createWake();
  parent.add(plane, wake.mesh);
  const offset = new T.Vector3(), back = new T.Matrix4(), towards = new T.Vector3(), lastSun = new T.Vector3(), place = new T.Vector3(), speedOf = new T.Vector3();
  let active, time = 0, extension = 1, wasAirborne = false, moved = "";
  function hide() {
    if (active) active.mesh.visible = active.shadow.visible = false;
    wake.mesh.visible = false;
    active = null;
    plane.visible = false;
  }
  function update(pose, dt, inside) {
    const { x, y, z, heading, bank, pitch, state, speed, throttle, jet, airline: profile } = pose;
    const target = pose.gear == null ? clamp((65 - y) / 24) : clamp(+pose.gear);
    if (active?.profile !== profile) {
      hide();
      if (!models.has(profile)) {
        const model = build(profile, shade);
        plane.add(model.mesh);
        parent.add(model.shadow);
        models.set(profile, model);
      }
      active = models.get(profile);
      extension = target;
      wasAirborne = state === 2 || state === 3;
      moved = "";
    }
    const { spec, mesh, uniforms, shadow, state: now, lamps, disc } = active;
    time += dt;
    plane.visible = mesh.visible = true;
    // only the radome lies ahead of the captain's windshield.
    mesh.geometry.setDrawRange(0, inside ? active.backFrom : Infinity);
    extension += clamp(target - extension, -dt * 0.44, dt * 0.52);

    const airborne = state === 2 || state === 3, sink = pose.verticalSpeed ?? 0, load = pose.gLoad ?? 1;
    // the legs hang down in the air. the ground pushes them in, and the body sinks and rises again.
    const touched = wasAirborne && !airborne;
    wasAirborne = airborne;
    if (touched) now.dipSpeed = clamp(sink, -3, -0.7);
    now.dipSpeed += (-62 * now.dip - 8.5 * now.dipSpeed) * dt;
    now.dip = clamp(now.dip + now.dipSpeed * dt, -0.22, 0.1);
    const hang = spec.radius * 0.55, drop = { main: -Math.min(hang, y) - now.dip, nose: -Math.min(hang * 0.7, y) - now.dip };
    plane.rotation.set(pitch, -heading, -bank, "YXZ");
    offset.set(0, spec.center, 0).applyQuaternion(plane.quaternion);
    plane.position.set(x, y + spec.center + now.dip, z).sub(offset);

    now.aileron = damp(now.aileron, pose.aileron ?? 0, 14, dt);
    now.elevator = damp(now.elevator, pose.elevator ?? 0, 14, dt);
    now.rudder = damp(now.rudder, pose.rudder ?? 0, 12, dt);
    const flap = extension * (0.2 + 0.38 * clamp(-sink * 0.24)) * (state === 4 && speed < 12 ? 0 : 1);
    now.flap += clamp(flap - now.flap, -0.13 * dt, 0.13 * dt);
    now.spoiler = damp(now.spoiler, state === 4 && speed > 14 ? 1 : 0, 6, dt);
    // wheels take up the speed of the ground in a moment and keep turning after the take-off.
    now.spin = damp(now.spin, airborne ? 0 : speed, airborne ? 0.25 : 9, dt);
    now.wheel = (now.wheel - now.spin * dt) % (tau * 1000);
    // the wings carry the aircraft: a spring that load, gusts and the touchdown pull.
    const lift = clamp((speed - 20) / 45) * (airborne ? load : 0.45) - 0.12;
    now.bendSpeed += ((spec.flex * lift - now.bend) * 90 - 5.5 * now.bendSpeed + (touched ? sink * 3 / Math.max(dt, 0.004) : 0)) * Math.min(dt, 0.03);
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
      now.turn = (now.turn + (fast ? 0 : turns * tau * dt)) % tau;
    } else now.turn = (now.turn + dt * (7 + now.power * 54) * Number(state !== 5)) % tau;
    moveJoints(active, extension, drop);

    // which lamps burn, and their light on the skin.
    const flash = time % 1.15, landing = Number(extension > 0.9 && state !== 5 && (airborne || speed > 1 || throttle > 0));
    lamps[switches.position] = 1;
    lamps[switches.beacon] = flash > 0.5 && flash < 0.62 ? 1 : 0;
    lamps[switches.strobe] = airborne || speed > 20 ? Number(flash < 0.05 || (flash > 0.12 && flash < 0.16)) : 0;
    lamps[switches.landing] = lamps[switches.taxi] = landing;

    towards.copy(light.sun.value).applyQuaternion(plane.quaternion.clone().invert());
    if (towards.y < -0.05 && light.sun.value.y < -0.05) towards.negate();
    // the shadow on its own skin needs a new picture only when something has moved.
    const key = [now.aileron, now.elevator, now.rudder, now.flap, now.spoiler, now.bend * 4, extension, drop.main].map((v) => Math.round(v * 24)).join();
    if (key !== moved || lastSun.distanceToSquared(towards) > 1.2e-5) {
      shade.cast(mesh, towards, reachOf(spec));
      lastSun.copy(towards);
      moved = key;
    }
    shadow.visible = y < 900;
    if (shadow.visible) {
      const own = shadow.material.uniforms;
      own.origin.value.copy(plane.position);
      const e = back.makeRotationFromQuaternion(plane.quaternion).transpose().elements;
      own.back.value.set([e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]]);
    }

    // smoke when the wheels touch, and spray behind them on a wet runway.
    speedOf.set(Math.sin(heading) * speed, 0, -Math.cos(heading) * speed);
    for (const { kind, at, r, nose } of active.joints) {
      if (kind !== "wheel" || airborne || state === 5) continue;
      const wet = light.wetness.value, smoke = touched && speed > 20;
      if (!smoke && !(wet > 0.3 && speed > 14 && Math.random() < dt * 26)) continue;
      for (let i = smoke ? (nose ? 0 : 7) : 1; i > 0; i--) {
        place.set(at[0] + (Math.random() - 0.5) * 0.9, r * 0.35, at[2] + r + Math.random() * (smoke ? 2.5 : 1)).applyQuaternion(plane.quaternion).add(plane.position);
        place.y = 0.2;
        const share = smoke ? 0.35 * Math.random() : 0.45 + 0.25 * Math.random();
        const push = { x: speedOf.x * share + (Math.random() - 0.5) * 3, y: smoke ? 0.8 + Math.random() : 2.4 + Math.random() * 2, z: speedOf.z * share + (Math.random() - 0.5) * 3 };
        wake.puff(place, push, smoke
          ? { drag: 2.6, life: 1.6 + Math.random(), from: 0.35, to: 2.6 + Math.random() * 1.4, strength: wet > 0.5 ? 0.5 : 0.62 }
          : { drag: 2.2, life: 0.7 + Math.random() * 0.5, from: 0.25, to: 2.2, strength: 0.3 * wet });
      }
    }
    wake.update(dt);
    return spec;
  }
  return { plane, update, hide };
}
// the speed of a blade at seven tenths of its length, for one turn a second.
const blades07 = 0.7 * 4.11 * Math.PI;

// the other aircraft: fewer corners, nothing moves, and the gear is a mesh of its own.
const traffic = new Map();
export function createTrafficAircraft(jet, airport) {
  const profile = airlineFor(airport, jet);
  if (!traffic.has(profile)) {
    const spec = aircraftShape(profile.type), { geometry, gearFrom } = buildAircraft(spec, jet, true);
    const material = dress(profile, spec), plane = new T.Mesh(geometry, material), legs = new T.BufferGeometry();
    for (const [name, list] of Object.entries(geometry.attributes)) legs.setAttribute(name, list);
    legs.setIndex(geometry.index);
    legs.setDrawRange(gearFrom, Infinity);
    geometry.setDrawRange(0, gearFrom);
    const gear = new T.Mesh(legs, material);
    plane.name = profile.name + " " + profile.model;
    gear.name = "gear";
    plane.add(gear);
    traffic.set(profile, plane);
  }
  return traffic.get(profile).clone();
}
