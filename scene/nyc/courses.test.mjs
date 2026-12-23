import { expect, test } from "bun:test";
import { cityEvents } from "../../deck/events.js";
import { rivalField } from "../../deck/rival-drivers.js";
import { distance, makeCourses, shortName } from "../../deck/routes.js";
import { eventWays } from "../pack/courses.mjs";
import { destination, entries, heading, landmarks, start, streets, trials } from "./courses.js";
import midtown from "./midtown.json";

// run against the built collision map when available, or the source streets before a blender build.
const output = process.env.MIDTOWN_OUTPUT;
const [north, west, south, east] = midtown.bounds;
const district = output
  ? await Bun.file(`${output}/deck/district.json`).json()
  : {
      roads: midtown.roads.map(({ name, one, lanes, points }) => {
        // mirror layout.width and the east-to-west axis conversion in district.py.
        const count = Math.min(7, Math.max(lanes, one ? 1 : 2));
        const width = count * 3.22 + (count <= 2 ? 2.3 : 1.65);
        return { name, one, width, points: points.map(([x, y]) => [x, -y]) };
      }),
    };
const { directions, courses } = makeCourses(district.roads, trials);
const events = cityEvents(eventWays(district), entries);
const races = events.filter((c) => c.type === "race");

function inside(route) {
  expect(route).toBeTruthy();
  expect(route.points.every(([x, z]) => x > north && x < south && -z > west && -z < east)).toBe(true);
}

test("the solo runs face down seventh avenue and stay on connected midtown streets", () => {
  expect(courses.map((c) => c.id)).toEqual(["eaton", "quay", "circuit"]);
  for (const { route } of courses) {
    inside(route);
    expect(distance(route.at(0), start)).toBeLessThan(0.1);
    expect(route.heading(0)).toBeCloseTo(heading, 4);
  }
  expect(distance(courses[0].route.points.at(-1), destination)).toBeLessThan(0.1);
  expect(courses[1].route.turns).toHaveLength(0);
  expect(courses[2].route.points.at(-1)).toEqual(courses[2].route.at(0));
});

test("the map labels match real roads and each landmark can be reached in both directions", () => {
  const names = new Set(district.roads.map((road) => shortName(road.name)));
  for (const name of streets) expect(names.has(name)).toBe(true);
  for (const [x, z] of landmarks) {
    const route = directions(start, [x, z]);
    inside(route);
    expect(distance(route.points.at(-1), [x, z])).toBeLessThan(5);
    inside(directions([x, z], start));
  }
});

test("all event grids and finishes connect to times square with no forced u-turns on the course", () => {
  expect(events).toHaveLength(12);
  expect(races).toHaveLength(6);
  expect(new Set(events.map((c) => c.id)).size).toBe(events.length);
  expect(new Set(events.map((c) => c.route.at(0).join())).size).toBe(events.length);
  expect(races.filter((c) => c.unlock).map((c) => c.unlock)).toEqual([8]);
  for (const { route } of events) {
    inside(route);
    if (distance(start, route.at(0)) > 1) inside(directions(start, route.at(0)));
    inside(directions(route.points.at(-1), start));
    expect(route.turns.every((turn) => Math.abs(turn.bend) < 2)).toBe(true);
    expect(route.turns[0]?.m ?? route.length).toBeGreaterThan(40);
  }
  const circuit = races.find((c) => c.laps === 2).route;
  expect(distance(circuit.at(0), circuit.at(circuit.length / 2))).toBeLessThan(0.1);
  expect(circuit.points.at(-1)).toEqual(circuit.at(0));
  const shuttle = events.find((c) => c.type === "shuttle");
  expect(shuttle.route.gates.filter((m) => shuttle.stops.includes(m))).toEqual(shuttle.stops);
  expect(shuttle.stops).toHaveLength(2);
});

test("all three rivals can finish every midtown race even in snow", () => {
  for (const course of races) {
    const field = rivalField(course);
    const { rivals } = field.update(course.grid, 480 * 60, 0, "racing", "snow");
    expect(rivals).toHaveLength(3);
    for (const car of rivals) expect(car.finishTicks).toBeGreaterThan(0);
  }
});
