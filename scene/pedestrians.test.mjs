import { expect, test } from "bun:test";
import survey from "../deck/activity.json";
import district from "../deck/district.json";
import { footTraffic } from "../deck/foot-traffic.js";
import paths from "../deck/footways.json";
import { act } from "../deck/pedestrians.js";
import { streetClearance } from "../deck/spatial.js";
import { trafficLights } from "../deck/traffic-flow.js";
import { carSweep, strike, tumble } from "../deck/walker-impacts.js";
import { dress } from "../deck/wardrobe.js";
import { crowdActivity } from "./pack/crowd.mjs";
import { openLife } from "./pack/life.mjs";

const parked = { x: 0, z: 0, carX: 120, carZ: 120, carHeading: 0, speed: 0 };
const crossing = { walks: [], crossings: [[[-6, 0], [6, 0], 1.7, 10.3]] };
const sidewalk = {
  walks: [
    [
      [0, 0],
      [80, 0],
    ],
  ],
  crossings: [],
};

// the people on some footways, in a city where everything is here already.
function walkersOn(footways, crowd, ground, clearance) {
  const life = openLife({ footways, crowd }), update = footTraffic(life, ground, clearance);
  life.work();
  return update;
}

// somebody who walks along the middle of the sidewalk.
function stroller(update) {
  for (let i = 0; i < 3000; i++) {
    const found = update(parked, i && 1 / 30).find((p) => p.moving && p.x > 10 && p.x < 35 && p.z > 0);
    if (found) return found;
  }
}

test("baked routes have a curb at both ends of each crossing and lie inside the district", () => {
  expect(paths.bounds).toEqual(district.bounds);
  const [north, east, south, west] = paths.bounds;
  const inside = ([x, z]) => x > north && x < south && z > east && z < west;
  expect(paths.walks.every((points) => points.length >= 2 && points.every(inside))).toBe(true);
  expect(
    paths.crossings.every(
      ([a, b, start, end]) =>
        inside(a) && inside(b) && start > 0 && end > start && end < Math.hypot(b[0] - a[0], b[1] - a[1]),
    ),
  ).toBe(true);
});

test("the opening block has pedestrians by day, fewer after midnight and none in high flight", () => {
  const update = walkersOn(paths, crowdActivity(survey.sites));
  const spawn = { ...parked, x: 21.745, z: -268.604, carX: 21.745, carZ: -268.604 };
  const nearby = update(spawn, 0, null, 14);
  const day = nearby.length;
  expect(nearby.filter((p) => p.distance2 <= 40 ** 2).length).toBeGreaterThanOrEqual(4);
  expect(update(spawn, 0, null, 2).length).toBeLessThan(day);
  expect(update(spawn, 0, { x: spawn.x, z: spawn.z, y: 200 })).toHaveLength(0);
  expect(update(spawn, 0, { x: spawn.x, z: spawn.z, y: 20 })).toHaveLength(day);
});

test("busier pavements get more walkers, with pairs keeping their place as the camera moves", () => {
  const quiet = walkersOn(sidewalk, () => 0.55);
  const busy = walkersOn(sidewalk, () => 1.65);
  const before = busy(parked, 0);
  expect(before.length).toBeGreaterThan(quiet(parked, 0).length);
  expect(
    before.some((a, i) => before.some((b, j) => i !== j && a.phase === b.phase && Math.abs(a.z - b.z) > 0.5)),
  ).toBe(true);
  const positions = new Map(before.map((p) => [p.style, p.x]));
  for (const p of busy({ ...parked, x: 25 }, 1 / 30)) {
    expect(p.y).toBeCloseTo(0.147);
    expect(Math.abs(p.x - positions.get(p.style))).toBeLessThan(0.06);
  }
  const replay = walkersOn(sidewalk, () => 1.65);
  expect(replay(parked, 0).map((p) => p.style)).toEqual([...positions.keys()]);
});

test("walkers wait on a raised pavement, descend onto the crossing and yield to an approaching car", () => {
  const update = walkersOn(crossing);
  let waited = false,
    crossed = false,
    departure;
  for (let i = 0; i < 60 * 400; i++) {
    const [p] = update(parked, 1 / 60);
    if (!p.moving && p.y > 0.14) waited = true;
    if (p.moving && p.y < 0.03) crossed = true;
    if (waited && crossed && p.legs[p.leg].street && p.moving && p.y > 0.14 && p.x < 0 && Math.sin(p.yaw) > 0) {
      departure = p;
      break;
    }
  }
  expect(departure).toBeDefined();
  const car = { ...parked, carX: departure.x + 2.5, carZ: 8, speed: 9 };
  const start = departure.x;
  for (let i = 0; i < 60; i++) update(car, 1 / 60);
  expect(departure.x - start).toBeLessThan(0.2);
  expect(departure.walking).toBeLessThan(0.05);
  for (let i = 0; i < 120; i++) update(parked, 1 / 60);
  expect(departure.x - start).toBeGreaterThan(2);
  expect(departure.y).toBeCloseTo(0.022);
});

// the pole of a traffic light whose head hangs over x, z and looks along the street, to 1 or to -1.
const light = (x, z, way) => ({ kind: "signal", x: x + 0.47 * way, z: z + 6.6 * way, angle: (-way * Math.PI) / 2, side: 1 });

test("people wait for the light, look, go together and have crossed before the cars drive", () => {
  const footways = {
    walks: [[[-40, -7.7], [40, -7.7]], [[-40, 7.7], [40, 7.7]]],
    crossings: [[[0, -7.7], [0, 7.7], 1.7, 13.7]],
  };
  const props = [light(-9, 5, 1), light(9, -5, -1)];
  const life = openLife({ district: { props }, footways, crowd: () => 2 }), lights = trafficLights(life);
  const update = footTraffic(life);
  life.work();
  const over = new Set();
  let ready = 0, together = 0, glances = 0;
  for (let i = 0; i < 30 * 48 * 4; i++) {
    lights.step(i / 30);
    const people = update(parked, 1 / 30, null, 14, i / 30).filter((p) => p.path.crossing);
    const waiting = people.filter((p) => !p.moving && Math.abs(p.z) < 7.7 && Math.abs(p.x) < 2), street = people.filter((p) => p.y < 0.03);
    if (lights.color(0) === "green" && i > 30 * 48) expect(street).toHaveLength(0);
    if (lights.color(0) === "amber") ready = Math.max(ready, waiting.length);
    for (const p of waiting) if (Math.abs(p.look) > 0.4) glances++;
    together = Math.max(together, street.length);
    for (const p of street) over.add(p);
    for (const [k, a] of waiting.entries())
      for (const b of waiting.slice(0, k)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.4);
  }
  expect(ready).toBeGreaterThanOrEqual(8);
  expect(together).toBeGreaterThanOrEqual(7);
  expect(glances).toBeGreaterThan(30);
  expect(over.size).toBe(20);
});

test("people walk around a car that stands on their crossing, and past one at the kerb", () => {
  const crossings = [[[0, -7.7], [0, 7.7], 1.7, 13.7]], walks = [[[-40, -7.7], [40, -7.7]], [[-40, 7.7], [40, 7.7]]];
  for (const [carX, carZ] of [[0, 0], [1.4, -2], [-12, -4.9]]) {
    const life = openLife({ district: { props: [light(-9, 5, 1)] }, footways: { walks, crossings }, crowd: () => 2 });
    const update = footTraffic(life), car = { ...parked, x: 0, z: 0, carX, carZ, carHeading: Math.PI / 2 }, stood = new Map(), crossed = new Set();
    life.work();
    for (let i = 0; i < 30 * 48 * 3; i++) {
      for (const p of update(car, 1 / 30, null, 14, i / 30)) {
        const across = Math.abs(p.z - carZ), along = Math.abs(p.x - carX), street = p.path.crossing && Math.abs(p.z) < 5.8;
        expect(across < 1 && along < 2.3, "inside the car").toBe(false);
        // whoever walks along the pavement or has set foot in the street goes on.
        const still = p.moving && p.pace < 0.2 && (street || (!p.path.crossing && along < 6)) ? (stood.get(p) ?? 0) + 1 / 30 : 0;
        stood.set(p, still);
        expect(still, "stands in the way").toBeLessThan(2.5);
        if (street) crossed.add(p.style);
      }
    }
    expect(crossed.size).toBeGreaterThan(8);
  }
});

test("whoever stands in the way of a car on the pavement jumps aside, away from the wall", () => {
  // a pavement with houses along one side.
  const wall = (x, z, dx, dz, reach) => (dz > 0 ? Math.min(reach, (1.9 - z) / dz) : reach);
  const update = walkersOn(sidewalk, () => 3, () => 0.145, wall);
  const people = update(parked, 0), groups = people.filter((p) => p.talk);
  expect(groups.length).toBeGreaterThan(1);
  for (const p of groups) expect(groups.filter((q) => q.talk === p.talk)).toHaveLength(p.talk.size);
  // from one end of the street to the other, half on the lanes of the walkers.
  let closest = Infinity;
  for (let x = -45; x < 120; x += 9 / 60) {
    const car = { ...parked, x, z: 0.6, carX: x, carZ: 0.6, carHeading: Math.PI / 2, speed: 9 };
    for (const p of update(car, 1 / 60)) {
      expect(p.fall).toBeFalsy();
      if (Math.abs(p.x - x) < 2.2) closest = Math.min(closest, Math.abs(p.z - 0.6));
    }
  }
  expect(closest).toBeGreaterThan(1.2);
  for (let i = 0; i < 240; i++) update(parked, 1 / 60);
  for (const p of groups) expect(Math.hypot(p.offX, p.offZ)).toBeCloseTo(0);
});

test("neighbours do not walk in step", () => {
  const update = walkersOn(sidewalk, () => 4), people = update(parked, 0).filter((p) => p.moving);
  for (const p of people) p.clothes = dress(p.style);
  for (let i = 0; i < 600; i++) {
    update(parked, 1 / 60);
    for (const p of people) act(p, 1 / 60);
  }
  for (const [k, a] of people.entries())
    for (const b of people.slice(0, k)) {
      if (Math.hypot(a.x - b.x, a.z - b.z) > 4 || a.move !== b.move) continue;
      expect(Math.abs(Math.sin((a.gait - b.gait) / 2))).toBeGreaterThan(0.02);
    }
  expect(new Set(people.map((p) => p.speed)).size).toBeGreaterThan(people.length / 2);
});

test("a pedestrian sidesteps, looks at the car and resumes walking once it passes", () => {
  const update = walkersOn(sidewalk);
  const walker = stroller(update);
  const lane = walker.z;
  const car = { ...parked, carZ: 8, carX: walker.x, speed: 8 };
  for (let i = 0; i < 20; i++) update(car, 1 / 60);
  expect(walker.z).toBeLessThan(lane - 0.5);
  expect(Math.abs(walker.look)).toBeGreaterThan(0.4);
  expect(walker.pace).toBeGreaterThan(1.35);
  for (let i = 0; i < 60; i++) update(parked, 1 / 60);
  expect(walker.z).toBeCloseTo(lane);
  expect(walker.look).toBeCloseTo(0);
  expect(walker.pace).toBeCloseTo(1);
});

test("walkers pass the player at walking and running speeds, then regain their lane", () => {
  for (const speed of [0, 1.6, 6]) {
    const update = walkersOn(sidewalk);
    const player = { ...parked, walking: true, speed };
    const walker = stroller(update);
    const lane = walker.z;
    player.x = walker.x - 2.7;
    player.z = lane;
    let closest = Infinity;
    for (let i = 0; i < 300; i++) {
      player.x += speed / 60;
      update(player, 1 / 60);
      closest = Math.min(closest, Math.hypot(player.x - walker.x, player.z - walker.z));
    }
    expect(closest).toBeGreaterThan(0.71);
    expect(closest).toBeLessThan(1);
    expect(walker.x).toBeLessThan(player.x - 2);
    expect(walker.z).toBeCloseTo(lane, 3);
  }
});

test("a greeting pauses one trip, turns toward the player and releases without catching up", () => {
  const update = walkersOn(sidewalk);
  const crowd = update(parked, 0), walker = crowd.find(p => p.moving);
  const player = { ...parked, walking: true, x: walker.x, z: walker.z - 2 };
  update(player, 0);
  const neighbour = crowd.find(p => p !== walker && p.moving);
  const { x, z, yaw, phase } = walker;
  const neighbourPhase = neighbour.phase;
  expect(update.greet(walker)).toBeTrue();
  expect(update.greeting).toBe(walker);
  for (let i = 0; i < 270; i++) update(player, 1 / 60);
  expect(walker.phase).toBe(phase);
  expect(walker.walking).toBeLessThan(0.01);
  expect(walker.x).toBe(x);
  expect(walker.z).toBe(z);
  expect(Math.cos(walker.yaw - Math.atan2(player.x - x, player.z - z))).toBeCloseTo(1, 5);
  expect(neighbour.phase).not.toBe(neighbourPhase);
  update.greet(null);
  expect(update.greeting).toBeNull();
  for (let i = 0; i < 120; i++) {
    const prev = walker.yaw;
    update(player, 1 / 60);
    expect(Math.cos(walker.yaw - prev)).toBeGreaterThan(0.99);
  }
  expect(walker.reply).toBeNull();
  expect(walker.yaw).toBeCloseTo(yaw);
  expect(walker.phase - phase).toBeGreaterThan(1);
  expect(walker.phase - phase).toBeLessThan(2);
});

test("running past a speaker leaves room without dragging them off their path", () => {
  const update = walkersOn(sidewalk);
  const walker = update(parked, 0).find(p => p.moving);
  const player = { ...parked, walking: true, x: walker.x, z: walker.z - 2, heading: Math.PI };
  update(player, 0);
  const { x, z } = walker;
  player.x = x;
  expect(update.greet(walker)).toBeTrue();
  for (let i = 0; i < 50; i++) {
    player.z += 0.1;
    update(player, 1 / 60);
    expect(Math.hypot(walker.x - x, walker.z - player.z)).toBeGreaterThan(0.71);
  }
  expect(walker.x).toBeCloseTo(x);
  expect(walker.z).toBeCloseTo(z);
});

test("greetings are local to active street walkers and cannot freeze recovery or road crossings", () => {
  // the place of a pavement decides who walks there. take the first one with two people
  // who stand at its end, one beside the other.
  let update, player, pair;
  for (let z = 0; pair?.length !== 2 && z < 400; z++) {
    update = walkersOn({ walks: [[[0, z], [80, z]]], crossings: [] });
    player = { ...parked, walking: true, x: 80, z: z + 2 };
    pair = update(player, 0).filter(p => p.distance2 < 9 && !p.moving);
  }
  expect(pair).toHaveLength(2);
  expect(pair.every(p => update.canGreet(p))).toBeTrue();
  expect(update.greet({ ...pair[0] })).toBeFalse();
  expect(update.canGreet({ ...pair[0], fall: {} })).toBeFalse();
  expect(update.canGreet({ ...pair[0], returnTo: {} })).toBeFalse();
  for (const [mode, flight] of [
    [{ walking: false }], [{ replay: true }], [{ spectating: true }], [{ room: "lobby" }],
    [{ roadY: 12 }], [{ x: 65 }], [{}, { x: 80, z: player.z - 2, y: 100 }],
  ]) {
    update(player, 0);
    expect(update.greet(pair[0])).toBeTrue();
    update({ ...player, ...mode }, 1 / 60, flight);
    expect(update.greeting).toBeNull();
    expect(update.greet(pair[1])).toBeFalse();
  }
  const intersection = walkersOn(crossing);
  const observer = { ...player, x: 0, z: 2 };
  let person;
  for (let i = 0; i < 6000; i++) {
    [person] = intersection(observer, 1 / 30);
    if (person.y < 0.03) break;
  }
  expect(person.y).toBeCloseTo(0.022);
  expect(intersection.greet(person)).toBeFalse();
});

function approach(speed = 14, options = {}, flight = null) {
  const update = walkersOn(sidewalk, undefined, () => 0.145);
  const walker = stroller(update);
  const { x, z } = walker;
  const car = { ...parked, x, carX: x, speed, ...options };
  for (let offset = 2.8; offset > 0 && !walker.fall; offset -= Math.abs(speed) / 60) {
    car.z = car.carZ = z + offset * Math.sign(speed);
    update(car, 1 / 60, flight);
  }
  return { walker, update, car };
}

test("the same walker lifts, bounces, slides, gets up and returns to the sidewalk without a jump", () => {
  const { walker: p, update } = approach();
  const start = p.z;
  expect(p.fall.vz).toBeLessThan(0);
  const height = p.fall.height;
  const phase = p.phase;
  update(parked, 0);
  expect(p.fall.height).toBe(height);
  let peak = 0, contact, rest, rose = false;
  for (let i = 0; i < 60 * 16; i++) {
    const x = p.x, z = p.z;
    const crowd = update(parked, 1 / 60);
    expect(crowd.includes(p)).toBe(true);
    expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(0.28);
    if (!p.fall) continue;
    peak = Math.max(peak, p.fall.height);
    expect(p.fall.height).toBeGreaterThanOrEqual(0.17 * p.scale);
    if (p.fall.age > 0.5 && p.fall.vy > 0) contact ??= p.z;
    if (p.fall.still > 0) rest ??= p.z;
    if (p.fall.rise > 0) rose = true;
  }
  expect(peak).toBeGreaterThan(height + 0.45);
  expect(contact).toBeLessThan(start - 4);
  expect(rest).toBeLessThan(contact - 0.2);
  expect(rose).toBe(true);
  expect(p.fall).toBeNull();
  expect(p.returnTo).toBeNull();
  expect(p.phase).not.toBe(phase);
});

test("reverse throws in reverse and walking, flight, replay, elevated and slow passes do not launch", () => {
  expect(approach(-9).walker.fall.vz).toBeGreaterThan(0);
  expect(approach(22).walker.fall.vy).toBeGreaterThan(approach(6).walker.fall.vy);
  for (const mode of [{ walking: true }, { replay: true }, { spectating: true }, { roadY: 11 }])
    expect(approach(12, mode).walker.fall).toBeUndefined();
  expect(approach(12, {}, { x: 24, z: 0, y: 5 }).walker.fall).toBeUndefined();
  expect(approach(1).walker.fall).toBeUndefined();
  const { update, walker } = approach();
  update.reset();
  const fresh = update(parked, 0).find((p) => p.style === walker.style);
  expect(fresh.fall).toBeUndefined();
});

function launch(speed = 60, offset = 0) {
  const p = { x: offset, z: 0, y: 0, yaw: 0, scale: 1 };
  const car = { carX: 0, carZ: 3, carHeading: 0, speed };
  const sweep = carSweep(car, { ...car, carZ: 3 - 0.1 * speed }, 0.1);
  strike(p, p.x, p.z, sweep);
  return p;
}

test("sweeps catch a hit between frames, distinguish a near miss and reject a teleport", () => {
  expect(launch().fall.vz).toBeLessThan(0);
  expect(launch(60, 1.27).fall).toBeUndefined();
  expect(launch(60, 1.1).fall.vx).toBeGreaterThan(0);
  const car = { carX: 0, carZ: 20, carHeading: 0, speed: 40 };
  expect(carSweep(car, { ...car, carZ: -20 }, 0.05)).toBeUndefined();
});

test("wall deflection keeps the body outside the building and the result stable across frame rates", () => {
  const block = [[-10, -5], [10, -5], [10, -8], [-10, -8]];
  const clearance = streetClearance(openLife({ district: { buildings: [block] } }), { radius: 0.28 });
  const results = [];
  for (const fps of [24, 60, 120]) {
    const p = launch();
    let closest = Infinity;
    for (let i = 0; i < fps * 2; i++) {
      tumble(p, 1 / fps, () => 0, clearance);
      closest = Math.min(closest, p.z);
    }
    expect(closest).toBeGreaterThanOrEqual(-4.721);
    expect(closest).toBeLessThan(-4.5);
    expect(p.z).toBeGreaterThan(closest + 1);
    expect(p.fall.grounded).toBe(true);
    results.push(p.z);
  }
  expect(Math.max(...results) - Math.min(...results)).toBeLessThan(0.01);
});

test("a walker caught on the hood slides off before recovering", () => {
  const p = launch(9);
  const car = { carHeading: 0, carX: 0, carZ: 2.1 };
  let supported = false;
  for (let i = 0; i < 240 && p.fall; i++) {
    car.carZ = Math.max(-5, car.carZ - 9 / 60);
    tumble(p, 1 / 60, () => 0, null, car);
    if (Math.abs(p.z - car.carZ) < 1.2 && Math.abs(p.x) < 1) {
      supported = true;
      expect(p.fall.height).toBeGreaterThan(0.9);
    }
  }
  expect(supported).toBe(true);
  expect(p.fall).toBeNull();
});
