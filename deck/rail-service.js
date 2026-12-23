// local axes point south (+x) and west (+z). distances are metres along the rails.
export const corridors = {
  501: ["Queen", "John St"],
  504: ["King", "Blue Jays Way"],
  505: ["Dundas", "Yonge St"],
  506: ["Carlton", "College Station"],
  509: ["Harbourfront", "Rees St"],
  510: ["Spadina", "Bremner Blvd"],
  511: ["Bathurst", "College St"],
  512: ["St Clair", "Avenue Rd"],
};
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
export const separation = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function serviceLine({ route, destination, points, stops }) {
  const spans = [0];
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i],
      [a, b] = points[i - 1];
    spans.push(spans[i - 1] + Math.hypot(x - a, z - b));
  }
  const length = spans.at(-1);
  function sample(s) {
    let lo = 0,
      hi = spans.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (spans[m] < s) lo = m;
      else hi = m;
    }
    const [x, z, y] = points[lo],
      [u, v, h] = points[hi],
      w = spans[hi] - spans[lo];
    const dx = (u - x) / w,
      dz = (v - z) / w,
      offset = s - spans[lo];
    return { x: x + dx * offset, z: z + dz * offset, y: y + (h - y) * clamp(offset / w, 0, 1), dx, dz };
  }
  const anchor = stops.findIndex((stop) => stop[1].includes(corridors[route][1]));
  return {
    route,
    destination,
    points,
    stops,
    length,
    sample,
    anchor: anchor < 0 ? Math.floor(stops.length / 2) : anchor,
  };
}

export function depart(line, number, distance) {
  const car = { line, number, speed: 6, doors: 0, dwell: 0, braking: false, signal: 0, jam: 0 };
  car.sample = (offset) => line.sample(car.s + offset);
  place(car, distance);
  return car;
}
function place(car, distance) {
  car.s = distance;
  car.next = car.line.stops.findIndex((stop) => stop[0] >= distance - 0.01);
  if (car.next === -1) car.next = car.line.stops.length;
  car.position = car.sample(0);
  car.dwell = 0;
  car.doors = 0;
  car.jam = 0;
  car.speed = 6;
}
const stopTime = 10;
export function callAt(car, index) {
  place(car, car.line.stops[index][0]);
  car.next = index;
  car.speed = 0;
  car.dwell = stopTime;
}
function ahead(car, point, clearance) {
  const { x, z, dx, dz } = car.front;
  const u = point.x - x,
    v = point.z - z;
  const longitudinal = u * dx + v * dz,
    lateral = Math.abs(u * dz - v * dx);
  if (longitudinal < -0.4 || longitudinal > 45 || lateral > 1.32 + clearance) return Infinity;
  // project onto the actual track through curves to avoid stopping for parked cars.
  if (longitudinal > 7) {
    const path = car.sample(15.1 + longitudinal);
    if (separation(path, point) > 1.42 + clearance) return Infinity;
  }
  return Math.max(0, longitudinal - clearance - 1.6);
}
export function advance(car, dt, block = Infinity) {
  const { line } = car;
  car.ring = false;
  if (car.dwell > 0) {
    car.dwell = Math.max(0, car.dwell - dt);
    car.doors = clamp(Math.min((stopTime - car.dwell - 0.3) / 0.85, (car.dwell - 0.85) / 0.85), 0, 1);
    if (!car.dwell) {
      car.next++;
      car.ring = true;
    }
    return;
  }
  const stop = line.stops[car.next];
  const gap = stop ? stop[0] - car.s : Infinity;
  const a = car.sample(11),
    b = car.sample(29);
  const corner = clamp(a.dx * b.dx + a.dz * b.dz, 0, 1);
  const cruise = 3.25 + 8.55 * corner ** 6;
  const target = Math.min(cruise, Math.sqrt(2.65 * Math.max(0, Math.min(block, gap))));
  car.braking = target < car.speed - 0.04;
  car.speed += clamp(target - car.speed, -2.9 * dt, 1.14 * dt);
  const step = car.speed * dt;
  if (block < step) car.speed = 0;
  car.s += Math.min(step, block);
  if (gap <= Math.min(step, block) + 0.015) callAt(car, car.next);
  if (car.s > line.length + 18) place(car, -18);
  car.position = car.sample(0);
}
export function railService(services) {
  const lines = services.map(serviceLine),
    fleet = [];
  for (const [i, line] of lines.entries()) {
    const n = Math.max(2, Math.round(line.length / 910));
    const interval = line.length / n;
    for (let j = 0; j < n; j++) {
      for (let trial = 0; trial < 10; trial++) {
        const offset =
          (line.stops[line.anchor][0] + interval * (j + (i % 2 ? 0.52 : 0) + trial / 10)) % line.length;
        const candidate = line.sample(offset);
        if (fleet.some((v) => separation(v.position, candidate) < 55)) continue;
        fleet.push(depart(line, 4400 + fleet.length, offset));
        break;
      }
    }
  }
  let focus = null,
    guests = [];
  function board(index) {
    const line = lines[index];
    const cars = fleet.filter((car) => car.line === line);
    // each stop has its own nearest vehicle. the opposite platform can be occupied.
    for (let i = 0; i < line.stops.length; i++) {
      const stop = (line.anchor + i) % line.stops.length,
        at = line.stops[stop][0],
        location = line.sample(at);
      const nearest = cars.sort((a, b) => Math.abs(a.s - at) - Math.abs(b.s - at))[0];
      if (!i) focus = nearest;
      const occupied = fleet.some((v) => {
        if (v === nearest || separation(v.position, location) >= 38) return false;
        return v.position.dx * location.dx + v.position.dz * location.dz > -0.5;
      });
      if (!occupied && !guests.some((v) => separation(v, location) < 38)) {
        callAt(nearest, stop);
        focus = nearest;
        break;
      }
    }
    return focus;
  }
  function update(dt, pose, traffic, people) {
    guests = traffic?.guests ?? [];
    for (const car of fleet) car.front = car.sample(15.1);
    for (const car of fleet) {
      const { front } = car;
      const near = separation(front, pose) < 210;
      let block = Infinity,
        inWay = Infinity;
      if (near) {
        const light = traffic?.signal(front.x, front.z, front.dx, front.dz) ?? Infinity;
        // finish serving a stop just before the intersection when the light is red.
        const gap = car.line.stops[car.next]?.[0] - car.s;
        if (Number.isFinite(light) && !(gap > 0 && gap < light + 3)) block = light;
        if (!pose.spectating) inWay = ahead(car, pose, pose.walking ? 0.28 : 1.15);
        // a player on foot may have left the car on the rails.
        if (!pose.spectating && pose.walking && pose.carX !== undefined)
          inWay = Math.min(inWay, ahead(car, { x: pose.carX, z: pose.carZ }, 1.15));
        for (const person of people ?? [])
          if (person.path?.crossing) block = Math.min(block, ahead(car, person, 0.24));
      }
      // a car that broke down stops them in the whole city, other traffic only around the player.
      // a truck that needs room to turn stands beside the rails, and a streetcar lets it go first.
      for (const vehicle of (near && traffic?.obstacles) || guests)
        inWay = Math.min(inWay, ahead(car, vehicle, vehicle.room ? 3 : (vehicle.radius ?? 2.1)) - (vehicle.room ?? 0));
      for (const other of fleet) {
        if (
          car === other ||
          Math.abs(other.position.x - front.x) > 65 ||
          Math.abs(other.position.z - front.z) > 65
        )
          continue;
        const alignment = other.position.dx * front.dx + other.position.dz * front.dz;
        if (alignment < -0.5) continue;
        if (alignment < 0.65 && other.number > car.number) continue;
        for (let s = -14; s <= 14; s += 3.5) block = Math.min(block, ahead(car, other.sample(s), 1.3));
      }
      // an operator who has to wait rings the bell, and starts with another ring on free rails.
      if (car.jam > 2 && inWay < 40) inWay = 0;
      advance(car, dt, Math.max(0, Math.min(block, inWay)));
      const jam = inWay < 1 && car.speed < 0.1 && !car.dwell ? car.jam + dt : 0;
      if (jam > 2 !== car.jam > 2) car.ring = true;
      car.jam = jam;
    }
    if (focus && focus.s > focus.line.length - 22) board(lines.indexOf(focus.line) ^ 1);
  }
  return {
    lines,
    fleet,
    board,
    leave() {
      focus = null;
    },
    get focus() {
      return focus;
    },
    update,
  };
}
