import { test, expect, setDefaultTimeout } from "bun:test";
import { places, towService } from "../deck/tow-service.js";
import { trafficFlow, roadNetwork } from "../deck/traffic-flow.js";
import { railService, separation } from "../deck/rail-service.js";
import { footTraffic } from "../deck/foot-traffic.js";
import district from "../deck/district.json";
import streetcars from "../deck/streetcars.json";
import { openLife } from "./pack/life.mjs";

// some of these let the streets run for many minutes, and other work may fill the machine.
setDefaultTimeout(60000);

const { services } = streetcars;
const toronto = { district: { roads: district.roads } };
const away = { x: -900, z: 60, heading: 0, carX: -900, carZ: 60, carHeading: 0, speed: 0, walking: false };

// queen street with its streetcars and its traffic, and a player who can be moved.
function city(player = away, map = toronto) {
  const life = openLife(map),
    rail = railService(services),
    flow = trafficFlow(life, { services }),
    crowd = footTraffic(life),
    tow = towService(rail, flow, crowd.guests),
    pose = { ...player },
    dt = 1 / 20,
    rings = [];
  life.work();
  let time = 0;
  function step() {
    const trams = [];
    rail.update(dt, pose, flow, crowd(pose, dt, null, 14));
    for (const car of rail.fleet) {
      if (car.ring) rings.push({ car, time });
      if (separation(car.position, pose) > 160) continue;
      for (let i = -14.4; i <= 14.5; i += 2.4)
        trams.push({ ...car.sample(i), front: i > 14, sample: car.sample, radius: 1.36, speed: car.speed, doors: car.doors, dwelling: car.dwell > 0, stuck: car.jam > 2 });
    }
    flow.update(pose, dt, null, 14, [], trams);
    tow.update(dt, pose, true);
    time += dt;
  }
  return {
    rail, flow, crowd, tow, pose, rings,
    get time() {
      return time;
    },
    // let the city run until something is true.
    until(what, limit = 400) {
      const end = time + limit;
      while (!what(tow.call)) {
        if (time > end) throw Error("nothing happened for " + limit + " s, the call is " + (tow.call?.state ?? "over"));
        step();
      }
      return tow.call;
    },
    // park some metres in front of the car that broke down and to the right of the rails, and walk to the driver.
    park(ahead, right) {
      const { spot, driver } = tow.call;
      Object.assign(pose, {
        carX: spot.x + spot.dx * ahead - spot.dz * right, carZ: spot.z + spot.dz * ahead + spot.dx * right, carHeading: Math.atan2(spot.dx, -spot.dz),
        x: driver.x + 1.5 * spot.dz, z: driver.z - 1.5 * spot.dx, walking: true,
      });
    },
  };
}

test("each place of a call has straight rails, no street under the streetcar and a lane for the truck", () => {
  const { lines } = railService(services),
    life = openLife(toronto),
    network = roadNetwork(life, services),
    found = [];
  life.work();
  const starts = [...network.starts()];
  for (const line of lines.filter(({ route }) => route === "501"))
    for (const [at, stop, kerb] of line.stops) {
      const name = stop.split(" at ")[1],
        s = at - 14,
        spot = line.sample(s);
      if (!places.includes(name) || !stop.startsWith("Queen")) continue;
      found.push(name);
      const beside = (x, z) => [(x - spot.x) * spot.dx + (z - spot.z) * spot.dz, (x - spot.x) * spot.dz - (z - spot.z) * spot.dx];
      for (let d = -45; d <= 45; d += 5) {
        const p = line.sample(s + d);
        expect(p.dx * spot.dx + p.dz * spot.dz).toBeGreaterThan(0.998);
      }
      // the lanes of other streets start and end beside the place, and the lane of the truck runs through it.
      let lane = Infinity;
      for (const { x, z, edge } of starts) {
        const [along, left] = beside(x, z),
          same = edge.dx * spot.dx + edge.dz * spot.dz;
        if (Math.abs(same) < 0.7) expect(Math.abs(left) < 8 && along > -28 && along < 20).toBe(false);
        if (same > 0.95 && Math.abs(along) < 40) lane = Math.min(lane, Math.abs(left + kerb - 2));
      }
      expect(lane).toBeLessThan(0.7);
    }
  expect(new Set(found)).toEqual(new Set(places));
});

test("the truck finds the car in a street that is not loaded", () => {
  const { until, tow, flow } = city({ ...away, x: 400, carX: 400 }, { district: { roads: [] } });
  const call = until((call) => call);
  expect(call.away).toBeGreaterThan(600);
  tow.decline();
  until((call) => !call, 200);
  expect([call.state, call.tram.jam, flow.guests.length]).toEqual(["clear", 0, 0]);
});

test("the 501 waits behind the car and rings when the tow has cleared the rails", () => {
  const street = city(),
    { until, park, rings, flow, crowd } = street;
  const call = until((call) => call?.tram);
  expect(call.name).toBe("Peter St");
  expect(separation(call.tram.front, call.car)).toBeLessThan(6);
  expect(flow.guests).toEqual([call.car]);
  park(-9, 3.9);
  expect(call.driver.ask).toBe("Check on the driver");
  call.driver.talk();
  expect([call.driver.ask, call.sent]).toEqual(["Call a tow", undefined]);
  call.driver.talk();
  expect([call.driver.ask, call.sent, call.called]).toEqual([undefined, true, true]);
  const { x, z } = call.tram.position,
    asked = street.time;
  until((call) => call.state === "leaving");
  // the same streetcar still stands there, and the car hangs on the truck.
  expect(separation(call.tram.position, { x, z })).toBeLessThan(0.01);
  rings.length = 0;
  until((call) => call.state === "clear");
  expect(rings.map(({ car }) => car)).toContain(call.tram);
  expect(street.time - asked).toBeLessThan(100);
  expect([call.blocked, call.tram.jam]).toEqual([undefined, 0]);
  // the towed car follows its truck without a jump.
  let last = { ...call.car };
  for (let i = 0; i < 200; i++) {
    until(() => i >= 0, 0);
    expect(separation(call.car, last)).toBeLessThan(1);
    last = { ...call.car };
  }
  // out of sight they are gone, and the driver stays until the player goes too.
  until(() => !flow.guests.length, 60);
  expect(call.tram.s).toBeGreaterThan(call.s + 10);
  expect([crowd.guests, crowd.guests[0].talk()]).toEqual([[call.driver], "There goes the 501. Thank you for stopping!"]);
  Object.assign(street.pose, away);
  until((call) => !call, 1);
  expect(crowd.guests).toHaveLength(0);
});

test("the city clears a call that nobody takes, and the next one starts at another place", () => {
  const { until, flow, crowd, rail, tow } = city();
  const first = until((call) => call);
  tow.decline();
  until((call) => call.state === "clear");
  expect(first.called).toBeUndefined();
  until((call) => !call);
  expect([flow.guests.length, crowd.guests.length]).toEqual([0, 0]);
  // whoever declines has a longer rest, whoever ignores a call a shorter one.
  const second = until((call) => call, 1000);
  expect(second.name).not.toBe(first.name);
  expect(flow.guests).toHaveLength(1);
  until((call) => call.state === "clear");
  expect(second.age).toBeLessThan(5);
  until((call) => !call);
  expect([flow.guests.length, crowd.guests.length]).toEqual([0, 0]);
  // no streetcar and no car is stuck.
  until(() => rail.fleet.every(({ jam }) => !jam), 60);
}, 20000);

test("a race takes the streets back at once", () => {
  const { until, flow, crowd, tow, pose } = city();
  until((call) => call);
  tow.update(0.05, pose, false);
  expect([tow.call, flow.guests.length, crowd.guests.length]).toEqual([null, 0, 0]);
});

test("the truck waits while the player's own car stands on the rails", () => {
  const street = city(),
    { until, park } = street;
  const call = until((call) => call?.tram);
  // in front of the car, where the truck has to stand.
  park(11, 0);
  call.driver.talk();
  call.driver.talk();
  const asked = street.time;
  until(() => street.time - asked > 120, 130);
  expect([call.state, call.inTheWay, call.blocked]).toEqual(["coming", true, true]);
  park(-9, 3.9);
  until((call) => call.state === "clear", 120);
  expect(call.inTheWay).toBe(false);
});

test("an operator rings at a car on the rails, waits, and rings again", () => {
  const service = railService(services),
    car = service.fleet.find(({ line }) => line.route === "501"),
    start = car.s,
    player = { ...car.sample(60), speed: 0 },
    rings = [];
  let { next } = car;
  for (let t = 0; t < 40; t += 0.05) {
    if (t > 30) player.x += 1e3;
    service.update(0.05, player, undefined, []);
    // a streetcar that leaves its stop rings too.
    if (car.ring && car.next === next) rings.push(Math.round(t));
    next = car.next;
    if (t > 25 && t < 30) expect(car.s).toBeLessThan(start + 60 - 15);
  }
  expect(rings).toEqual([24, 30]);
});
