import { expect, test } from "bun:test";
import { career, cityEvents, eventRun } from "../deck/events.js";
import { finishOrder, objective } from "../deck/event-board.js";
import { barrierHit, circuitBarriers } from "../deck/race-barriers.js";
import { carriageways } from "../deck/carriageways.js";
import { clock } from "../deck/sprint.js";
import { conditionsAt } from "../deck/conditions.js";
import { place } from "../deck/location.js";
import { roadArrival } from "../deck/road-arrival.js";
import { openGround } from "../deck/spatial.js";
import { eventWays } from "./pack/courses.mjs";
import { openLife } from "./pack/life.mjs";
import { distance, eaton, start, streetGraph } from "../deck/routes.js";
import { torontoEvents } from "./pack/toronto-circuits.mjs";
import district from "../deck/district.json";

const directions = streetGraph(district.roads);
const events = cityEvents(eventWays(district), torontoEvents);
const life = openLife({ district });
const arrive = (point) => roadArrival(point, life, district.bounds);
const { queen, west, port, garden, crown, lastboat, gallery, express, dundas, slide, pickup, bay } =
  Object.fromEntries(events.map((c) => [c.id, c]));

// the grid is acknowledged at 0 ms. samples after green use simulation ticks.
function sample(run, ticks, metres, input = {}) {
  const [x, z] = run.course.route.at(metres);
  run.update({ x, z, ticks, speed: 0, slip: 0, impact: 0, ...input }, 3000 + (ticks * 1000) / 60);
}

function launch(course, tier) {
  const run = eventRun(course, tier);
  run.update({ ...course.grid, speed: 0 }, 0);
  sample(run, 0, 0);
  expect(run.phase).toBe("racing");
  return run;
}

// visit each remaining gate on the real route, arriving at the last one on the requested tick.
function finish(run, seconds = 60, place = 1) {
  const gates = run.course.route.gates.slice(run.passed);
  const start = run.elapsed;
  gates.forEach((m, i) => {
    sample(run, start + Math.round(((seconds * 60 - start) * (i + 1)) / gates.length), m);
  });
  expect(run.phase).toBe("complete");
  expect(run.passed).toBe(run.course.route.gates.length);
  expect(run.elapsed).toBe(seconds * 60);
  run.result(place);
  return run;
}

test("every event has a distinct road grid facing forward and ordered checkpoints up to the finish", () => {
  expect(events.filter((c) => c.type === "race")).toHaveLength(11);
  expect(events.filter((c) => c.type !== "race")).toHaveLength(10);
  expect(new Set(events.map((c) => c.id)).size).toBe(events.length);
  expect(new Set(events.map(({ grid }) => [grid.x, grid.z].join())).size).toBe(events.length);
  for (const { grid, route } of events) {
    expect([grid.x, grid.z]).toEqual(route.at(0));
    const [x, z] = route.at(4);
    expect(grid.heading).toBeCloseTo(Math.atan2(x - grid.x, grid.z - z), 5);
    let previous = 0;
    for (const gate of route.gates) {
      expect(gate).toBeGreaterThan(previous);
      expect(distance(route.at(gate), route.at(previous))).toBeGreaterThan(22);
      previous = gate;
    }
    expect(previous).toBe(route.length);
  }
  expect(() => cityEvents(() => null)).toThrow(/disconnected event/i);
});

test("the starting grid offers nine distinct drivable locations with preview images", async () => {
  const positions = new Set();
  const previews = new Set();
  expect(place.spawns[0].id).toBe("");
  for (const { id } of place.spawns) {
    const start = place.starts.find(s => s.id === id);
    if (id) {
      expect(start.road).toBeDefined();
      expect(start.station || start.departure || start.site?.walk).toBeUndefined();
    }
    const [x, z] = place.start;
    const road = id ? arrive(start.road) : { x, z };
    positions.add([road.x, road.z].join());
    const image = new URL("../launch/public/media/starts/" + (id || "bremner") + ".jpg", import.meta.url);
    const bytes = await Bun.file(image).bytes();
    expect(bytes.length).toBeGreaterThan(0);
    previews.add(Bun.hash(bytes));
  }
  expect(previews.size).toBe(place.spawns.length);
  expect(positions.size).toBe(9);
  expect(positions.size).toBe(place.spawns.length);
});

test("every place has a connected road, with clear walking viewpoints near the parked car", () => {
  const clear = openGround(life, district.bounds);
  for (const { road, walk } of place.sights) {
    const { x, z } = arrive(road);
    expect(Math.hypot(x - road.x, z - road.z)).toBeLessThan(1);
    expect(directions(start, [x, z])).not.toBeNull();
    if (walk) {
      expect(clear(...walk)).toBeTrue();
      expect(distance(walk, [x, z])).toBeLessThan(250);
    }
  }
});

test("campus and waterfront shuttle gates stop at the listed destinations in order", () => {
  for (const [id, ...names] of [["campus", "tmu", "lake-devo", "allan-gardens"], ["boardwalk", "harbourfront", "berczy"]]) {
    const { route, stops } = events.find((course) => course.id === id);
    expect(stops).toHaveLength(names.length);
    expect(stops.at(-1)).toBe(route.length);
    for (const [i, m] of stops.entries()) {
      const { x, z } = place.sights.find((site) => site.id === names[i]).road;
      expect(m).toBeGreaterThan(stops[i - 1] ?? 0);
      expect(route.gates).toContain(m);
      expect(distance(route.at(m), [x, z])).toBeLessThan(7);
    }
  }
});

test("bremner opens on the eastbound stadium bend and finishes at the eaton centre", () => {
  const [race] = events;
  expect(race.id).toBe("bremner");
  expect(race.type).toBe("race");
  expect(career(events, { getItem: () => null }).locked(race)).toBeFalse();
  const { route } = race;
  expect(directions(start, route.at(0))).not.toBeNull();
  // the two carriageways curve together here. approach the ballpark from the west.
  let previous = 0;
  for (const point of [[30, -140], [39, -190], [21, -269]]) {
    const { along, d } = route.closest(point);
    expect(d).toBeLessThan(2);
    expect(along).toBeGreaterThan(previous);
    previous = along;
  }
  expect(previous).toBeLessThan(250);
  expect(route.turns.map((turn) => turn.name)).toEqual(["Lower Simcoe St", "Front St W", "Yonge St"]);
  expect(route.turns.every((turn) => Math.abs(turn.bend) < 2)).toBeTrue();
  expect(distance(route.at(route.length), eaton)).toBeLessThan(8);
});

test("the countdown waits for a stopped car at the correct grid and gates cannot be skipped", () => {
  const run = eventRun(queen);
  const start = { ...queen.grid, speed: 0 };
  run.update({ ...start, x: start.x + 1 }, 0);
  run.update({ ...start, speed: -2 }, 0);
  expect(run.phase).toBe("grid");
  for (const count of [3, 2, 1]) {
    run.update(start, (3 - count) * 1000);
    expect(run.phase).toBe("ready");
    expect(run.count).toBe(count);
  }
  run.update(start, 3000);
  expect(run.phase).toBe("racing");
  expect(run.elapsed).toBe(0);
  sample(run, 120, queen.route.length);
  expect(run.passed).toBe(0);
  finish(run);
  const elapsed = run.elapsed;
  sample(run, 9000, 0);
  expect(run.elapsed).toBe(elapsed);
});

test("the Garden Circuit crosses its own start without finishing until lap two", () => {
  const run = launch(garden);
  const { route } = garden;
  const lap = route.length / 2;
  expect(distance(route.at(lap), route.at(0))).toBeLessThan(0.01);
  expect(route.at(route.length)).toEqual(route.at(0));
  expect(objective(run, {}, 0)).toContain("Lap 1 / 2");
  for (const m of route.gates.filter((m) => m < lap)) sample(run, Math.round(m * 3), m);
  sample(run, Math.round(lap * 3), lap);
  expect(run.phase).toBe("racing");
  expect(objective(run, {}, lap + 1)).toContain("Lap 2 / 2");
  expect(finish(run, 140).stars).toBe(3);
});

test("tower loop runs both lake shore carriageways and times two complete laps", () => {
  const tower = events.find(c => c.id === "tower");
  expect(tower.conditions).toEqual({ hour: 23, weather: "rain" });
  const { route } = tower, lap = route.length / 2;
  expect(lap).toBeCloseTo(4570, 0);
  expect(route.at(lap).map(Math.round)).toEqual(route.at(0).map(Math.round));
  expect(route.gates).toHaveLength(96);
  const run = launch(tower);
  for (const m of route.gates.slice(0, 27)) sample(run, Math.round(m * 2), m);
  // the driver cannot earn the return leg by cutting across the median.
  sample(run, 5300, 2755);
  expect(run.passed).toBe(27);
  expect(distance(route.at(route.gates[27]), [369, 455])).toBeLessThan(1);
  for (const m of route.gates.slice(27, 48)) sample(run, Math.round(m * 2), m);
  expect(run.phase).toBe("racing");
  expect(run.lapTimes).toEqual([9140]);
  finish(run, 310);
  expect(run.lapTimes).toEqual([9140, 9460]);
  expect(launch(tower).lapTimes).toEqual([]);
});

test("the gardiner clears both sides of lake shore, even between ramp samples", () => {
  const courses = events.filter(c => c.regional || c.id === "tower");
  for (const lane of carriageways) {
    for (let i = 1; i < lane.length; i++) {
      const a = lane[i - 1], b = lane[i];
      if (Math.min(a[2], b[2]) > 6) continue;
      for (let j = 0; j < 12; j++) {
        const [x, z, height, half] = a.map((n, k) => n + (b[k] - n) * j / 12);
        // allow only flat merges or five metres clear under the 70 cm slab.
        if (height <= .15 || height >= 5.7) continue;
        for (const { route } of courses) {
          const { d } = route.closest([x, z], 0, route.length / 2);
          expect(d).toBeGreaterThan(half + 4.1);
        }
      }
    }
  }
});

test("three waterfront circuits start on regional roads and repeat the same lap", () => {
  const lengths = { endurance: 8291, shortcut: 7359, exhibition: 4951 };
  expect(events.filter(c => c.regional).map(c => c.id)).toEqual(Object.keys(lengths));
  for (const course of events.filter(c => c.regional)) {
    const { id, grid, route } = course, lap = route.length / 2;
    expect(grid.x).toBeGreaterThan(district.bounds[2]);
    expect(Math.abs(lap - lengths[id])).toBeLessThan(1);
    expect(route.turns.some(t => t.name.includes("Gardiner"))).toBeFalse();
    expect(route.points.some(([x]) => x < district.bounds[2])).toBe(id !== "exhibition");
    for (let m = 0; m < lap; m += 25) expect(distance(route.at(m), route.at(m + lap))).toBeLessThan(.01);
    const run = launch(course);
    sample(run, 100, route.gates[0], { carriageway: 1 });
    expect(run.passed).toBe(0);
    finish(run, 600);
    expect(run.lapTimes).toHaveLength(2);
  }
});

test("temporary barriers leave both legs open and only react to a closing car", () => {
  for (const course of events.filter(c => c.id === "tower" || c.regional)) {
    const barriers = circuitBarriers(course);
    expect(barriers.length).toBeGreaterThan(course.regional ? 50 : 300);
    for (const { x, y, z } of barriers) {
      expect(course.route.closest([x, z]).d).toBeGreaterThan(5.29);
      expect(Number.isFinite(y)).toBeTrue();
    }
  }
  const car = { carHeading: 0, carX: 0, carZ: 2, speed: 8 };
  const block = { x: 0, z: 0, u: 1, v: 0 };
  expect(barrierHit(block, car)).toEqual([0, 0, 0, -1, 0, 0]);
  expect(barrierHit(block, { ...car, speed: -2 })).toBeUndefined();
  expect(barrierHit(block, { ...car, carX: 3 })).toBeUndefined();
});

test("race stars follow finishing position, including a single completion star at the back", () => {
  for (const race of events.filter((c) => c.type === "race")) {
    const stars = [1, 2, 3, 4].map((place) => finish(launch(race), 180, place).stars);
    expect(stars).toEqual([3, 2, 1, 1]);
  }
});

test("timed jobs expire even while stopped, and the ferry rewards faster deliveries", () => {
  for (const course of [lastboat, pickup, gallery, express]) {
    const run = launch(course);
    const idle = { ...course.grid, ticks: 0, speed: 0, impact: 0 };
    run.update(idle, 3000 + (course.limit - 1) * 1000);
    expect(run.remaining).toBe(60);
    run.update(idle, 3000 + course.limit * 1000);
    run.result();
    expect(run.phase).toBe("complete");
    expect(run.reason).toBe("Time ran out");
    expect(run.stars).toBe(0);
  }
  expect([60, 70, 90].map((s) => finish(launch(lastboat), s).stars)).toEqual([3, 2, 1]);
});

test("the clinton street link reaches the pizza job and both handoffs require braking", () => {
  const pizza = events.find((c) => c.id === "bitondos");
  const link = place.starts.find((s) => s.id === pizza.id);
  const arrival = arrive(link.road);
  expect(arrival.name).toBe("Clinton Street");
  expect(arrival.heading).toBeCloseTo(pizza.grid.heading, 2);
  const { route, stops } = pizza;
  const curb = [arrival.x, arrival.z];
  expect(distance(curb, route.at(0))).toBeLessThan(28);
  expect(directions(start, curb)).not.toBeNull();
  expect(distance(curb, route.at(stops[0]))).toBeLessThan(4);
  expect(route.turns[0].name).toBe("College St");
  expect(distance(eaton, route.at(stops[1]))).toBeLessThan(8);
  const run = launch(pizza);
  sample(run, 150, stops[0], { speed: 9 });
  expect(run.passed).toBe(0);
  expect(objective(run)).toContain("Bitondo’s");
  sample(run, 250, stops[0]);
  expect(objective(run)).toContain("Pizza on board");
  for (const gate of route.gates.slice(1)) sample(run, Math.round(250 + gate * 2.5), gate, { speed: 19 });
  expect(run.phase).toBe("racing");
  expect(objective(run)).toContain("Eaton Centre");
  sample(run, 8600, route.length);
  expect(run.phase).toBe("complete");
  run.result();
  expect(run.stars).toBe(3);
});

test("both shuttle stops require braking inside the pickup gate", () => {
  expect(pickup.stops).toHaveLength(2);
  const run = launch(pickup);
  let ticks = 0;
  for (const stop of pickup.stops) {
    const index = pickup.route.gates.indexOf(stop);
    expect(index).toBeGreaterThan(run.passed);
    for (const gate of pickup.route.gates.slice(run.passed, index)) sample(run, (ticks += 200), gate);
    sample(run, (ticks += 200), stop, { speed: 5 });
    expect(run.stop).toBeTrue();
    expect(run.passed).toBe(index);
    sample(run, (ticks += 60), stop);
    expect(run.stop).toBeFalse();
    expect(run.passed).toBe(index + 1);
  }
  expect(finish(run, 120).stars).toBe(3);
});

test("fragile deliveries count each collision once, downgrade damaged cargo and fail when broken", () => {
  for (const course of [gallery, express]) {
    expect(finish(launch(course)).stars).toBe(3);
    const run = launch(course);
    sample(run, 60, 10, { impact: 0.4 });
    const cargo = run.cargo;
    sample(run, 61, 10, { impact: 0.4 });
    sample(run, 62, 10, { impact: 0.3 });
    expect(run.cargo).toBe(cargo);
    expect(finish(run).stars).toBe(2);
    const dented = launch(course);
    sample(dented, 60, 10, { impact: 1 });
    expect(finish(dented).stars).toBe(1);
    const broken = launch(course);
    sample(broken, 60, 10, { impact: 1 });
    sample(broken, 120, 20);
    sample(broken, 180, 30, { impact: 1 });
    broken.result();
    expect(broken.phase).toBe("complete");
    expect(broken.reason).toBe("Cargo damaged");
    expect(broken.stars).toBe(0);
  }
});

test("the speed run scores peak km/h and keeps that peak when crossing the line slowly", () => {
  const scores = [134, 135, 154, 155, 174, 175].map((kmh) => {
    const run = launch(dundas);
    sample(run, 90, 20, { speed: kmh / 3.6 });
    finish(run);
    expect(run.speed).toBe(kmh);
    if (kmh < dundas.target) expect(run.reason).toBe("Speed target missed");
    return run.stars;
  });
  expect(scores).toEqual([0, 1, 1, 2, 2, 3]);
});

test("drift rewards every full 2, 4 and 6 seconds at 60 Hz, never rounding a tick up", () => {
  const scores = [119, 120, 239, 240, 359, 360].map((ticks) => {
    const run = launch(slide);
    for (let t = 1; t <= ticks; t++) sample(run, t, t / 6, { speed: 10, slip: 0.6 });
    if (ticks === 119) expect(objective(run)).toContain("1.9 / 2 s");
    if (ticks === 120) expect(objective(run)).toContain("2.0 / 2 s");
    finish(run);
    if (ticks < 120) expect(run.reason).toBe("Drift target missed");
    return run.stars;
  });
  expect(scores).toEqual([0, 1, 1, 2, 2, 3]);
});

test("stationary wheels, scrapes, skipped frames and driving away from the route earn no drift time", () => {
  const run = launch(slide);
  const drift = { speed: 12, slip: 0.5 };
  sample(run, 3, 0, drift);
  sample(run, 6, 1, { ...drift, impact: 0.2 });
  sample(run, 36, 6, drift);
  sample(run, 37, 7, { ...drift, x: 0, z: 0 });
  sample(run, 42, 8, { ...drift, x: 0, z: 1 });
  expect(run.slide).toBe(0);
});

test("career stars unlock the city final, retain the best rated run and persist across sessions", () => {
  const data = new Map();
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
  const profile = career(events, storage);
  expect(profile.save(finish(launch(dundas)))).toBe(0);
  expect(profile.results.size).toBe(0);
  expect(profile.save(finish(launch(queen), 55, 2))).toBe(2);
  expect(profile.save(finish(launch(queen), 65, 1))).toBe(1);
  expect(profile.save(finish(launch(queen), 40, 2))).toBe(0);
  expect(profile.save(finish(launch(queen), 50, 1))).toBe(0);
  profile.save(finish(launch(west), 100, 1));
  profile.save(finish(launch(port), 130, 3));
  expect(profile.stars()).toBe(7);
  expect(profile.locked(crown)).toBeTrue();
  expect(profile.save(finish(launch(port), 120, 2))).toBe(1);
  const restored = career(events, storage);
  expect(restored.stars()).toBe(8);
  expect(restored.locked(crown)).toBeFalse();
  expect(restored.results.get("queen")).toEqual({ stars: 3, ticks: 3000 });
});

test("all twenty-one events can be completed for 63 stars without farming retries", () => {
  const profile = career(events, { getItem: () => null, setItem() {} });
  for (const course of events) {
    expect(profile.locked(course)).toBeFalse();
    const run = launch(course);
    if (course.type === "speed") sample(run, 60, 40, { speed: 49 });
    if (course.type === "time") for (const { year, along } of course.photos) sample(run, 60, along - 15, { year });
    if (course.type === "drift") {
      for (let t = 6; t <= 360; t += 6) sample(run, t, t / 6, { speed: 10, slip: 0.6 });
    }
    finish(run, Math.ceil(course.route.length / 24));
    expect(profile.save(run)).toBe(3);
    expect(profile.save(run)).toBe(0);
  }
  expect(profile.stars()).toBe(63);
});

test("a time run finds a photograph only near its place and in its year, and pays for both without a crash", () => {
  const [first, second] = bay.photos;
  const drive = (...steps) => {
    const run = launch(bay);
    for (const [along, input] of steps) sample(run, 60, along, input);
    return finish(run);
  };
  const both = [[first.along - 10, { year: 1903 }], [second.along + 5, { year: 1906 }]];
  expect(drive(...both)).toMatchObject({ found: [1903, 1904], stars: 3 });
  expect(drive(...both, [600, { year: 1960, impact: 0.6 }])).toMatchObject({ crashed: true, stars: 2 });
  expect(drive(both[0], [second.along, { year: 1912 }])).toMatchObject({ found: [1903], stars: 1 });
  // too early on the street, too slow and too fast at the place.
  expect(drive([first.along, { year: 1890 }], [second.along, { year: 1897 }]).stars).toBe(0);
  expect(drive([first.along - 60, { year: 1903 }], [second.along, { year: 1950 }])).toMatchObject({ found: [], stars: 0, reason: "No photograph found" });
  const run = launch(bay);
  sample(run, 60, 200, { year: 1940 });
  expect(objective(run, null, 200)).toBe("1903 is 123 km/h · photograph in 140 m");
  sample(run, 90, first.along, { year: 1903 });
  expect(objective(run, null, first.along + 1)).toBe("1904 is 122 km/h · photograph in 70 m");
  expect(objective(run, null, 600)).toBe("1 / 2 photographs · Stop at Old City Hall");
});

test("a harder rival tier replaces an easier result with the same stars, and an easier one never replaces it", () => {
  const data = new Map();
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) };
  const profile = career(events, storage);
  expect(profile.save(finish(launch(queen, "rookie"), 60, 1))).toBe(3);
  expect(profile.save(finish(launch(queen, "nightmare"), 70, 1))).toBe(0);
  expect(profile.results.get("queen")).toEqual({ stars: 3, ticks: 4200, tier: "nightmare" });
  expect(profile.save(finish(launch(queen, "rookie"), 50, 1))).toBe(0);
  expect(profile.save(finish(launch(queen, "nightmare"), 80, 1))).toBe(0);
  expect(profile.save(finish(launch(queen, "nightmare"), 40, 2))).toBe(0);
  expect(profile.results.get("queen")).toEqual({ stars: 3, ticks: 4200, tier: "nightmare" });
  expect(career(events, storage).results.get("queen").tier).toBe("nightmare");
  expect(profile.save(finish(launch(queen, "nightmare"), 45, 1))).toBe(0);
  expect(profile.results.get("queen").ticks).toBe(2700);
});

test("invalid saves and unavailable storage cannot grant stars or block session progress", () => {
  const records = {
    missing: { stars: 3, ticks: 60 },
    west: { stars: 4, ticks: 60 },
    crown: { stars: 3, ticks: -1 },
    port: { stars: 3, ticks: 40.5 },
    queen: { stars: 1, ticks: 1000 },
  };
  expect(career(events, { getItem: () => JSON.stringify(records) }).stars()).toBe(1);
  const unavailable = () => {
    throw new Error("storage disabled");
  };
  for (const getItem of [() => "bad JSON", unavailable]) {
    const profile = career(events, { getItem, setItem: unavailable });
    expect(profile.stars()).toBe(0);
    expect(profile.save(finish(launch(queen)))).toBe(3);
    expect(profile.stars()).toBe(3);
  }
});

test("live weather maps current observations and rejects stale, future and incomplete readings", () => {
  const reading = { time: 1800000000, temperature_2m: -2, snowfall: 0, weather_code: 3 };
  const parse = (patch) => conditionsAt({ ...reading, ...patch }, reading.time * 1000);
  const codes = {
    clear: [0, 1, 2],
    overcast: [3, 45, 48],
    rain: [51, 65, 82, 95],
    snow: [71, 73, 75, 77, 85, 86],
  };
  for (const [kind, values] of Object.entries(codes)) {
    for (const weather_code of values) expect(parse({ weather_code })).toBe(kind);
  }
  expect(parse({ time: reading.time - 2700 })).toBe("overcast");
  expect(parse({ snowfall: 0.2 })).toBe("snow");
  for (const patch of [
    { time: reading.time - 2701 },
    { time: reading.time + 2701 },
    { time: null },
    { temperature_2m: NaN },
    { weather_code: "71" },
  ])
    expect(parse(patch)).toBeNull();
  expect(conditionsAt(null)).toBeNull();
});

test("the result tells the time of the winner, the gaps, and how far the others still have to go", () => {
  const rivals = [
    { name: "A", color: "#f00", place: 1, finishTicks: 1200, along: 900 },
    { name: "B", color: "#0f0", place: 3, finishTicks: null, along: 850.4 },
  ];
  const order = finishOrder({ rivals, place: 2 }, 1245, 900);
  expect(order.map(({ name }) => name)).toEqual(["A", "You", "B"]);
  expect(order.map(({ gap }) => gap)).toEqual([clock(1200), "+0.75", "50 m to go"]);
  expect(order.map(({ you }) => you)).toEqual([false, true, false]);
});
