import { districtClearance } from "./road-arrival.js";
import { spatialGrid } from "./spatial.js";
import { randomStream } from "./surfaces.js";
import { carSweep } from "./walker-impacts.js";
import { strikeRaccoon, tumbleRaccoon } from "./raccoon-contact.js";

const tau = 2 * Math.PI;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const square = (x, z) => x * x + z * z;

// daytime residents at the tower plaza and popular stops. each bearing follows
// the local pavement so an animal can forage without walking into the road.
const residents = [
  [-188, -381, 1.2], // cn tower
  [-42.76, -1179.05, -0.99], // ferry terminal
  [-566.24, -954, 0.28], // union
  [-1696.66, -876.31, 1.87], // yonge and dundas
  [-1567.3, 859.3, -1.29], // kensington
  [-2202.43, 433.21, 1.81], // university of toronto
  [-2502.7, 34.8, 0.3], // queen's park
  [-1128.87, -2602.05, 0.32], // distillery
  [-3024.1, 174.26, 1.87], // rom
  [-898.88, -1651.41, 1.7], // st. lawrence
];

// intersect a row with the park outline, keeping separate spans for concave parks.
function parkRows(outline, add) {
  const zs = outline.map((p) => p[1]);
  const low = Math.min(...zs), high = Math.max(...zs);
  const rows = Math.ceil((high - low) / 55);
  for (let i = 0; i < rows; i++) {
    const z = low + ((i + 0.5) / rows) * (high - low);
    const cuts = [];
    let [a, b] = outline.at(-1);
    for (const [x, y] of outline) {
      if ((b > z) !== (y > z)) cuts.push(a + ((z - b) * (x - a)) / (y - b));
      a = x;
      b = y;
    }
    cuts.sort((u, v) => u - v);
    for (let j = 1; j < cuts.length; j += 2) {
      const width = cuts[j] - cuts[j - 1];
      if (width < 5) continue;
      const n = Math.ceil(width / 62);
      for (let k = 0; k < n; k++) add(cuts[j - 1] + ((k + 0.5) / n) * width, z);
    }
  }
}

// index small foraging areas once. only the blocks around the player need
// moving animals, and a stable seed keeps each family recognisable on return.
function habitat(district, footways, clear) {
  const sites = spatialGrid(64);
  const random = randomStream(6219);
  function add(x, z, yaw, kind) {
    if (!clear(x, z)) return;
    for (const other of sites.overlap(x - 38, z - 38, x + 38, z + 38))
      if (square(other.x - x, other.z - z) < 38 ** 2) return;
    const park = kind === "park", opening = kind === "start";
    const pair = opening || random() < (park ? 0.48 : 0.24);
    const seed = Math.floor(random() * 2 ** 32);
    const threshold = opening || kind === "landmark" ? 0 : random() - (park ? 0.3 : 0);
    sites.add(x, z, x, z, { x, z, yaw, park, pair, seed, threshold, opening });
  }
  // the right curb at the bremner start, just beyond the parking sign.
  add(21.05, -280.5, 0.499, "start");
  for (const [x, z, yaw] of residents) add(x, z, yaw, "landmark");
  for (const park of district.parks) parkRows(park, (x, z) => add(x, z, random() * tau, "park"));
  for (const walk of footways.walks) {
    let next = 7 + random() * 60;
    for (let i = 1; i < walk.length; i++) {
      const [x, z] = walk[i - 1], [u, v] = walk[i];
      const length = Math.hypot(u - x, v - z);
      while (next < length) {
        add(x + ((u - x) * next) / length, z + ((v - z) * next) / length, Math.atan2(u - x, v - z), "walk");
        next += 70 + random() * 40;
      }
      next -= length;
    }
  }
  return sites;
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

export function raccoonLife(district, footways, ground, clearance) {
  const clear = districtClearance(district);
  const sites = habitat(district, footways, clear);
  const visible = [];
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
    if (density !== lastDensity || square(x - originX, z - originZ) > 12 ** 2) {
      const near = new Map();
      for (const site of sites.overlap(x - 130, z - 130, x + 130, z + 130)) {
        const d = square(site.x - x, site.z - z);
        if (d > 130 ** 2 || (site.threshold > density && (d > 35 ** 2 || !active.has(site)))) continue;
        near.set(site, active.get(site) ?? family(site, ground, clearance, clear));
      }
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
