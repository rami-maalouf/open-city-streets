// the car on seventh avenue in new york and on queen street in toronto: what it hears and
// feels comes from the seam and the rail that it sees.
import { expect, test } from "bun:test";
import { createRide } from "../deck/ride.js";
import { byCell, cellSize, roadRows, streetMap, trackMap, trackRows } from "../deck/street-map.js";
import { cities, ground, groundAt, touch } from "../deck/street-surface.js";

// the four cells around a place are enough for a short drive.
function lay(city, [x, z], roads, tracks = []) {
  const map = streetMap(), rails = trackMap();
  const fill = (table, cells, works) => cells.forEach((rows, name) => {
    const [i, j] = name.split(",").map(Number);
    if (Math.max(Math.abs((i + 0.5) * cellSize - x), Math.abs((j + 0.5) * cellSize - z)) < cellSize) table.add(i, j, rows, works);
  });
  fill(map, byCell(roadRows(roads)), touch(city));
  fill(rails, byCell(trackRows(tracks, city.tracks), 0));
  return groundAt(city, map, rails);
}
const avenue = { name: "7th Avenue", one: true, width: 14.53, points: [[52.42, 38.19], [122.72, 75.81], [207.08, 122.35], [900, 505]] };
const seventh = lay(cities["midtown-drive"], [500, 300], [avenue]);
// the wheels of the sedan, as the model has them: z is ahead and x is left.
const wheelbase = 2.857, front = 0.501, track = 0.806;
const wheels = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([side, end]) => ({
  position: { x: side * track, z: end > 0 ? wheelbase * (1 - front) : -wheelbase * front },
}));

// a straight line from a to b, s metres along it and d metres to its right.
function line(look, a, b) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (b[0] - a[0]) / long, v = (b[1] - a[1]) / long;
  const heading = Math.atan2(u, -v), spotOn = (s, d) => [a[0] + u * s - v * d, a[1] + v * s + u * d];
  // drive from s at an offset d. speed is metres a second at each time.
  function drive(s, d, metres, speed) {
    const ride = createRide(look), knocks = [], path = [];
    let gone = 0;
    for (let tick = 0; gone < metres && tick < 6000; tick++) {
      const [x, z] = spotOn(s + gone, d);
      ride.advance({ x, z, heading, ticks: tick }, wheels, 1 / 60);
      knocks.push(...ride.knocks);
      path.push({ tick, gone, heave: ride.heave, pitch: ride.pitch, roll: ride.roll, seat: ride.seat });
      gone += speed(tick / 60, gone) / 60;
    }
    return { knocks, path };
  }
  return { drive, heading, spotOn, under: (s, d) => look(...spotOn(s, d), {}) };
}
const { drive, heading, spotOn, under } = line(seventh, avenue.points[2], avenue.points[3]);
const pieces = (d, from, to) => {
  const list = [];
  for (let s = from, last = under(from, d).piece; s < to; s += 0.02) {
    const { piece, ground } = under(s, d);
    if (piece !== last) list.push({ s, ground });
    last = piece;
  }
  return list;
};
// a crack that both wheels of an axle cross, with nothing else near it.
function lonely(d) {
  for (let s = 20; s < 700; s++) {
    const near = [-track, track].map((side) => pieces(d + side, s - 4, s + 14));
    if (near.every((list) => list.length === 2 && list[0].ground === ground.seal && Math.abs(list[0].s - s - 5) < 2)) return s;
  }
}
const lane = 14.53 / 4, middle = lane / 2, start = lonely(middle);

test("the front and the rear axle knock once, a wheelbase apart", () => {
  const gaps = [20, 40].map((kmh) => {
    const { knocks } = drive(start - 1, middle, 12, () => kmh / 3.6);
    expect(knocks).toHaveLength(4);
    for (const left of [true, false]) {
      const [first, second] = knocks.filter((knock) => knock.left === left);
      expect([first.front, second.front]).toEqual([true, false]);
      expect((second.at - first.at) / 60).toBeCloseTo(wheelbase / (kmh / 3.6), 3);
    }
    const [first, second] = knocks.filter((knock) => knock.left);
    return second.at - first.at;
  });
  expect(gaps[0] / gaps[1]).toBeCloseTo(2, 2);
});

test("a car that stops astride the seam knocks again only when its rear wheels cross", () => {
  const seam = pieces(middle, start, start + 12)[0].s, from = start - 1;
  // the front wheels pass, the car waits for three seconds with the seam under it, then rolls on.
  const halt = seam - from + 0.3;
  let waited = 0;
  const { knocks, path } = drive(from, middle, 12, (time, gone) => (gone >= halt && waited++ < 180 ? 0 : 4));
  expect(knocks).toHaveLength(4);
  const [first, , second] = knocks.sort((p, q) => p.at - q.at);
  expect(first.front).toBe(true);
  expect(second.front).toBe(false);
  expect((second.at - first.at) / 60).toBeGreaterThan(3);
  // and the car comes to rest while it waits.
  const waiting = path.find(({ tick }) => tick > second.at - 40);
  expect(Math.abs(waiting.seat)).toBeLessThan(1e-5);
});

test("no seam, no knock and no movement", () => {
  // the longest clean piece of any lane.
  let best = { length: 0 };
  for (let n = 0; n < 4; n++) {
    const d = (n - 1.5) * lane, edges = [-track, track].flatMap((side) => pieces(d + side, 10, 700).map(({ s }) => s)).sort((p, q) => p - q);
    edges.forEach((s, i) => {
      const length = (edges[i + 1] ?? s) - s;
      if (length > best.length) best = { length, s, d };
    });
  }
  expect(best.length).toBeGreaterThan(9);
  const { knocks, path } = drive(best.s + wheelbase, best.d, best.length - 2 * wheelbase, () => 8);
  expect(knocks).toHaveLength(0);
  for (const { heave, pitch, roll, seat } of path) {
    expect(Math.abs(heave - path[0].heave)).toBeLessThan(1e-6);
    expect(Math.abs(pitch) + Math.abs(roll) + Math.abs(seat)).toBeLessThan(0.004);
  }
});

test("a wheel over a cover moves its own corner of the car", () => {
  let at;
  for (let s = 15; s < 700 && !at; s += 0.1) if (under(s, middle).ground === ground.iron) at = s;
  // the left wheels cross it and the right ones pass beside it.
  const { knocks, path } = drive(at - 5, middle + track, 14, () => 8);
  const iron = knocks.filter((knock) => knock.ground === ground.iron);
  expect(iron.map(({ left, front }) => [left, front])).toEqual([[true, true], [true, false]]);
  expect(Math.max(...path.map(({ roll }) => Math.abs(roll)))).toBeGreaterThan(0.001);
});

test("the size of a frame changes nothing", () => {
  const ride = [createRide(seventh), createRide(seventh)];
  const at = (tick) => {
    const [x, z] = spotOn(start + (tick * 11) / 60, middle);
    return { x, z, heading, ticks: tick };
  };
  const heard = [[], []];
  for (let tick = 0; tick <= 1500; tick++) heard[0].push(...ride[0].advance(at(tick), wheels, 1 / 60).knocks);
  for (let tick = 0; tick <= 1500; tick += 3) heard[1].push(...ride[1].advance(at(tick), wheels, 3 / 60).knocks);
  const same = (list, { wheel, at }) => list.some((other) => other.wheel === wheel && Math.abs(other.at - at) < 0.05);
  expect(heard[0].length).toBeGreaterThan(20);
  expect(heard[1].filter((knock) => !same(heard[0], knock))).toHaveLength(0);
  // a tyre may graze the corner of a repair in one of them and just miss it in the other.
  expect(heard[0].filter((knock) => !same(heard[1], knock)).length).toBeLessThan(heard[0].length * 0.05);
  expect(ride[1].heave).toBeCloseTo(ride[0].heave, 3);
  expect(ride[1].pitch).toBeCloseTo(ride[0].pitch, 3);
});

// the 501 runs in the middle of queen street, here west of spadina avenue.
const district = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
const [here, there] = [[-879, 442.2], [-879.95, 438.83]];
const queen = lay(cities["toronto-drive"], here, district.roads, district.tracks), way = line(queen, here, there);
const across = line(queen, [here[0] - 8 * Math.cos(way.heading), here[1] - 8 * Math.sin(way.heading)], [here[0] + 8 * Math.cos(way.heading), here[1] + 8 * Math.sin(way.heading)]);
const onRails = ({ knocks }) => knocks.filter((knock) => knock.ground === ground.rail).sort((p, q) => p.at - q.at);

test("the two axles meet the rails of the 501 one after the other", () => {
  const gaps = [20, 40].map((kmh) => {
    const rails = onRails(across.drive(0, 0, 16, () => kmh / 3.6));
    // two tracks have four rails, and four wheels cross each of them.
    expect(rails).toHaveLength(16);
    const left = rails.filter((knock) => knock.left), first = left.find((knock) => knock.front), second = left.find((knock) => !knock.front);
    expect((second.at - first.at) / 60).toBeCloseTo(wheelbase / (kmh / 3.6), 3);
    return second.at - first.at;
  });
  expect(gaps[0] / gaps[1]).toBeCloseTo(2, 2);
});

test("a car that stops astride a rail waits for the second knock, and one beside the track hears none", () => {
  const reach = onRails(across.drive(0, 0, 16, () => 4))[0].at / 60 * 4 + 0.3;
  let waited = 0;
  const rails = onRails(across.drive(0, 0, 16, (time, gone) => (gone >= reach && waited++ < 120 ? 0 : 4)));
  const front = rails.find((knock) => knock.front), rear = rails.find((knock) => !knock.front);
  expect((rear.at - front.at) / 60).toBeGreaterThan(2);
  expect(onRails(way.drive(-40, 5.2, 60, () => 9))).toHaveLength(0);
});

test("a wheel throws up the water that it rolls into, and only once", () => {
  // a pool from ten to thirteen metres, across the whole lane.
  const [a, b] = [avenue.points[2], avenue.points[3]], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const along = (x, z) => ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / long;
  const pool = (x, z) => +(along(x, z) > 10 && along(x, z) < 13);
  for (const speed of [3, 12]) {
    const ride = createRide(seventh, pool), splashes = [];
    for (let tick = 0; (tick / 60) * speed < 24; tick++) {
      const [x, z] = spotOn((tick / 60) * speed, 0);
      ride.advance({ x, z, heading, ticks: tick }, wheels, 1 / 60);
      splashes.push(...ride.knocks.filter((knock) => knock.ground === ground.water));
    }
    expect(splashes.length).toBe(4);
    const [front, rear] = [true, false].map((end) => splashes.filter((s) => s.front === end));
    expect(front.length).toBe(2);
    expect((rear[0].at - front[0].at) / 60).toBeCloseTo((wheels[2].position.z - wheels[0].position.z) / speed, 1);
  }
});
