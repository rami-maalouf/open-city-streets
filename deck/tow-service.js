// a car breaks down on the rails of queen street, and the 501 waits behind it. a truck pulls it
// away when the player calls one, or some minutes later when nobody does.
import { separation } from "./rail-service.js";
import { bystander } from "./foot-traffic.js";
import { chassis } from "./vehicle-data.js";

// stops with straight rails, no street under the streetcar that waits and room in front of the car.
export const places = ["Peter St", "John St", "Soho St", "Augusta Ave", "Jarvis St", "Sherbourne St"];
const beforeStop = 14;
// the truck enters the street so far behind the car, parks so far in front of it and backs up to it.
const approach = 260;
const ahead = 17.5;
const hook = chassis.trail.halfLength + 0.45;
const arm = chassis.sedan.halfLength + 0.45;
// it leaves the rails behind the next crossing.
const exit = [62, 82];
// metres between the two tracks of queen street, and from the kerb to the middle of its lane.
const tracks = 3.3;
const curb = 2;
const tilt = 0.12;
const patience = 240;

const smooth = (s, a, b) => {
  const t = Math.max(0, Math.min(1, (s - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// how far a thing lies along a direction, and to the left of it.
const from = (o, p) => {
  const u = p.x - o.x,
    v = p.z - o.z;
  return [u * o.dx + v * o.dz, u * o.dz - v * o.dx];
};
// the same along the rails, which bend a little. s is a place near by.
function locate(line, s, p) {
  for (let i = 0; i < 3; i++) s += from(line.sample(s), p)[0];
  return [s, from(line.sample(s), p)[1]];
}

export function towService({ lines, fleet }, flow, crowd) {
  let call = null,
    last,
    quiet = 75;

  // the nearest place out of sight, with a streetcar on its way and none in the way.
  function choose(player) {
    let best;
    for (const line of lines) {
      if (line.route !== "501") continue;
      for (const [at, stop, kerb] of line.stops) {
        const [street, name] = stop.split(" at ");
        if (!places.includes(name) || name === last || !street.startsWith("Queen")) continue;
        const s = at - beforeStop,
          spot = line.sample(s),
          away = separation(spot, player);
        if (away < 140 || away > 1500 || away > best?.away) continue;
        if (fleet.some((tram) => separation(tram.position, spot) < 45)) continue;
        if (!fleet.some((tram) => tram.line === line && tram.s < s - 45 && tram.s > s - 450)) continue;
        best = { line, name, street, s, spot, kerb, away, lane: kerb - curb };
      }
    }
    return best;
  }

  function begin(place) {
    const { spot, kerb } = place;
    const car = { id: -1, style: 1, s: 0, speed: 0, still: 0, hazard: true };
    // the driver stands on the pavement beside the car and looks at it.
    const driver = bystander(
      spot.x - spot.dz * (kerb + 0.9) + spot.dx,
      spot.z + spot.dx * (kerb + 0.9) + spot.dz,
      spot.dz,
      -spot.dx,
      0x35a7c1,
    );
    call = { ...place, state: "stalled", age: 0, tilt, car, driver };
    driver.ask = "Check on the driver";
    driver.talk = talk;
    rest();
    flow.enter(car);
    crowd.push(driver);
  }

  function talk() {
    const { driver, state } = call;
    if (state === "clear")
      return `There goes the ${call.tram?.line.route ?? "tow truck"}. ${call.called ? "Thank you for stopping!" : "That took a while."}`;
    if (call.sent) return "The truck is on its way. I feel bad for everyone on that streetcar.";
    if (driver.ask === "Call a tow") {
      send(6);
      call.called = true;
      return "Thank you! They say a truck is around the corner.";
    }
    driver.ask = "Call a tow";
    return "It just died, right here on the rails. I can’t move it on my own.";
  }

  function send(delay) {
    if (!call || call.sent) return;
    call.sent = true;
    call.delay = delay;
    delete call.driver.ask;
  }

  // the car stays where it stopped, a little askew until the truck has it on the hook.
  function rest() {
    const { car, spot } = call,
      c = Math.cos(call.tilt),
      s = Math.sin(call.tilt);
    Object.assign(car, { x: spot.x, z: spot.z, dx: spot.dx * c + spot.dz * s, dz: spot.dz * c - spot.dx * s });
  }

  // the truck comes in at the end of the street that is farther from the player. it follows the rails
  // at its own distance from them, so it finds its way also where no street is loaded.
  function enter(player) {
    const { lane, line, s } = call,
      [far, near] = [approach, approach - 100].map((d) => separation(line.sample(s - d), player));
    const path = {
      length: line.length,
      right: () => lane,
      at(d) {
        const { x, z, dx, dz } = line.sample(d),
          right = path.right(d);
        return { x: x - dz * right, z: z + dx * right, dx, dz, width: 2 * tracks };
      },
      maintain() {},
    };
    // streetcars leave it room to turn out over the rails and in again.
    call.truck = { id: -2, style: 3, beacon: true, room: 22, path, s: s - approach + (far > near ? 0 : 100), free: 10, speed: 8, still: 0 };
    call.state = "coming";
    call.driver.busy = true;
    flow.enter(call.truck);
  }

  // metres from a streetcar on these rails to the car, also when it belongs to another route.
  function distance({ position }) {
    const { line, s, spot } = call;
    if (position.dx * spot.dx + position.dz * spot.dz < 0.9 || separation(position, spot) > 170) return Infinity;
    const [at, left] = locate(line, s, position);
    return at < s && Math.abs(left) < 1 ? s - at : Infinity;
  }

  // the end of everything that stands between the truck and the car.
  function queue(player) {
    const { line, s, lane, truck } = call;
    let end = s - 3;
    // a streetcar behind the truck stays there.
    for (const tram of fleet) {
      const at = s - distance(tram);
      if (at + 13 > truck.s) end = Math.min(end, at - 16);
    }
    const own = { x: player.carX, z: player.carZ, speed: 0 };
    for (const car of [own, ...flow.fleet]) {
      if (car.speed > 1.5) continue;
      const [at, left] = locate(line, truck.s, car);
      if (left < 2.4 && left > -lane - 2.4 && at > truck.s + 3) end = Math.min(end, at - 3);
    }
    return end;
  }

  // the way past the queue lies on the other track, so no streetcar may come there.
  function open() {
    const { spot, truck } = call,
      [back] = from(spot, truck);
    return fleet.every(({ position }) => {
      const [along, aside] = from(spot, position);
      return position.dx * spot.dx + position.dz * spot.dz > -0.5 || Math.abs(aside) > 12 || along < back - 25 || along > 200;
    });
  }

  const step = {
    coming(player) {
      const { truck, lane, s } = call,
        end = queue(player),
        gate = end - 32;
      truck.stop = Math.max(truck.s, gate);
      // it needs room to pull out, and takes less of it when it is stuck behind a car.
      if (truck.s < gate - 10 || end - truck.s < (truck.still > 20 ? 5 : 14) || call.inTheWay || !open()) return;
      const start = truck.s + 2;
      truck.path.right = (d) => {
        const out = smooth(d, start, end - 1),
          back = smooth(d, s + 3.5, s + 16);
        return lane * (1 - out) - tracks * out * (1 - back);
      };
      truck.free = 6.5;
      truck.stop = s + ahead;
      call.state = "passing";
    },
    passing() {
      const { truck, lane, s } = call;
      if (truck.stop - truck.s > 0.2 || truck.speed > 0.05) return;
      truck.path.right = (d) => lane * smooth(d, s + exit[0], s + exit[1]);
      truck.free = 0;
      delete truck.room;
      call.state = "backing";
    },
    backing(player, dt) {
      const { truck, s } = call,
        left = truck.s - s - hook - arm;
      // nobody may stand between the truck and the car.
      const [along, aside] = from(truck, player);
      if (along < 0 && along > -9 && Math.abs(aside) < 1.6) return;
      truck.s -= Math.min(left, dt * Math.min(1.5, 0.15 + left));
      if (left < 0.01) call.state = "hooking";
    },
    hooking(_, dt) {
      const { truck, car } = call;
      call.tilt -= dt * tilt * 0.25;
      if (call.tilt > 0) return;
      call.tilt = 0;
      rest();
      truck.load = { car, x: car.x, z: car.z, hook, arm };
      delete truck.stop;
      truck.free = 6;
      call.state = "leaving";
    },
    leaving() {
      const { truck, s, tram } = call;
      if (tram ? tram.jam > 0 : truck.s < s + exit[1] + hook + arm) return;
      truck.free = 11;
      call.state = "clear";
      call.age = 0;
    },
    clear() {
      // the driver watches the truck, and has time again when the news is some seconds old.
      call.driver.busy = call.age < 9;
    },
  };

  function leave(list, thing) {
    const i = list.indexOf(thing);
    if (i >= 0) list.splice(i, 1);
  }
  function end(pause) {
    for (const thing of [call.car, call.truck]) leave(flow.guests, thing);
    leave(crowd, call.driver);
    last = call.name;
    call = null;
    quiet = pause;
  }

  return {
    get call() {
      return call;
    },
    // the city takes care of it without the player.
    decline() {
      send(12);
      if (call) call.declined = true;
    },
    // free is false while a race, a flight or a visit has the streets.
    update(dt, player, free) {
      if (!free) {
        if (call) end(60);
        return;
      }
      if (!call) {
        quiet -= dt;
        if (quiet > 0) return;
        const place = choose(player);
        quiet = 5;
        if (place) begin(place);
        return;
      }
      call.age += dt;
      call.away = separation(call.spot, player);
      call.tram ??= fleet.find((tram) => tram.jam > 2 && distance(tram) < 30);
      // their own car on one of the two tracks keeps the truck away.
      const [along, aside] = from(call.spot, { x: player.carX, z: player.carZ });
      call.inTheWay = along > -80 && along < 45 && aside > -2.2 && aside < tracks + 2.2 && !["leaving", "clear"].includes(call.state);
      if (call.inTheWay && call.sent) call.blocked = true;
      const { truck } = call;
      if (!truck?.load) rest();
      if (!truck) {
        if (call.age > patience || call.away > 900) send(0);
        if (call.sent && (call.delay -= dt) <= 0) enter(player);
        return;
      }
      step[call.state](player, dt);
      truck.works = Math.abs(truck.path.right(truck.s) - call.lane) > 0.1;
      // out of sight the city goes on without them, first without the truck and then without the driver.
      if (!call.gone && separation(truck, player) < 170 && truck.path.length - truck.s > 12) return;
      if (call.state === "clear" && !call.gone) {
        call.gone = true;
        for (const thing of [truck, call.car]) leave(flow.guests, thing);
      }
      if (call.away > 60 && (call.gone || truck.still > 45)) end(call.declined ? 900 : 360);
    },
  };
}
