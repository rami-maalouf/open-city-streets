import { expect, test } from "bun:test";
import { onDeck } from "../pack/stage.mjs";

// roads that run towards the east, far from the inner city. each one has a line of [x, z, height above the ground in metres].
const road = (width, layer, ...line) => ["Road", width, layer, 1, line.flatMap(([x, z]) => [x, z]), line.map(([, , up]) => 100 * up)];
// draws these roads on a land, and gives every surface back as its four corners, with the number of its road.
const draw = (roads, land = () => 0) =>
  onDeck("sf", ["roads.js"], async (load) => {
    const { roadIndex } = await load("roads.js"), index = roadIndex({ roads, buildings: [], airports: [], core: [-100, -100, 100, 100] }, land), found = [];
    roads.forEach(([, , , , p], r) => {
      for (let k = 0; k < p.length - 2; k += 2) {
        const drawing = index.decks.lay(r, k, (...corners) => found.push({ r, corners: corners.slice(0, 4) }));
        while (!drawing.next().done);
      }
    });
    return { found, index };
  });
const span = (corners, i) => [Math.min(...corners.map((c) => c[i])), Math.max(...corners.map((c) => c[i]))];
// the walls across the way of a car at x, between two places along the road.
const across = (found, x, from, to) =>
  found.filter(({ corners }) => {
    const [[north, south], [low, high], [west, east]] = [0, 1, 2].map((i) => span(corners, i));
    return high - low > 0.5 && east - west < 0.5 && north < x && south > x && west > from && east < to;
  });

test("an open road and the tunnel behind it are one surface, also on a steep hillside", async () => {
  const land = (x) => (x - 5000) / 3, roads = [road(10, 0, [5000, 0, 0], [5000, 60, -4.2]), road(10, -1, [5000, 60, -4.2], [5000, 120, -8])];
  const { found, index } = await draw(roads, land);
  for (const x of [4995, 5000, 5005]) expect(index.surface(0, 0, 1, x, 60)).toBeCloseTo(index.surface(1, 0, 0, x, 60), 6);
  for (const x of [4997.5, 5002.5]) expect(across(found, x, 55, 65)).toEqual([]);
}, 30_000);

test("the edge of a narrower road on a bridge comes in slowly, and no wall stands across the lane", async () => {
  const { found } = await draw([road(16, 1, [5000, 0, 6], [5000, 100, 6]), road(6, 1, [5000, 100, 6], [5000, 200, 6])]);
  for (const x of [4994, 5006]) expect(across(found, x, 95, 105)).toEqual([]);
  // so far from its middle is the wall of a road where one of its surfaces ends.
  const edge = (road, z) => Math.max(...found.filter(({ r }) => r === road).flatMap(({ corners }) => corners.filter((c) => Math.abs(c[2] - z) < 0.01).map(([x]) => x - 5000)));
  expect(edge(1, 100)).toBeCloseTo(edge(0, 100), 2);
  expect(edge(1, 200)).toBeCloseTo(edge(0, 100) - 5, 2);
}, 30_000);

test("the beams of a low bridge leave room for a car on the road below", async () => {
  const lowest = async (up) => {
    const { found } = await draw([road(10, 1, [4900, 100, 0], [4960, 100, up], [5040, 100, up], [5100, 100, 0]), road(10, 0, [5000, 0, 0.01], [5000, 200, 0.01])]);
    // its columns stand on the ground beside the road.
    return Math.min(...found.filter(({ r, corners }) => r === 0 && span(corners, 0)[0] < 5005 && span(corners, 0)[1] > 4995).map(({ corners }) => span(corners, 1)[0]).filter((y) => y > 0.5));
  };
  // the girders of a bridge are 1.5 m deep, and in a low one they leave 2.2 m.
  expect(await lowest(6.4)).toBeCloseTo(4.9, 2);
  expect(await lowest(3.2)).toBeGreaterThan(2.19);
}, 30_000);
