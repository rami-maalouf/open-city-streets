import { randomStream } from "./surfaces.js";
import { carSweep } from "./walker-impacts.js";
import { strikeRaccoon, tumbleRaccoon } from "./raccoon-contact.js";

const tau = 2 * Math.PI;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const square = (x, z) => x * x + z * z;

// the packer chose these places, see scene/pack/habitat.mjs. a place always has the same family.
export const homes = ["start", "landmark", "park", "walk"];
function site({ x, z, angle, home }, i) {
  const kind = homes[home[i]], park = kind === "park", opening = kind === "start";
  const seed = (Math.imul(x[i] * 100, 73856093) ^ Math.imul(z[i] * 100, 19349663)) >>> 0;
  const random = randomStream(seed);
  return {
    x: x[i], z: z[i], yaw: angle[i], park, opening, seed,
    pair: opening || random() < (park ? 0.48 : 0.24),
    // the darkest hour brings out everybody.
    threshold: opening || kind === "landmark" ? 0 : random() - (park ? 0.3 : 0),
  };
}

function family(site, ground, clearance, clear) {
  const random = randomStream(site.seed);
  const animals = [];
  const dx = Math.sin(site.yaw), dz = Math.cos(site.yaw);
  for (let i = 0; i < (site.pair ? 2 : 1); i++) {
    const offset = i * 1.65;
    if (i && clearance(site.x, site.z, dx, dz, offset) < offset) break;
    const x = site.x + dx * offset, z = site.z + dz * offset;
    if (i && !clear(x, z)) break;
    animals.push({
      x, z, y: ground(x, z), yaw: site.yaw + (i ? -1.3 : -0.55),
      scale: (site.opening ? 1.17 : 0.97 + random() * 0.18) * (i ? 0.82 : 1),
      style: Math.floor(random() * 2 ** 32), gait: random() * tau,
      time: random() * 15, sniff: i, motion: 0, alert: 0, speed: 0,
      wait: site.opening ? 4 + 2 * i : random() * 3, flee: 0, goalX: x, goalZ: z,
      home: site, random,
    });
  }
  return animals;
}

function escape(a, dx, dz) {
  const scale = 6 / (Math.hypot(dx, dz) || 1);
  a.goalX = a.x + dx * scale;
  a.goalZ = a.z + dz * scale;
  a.flee = 0.95;
  a.wait = 0;
}

function watch(a, eye, car, fleet, people) {
  const x = a.x - eye.x, z = a.z - eye.z;
  const gap = square(x, z);
  if (car && Math.abs(car.speed) > 0.6) {
    const sx = Math.sin(car.carHeading), sz = -Math.cos(car.carHeading);
    const along = (sx * x + sz * z) * Math.sign(car.speed);
    const across = -sz * x + sx * z;
    if (along > 0 && along < 4 + Math.abs(car.speed) * 0.65 && Math.abs(across) < 3.3) {
      const side = Math.sign(across) || 1;
      escape(a, -sz * side + 0.12 * x, sx * side + 0.12 * z);
      return;
    }
  }
  const onStreet = !eye.spectating && (eye.walking || !!car);
  if (onStreet && gap < (eye.walking ? 2.5 : 3.3) ** 2) return escape(a, x, z);
  if (a.flee > 0) return;
  for (const c of fleet) {
    if (c.speed < 1 || c.y > 1 || square(a.x - c.x, a.z - c.z) > 6 ** 2) continue;
    if ((a.x - c.x) * c.dx + (a.z - c.z) * c.dz > 0)
      return escape(a, a.x - c.x, a.z - c.z);
  }
  for (const person of people)
    if (square(a.x - person.x, a.z - person.z) < 1.1 ** 2)
      return escape(a, a.x - person.x, a.z - person.z);
  return onStreet && gap < (eye.walking ? 6 : 7) ** 2;
}

function forage(a, dt, curious, ground, clearance, eye, partner) {
  const { home, random } = a;
  a.flee = Math.max(0, a.flee - dt);
  if (a.wait > 0 && !curious) {
    a.wait -= dt;
    if (a.wait <= 0) {
      const along = (random() - 0.5) * 11, across = (random() - 0.5) * (home.park ? 9 : 1.25);
      a.goalX = home.x + Math.sin(home.yaw) * along + Math.cos(home.yaw) * across;
      a.goalZ = home.z + Math.cos(home.yaw) * along - Math.sin(home.yaw) * across;
    }
  }
  const dx = a.goalX - a.x, dz = a.goalZ - a.z;
  const distance = Math.hypot(dx, dz);
  const fleeing = a.flee > 0;
  const moving = !curious && a.wait <= 0;
  if (moving || curious) {
    const yaw = curious ? Math.atan2(eye.x - a.x, eye.z - a.z) : Math.atan2(dx, dz);
    const delta = yaw - a.yaw;
    const turn = dt * (fleeing ? 12 : 4.8);
    a.yaw += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -turn, turn);
  }
  const aligned = Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz > 0;
  const speed = moving && aligned ? (fleeing ? 5.6 : 1.15) : 0;
  a.speed += (speed - a.speed) * Math.min(1, dt * (fleeing ? 15 : 9));
  const step = Math.min(distance, dt * a.speed);
  if (step > 0.0001) {
    const sx = Math.sin(a.yaw), sz = Math.cos(a.yaw);
    let travel = clearance(a.x, a.z, sx, sz, step);
    if (partner && !partner.fall) {
      const x = partner.x - a.x, z = partner.z - a.z;
      if (x * sx + z * sz > 0 && square(x - sx * travel, z - sz * travel) < 0.73 ** 2) travel = 0;
    }
    a.x += sx * travel;
    a.z += sz * travel;
    a.gait = (a.gait + travel * tau / ((0.7 + a.speed * 0.15) * a.scale)) % tau;
    if (travel < step) {
      a.wait = 0.3;
      a.speed = 0;
      a.flee = 0;
    }
  }
  // the pavement may arrive after the animal.
  a.y = ground(a.x, a.z);
  if (moving && distance < 0.22) a.wait = 0.9 + random() * 3.6;
  const blend = Math.min(1, 7 * dt);
  a.motion = Math.min(1, a.speed / 2.6);
  a.alert += ((fleeing || curious ? 1 : 0) - a.alert) * blend;
  const sniff = !curious && !moving && Math.sin(a.time * 2.3) > -0.56;
  a.sniff += ((sniff ? 1 : 0) - a.sniff) * blend;
}

export function raccoonLife(life, ground, clearance, clear) {
  const visible = [], sites = new Map();
  let changed = false;
  life.use({
    add({ raccoons }) {
      if (raccoons) sites.set(raccoons, Array.from({ length: raccoons.count }, (_, i) => site(raccoons, i)));
      changed = true;
    },
    remove: ({ raccoons }) => { sites.delete(raccoons); },
  });
  let active = new Map(), previous = null;
  let originX = Infinity, originZ = Infinity, lastDensity = -1;
  // keep foraging on dry ground. if a collision pushed an animal inside the
  // safety margin, allow it to walk back out rather than trapping it there.
  function path(x, z, dx, dz, step) {
    if (!clear(x + dx * step, z + dz * step) && clear(x, z)) return 0;
    return clearance(x, z, dx, dz, step);
  }
  function reset() {
    active.clear();
    previous = null;
    originX = originZ = Infinity;
    visible.length = 0;
  }
  function update(eye, dt, darkness, fleet, people, hidden) {
    visible.length = 0;
    if (hidden) {
      reset();
      return visible;
    }
    const car = eye.walking || eye.spectating || eye.carriageway || eye.roadY > 0.3 ? null : eye;
    const sweep = carSweep(previous, car, dt);
    previous = car && { carX: car.carX, carZ: car.carZ, carHeading: car.carHeading, speed: car.speed };
    const { x, z } = eye;
    // follow dusk in small steps without rebuilding the neighbourhood every frame.
    const density = 0.5 + Math.round(darkness * 20) / 40;
    if (changed || density !== lastDensity || square(x - originX, z - originZ) > 12 ** 2) {
      changed = false;
      const near = new Map();
      life.near("raccoons", x - 130, z - 130, x + 130, z + 130, (table, i) => {
        const site = sites.get(table)?.[i], d = site ? square(site.x - x, site.z - z) : Infinity;
        if (d > 130 ** 2 || (site.threshold > density && (d > 35 ** 2 || !active.has(site)))) return;
        near.set(site, active.get(site) ?? family(site, ground, clearance, clear));
      });
      active = near;
      originX = x;
      originZ = z;
      lastDensity = density;
    }
    for (const group of active.values()) {
      for (let i = 0; i < group.length; i++) {
        const a = group[i];
        const startX = a.x, startZ = a.z;
        a.time += dt;
        if (a.fall) {
          tumbleRaccoon(a, dt, ground, clearance, car);
          if (!a.fall) escape(a, a.x - eye.x, a.z - eye.z);
        } else if (dt > 0) {
          const curious = watch(a, eye, car, fleet, people);
          forage(a, dt, curious, ground, path, eye, group[1 - i]);
          if (sweep) strikeRaccoon(a, startX, startZ, sweep);
        }
        a.distance2 = square(a.x - x, a.z - z);
        if (a.distance2 < 95 ** 2) visible.push(a);
      }
    }
    if (visible.length > 32) {
      visible.sort((a, b) => a.distance2 - b.distance2);
      visible.length = 32;
    }
    return visible;
  }
  return { update, reset };
}
