// the underground view has its own projection and lighting. the car's world,
// camera and clock remain intact, even when switching between several stops.
import * as T from "./three.js";
import { lend, room } from "./air.js";
import { randomStream } from "./surfaces.js";
import { createPeople } from "./pedestrians.js";
import { material, disposeGroup } from "./subway-mesh.js";
import { entranceSigns, platform, tunnel } from "./subway-platform.js";
import { subwayAudio } from "./subway-audio.js";
import { createRocket, doorCenters } from "./subway-rocket.js";

const clamp = (v, a, b) => Math.min(b, Math.max(v, a));
const smooth = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
const dwell = 11;
const accel = 1.26;
const cruise = 19.4;

export function journey(t, meters) {
  // constant-acceleration motion, with triangular profiles for shorter trips.
  const ramp = Math.min(cruise / accel, Math.sqrt(meters / accel));
  const speed = ramp * accel;
  const duration = dwell + ramp + meters / speed;
  const u = t - dwell,
    remaining = duration - t;
  let distance = 0,
    velocity = 0;
  if (t < 0) {
    distance = (-t * t * accel) / 2;
    velocity = -t * accel;
  } else if (remaining <= 0) distance = meters;
  else if (u > 0) {
    if (u < ramp) {
      distance = (u * u * accel) / 2;
      velocity = u * accel;
    } else if (remaining < ramp) {
      distance = meters - (remaining * remaining * accel) / 2;
      velocity = remaining * accel;
    } else {
      distance = (u - ramp / 2) * speed;
      velocity = speed;
    }
  }
  return { duration, distance, velocity, door: smooth((t - 0.5) / 1.14) * smooth((dwell - t - 0.82) / 1.25) };
}

export function nearestStation(stations, pose) {
  if (!pose) return null;
  let nearest = null,
    best = 18;
  for (const { name, entrances } of stations) {
    for (const [u, v, x, z] of entrances) {
      const d = Math.min(Math.hypot(x - pose.x, z - pose.z), Math.hypot(u - pose.x, v - pose.z));
      if (d < best) {
        nearest = name;
        best = d;
      }
    }
  }
  return nearest;
}

// dark air, and a little light from everywhere for what shines.
const tunnelAir = { ...room([0.12, 0.115, 0.105], [0.09, 0.09, 0.1]), airThick: 0.011, airEnd: 1900 };

function createRiders(scene, renderer) {
  const random = randomStream(15465);
  const people = [];
  function spawn(x, z, yaw, kind = "waiting", delay = 0) {
    const p = {
      x,
      y: 0,
      z,
      yaw,
      style: Math.floor(random() * 4294967296),
      scale: 0.87 + random() * 0.173,
      walking: 0,
      look: 0,
      gait: 0,
      moving: false,
      distance2: 0,
    };
    people.push({ p, x, z, yaw, kind, delay });
  }
  for (let j = 0; j < 6; j++) {
    const offset = -j * 23;
    for (let k = 0; k < doorCenters.length; k++) {
      const z = doorCenters[k] + offset;
      spawn(-3.04 - random() * 0.7, z + 1.19, Math.PI * 0.61);
      if (j !== 0 || k !== 0) spawn(-4.48 - random() * 0.4, z - 0.88, Math.PI * 0.63);
      if (random() > 0.24) spawn(0.93, z + 0.43, -1.48, "riding");
      if (k === 0 || k === 2) spawn(-3.48, z, Math.PI / 2, "boarding", k === 0 ? 2.6 : 3.3);
    }
  }
  const visible = [];
  const crowd = createPeople(scene, renderer, () => visible);
  crowd.load();
  function animate(t, platformZ, dt, decoupled) {
    visible.length = 0;
    for (const { p, x, z, yaw, kind, delay } of people) {
      const board = kind === "boarding";
      const k = board ? smooth((t - delay) / 3) : 0;
      p.x = board ? x + (-x - 0.73) * k : x;
      p.z =
        z + (kind === "riding" || k === 1 ? 0 : platformZ) + (board ? 0.48 * smooth((k - 0.72) / 0.28) : 0);
      if (Math.abs(p.z) > 173) continue;
      p.y = kind === "riding" || k === 1 ? 0.014 : 0;
      p.yaw = yaw - (board ? Math.PI * smooth((k - 0.74) / 0.26) : 0);
      p.walking = k > 0 && k < 1 ? Math.min(1, Math.min(k, 1 - k) * 12) : 0;
      p.moving = p.walking > 0;
      p.distance2 = p.x * p.x + p.z * p.z;
      if (decoupled && kind !== "riding" && k !== 1) continue;
      visible.push(p);
    }
    crowd.update(null, dt, null, 14);
  }
  return { animate, dispose: crowd.dispose };
}

export function serviceAt(names, index, step) {
  // the playable section turns back at dupont and eglinton.
  const direction = index === 0 ? 1 : index === names.length - 1 ? -1 : step;
  return {
    direction,
    current: names[index],
    next: names[index + direction],
    destination: direction > 0 ? "Finch" : "Vaughan",
  };
}

export function createSubway(scene, data) {
  const stops = data.stations;
  const signs = entranceSigns(scene, stops);
  const audio = subwayAudio();
  const names = stops.map((s) => s.name);
  const camera = new T.PerspectiveCamera(63, 1, 0.032, 305);
  let world, station, tracks, train, riders;
  let index = 0,
    service = serviceAt(names, index, 1),
    seconds = -5,
    active = false,
    onboard = false,
    pan = 0,
    tilt = 0,
    displayIndex = -1,
    state = "";
  const next = () => index + service.direction;
  const span = () => Math.abs(stops[next()].distance - stops[index].distance);

  // the platform swaps halfway through a trip. the door displays change at arrival.
  function arrive(i, direction = service.direction) {
    index = i;
    service = serviceAt(names, i, direction);
    train?.arrive(service);
  }
  function enter(name = "Union") {
    arrive(Math.max(0, names.indexOf(name)), 1);
    seconds = -5;
    displayIndex = -1;
    pan = tilt = 0;
    onboard = false;
    active = true;
    state = service.destination + " · Arriving";
  }
  function init(renderer) {
    world = new T.Scene();
    world.background = new T.Color(0x111118);
    world.fog = new T.FogExp2();
    const ambient = new T.HemisphereLight(0xfff2dc, 0x9997a0, 1.94);
    const light = new T.DirectionalLight(0xfff5de, 1.88);
    light.position.set(-3, 5, 2);
    world.add(ambient, light);
    const plain = material();
    station = platform(world, plain, service.current, service.destination, service.next);
    tracks = tunnel(world, plain);
    train = createRocket(world, plain, service);
    riders = createRiders(world, renderer);
    displayIndex = index;
  }
  function cycle() {
    if (!active) return;
    onboard = !onboard;
    pan = tilt = 0;
    if (!onboard && seconds > dwell) {
      // stepping off in transit moves the camera to the receiving platform.
      arrive(next());
      seconds = -5;
    }
  }
  function drag(dx, dy) {
    pan = clamp(pan - dx * 0.0043, -Math.PI, Math.PI);
    tilt = clamp(tilt - dy * 0.0043, -1.06, 1.06);
  }
  function render(renderer, picture, dt, effectsLevel = 0) {
    if (!active) return;
    if (!world) init(renderer);
    seconds += dt;
    let section = span();
    let frame = journey(seconds, section);
    if (onboard && seconds >= frame.duration) {
      arrive(next());
      seconds -= frame.duration;
      section = span();
      frame = journey(seconds, section);
    } else if (!onboard && frame.distance > 157) {
      // the previous train has cleared the platform. the next enters from the tunnel.
      seconds = -16;
      frame = journey(seconds, section);
    }
    const approach = onboard && frame.distance > section / 2;
    const target = approach ? next() : index;
    if (target !== displayIndex) {
      const shown = approach ? serviceAt(names, target, service.direction) : service;
      station.rename(shown.current, shown.destination, shown.next);
      displayIndex = target;
    }
    const z = (approach ? section : 0) - frame.distance;
    station.group.position.z = z;
    station.group.visible = Math.abs(z) < 210;
    tracks.position.z = -(frame.distance % 20);
    train.open(frame.door);
    audio.play(seconds, frame.velocity, frame.door, onboard, effectsLevel);
    riders.animate(approach ? frame.distance - section : seconds, z, dt, !station.group.visible);
    if (seconds < 0) state = service.destination + " · Arriving";
    else if (seconds < 0.5) state = service.destination + " · Stopped";
    else if (seconds < 1.64) state = "Doors opening";
    else if (seconds < dwell - 2.07) state = "Doors open";
    else if (seconds < dwell) state = "Doors closing";
    else state = onboard ? "Next stop · " + service.next : service.destination + " · Departing";
    const canvas = renderer.domElement;
    const aspect = canvas.width / canvas.height;
    const narrow = clamp((1.29 - aspect) * 1.15, 0, 1);
    const sway = onboard ? Math.min(1, frame.velocity * 0.08) : 0;
    camera.aspect = aspect;
    if (onboard) {
      camera.position.set(
        0.16 + 0.021 * sway * Math.sin(seconds * 3.4),
        1.566 + 0.009 * sway * Math.sin(seconds * 5.6),
        -3.56,
      );
      camera.rotation.set(
        -0.147 + tilt,
        0.47 - 0.268 * narrow + pan,
        0.006 * sway * Math.sin(seconds * 2),
        "YXZ",
      );
      camera.fov = 76 + narrow * 13;
    } else {
      const arrival = smooth((seconds + 5) / 5);
      // keep the suspended station name and the incoming cab in frame on phones.
      camera.position.set(-3.95, 1.48, 5.75 + z + narrow * 5);
      const angle = 0.24 - 0.13 * narrow + arrival * (0.157 - 0.09 * narrow);
      camera.rotation.set(-0.047 + tilt, -angle + pan, 0, "YXZ");
      camera.fov = 56 + narrow * 18;
    }
    camera.updateProjectionMatrix();
    const daylight = lend(tunnelAir);
    picture.draw(world, camera);
    daylight();
  }
  function dispose() {
    audio.dispose();
    disposeGroup(signs);
    riders?.dispose();
    if (world) disposeGroup(world);
    active = false;
  }
  return {
    stations: names,
    enter,
    exit() {
      active = false;
      audio.dispose();
    },
    cycle,
    drag,
    render,
    mute: audio.mute,
    dispose,
    nearby: (pose) => nearestStation(stops, pose),
    get active() {
      return active;
    },
    get station() {
      return service.current;
    },
    get status() {
      return state;
    },
    get mode() {
      return onboard ? "onboard" : "platform";
    },
  };
}
