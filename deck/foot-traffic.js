// each walker has a stable route seed. simulate the blocks around the player,
// rebuilding the distant walkers from their own movement clocks on re-entry.
import { after, clamp, clockOf, crowd, meetings, mix, ramp, sample, section } from "./errands.js";
import { place } from "./location.js";
import { held, turn } from "./traffic-flow.js";
import { carSweep, rejoin, strike, tumble } from "./walker-impacts.js";

// metres from the middle of a car to somebody who has made room for it.
const berth = 1.75;

// out of the way of a car, to the side where they are or to the one without a wall. everybody
// needs a moment to notice it.
function escape(p, across, { carHeading }, dt, clearance) {
  const rush = Math.min(3.4, 12 * (p.alarm - 0.25 - (p.style % 64) / 80));
  if (rush <= 0 || Math.abs(across) >= berth) return;
  const side = Math.sign(Math.abs(across) > 0.3 ? across : -Math.sin(p.yaw + carHeading)) || 1;
  for (const way of [side, -side]) {
    const x = way * Math.cos(carHeading), z = way * Math.sin(carHeading), far = Math.abs(way * berth - across);
    if (clearance && clearance(p.x, p.z, x, z, far) < far) continue;
    p.offX += x * Math.min(far, rush * dt);
    p.offZ += z * Math.min(far, rush * dt);
    return;
  }
}

// how far to step aside for the player who comes along, and if they stop for a moment. the
// player needs little room, and a car is wide and deep.
function pass(p, thing, way, room, wide = 0.87, deep = 0) {
  const x = thing.x - p.x, z = thing.z - p.z, s = Math.sin(p.yaw - p.turned), c = Math.cos(p.yaw - p.turned);
  if (!p.moving || Math.hypot(x, z) >= 1.7 + wide + deep) return;
  const ahead = x * s + z * c;
  // measure from the original lane, so taking a step doesn't flip the
  // choice of passing side. favour the centre of the path when head-on,
  // and the side where they walk when the centre itself is blocked.
  const across = x * c - z * s;
  const lane = across + p.dodge * way;
  if (ahead <= -1.65 - deep || Math.abs(lane) >= wide) return;
  const offset = p.aside * way;
  const side = Math.sign(Math.abs(lane + offset) > 0.08 * wide ? lane + offset : -offset) || 1;
  const aim = clamp(lane + offset - side * wide, -room, room), far = Math.max(1.4, Math.abs(aim - offset));
  const blend = ramp(Math.min((1 + deep + far - ahead) / far, (ahead + 1.65 + deep) / 1.15));
  return { aside: (aim - offset) * way * blend, stop: ahead > 0 && ahead < 1 + deep && Math.abs(across) < wide - 0.22 };
}

// around a car that stands in the way. seen from their path it is as wide as it is turned.
function around(p, { carX: x, carZ: z, carHeading }, way, cross) {
  const s = Math.abs(Math.sin(carHeading + p.yaw - p.turned)), c = Math.abs(Math.cos(carHeading + p.yaw - p.turned));
  return pass(p, { x, z }, way, cross ? 5 : 0.7, 2.3 * s + 0.95 * c + 0.6, 2.3 * c + 0.95 * s);
}

// the clock of the light counts, not their own. whoever was held up makes up for it while
// they would stand, and whoever comes a whole light late takes the next one.
function waitFor(p, times, hold, dt) {
  const { since, until } = p.legs[p.leg];
  let late = after(clockOf(p, times) - p.phase + turn / 2, p.cycle) - turn / 2;
  if (late > turn) {
    p.due += turn;
    late -= turn;
  }
  const step = p.phase - since < 0.8 ? Math.min(late, dt) : late;
  p.phase = clamp(p.phase + step, p.phase, until + (hold ? -0.01 : 0.001)) % p.cycle;
}

// whoever steps aside turns with the step, and goes backwards if it leads there.
function turnWith(p, way, { dodge, offX, offZ }, dt) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw), vx = (p.offX - offX) / (dt || 1), vz = (p.offZ - offZ) / (dt || 1);
  const ahead = vx * s + vz * c + (p.moving ? p.pace * p.speed : 0);
  const beside = vx * c - vz * s + clamp((way * (p.dodge - dodge)) / (dt || 1), -1, 1);
  p.back = ahead < -0.3;
  p.turned = mix(p.turned, p.back ? 0 : clamp(Math.atan2(beside, Math.max(0.5, ahead)), -1.3, 1.3), Math.min(1, dt * 10));
  p.yaw += p.turned;
  p.walking = mix(p.walking, Math.max(p.moving ? p.pace : 0, Math.hypot(vx, vz) / 1.4), Math.min(1, dt * 12));
}

// react to a moving car that comes closer: wait on the near kerb, hurry out of the crossing,
// lean away on the pavement or jump aside. a traffic light holds people too, and hurries
// whoever it leaves in the street.
function move(p, driver, dt, player, times, clearance) {
  const { carX, carZ, carHeading } = driver;
  const dx = p.x - carX,
    dz = p.z - carZ;
  const speed = driver.walking ? 0 : driver.speed;
  const approach = (dx * Math.sin(carHeading) - dz * Math.cos(carHeading)) * Math.sign(speed);
  const across = dx * Math.cos(carHeading) + dz * Math.sin(carHeading);
  // until its other end has passed too.
  const alert =
    Math.abs(speed) > 1 && approach > -3 && approach < Math.min(26, 4 + Math.abs(speed) * 1.65) && Math.abs(across) < 3.8;
  const gap = dx * dx + dz * dz;
  const leg = p.legs[p.leg], way = leg.next, { crossing } = p.path;
  // metres to the street that they are about to cross, and to its other side.
  const near = leg.street ? (way > 0 ? crossing[0] - p.s : p.s - crossing[1]) : Infinity;
  const far = leg.street ? near + crossing[1] - crossing[0] : Infinity;
  const street = near < 0.2 && far > -0.2, onCurb = !street && near > 0 && near < 2.4;
  const cross = street || onCurb;
  let hold = alert && onCurb, pace = alert ? 1.6 : 1;
  if (cross && p.light !== null) {
    const left = turn - held - after(times.seconds + p.light - held, turn), needs = far / p.speed;
    if (onCurb) hold ||= needs > 1.25 * left;
    else if (needs > left) pace = Math.max(pace, clamp(needs / Math.max(0.1, left), 1, 1.9));
  }
  const target = hold ? 0 : pace;
  const side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
  const lean = alert && !cross ? (0.53 * Math.sign(side) - p.lane) * way : 0;
  const { aside, stop } = (Math.abs(speed) <= 1 && gap < 64 && around(p, driver, way, cross)) ||
    (player && pass(p, player, way, cross ? 2.2 : 0.7)) || { aside: lean };
  p.pace = mix(p.pace, stop ? 0 : target, Math.min(1, dt * 12));
  if (leg.way || !crossing) p.phase = (p.phase + dt * p.pace) % p.cycle;
  else waitFor(p, times, hold, dt);
  const before = { dodge: p.dodge, offX: p.offX, offZ: p.offZ };
  p.dodge = mix(p.dodge, aside, Math.min(1, dt * 6));
  p.alarm = alert ? p.alarm + dt : 0;
  if (alert) escape(p, across, driver, dt, clearance);
  else if (p.offX || p.offZ) {
    const back = Math.max(0, 1 - (1.2 * dt) / Math.hypot(p.offX, p.offZ));
    p.offX *= back;
    p.offZ *= back;
  }
  sample(p);
  turnWith(p, way, before, dt);
  // a look to both sides right before they step into the street.
  const soon = onCurb && !leg.way ? leg.until - p.phase : 0;
  const glance = alert ? -0.68 * Math.sign(side) : soon > 0.02 && soon < 1.8 ? Math.sign(soon - 0.9) * 0.7 : 0;
  p.look = mix(p.look || 0, glance, Math.min(1, dt * 5));
}

// hold the route clock while talking and turn back before stepping off.
// the head leads the shoulders through the shorter arc in both directions.
function respond(p, player, dt) {
  const reply = p.reply;
  p.x = reply.x;
  p.z = reply.z;
  const target = player ? Math.atan2(player.x - p.x, player.z - p.z) : reply.yaw;
  const delta = Math.atan2(Math.sin(target - p.yaw), Math.cos(target - p.yaw));
  p.yaw += clamp(delta * (1 - Math.exp(-10 * dt)), -5.8 * dt, 5.8 * dt);
  p.look = mix(p.look, clamp(delta, -0.64, 0.64), 1 - Math.exp(-14 * dt));
  p.moving = false;
  p.pace = 0;
  p.walking *= Math.exp(-13 * dt);
  reply.age += dt;
  reply.weight = ramp(reply.weight + (player ? 1 : -1) * dt * 4);
  if (!player && !reply.weight && Math.abs(delta) < 0.035) p.reply = null;
}

export function footTraffic(life, ground = () => 0, clearance) {
  const cells = new Map();
  let clock = 0,
    active = new Map(),
    originX = Infinity,
    originZ = Infinity;
  const visible = [],
    guests = [],
    met = new WeakSet();
  let previous, player, version;
  // true if somebody gets from the route to this place without a wall, a tree or a kerb between.
  const room = (x, z, dx, dz, far) =>
    (!clearance || clearance(x, z, dx, dz, far) >= far) && ground(x + dx * far, z + dz * far) > 0.1;
  life.use({
    add(cell) {
      const { paths } = cell;
      if (!paths) return;
      cells.set(cell, Array.from({ length: paths.count }, (_, i) => section(paths, i)));
      originX = Infinity;
    },
    remove: (cell) => { cells.delete(cell); },
  });
  // seconds is the clock of the traffic lights.
  function update(pose, dt, flight, hour = 14, seconds = clock + dt) {
    clock += dt;
    const times = { clock, seconds };
    visible.length = 0;
    const street = !flight && !pose.replay && !pose.spectating && !pose.room &&
      !pose.carriageway && !(pose.roadY > 0.3);
    const car = street && !pose.walking ? pose : null;
    player = street && pose.walking ? pose : null;
    if (update.greeting && !update.canGreet(update.greeting)) update.greet(null);
    const sweep = carSweep(previous, car, dt);
    previous = car && { carX: car.carX, carZ: car.carZ, carHeading: car.carHeading, speed: car.speed };
    if (flight && flight.y > 85) return visible;
    const { x, z } = flight || pose;
    if (Math.hypot(x - originX, z - originZ) > 12 || version !== ground.version) {
      const near = new Map([["guests", guests]]);
      originX = x;
      originZ = z;
      version = ground.version;
      for (const sections of cells.values())
        for (const s of sections) {
          if (Math.hypot(x - s.x, z - s.z) > 175) continue;
          const people = active.get(s) ?? crowd(s, times, life);
          near.set(s, people);
          // the scenery knows how wide a pavement is, and may come after the people.
          if (met.has(people) || s.path.crossing || !(ground(s.x, s.z) > 0.1)) continue;
          met.add(people);
          people.push(...meetings(s, room));
        }
      active = near;
    }
    const density =
      place.activityAt?.(hour).walking ?? 0.21 + 0.79 * ramp(Math.min((hour - 4) / 4, (24 - hour) / 5));
    for (const people of active.values())
      for (const p of people) {
        if (p.fall) tumble(p, dt, ground, clearance, car);
        else {
          const { x: startX, z: startZ } = p;
          if (p.returnTo) rejoin(p, car, dt, ground);
          else if (p.reply && player) respond(p, p === update.greeting ? player : null, dt);
          else {
            if (p.reply) p.reply = null;
            move(p, pose, dt, player, times, clearance);
          }
          if (!p.returnTo && p.threshold > density) continue;
          if (sweep) strike(p, startX, startZ, sweep);
        }
        const distance2 = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (distance2 > 110 ** 2) continue;
        p.distance2 = distance2;
        visible.push(p);
      }
    if (update.greeting && !visible.includes(update.greeting)) update.greet(null);
    giveSpace(visible, update.greeting);
    if (street && (pose.walking || Math.abs(pose.speed) <= 1)) clearCar(visible, pose);
    if (player) clearPlayer(visible, player);
    return visible;
  }
  update.guests = guests;
  update.greeting = null;
  update.canGreet = (p) => {
    if (!player || !p?.path || p.fall || p.returnTo || p.busy || (player.x - p.x) ** 2 + (player.z - p.z) ** 2 > 49)
      return false;
    const crossing = p.path.crossing;
    return !crossing || !p.moving || p.s < crossing[0] || p.s > crossing[1];
  };
  update.greet = (person) => {
    if (person && (!visible.includes(person) || !update.canGreet(person))) return false;
    if (!player && update.greeting) update.greeting.reply = null;
    if (person && person !== update.greeting) {
      const { x, z, yaw } = person.reply ?? person;
      person.reply = { x, z, yaw, age: 0, weight: 0 };
    }
    update.greeting = person;
    return true;
  };
  update.reset = () => {
    update.greeting = player = null;
    previous = null;
    active.clear();
    visible.length = 0;
    originX = originZ = Infinity;
    clock = 0;
  };
  return update;
}

// people who make room for each other do not step into a car that stands there.
function clearCar(people, { carX, carZ, carHeading }) {
  const s = Math.sin(carHeading), c = Math.cos(carHeading);
  for (const p of people) {
    const dx = p.x - carX, dz = p.z - carZ, along = dx * s - dz * c, across = dx * c + dz * s;
    const deep = 2.5 - Math.abs(along), wide = 1.2 - Math.abs(across);
    if (deep <= 0 || wide <= 0 || p.fall || p.returnTo) continue;
    const [x, z] = wide < deep ? [c * Math.sign(across) * wide, s * Math.sign(across) * wide] : [s * Math.sign(along) * deep, -c * Math.sign(along) * deep];
    p.x += x;
    p.z += z;
  }
}

// a running player can close the last gap faster than a sidestep.
function clearPlayer(people, { x, z, heading = 0 }) {
  for (const p of people) {
    if (p.fall || p.returnTo || p.distance2 > 1.5) continue;
    const dx = p.x - x, dz = p.z - z;
    if (dx * dx + dz * dz >= 0.72 ** 2) continue;
    // move sideways, so a player running straight through a stationary
    // group doesn't pull anyone forward or flip them across the camera.
    const s = Math.sin(heading), c = Math.cos(heading);
    const along = dx * s - dz * c, across = dx * c + dz * s;
    const side = Math.abs(across) < 0.001 ? Math.sign(p.lane) : Math.sign(across);
    const shift = side * Math.sqrt(Math.max(0, 0.72 ** 2 - along * along)) - across;
    p.x += c * shift;
    p.z += s * shift;
    p.distance2 = 0.72 ** 2;
  }
}

// ease apart where paths meet, especially abreast pairs meeting an oncoming
// walker. these local corrections never alter the underlying trip or its clock.
// further away nobody sees them touch.
function giveSpace(crowd, greeting) {
  const people = crowd.filter((p) => !p.fall && p.distance2 < 40 ** 2);
  for (let i = 1; i < people.length; i++) {
    const a = people[i];
    for (let j = 0; j < i; j++) {
      const b = people[j];
      const dx = a.x - b.x,
        dz = a.z - b.z;
      const gap = dx * dx + dz * dz;
      if (gap >= 0.65 * 0.65 || !gap) continue;
      const push = 0.65 / Math.sqrt(gap) - 1;
      const share = a === greeting ? 0 : b === greeting ? 1 : 0.5;
      a.x += dx * push * share;
      a.z += dz * push * share;
      b.x -= dx * push * (1 - share);
      b.z -= dz * push * (1 - share);
    }
  }
}
