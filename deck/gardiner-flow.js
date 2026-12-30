// the expressways share the road mesh's centreline, height and half-width.
// keep their traffic out of the surface network and its tram reservations.
import { carriageways } from "./carriageways.js";
import { randomStream } from "./surfaces.js";

// half a body plus the inner face of the parapet and a small margin.
const railClearance = 1.2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function ribbon(points) {
  let length = 0;
  const edges = [];
  for (let i = 1; i < points.length; i++) {
    const [x, z, y, width] = points[i - 1];
    const [u, v, h, w] = points[i];
    const d = Math.hypot(u - x, v - z);
    edges.push({
      x,
      z,
      y,
      width,
      d,
      start: length,
      dx: (u - x) / d,
      dz: (v - z) / d,
      grade: (h - y) / d,
      taper: (w - width) / d,
    });
    length += d;
  }
  return { edges, length };
}

function playerOn(road, pose) {
  let nearest = Infinity,
    station, side, speed;
  for (const e of road.edges) {
    const x = pose.carX - e.x,
      z = pose.carZ - e.z;
    if (Math.abs(z) > 16) continue;
    const t = clamp(x * e.dx + z * e.dz, 0, e.d);
    const distance = (x - t * e.dx) ** 2 + (z - t * e.dz) ** 2;
    if (distance >= nearest) continue;
    nearest = distance;
    station = e.start + t;
    side = z * e.dx - x * e.dz;
    speed = pose.speed * (Math.sin(pose.carHeading) * e.dx - Math.cos(pose.carHeading) * e.dz);
  }
  if (nearest < Infinity) return { station, side, speed };
}

function position(car, road) {
  const { edges } = road;
  while (car.edge + 1 < edges.length && edges[car.edge + 1].start < car.s) car.edge++;
  const e = edges[car.edge],
    t = car.s - e.start;
  car.dx = e.dx;
  car.dz = e.dz;
  car.width = e.width + t * e.taper;
  car.roadY = e.y + t * e.grade;
  car.roadPitch = Math.atan(e.grade);
  car.side ??= car.lane * 2.42 * clamp((car.width - 3.2) / 2.3, 0, 1);
  car.side = clamp(car.side, railClearance - car.width, car.width - railClearance);
  car.x = e.x + t * e.dx - car.side * e.dz;
  car.z = e.z + t * e.dz + car.side * e.dx;
}

function advance(car, ahead, driver, road, dt) {
  // leave a clear passing lane when the driver is gaining. the narrow ramps
  // merge to a single file, so reserve longitudinal space even across lanes.
  const split = clamp((car.width - 3.2) / 2.3, 0, 1);
  let offset = car.lane * 2.42 * split;
  let gap = ahead - car.s - 7;
  if (driver) {
    const d = driver.station - car.s;
    const closing = driver.speed - car.speed;
    if (Math.abs(d) < 14 || (d < 0 && closing > 0 && d > -14 - closing * 2.6)) {
      // commit to the pass once alongside instead of steering back across the driver.
      if (!car.yieldSide || Math.abs(d) > 8) {
        if (Math.abs(driver.side) > 0.07) car.yieldSide = -Math.sign(driver.side);
        else car.yieldSide ||= car.lane;
      }
      offset = car.yieldSide * Math.min(2.65, car.width - railClearance);
    } else car.yieldSide = 0;
    if (d > 0 && Math.abs(driver.side - car.side) < 2.28) gap = Math.min(gap, d - 5.4);
  }
  car.indicator = Math.abs(offset - car.side) > 0.64 ? Math.sign(offset - car.side) : 0;
  const step = dt * (driver && Math.abs(driver.station - car.s) < 25 ? 6.2 : 3.9);
  car.side += clamp(offset - car.side, -step, step);
  const target = clamp(gap / 0.78, 0, car.cruise - (1 - split) * 4);
  car.speed += clamp(target - car.speed, -8 * dt, 2.8 * dt);
  if (dt > 0) car.speed = Math.min(car.speed, Math.max(0, gap / dt));
  car.braking = target < car.speed - 0.5 || car.speed < 0.3;
  car.s += car.speed * dt;
  position(car, road);
}

export function gardinerFlow(capacity, lanes = carriageways) {
  const random = randomStream(49302);
  function spawn(road, s) {
    const lane = random() < 0.48 ? -1 : 1;
    const cruise = 20 + 6 * random();
    const car = { lane, cruise, s, edge: 0, speed: cruise, style: Math.floor(24 * random()) };
    position(car, road);
    return car;
  }
  const roads = lanes.map((points) => {
    const road = ribbon(points);
    road.cars = [];
    for (let s = 20; s < road.length; s += 21 + 17 * random()) road.cars.push(spawn(road, s));
    return road;
  });
  const visible = [];
  return function update(pose, dt, flight) {
    visible.length = 0;
    const { x, z } = flight || pose;
    const radius = flight ? 380 : pose.carriageway ? 310 : 165;
    for (const [i, road] of roads.entries()) {
      const { cars, length } = road;
      const player = !flight && pose.carriageway === i + 1 && playerOn(road, pose);
      for (let j = cars.length - 1; j >= 0; j--) {
        const car = cars[j];
        advance(car, cars[j + 1]?.s ?? Infinity, player, road, dt);
        if (car.s >= length) {
          cars.pop();
          continue;
        }
        car.distance = (car.x - x) ** 2 + (car.z - z) ** 2;
        if (car.distance < radius ** 2) visible.push(car);
      }
      // never introduce a car directly beneath the player entering a ramp.
      if ((!cars.length || cars[0].s >= 29) && !(player && player.station < 9))
        cars.unshift(spawn(road, 0));
    }
    if (visible.length > capacity) {
      visible.sort((a, b) => a.distance - b.distance);
      visible.length = capacity;
    }
    return visible;
  };
}
