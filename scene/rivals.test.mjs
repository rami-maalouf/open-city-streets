import { expect, test } from "bun:test";
import { rivalField, tiers } from "../deck/rival-drivers.js";
import { streetGraph } from "../deck/routes.js";
import { cityEvents } from "../deck/events.js";
import { eventWays, survey } from "./pack/courses.mjs";
import { torontoEvents } from "./pack/toronto-circuits.mjs";
import district from "../deck/district.json";

const straight = {
  roads: [
    {
      points: [
        [0, 0],
        [600, 0],
      ],
      width: 12,
      name: "Straight",
    },
  ],
};
const route = survey(streetGraph(straight.roads)([0, 0], [600, 0]), straight);
const atStart = { x: 0, z: 0, speed: 0, heading: Math.PI / 2 };
const courses = cityEvents(eventWays(district), torontoEvents).filter((course) => course.type === "race");

test("three distinct rivals hold their grid slots until green and react at different times", () => {
  const field = rivalField({ route });
  const { rivals, place, total } = field.update(atStart, 180, 0, "ready", "clear");
  expect(place).toBe(4);
  expect(total).toBe(4);
  expect(new Set(rivals.map((r) => r.color)).size).toBe(3);
  expect(rivals.map((r) => r.along)).toEqual([21, 14, 7]);
  field.update(atStart, 18, 0, "racing", "clear");
  expect(rivals.filter((r) => r.speed > 0).map((r) => r.name)).toEqual(["Jules"]);
});

test("the same race clock gives the same standings across frame rates", () => {
  const run = (step) => {
    const field = rivalField({ route });
    for (let t = 0; t <= 1800; t += step) field.update(atStart, t, 0, "racing", "clear");
    return field.state.rivals.map(({ place, finishTicks }) => [place, finishTicks]);
  };
  expect(run(1)).toEqual(run(12));
  expect(run(1)).toEqual(run(1800));
});

test("a finish freezes the player's place, even when rivals overtake before the line", () => {
  const finish = { ...atStart, x: 590, speed: 33 };
  const times = rivalField({ route })
    .update(atStart, 2400, 0, "racing", "clear")
    .rivals.map((r) => r.finishTicks)
    .sort((a, b) => a - b);
  // the player's ranks run from ahead of the fastest rival to behind all three.
  for (const [i, ticks] of [times[0] - 1, ...times.map((t) => t + 1)].entries()) {
    const rank = i + 1;
    const field = rivalField({ route });
    field.update(atStart, ticks, 0, "racing", "clear");
    const final = field.update(finish, ticks, 590, "complete", "clear");
    expect(final.place).toBe(rank);
    const order = final.rivals.map((r) => [r.along, r.place]);
    const later = field.update(atStart, 2400, 0, "complete", "clear");
    expect(later.place).toBe(rank);
    expect(later.rivals.map((r) => [r.along, r.place])).toEqual(order);
  }
});

test("drivers pull around a stopped player in either lane without clipping or deadlocking", () => {
  for (const weather of ["clear", "snow"])
    for (const z of [-2.2, 0, 2.2]) {
      const field = rivalField({ route });
      const pose = { ...atStart, x: 180, z };
      let closest = Infinity;
      for (let t = 0; t <= 2700; t += 3) {
        const { rivals } = field.update(pose, t, 180, "racing", weather);
        for (const car of rivals) {
          if (Math.abs(car.x - pose.x) < 4) closest = Math.min(closest, Math.abs(car.z - z));
        }
      }
      expect(closest).toBeGreaterThan(2);
      expect(field.state.rivals.every((r) => r.finishTicks !== null)).toBe(true);
    }
});

test("queen and the two garden laps are won by a rival in every weather, and snow slows the winner", () => {
  for (const id of ["queen", "garden"]) {
    const course = courses.find((c) => c.id === id);
    expect(course.laps).toBe(id === "queen" ? 1 : 2);
    let best = 0;
    for (const weather of ["clear", "rain", "snow"]) {
      const field = rivalField(course);
      const { rivals } = field.update(course.grid, 60 * 240, 0, "racing", weather);
      const winner = rivals.find((r) => r.place === 1);
      expect(winner.finishTicks).not.toBeNull();
      expect(winner.finishTicks).toBeGreaterThan(best);
      best = winner.finishTicks;
    }
  }
});

// sample nose, centre and tail so a side by side pass can be distinguished from a rear-end collision.
function hull(car) {
  return [-1.26, 0, 1.26].map((d) => [car.x + Math.sin(car.heading) * d, car.z - Math.cos(car.heading) * d]);
}

test("each harder tier finishes the fastest rival sooner on every city race", () => {
  const order = Object.keys(tiers);
  for (const course of courses) {
    const fastest = order.map((key) => {
      const { rivals } = rivalField(course, tiers[key]).update(course.grid, 60 * 1200, 0, "racing", "clear");
      return Math.min(...rivals.map((r) => r.finishTicks));
    });
    for (let i = 1; i < fastest.length; i++) expect(fastest[i]).toBeLessThan(fastest[i - 1]);
  }
});

test("all city grids reach the last gate with space between cars, even through narrow turns, in every tier", () => {
  expect(courses.length).toBeGreaterThanOrEqual(6);
  for (const tier of Object.values(tiers))
  for (const course of courses)
    for (const weather of ["clear", "rain", "snow"]) {
      const field = rivalField(course, tier);
      let clearance = Infinity,
        braked = false;
      // allow for the longer two-lap circuit in snow at the slowest tier.
      const deadline = Math.max(420, course.route.length / 20);
      for (let t = 0; t <= 60 * deadline; t += 6) {
        const { rivals } = field.update(course.grid, t, 0, "racing", weather);
        const active = rivals.filter((r) => r.finishTicks === null);
        if (!active.length) break;
        if (active.some((r) => r.brakeLight)) braked = true;
        const bodies = active.map(hull);
        for (let i = 0; i < bodies.length; i++)
          for (let j = 0; j < i; j++) {
            for (const [x, z] of bodies[i])
              for (const [u, v] of bodies[j]) clearance = Math.min(clearance, Math.hypot(x - u, z - v));
          }
      }
      expect(clearance).toBeGreaterThan(1.96);
      if (course.id === "garden") expect(braked).toBe(true);
      for (const car of field.state.rivals) {
        expect(car.finishTicks).toBeGreaterThan(0);
        expect(car.along).toBeGreaterThanOrEqual(course.route.length - 11);
      }
    }
  // drive every race in every weather and tier, even on a busy computer.
}, 30000);

test("a rear hit moves the other driver, holds both bumpers apart and only reports once", () => {
  const hits = [];
  const game = rivalField({ route }, undefined, undefined, (hit) => hits.push(hit));
  const target = game.state.rivals[2];
  const pose = {
    ...atStart,
    vehicle: "gt",
    speed: 14,
    carX: target.x - 4.3,
    carZ: target.z,
    carHeading: target.heading,
    x: target.x - 4.3,
    z: target.z,
  };
  const original = target.x;
  game.update(pose, 0, pose.x, "ready", "clear");
  expect(hits).toHaveLength(0);
  game.update(pose, 1, pose.x, "racing", "clear");
  expect(hits).toHaveLength(1);
  expect(target.speed).toBeGreaterThan(6);
  expect(target.speed).toBeLessThan(8);
  expect(target.x).toBeGreaterThan(original);
  expect(target.x - pose.carX).toBeGreaterThan(4.68);
  expect(hits[0][2]).toBeCloseTo(1);
  expect(hits[0][6]).toBe(0);
  expect(hits[0][7]).toBeCloseTo(0);
  const speed = target.speed;
  const distance = target.x;
  game.update(pose, 1, pose.x, "racing", "clear");
  expect(target.speed).toBe(speed);
  expect(target.x).toBe(distance);
  for (let tick = 2; tick < 9; tick++) {
    pose.x = pose.carX += pose.speed / 60;
    game.update(pose, tick, pose.x, "racing", "clear");
    expect(target.x - pose.carX).toBeGreaterThan(4.68);
  }
  expect(hits).toHaveLength(1);
});

test("spectators, grid redraws, replays and finished races cannot deliver impulses", () => {
  for (const [phase, extra] of [
    ["ready", {}],
    ["complete", {}],
    ["racing", { replay: true }],
    ["racing", { spectating: true }],
  ]) {
    const hits = [];
    const game = rivalField({ route }, undefined, undefined, (hit) => hits.push(hit));
    const other = game.state.rivals[2];
    const pose = {
      ...atStart,
      speed: 14,
      carHeading: other.heading,
      carX: other.x - 4,
      carZ: other.z,
      ...extra,
    };
    game.update(pose, 4, pose.carX, phase, "clear");
    expect(hits).toHaveLength(0);
  }
});
