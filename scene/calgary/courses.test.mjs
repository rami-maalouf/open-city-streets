import { expect, test } from "bun:test";
import { cityEvents } from "../../deck/events.js";
import { rivalField } from "../../deck/rival-drivers.js";
import { distance, makeCourses, shortName } from "../../deck/routes.js";
import { eventWays } from "../pack/courses.mjs";
import { streetClearance } from "../../deck/spatial.js";
import { openLife } from "../pack/life.mjs";
import { destination, entries, heading, landmarks, start, streets, trials } from "./courses.js";
import data from "./calgary.json";

const output = process.env.CALGARY_OUTPUT;
const local = (points) => points.map(([x, y]) => [x, -y]);
const district = output
  ? await Bun.file(output + "/deck/district.json").json()
  : {
      roads: data.roads.map(({ points, ...road }) => ({ ...road, points: local(points) })),
      buildings: data.buildings.map(({ points }) => local(points)),
      water: data.water.map(local),
    };
const [north, west, south, east] = data.bounds;
const { directions, courses } = makeCourses(district.roads, trials);
const events = cityEvents(eventWays(district), entries);
function checkRoute(route) {
  expect(route).toBeTruthy();
  expect(route.points.every(([x, z]) => x > north && x < south && -z > west && -z < east)).toBe(true);
}
test("three time trials leave the same southbound lane on centre street", () => {
  for (const { route } of courses) {
    checkRoute(route);
    expect(distance(route.at(0), start)).toBeLessThan(0.1);
    expect(route.heading(0)).toBeCloseTo(heading, 4);
  }
  expect(distance(courses[0].route.points.at(-1), destination)).toBeLessThan(0.1);
  expect(courses[2].route.points.at(-1)).toEqual(courses[2].route.at(0));
  expect(courses[0].route.turns).toHaveLength(0);
});

test("calgary landmarks, lidar roof plates and peace bridge align with the survey", () => {
  for (const [id, height] of [
    [25719793, 190.8],
    [252560101, 242],
    [127741499, 236],
  ])
    expect(data.buildings.find((b) => b.id === id).height).toBe(height);
  expect(new Set(data.parts.map((p) => p.parent)).size).toBeGreaterThan(175);
  expect(data.parts.every((p) => p.height > 0 && p.points.length >= 3)).toBe(true);
  expect(distance(...data.peace_bridge)).toBeGreaterThan(115);
  expect(data.water.every((w) => distance(w[0], w.at(-1)) === 0)).toBe(true);
});

test("the southbound launch and the pedestrian bridge clear the collision mesh", () => {
  const { buildings, obstacles, water } = district;
  const clear = streetClearance(openLife({ district: { buildings: [...buildings, ...water], obstacles } }), { radius: 1.05 });
  const first = courses[0].route.length;
  expect(clear(...start, Math.sin(heading), -Math.cos(heading), first)).toBe(first);
  function sweep([x, z], [a, b]) {
    const length = Math.hypot(a - x, b - z);
    return clear(x, z, (a - x) / length, (b - z) / length, length) === length;
  }
  expect(sweep(...local(data.peace_bridge))).toBe(true);
  // the baked district opens bridge crossings and cuts back overhanging roofs.
  if (output) {
    for (const { route } of [...events, ...courses]) {
      expect(route.points.every((p, i, line) => !i || sweep(line[i - 1], p))).toBe(true);
    }
  }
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
