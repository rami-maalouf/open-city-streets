import { place } from "./location.js";
import * as T from "./three.js";
import { makeAirframe } from "./airframe.js";
import { cockpit, pilot } from "./airliner-cockpit.js";
import { createPassengerWindow } from "./passenger-window.js";
import { createSpotter } from "./spotter.js";
import { mobile } from "./mobile.js";
export { createTrafficAircraft, prepareAircraft } from "./airframe.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const pearsonTerminal = [-4500, 17752, 35];
export function createAircraft(scene, camera, view, parent, renderer) {
  const airframe = makeAirframe(scene, parent, renderer);
  let panel = mobile ? null : cockpit(airframe.plane, renderer),
    passenger,
    spotter,
    stand = [0, 0];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const seat = new T.Vector3(),
    look = new T.Object3D();
  let mode = "chase",
    freeFrom = "chase",
    glance = false;
  let terminal = false,
    pearson = false;
  let yaw = 0,
    elevation = 0.31,
    orbit = 0,
    pan,
    tilt,
    roll,
    framing = 0,
    lag = 0,
    lastSpeed,
    viewYaw = 0,
    viewPitch = 0,
    zoomScale = 1,
    headY = 0,
    headZ = 0,
    leadX = 0,
    leadY = 0,
    leadZ = 0;
  const origin = () => mode === "free" ? freeFrom : mode;
  function cabinView() {
    if (glance) return;
    const viewMode = origin();
    if (viewMode === "driver" || viewMode === "window") return viewMode;
  }
  function reset() {
    passenger?.hide();
    spotter?.reset();
    mode = freeFrom = "chase";
    glance = false;
    pan = lastSpeed = undefined;
    lag = framing = headY = headZ = leadX = leadY = leadZ = 0;
    yaw = orbit = viewYaw = viewPitch = 0;
    zoomScale = 1;
    elevation = 0.31;
  }
  function setMode(next) {
    const previous = cabinView(), previousMode = mode;
    if (next === "free" && mode !== "free") freeFrom = mode;
    mode = next;
    glance = false;
    if (previous !== cabinView() || next === "stand" || previousMode === "stand") pan = undefined;
    if (next === "cinematic" || next === "tower") orbit = 0;
    if (next === "stand") spotter?.reset();
    if (next !== "free") {
      viewYaw = viewPitch = 0;
      zoomScale = 1;
    }
  }
  function zoom(deltaY) {
    if (glance || cabinView() === "driver") return false;
    zoomScale = clamp(zoomScale * Math.exp(deltaY * 0.0011), 0.62, 2.15);
    return true;
  }
  function rearView(held) {
    if (held !== glance) pan = undefined;
    glance = held;
    return glance;
  }
  function drag(dx, dy) {
    if (glance || mode === "stand") return;
    if (mode !== "free") setMode("free");
    if (cabinView()) {
      const windowSeat = freeFrom === "window";
      const side = windowSeat ? 0.65 : 1.66;
      viewYaw = clamp(viewYaw + dx * 0.004, -side, side);
      viewPitch = clamp(viewPitch - dy * 0.004, windowSeat ? -0.55 : -1.12, windowSeat ? 0.55 : 1.24);
    } else {
      yaw = wrap(yaw + dx * 0.004);
      elevation = clamp(elevation + dy * 0.004, -1.28, 1.42);
    }
  }
  function update(pose, elapsed) {
    const { x, y, z, heading, bank, pitch, speed, state } = pose;
    const dt = clamp(elapsed, 0, 0.08);
    const stopped = state === 0 || (state === 4 && speed === 0);
    if (terminal && !stopped && mode === "tower") setMode("chase");
    terminal = stopped;
    pearson = !place.regional && z > 9500;
    const cabin = cabinView();
    const inside = cabin === "driver";
    const aspect = Math.max(0.24, camera.aspect);
    const portrait = clamp((1.21 - aspect) / 0.76, 0, 1);
    const fast = clamp(speed / 119, 0, 1);
    // trail the takeoff roll, then settle as acceleration tapers. use simulation seconds.
    const acceleration = lastSpeed == null || !dt ? 0 : (speed - lastSpeed) / (dt * pose.rate);
    lastSpeed = speed;
    lag = damp(lag, reduced.matches ? 0 : clamp(acceleration * 0.011, -0.045, 0.045), 3, dt);
    const spec = airframe.update(pose, dt, inside);
    if (inside) panel ??= cockpit(airframe.plane, renderer);
    panel?.(inside, pose, dt, spec);
    if (cabin !== "window") passenger?.hide();
    if (cabin === "window") {
      passenger ??= createPassengerWindow(camera, airframe.plane);
      passenger(spec, pose, dt, viewYaw, viewPitch, zoomScale);
    } else if (mode === "stand") {
      spotter ??= createSpotter(camera);
      spotter(pose, spec, dt, stand, zoomScale);
    } else if (terminal && mode === "tower" && !glance) {
      // from the apron, frame terminal 1 or the island gates against the waterfront.
      orbit += dt * 0.078;
      const swing = Math.sin(orbit) * 0.29;
      const distance = (pearson ? 620 : 300) * (1 + portrait * 0.32);
      const angle = (pearson ? -0.568 : 0.23) + swing;
      const u = place.regional ? x : pearson ? pearsonTerminal[0] : 989;
      const v = place.regional ? z : pearson ? pearsonTerminal[1] : 312;
      camera.position.set(u + Math.cos(angle) * distance, pearson ? 151 : 54, v + Math.sin(angle) * distance);
      camera.lookAt(u, 10, v);
      camera.near = 8;
      camera.fov = 56 + portrait * 20;
    } else if (inside) {
      const air = clamp(y / 12, 0, 1);
      const motion = reduced.matches ? 0 : air;
      const gDip = clamp(((pose.gLoad ?? 1) - 1) * -0.016, -0.022, 0.012) * motion;
      const targetHeadZ = clamp((pose.throttle - 0.72) * 0.01, -0.01, 0.01) * motion;
      headY = damp(headY, gDip, 10, dt);
      headZ = damp(headZ, targetHeadZ, 10, dt);
      seat
        .set(
          pilot.x,
          spec.center + (spec.cockpitHeight ?? 0.723) + headY,
          -spec.length / 2 + spec.cockpit + headZ,
        )
        .applyQuaternion(airframe.plane.quaternion);
      camera.position.copy(airframe.plane.position).add(seat);
      look.rotation.set(viewPitch - pilot.down, -viewYaw, 0, "YXZ");
      camera.quaternion.copy(airframe.plane.quaternion).multiply(look.quaternion);
      camera.near = 0.22;
      camera.fov = 71 + portrait * 19;
    } else {
      const cinema = mode === "cinematic" && !glance;
      const tower = mode === "tower" && !glance;
      const chase = mode === "chase" && !glance;
      const air = clamp(y / 12, 0, 1);
      const wide = clamp((aspect - 0.5) / 1.12, 0, 1);
      const angle = cinema ? 43 : 49 + 4 * fast;
      const fov = tower ? 62 - 17 * wide : angle + (84 - angle) * portrait;
      const aim = Math.atan(Math.min(aspect, 2) * Math.tan((fov * Math.PI) / 360) * (0.1 + 0.27 * wide));
      if (!glance && mode !== "free") {
        if (tower) {
          // separate the aircraft and landmark horizontally on wide screens, vertically in portrait.
          const [tx, tz, height] = pearson ? pearsonTerminal : place.tower;
          const distance = Math.hypot(tx - x, tz - z);
          yaw = wrap(Math.atan2(tx - x, z - tz) - heading + 2 * aim + 0.06 * (1 - wide));
          const line = Math.atan2(y - height * 0.43, distance);
          elevation = clamp(line - (0.39 - 0.23 * wide), -1.2, 1.2);
        } else if (cinema) {
          orbit = wrap(orbit + dt * 0.19);
          yaw = 0.86 + orbit;
          elevation = 0.16 + 0.16 * Math.sin(orbit * 2);
        } else {
          yaw = -0.33 * (1 - clamp(speed / 24, 0, 1)) * (1 - clamp(y / 10, 0, 1));
          // the eye looks just over the tail: low enough for the horizon, and the runway stays free.
          elevation = 0.09 + (spec.height - spec.center - 0.755) / (1.2 * spec.length) - pitch * (0.53 - 0.19 * air);
        }
      }
      const bearing = heading + (glance ? Math.PI : yaw);
      const targetRoll = chase ? -bank * (0.15 + 0.11 * air) : 0;
      const targetElev = glance ? 0.21 : elevation;
      const panEase = mode === "free" ? 22 : chase ? 7.5 + (4.2 - 7.5) * air : 8;
      const tiltEase = mode === "free" ? 22 : chase ? 7.5 + (5.2 - 7.5) * air : 8;
      const rollEase = chase ? 4.2 : 5;
      const leadDist = chase && !reduced.matches ? air * spec.length * 0.11 : 0;
      const targetLeadX = Math.sin(heading) * leadDist;
      const targetLeadY = Math.sin(pitch) * leadDist * 0.35;
      const targetLeadZ = -Math.cos(heading) * leadDist;
      if (pan === undefined) {
        pan = bearing;
        tilt = targetElev;
        roll = targetRoll;
        leadX = targetLeadX;
        leadY = targetLeadY;
        leadZ = targetLeadZ;
        camera.fov = fov;
        framing = Number(tower);
      }
      pan = bearing - damp(wrap(bearing - pan), 0, panEase, dt);
      roll = damp(roll, targetRoll, rollEase, dt);
      tilt = damp(tilt, targetElev, tiltEase, dt);
      leadX = damp(leadX, targetLeadX, 6.5, dt);
      leadY = damp(leadY, targetLeadY, 6.5, dt);
      leadZ = damp(leadZ, targetLeadZ, 6.5, dt);
      camera.fov = damp(camera.fov, fov, 6, dt);
      framing = damp(framing, Number(tower), 8, dt);
      const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
      const normalReach =
        (Math.max(
          spec.length * (cinema ? 1.22 : 1.196 + fast * 0.082 + (chase ? lag : 0)),
          (spec.span * 0.68) / (aspect * halfHeight),
          (spec.length * 0.75 * Math.abs(Math.sin(tilt))) / halfHeight,
        ) +
          leadDist * 1.1) *
        zoomScale;
      const frameReach =
        Math.max(spec.length, spec.span) *
        Math.max(1.55, (0.72 + 0.3 * wide) / (aspect * halfHeight)) *
        zoomScale;
      const reach = normalReach + (frameReach - normalReach) * framing;
      const center = y + spec.center + 0.755 + leadY;
      const arm = Math.cos(tilt) * reach;
      const rise = Math.max(1.08 - center, reach * Math.sin(tilt));
      camera.position.set(x + leadX - Math.sin(pan) * arm, center + rise, z + leadZ + Math.cos(pan) * arm);
      // preserve nearby pavement on the runway, then use the available depth
      // precision for distant roads as the external camera climbs.
      camera.near = clamp(Math.min(y, camera.position.y) * 0.06, 0.55, 12);
      const offset = chase ? 0.132 - 0.145 * portrait : 0.08;
      const shift = Math.atan((offset - framing * (offset + 0.4 - 0.12 * wide)) * halfHeight);
      camera.rotation.set(-Math.atan2(rise, arm) + shift, -pan + aim * framing, roll, "YXZ");
    }
    camera.updateProjectionMatrix();
    return state !== 5 || mode === "cinematic" || mode === "free";
  }
  function hide() {
    airframe.hide();
    reset();
  }
  return {
    update,
    setMode,
    // somebody on the ground follows the aircraft from here.
    standAt(place) {
      stand = place;
      setMode("stand");
    },
    drag,
    zoom,
    rearView,
    hide,
    reset,
    settle() {
      pan = lastSpeed = undefined;
      airframe.settle();
    },
    parts: airframe.parts,
    // also after a drag, and while the pilot looks back.
    get seated() {
      return origin() === "driver";
    },
    get cabinView() {
      return cabinView();
    },
    get landmark() {
      return terminal ? "Terminal" : place.regional ? place.towerName : pearson ? "Pearson" : "CN Tower";
    },
    get mode() {
      return mode;
    },
  };
}
