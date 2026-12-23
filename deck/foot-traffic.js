// each walker has a stable route seed. simulate the blocks around the player,
// rebuilding the distant walkers from their own movement clocks on re-entry.
import { after, clamp, clockOf, crowd, mix, ramp, sample, section } from "./errands.js";
import { place } from "./location.js";
import { held, turn } from "./traffic-flow.js";
import { carSweep, rejoin, strike, tumble } from "./walker-impacts.js";

// react to a moving car that comes closer: wait on the near kerb, hurry out of the crossing or
// lean away on the pavement. a traffic light holds people too, and hurries whoever it leaves in
// the street.
function move(p, driver, dt, player, times) {
  const { carX, carZ, carHeading } = driver;
  const dx = p.x - carX,
    dz = p.z - carZ;
  const speed = driver.walking ? 0 : driver.speed;
  const approach = (dx * Math.sin(carHeading) - dz * Math.cos(carHeading)) * Math.sign(speed);
  const across = dx * Math.cos(carHeading) + dz * Math.sin(carHeading);
  const alert =
    Math.abs(speed) > 1 && approach > 0 && approach < 4 + Math.abs(speed) * 1.65 && Math.abs(across) < 3.8;
  const gap = dx * dx + dz * dz;
  const leg = p.legs[p.leg], way = leg.next, { crossing } = p.path;
  // metres to the street that they are about to cross, and to its other side.
  const near = leg.street ? (way > 0 ? crossing[0] - p.s : p.s - crossing[1]) : Infinity;
  const far = leg.street ? near + crossing[1] - crossing[0] : Infinity;
  const street = near < 0.2 && far > -0.2, onCurb = !street && near > 0 && near < 2.4;
  const cross = street || onCurb;
  let hold = alert && onCurb, pace = alert ? 1.6 : 1;
  // also wait when a stopped car is blocking the next step.
  if (gap < 10 && dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) < 0) hold = true;
  if (cross && p.light !== null) {
    const left = turn - held - after(times.seconds + p.light - held, turn), needs = far / p.speed;
    if (onCurb) hold ||= needs > 1.25 * left;
    else if (needs > left) pace = Math.max(pace, clamp(needs / Math.max(0.1, left), 1, 1.9));
  }
  const target = hold ? 0 : pace;
  const side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
  let sidestep = alert && !cross ? (0.53 * Math.sign(side) - p.lane) * way : 0, stop = false;
  if (player && p.moving) {
    const x = player.x - p.x, z = player.z - p.z;
    if (x * x + z * z < 6.25) {
      const ahead = x * Math.sin(p.yaw) + z * Math.cos(p.yaw);
      // measure from the original lane, so taking a step doesn't flip the
      // choice of passing side. favour the centre of the path when head-on.
      const across = x * Math.cos(p.yaw) - z * Math.sin(p.yaw);
      const lane = across + p.dodge * way;
      if (ahead > -1.65 && Math.abs(lane) < 0.87) {
        const offset = p.aside * way, room = cross ? 2.2 : 0.7;
        const pass = Math.sign(lane + offset) || Math.sign(p.lane);
        const aim = clamp(lane + offset - pass * 0.87, -room, room);
        const blend = ramp(Math.min((2.4 - ahead) / 1.4, (ahead + 1.65) / 1.15));
        sidestep = (aim - offset) * way * blend;
        stop = ahead > 0 && ahead < 1 && Math.abs(across) < 0.65;
      }
    }
  }
  p.pace = mix(p.pace, stop ? 0 : target, Math.min(1, dt * 12));
  if (leg.way || !crossing) p.phase = (p.phase + dt * p.pace) % p.cycle;
  else {
    // the clock of the light counts, not their own. whoever was held up makes up for it
    // while they would stand, and whoever comes a whole light late takes the next one.
    let late = after(clockOf(p, times) - p.phase + turn / 2, p.cycle) - turn / 2;
    if (late > turn) {
      p.due += turn;
      late -= turn;
    }
    const step = p.phase - leg.since < 0.8 ? Math.min(late, dt) : late;
    p.phase = clamp(p.phase + step, p.phase, leg.until + (hold ? -0.01 : 0.001)) % p.cycle;
  }
  p.dodge = mix(p.dodge, sidestep, Math.min(1, dt * 6));
  sample(p);
  const moving = p.moving ? p.pace : 0;
  p.walking = mix(p.walking, moving, Math.min(1, dt * 12));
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
  const visible = [];
  let previous, player;
  life.use({
    add(cell) {
      const { paths } = cell;
      if (!paths) return;
      cells.set(cell, Array.from({ length: paths.count }, (_, i) => section(cell, i)));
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
    if (Math.hypot(x - originX, z - originZ) > 12) {
      const near = new Map();
      originX = x;
      originZ = z;
      for (const sections of cells.values())
        for (const s of sections) {
          if (Math.hypot(x - s.x, z - s.z) > 175) continue;
          near.set(s, active.get(s) ?? crowd(s, times));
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
            move(p, pose, dt, player, times);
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
    if (player) clearPlayer(visible, player);
    return visible;
  }
  update.greeting = null;
  update.canGreet = (p) => {
    if (!player || !p?.path || p.fall || p.returnTo || (player.x - p.x) ** 2 + (player.z - p.z) ** 2 > 49)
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
function giveSpace(people, greeting) {
  for (let i = 1; i < people.length; i++) {
    const a = people[i];
    if (a.fall) continue;
    for (let j = 0; j < i; j++) {
      const b = people[j];
      if (b.fall) continue;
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
