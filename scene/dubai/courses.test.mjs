import { expect, test } from "bun:test";
import { cityEvents } from "../../deck/events.js";
import { rivalField } from "../../deck/rival-drivers.js";
import { distance, makeCourses, shortName } from "../../deck/routes.js";
import { eventWays } from "../pack/courses.mjs";
import { destination, entries, heading, landmarks, start, streets, trials } from "./courses.js";
import data from "./dubai.json";

const output = process.env.DUBAI_OUTPUT;
const district = output
  ? await Bun.file(output + "/deck/district.json").json()
  : {
      roads: data.roads.map(({ points, ...road }) => ({ ...road, points: points.map(([x, y]) => [x, -y]) })),
    };
const [north, west, south, east] = data.bounds;
const { directions, courses } = makeCourses(district.roads, trials);
const events = cityEvents(eventWays(district), entries);
function checkRoute(route) {
  expect(route).toBeTruthy();
  expect(route.points.every(([x, z]) => x > north && x < south && -z > west && -z < east)).toBe(true);
}
test("the intro faces the burj and all time trials start on the boulevard", () => {
  for (const { route } of courses) {
    checkRoute(route);
    expect(distance(route.at(0), start)).toBeLessThan(0.1);
    expect(route.heading(0)).toBeCloseTo(heading, 4);
  }
  expect(distance(courses[0].route.points.at(-1), destination)).toBeLessThan(0.1);
  expect(courses[2].route.points.at(-1)).toEqual(courses[2].route.at(0));
  const burj = data.buildings.find((b) => b.id === 446646206);
  expect(burj.height).toBe(828);
  expect(data.parts.filter((p) => p.parent === burj.id)).toHaveLength(35);
  expect(data.water.every((w) => distance(w[0], w.at(-1)) === 0)).toBe(true);
});
test("mapped destinations and event grids are reachable both ways", () => {
  const labels = new Set(district.roads.map((road) => shortName(road.name)));
  for (const name of streets) expect(labels.has(name)).toBe(true);
  for (const [x, z] of landmarks) {
    const r = directions(start, [x, z]);
    checkRoute(r);
    expect(distance(r.points.at(-1), [x, z])).toBeLessThan(5);
    checkRoute(directions([x, z], start));
  }
  expect(new Set(events.map((e) => e.id)).size).toBe(12);
  for (const { route } of events) {
    checkRoute(route);
    if (distance(start, route.at(0)) > 1) checkRoute(directions(start, route.at(0)));
    checkRoute(directions(route.points.at(-1), start));
    expect(route.turns.every((t) => Math.abs(t.bend) < 2)).toBe(true);
    expect(route.turns[0]?.m ?? route.length).toBeGreaterThan(40);
  }
  const loop = events.find((e) => e.laps === 2).route;
  expect(distance(loop.at(0), loop.at(loop.length / 2))).toBeLessThan(0.1);
  expect(events.find((e) => e.type === "shuttle").stops).toHaveLength(2);
});
test("all six race routes can be finished by the full field", () => {
  const races = events.filter((e) => e.type === "race");
  expect(races).toHaveLength(6);
  for (const event of races) {
    const field = rivalField(event);
    const { rivals } = field.update(event.grid, 600 * 60, 0, "racing", "clear");
    expect(rivals).toHaveLength(3);
    for (const rival of rivals) expect(rival.finishTicks).toBeGreaterThan(0);
  }
});
