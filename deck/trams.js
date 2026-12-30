import { createStreetcar } from "./streetcar.js";
import { createPeople } from "./pedestrians.js";
import { railService, clamp, separation } from "./rail-service.js";
import { overhead } from "./overhead.js";
import { aroundEye } from "./motion.js";
import { streetClearance } from "./spatial.js";

function passenger(car, j) {
  return {
    style: Math.imul(car.number * 37 + j * 73, 2654435761) >>> 0,
    scale: 0.94 + 0.017 * j,
    look: 0,
    gait: 0,
    walking: 0,
  };
}
function boarders(car, queue, dt) {
  const stop = car.line.stops[car.next];
  if (!stop || stop[0] - car.s > 65) return;
  const t = car.dwell ? 10 - car.dwell : 0;
  for (const [i, door] of [12.5, 5.1, -5.1, -12.5].entries()) {
    const p = car.line.sample(stop[0] + door);
    const outward = i % 2 === 1;
    const person = car.passengers[i];
    const progress = clamp((t - 1.1 - i * 0.24) / 6, 0, 1);
    if (outward ? progress <= 0 : progress >= 1) continue;
    const u = outward ? progress : 1 - progress;
    const dist = 0.61 + u * (Math.max(2.6, stop[2] + 0.6) - 0.61);
    const slope = outward ? 1 : -1;
    person.x = p.x - p.dz * dist;
    person.z = p.z + p.dx * dist;
    person.y =
      dist < 1.6 ? p.y + 0.31 * clamp((1.6 - dist) / 0.5, 0, 1) : dist > stop[2] - 0.55 ? 0.145 : p.y;
    person.yaw = Math.atan2(-slope * p.dz, slope * p.dx);
    person.walking = progress > 0 && progress < 1 ? 1 : 0;
    person.moving = !!person.walking;
    person.distance2 = 0;
    queue.push(person);
  }
}
export function createTrams(scene, renderer, data, sound, life) {
  // leave room for awnings and signs that project from the mapped walls.
  const clearance = streetClearance(life, { wallsOnly: true, radius: 1.25 });
  const service = railService(data.services),
    vehicles = new Map(),
    obstacles = [],
    queue = [];
  const boarding = createPeople(scene, renderer, () => queue);
  const wires = overhead(service.lines);
  scene.add(wires);
  // one streetcar that nobody sees, so the lights and the shaders are ready for the others.
  const sample = createStreetcar();
  sample.group.visible = false;
  scene.add(sample.group);
  let angle = 0,
    tilt = 0,
    mode = 0,
    range = 1;
  const modes = ["Trackside", "Follow", "Front"];
  function board(index) {
    service.board(index);
    mode = 0;
    angle = tilt = 0;
    range = 1;
  }
  function cameraView(camera) {
    const car = service.focus;
    if (!car) return;
    const from = car.sample(8),
      to = car.sample(14.5);
    const heading = Math.atan2(to.x - from.x, to.z - from.z);
    const base = mode === 2 ? car.sample(15.16) : mode === 1 ? car.sample(-6) : car.sample(8);
    const reserved = ["509", "510", "511", "512"].includes(car.line.route);
    const yaw = heading + angle + (mode === 0 ? (reserved ? -0.308 : -0.35) : mode === 1 ? Math.PI : 0);
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    // keep the exterior camera on the street when looking across a narrow block.
    const distance = (mode === 0 ? (reserved ? 17.5 : 16.1) : 24) * range;
    const reach = mode === 2 ? 0 : clearance(base.x, base.z, dx, dz, distance);
    const level = base.y + (mode === 1 ? 5.35 : mode === 0 ? 2.15 : 2.32);
    camera.position.set(base.x + dx * reach, Math.max(0.65, level + tilt * reach), base.z + dz * reach);
    camera.up.set(0, 1, 0);
    if (mode === 2) camera.lookAt(base.x + dx * 25, level - 1.5 - tilt * 25, base.z + dz * 25);
    else camera.lookAt(base.x, base.y + 1.97, base.z);
    camera.fov = (mode === 2 ? 75 : mode === 1 ? 57 : 45) + clamp((1.2 - camera.aspect) * 34, 0, 26);
    camera.updateProjectionMatrix();
  }
  function update(pose, dt, flight, hour, traffic, people, closedRoad) {
    const selected = service.focus;
    const observer = selected ? { ...selected.position, spectating: true } : flight || pose;
    service.update(dt, observer, traffic, people);
    const focus = service.focus;
    const eye = focus ? focus.position : flight || pose;
    obstacles.length = queue.length = 0;
    let nearest = null,
      best = 110;
    const cutoff = flight ? 720 : 370;
    for (const car of service.fleet) {
      const distance = separation(car.position, eye);
      let model = vehicles.get(car);
      if (closedRoad || distance > cutoff + 75) {
        if (model) {
          model.dispose();
          vehicles.delete(car);
        }
        continue;
      }
      if (!model) {
        model = createStreetcar({
          route: car.line.route,
          destination: car.line.destination,
          number: car.number,
        });
        vehicles.set(car, model);
        model.group.name = "streetcar";
        scene.add(model.group);
        car.passengers ??= Array.from({ length: 4 }, (_, j) => passenger(car, j));
      }
      model.group.visible = distance < cutoff;
      if (!model.group.visible) continue;
      model.update(car.sample, car.doors, hour, car.braking || car.speed < 0.1);
      model.group.position.y = car.position.y;
      if (flight || distance > 160) continue;
      boarders(car, queue, dt);
      for (let i = -14.4; i <= 14.5; i += 2.4) {
        const p = car.sample(i);
        if (!focus && aroundEye(p.x, p.y, p.z, p.dx, p.dz, 1.3, 1.5)) model.group.visible = false;
        obstacles.push({
          ...p,
          front: i > 14,
          sample: car.sample,
          radius: 1.36,
          speed: car.speed,
          doors: car.doors,
          dwelling: car.dwell > 0,
          stuck: car.jam > 2,
        });
      }
      if (model.group.visible) model.ride();
      if (car.ring && distance < 55) sound.bell(distance);
      if (distance < best) {
        nearest = car;
        best = distance;
      }
    }
    boarding.update(eye, dt, flight, hour);
    sound.rail(nearest?.speed || 0, best);
    if (!focus) return pose;
    const { x, z, dx, dz } = focus.position,
      heading = Math.atan2(dx, -dz);
    return {
      ...pose,
      x,
      z,
      heading,
      carX: x,
      carZ: z,
      carHeading: heading,
      speed: 0,
      walking: true,
      spectating: true,
    };
  }
  return {
    update,
    board,
    cameraView,
    obstacles,
    lines: service.lines,
    fleet: service.fleet,
    get focus() {
      return service.focus;
    },
    get mode() {
      return modes[mode];
    },
    get count() {
      return vehicles.size;
    },
    leave() {
      service.leave();
    },
    cycle() {
      mode = (mode + 1) % modes.length;
      angle = tilt = 0;
      range = 1;
    },
    drag(dx, dy) {
      angle += (mode === 2 ? -1 : 1) * dx * 0.005;
      tilt = clamp(tilt + (mode === 2 ? 1 : -1) * dy * 0.003, -0.25, 0.8);
    },
    zoom(d) {
      range = clamp(range + d * 0.001, 0.74, 1.45);
    },
    dispose() {
      for (const m of vehicles.values()) m.dispose();
      boarding.dispose();
    },
  };
}
