import { expect, test } from "bun:test";
import { cityFiles, readText, townFile } from "../../deck/cell-file.js";
import { readCourses } from "../../deck/course-file.js";
import { torontoEvents as entries } from "./toronto-circuits.mjs";
import { eventStops } from "../../deck/events.js";
import { lanes } from "../../deck/rival-drivers.js";
import { tracks } from "../../deck/routes.js";
import { route, streetGraph } from "../../deck/route.js";
import index from "../../deck/city/index.json";
import toronto from "../../deck/district.json";
import planted from "../../deck/city/planted.json";
import { driveCourses, survey } from "./courses.mjs";

const street = { name: "Main Street", width: 12, points: [[0, 0], [-100, 0]] };
const corner = { name: "Side Street", width: 6, points: [[-100, 0], [-100, 80]] };
const district = { roads: [street, corner] };
const course = { id: "trial/block", stops: [[0, 0], [-100, 80]], stride: 3, length: 2.25 };

test("a course keeps its way, the names of its streets and the free road beside it", () => {
  // a car stands at the right kerb after forty metres, for somebody who drives north.
  const text = driveCourses([course], district, { parking: [[-40, -3, Math.PI / 2]], height: (x) => -x / 100 });
  const way = readCourses(text).get("trial/block"), { left, right, rise } = way.free;
  expect(way.length).toBeCloseTo(180, 6);
  for (const [along, [x, z]] of [[0, [0, 0]], [40, [-40, 0]], [100, [-100, 0]], [180, [-100, 80]]]) {
    expect(Math.hypot(way.at(along)[0] - x, way.at(along)[1] - z)).toBeLessThan(0.01);
  }
  expect(way.turns.map(({ m, name }) => [Math.round(m), name])).toEqual([[100, "Side St"]]);
  expect(left.length).toBe(61);
  expect([rise[0], rise[20], rise[60]].map((n) => +n.toFixed(2))).toEqual([0, 0.6, 1]);
  const beside = Math.round(40 / 3), before = Math.round(12 / 3);
  expect(right[before]).toBeCloseTo(3, 2);
  expect(right[beside]).toBeCloseTo(3 - 0.99 - 1.22, 2);
  expect(left[beside]).toBeCloseTo(-3, 2);
  // a narrow street leaves less, and a wider car takes its own part off both sides.
  expect(right.at(-1)).toBeCloseTo(0.88, 2);
  expect(lanes(way.free, 60, 0.2).right).toBeCloseTo(0.68, 2);
  expect(lanes(way.free, 60, 5)).toEqual({ left: 0, right: 0 });
});

test("a city whose streets do not reach a stop cannot be packed", () => {
  const island = { name: "Island", width: 6, points: [[500, 500], [600, 500]] };
  expect(() => driveCourses([{ ...course, stops: [[0, 0], [600, 500]] }], { roads: [street, island] })).toThrow("trial/block");
});

test("the packed courses are those of the streets on the map", async () => {
  const text = await readText(new URL("../../deck/city/" + townFile(index, "courses"), import.meta.url));
  const ways = readCourses(text), directions = streetGraph(toronto.roads);
  const list = [...tracks.map(({ id, stops }) => ["trial/" + id, stops]), ...entries.map((event) => ["event/" + event.id, eventStops(event), event.way, event.contraflow])];
  expect([...ways.keys()].sort()).toEqual(list.map(([id]) => id).sort());
  for (const [id, stops, own, contraflow] of list) {
    const search = contraflow ? streetGraph(toronto.roads.map(r => ({ ...r, one: false }))) : directions;
    const way = ways.get(id), fresh = own ? route(own.points.map((point, i) => ({ point, name: own.names?.[i] ?? own.name }))) : search(...stops);
    expect(Math.abs(way.length - fresh.length)).toBeLessThan(0.05);
    for (let along = 0; along < fresh.length; along += 50) {
      const [x, z] = way.at(along), [u, v] = fresh.at(along);
      expect(Math.hypot(x - u, z - v)).toBeLessThan(0.05);
    }
    if (!id.startsWith("event/")) continue;
    // the cars at the kerb are the ones that the game puts there.
    const want = survey(fresh, toronto, { ...planted, region: own?.survey }).free, n = want.left.length;
    expect(way.free.left.length).toBe(n);
    if (own?.survey) {
      let error = 0;
      for (let i = 0; i < n; i++) {
        if (want.rise[i]) error = Math.max(error, Math.abs(want.rise[i] - way.free.rise[i]));
      }
      expect(error).toBeLessThan(.006);
      if (id === "event/exhibition") expect(Math.max(...way.free.rise)).toBeGreaterThan(2);
    }
    let off = 0;
    for (let i = 0; i < n; i++) if (Math.abs(want.right[i] - way.free.right[i]) + Math.abs(want.left[i] - way.free.left[i]) > 0.06) off++;
    expect(off / n).toBeLessThan(0.002);
  }
});

test("every file of the town has a name of its own content, and none is a cell", () => {
  expect(Object.keys(index.town).sort()).toEqual(["atlas", "courses", "streets"]);
  const cells = new Set(cityFiles(index).map(({ name }) => name));
  for (const name of Object.keys(index.town)) {
    expect(townFile(index, name)).toMatch(/^[a-z]+\.[0-9a-f]{12}\.bin$/);
    expect(cells.has(townFile(index, name))).toBe(false);
  }
});
