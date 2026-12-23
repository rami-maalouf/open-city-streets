import { expect, test } from "bun:test";
import { offices } from "../deck/skyline.js";
import { readCity } from "./pack/read.mjs";

// the bounds and the triangle counts are enough to catch a missing landmark.
const { batch } = await readCity(new URL("../deck/city/", import.meta.url).pathname);

test("financial district window batches follow the surveyed roofs and folds", () => {
  for (const [name, height] of Object.entries({
    firstCanadian: 281, scotiaPlaza: 274.1, tdCentre: 216.9,
    commerceWest: 229, royalBank: 176, brookfield: 238.93,
  })) {
    expect(offices[name]).toBeDefined();
    expect(batch(name).max[1]).toBeCloseTo(height, 1);
  }
  expect(batch("royalBank").triangles).toBeGreaterThan(350);
  expect(batch("gilt").max[1]).toBeCloseTo(180);
  expect(batch("blackSteel").max[1]).toBeCloseTo(222.9, 1);
  expect(batch("officeSigns").min[1]).toBeGreaterThan(140);
});

test("campuses, the conservatory and the dog fountain keep their distinct geometry", () => {
  expect(batch("cityPlaques").triangles).toBeGreaterThanOrEqual(14);
  expect(batch("learningCentre").max[1]).toBeCloseTo(32.6, 1);
  expect(batch("tmuBlue").min[1]).toBeLessThan(6);
  expect(batch("campusWindows").max[1]).toBeGreaterThan(15);
  expect(batch("palmGlass").max[1]).toBeGreaterThan(12);
  expect(batch("goldBone").max[1]).toBeGreaterThan(6.7);
  expect(batch("pond").max[1]).toBeGreaterThan(5);
});

test("the standing sign and reflecting pool share the north edge of the rink", async () => {
  const sign = batch("nathanLights");
  const pool = batch("nathanPool");
  expect(sign.max[1] - sign.min[1]).toBeCloseTo(3, 1);
  expect(sign.max[2] - sign.min[2]).toBeGreaterThan(24);
  expect(pool.max[1]).toBeLessThan(sign.min[1]);
  const { buildings, obstacles } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  const centre = [-1297.45, -640.4];
  expect(obstacles.some(([x, z, r]) => Math.hypot(x - centre[0], z - centre[1]) < r)).toBe(true);
  // the collision outline must follow the actual water, including its rotated corners.
  const edge = buildings.find((ring) =>
    [0, 1].every((axis) => {
      const values = ring.map((p) => p[axis]);
      const i = axis * 2;
      return (
        Math.abs(Math.min(...values) - pool.min[i]) < 1 && Math.abs(Math.max(...values) - pool.max[i]) < 1
      );
    }),
  );
  expect(edge).toBeDefined();
});

test("the curved mall screen faces the fountains across yonge", () => {
  const mall = batch("mallled");
  const jets = batch("sankofawater");
  expect(mall.min[2]).toBeGreaterThan(jets.max[2]);
  expect(mall.max[2] - mall.min[2]).toBeGreaterThan(6);
  expect(mall.min[1]).toBeGreaterThan(20);
  expect(batch("squarescreens").max[1]).toBeGreaterThan(40);
});

test("the pizzeria signs and windows share one batch facing clinton street", () => {
  const shop = batch("bitondos");
  expect(shop.triangles).toBe(10);
  expect(shop.min[0]).toBeCloseTo(-1494, 0);
  expect(shop.max[0]).toBeCloseTo(-1486, 0);
  expect(shop.max[2]).toBeLessThan(1757);
  expect(shop.max[1]).toBeGreaterThan(4.5);
  expect(batch("clintonBrick").max[1]).toBeCloseTo(7.55);
});

test("the ordinary buildings are plain walls and roofs across the whole city", async () => {
  const walls = batch("wall"), roofs = batch("roofing");
  // one wall is two triangles, whatever its windows and shops look like.
  const { buildings } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  expect(walls.triangles).toBeGreaterThan(8 * buildings.length);
  expect(walls.triangles).toBeLessThan(25 * buildings.length);
  for (const { min, max } of [walls, roofs]) {
    expect(max[0] - min[0]).toBeGreaterThan(3500);
    expect(max[1]).toBeGreaterThan(150);
  }
  expect(walls.min[1]).toBe(0);
});

test("both waterfront beaches have sand, shade and walkable gaps between chairs", async () => {
  const { obstacles } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  const sand = batch("beach");
  expect(sand.min[2]).toBeLessThan(-1980);
  expect(sand.max[2]).toBeGreaterThan(-234);
  for (const [material, west, east, umbrellas, chairs] of [
    ["parasolPink", 1870, 1985, 36, 150],
    ["parasolYellow", 230, 342, 18, 72],
  ]) {
    const canopy = batch(material);
    expect(canopy.max[1]).toBeGreaterThan(2.6);
    const here = obstacles.filter(
      ([x, z]) => -z > west && -z < east && (material === "parasolPink" ? x > -336 && x < -210 : x > 340),
    );
    const poles = here.filter(([, , radius]) => radius === 0.1);
    const seats = here.filter(([, , radius]) => radius === 0.41);
    expect(poles).toHaveLength(umbrellas);
    expect(seats).toHaveLength(chairs);
    for (const [x, z] of seats) {
      const nearest = Math.min(...poles.map(([u, v]) => Math.hypot(u - x, v - z)));
      expect(nearest).toBeGreaterThan(0.9);
      expect(nearest).toBeLessThan(1.5);
    }
  }
});

test("the five ferry booths leave open boarding lanes and both harbours have boats", async () => {
  const { obstacles } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  const booths = obstacles.filter(
    ([x, z, radius]) => x > 16 && x < 52 && z < -1250 && z > -1290 && radius === 1.32,
  );
  expect(booths).toHaveLength(5);
  for (const [i, [x, z, r]] of booths.entries()) {
    for (const [u, v, radius] of booths.slice(i + 1)) {
      expect(Math.hypot(u - x, v - z) - r - radius).toBeGreaterThan(2);
    }
  }
  const boats = batch("boatShadow");
  expect(boats.min[2]).toBeLessThan(-1360);
  expect(boats.max[2]).toBeGreaterThan(-580);
  expect(boats.triangles).toBeGreaterThan(30);
  expect(batch("harbourPanels").max[1]).toBeGreaterThan(11);
});

test("the distillery gate admits pedestrians, and the elevated conveyor leaves trinity open", async () => {
  const { obstacles } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  const { walks } = await Bun.file(new URL("../deck/footways.json", import.meta.url)).json();
  // east along tank house lane, south along trinity street, from their intersection.
  const metres = ([x, z, r]) => [
    -0.306 * (x + 1065.26) - 0.952 * (z + 2574.66),
    0.952 * (x + 1065.26) - 0.306 * (z + 2574.66),
    r,
  ];
  const bollards = obstacles
    .map(metres)
    .filter(([x, y]) => Math.abs(y + 44.11) < 0.15 && Math.abs(x) < 7)
    .sort(([a], [b]) => a - b);
  expect(bollards).toHaveLength(6);
  for (const i of [0, 1, 3, 4]) {
    const [x, , r] = bollards[i];
    const [u, , radius] = bollards[i + 1];
    const gap = u - x - r - radius;
    expect(gap).toBeGreaterThan(0.7);
    expect(gap).toBeLessThan(1.96);
  }
  const lanes = walks.map((line) => line.map(metres));
  expect(
    lanes.some((path) => path.every(([x]) => Math.abs(x) < 6) && path[0][1] < -30 && path.at(-1)[1] > 40),
  ).toBe(true);
  expect(
    lanes.some((path) => path.every(([, y]) => Math.abs(y) < 3) && path[0][0] < 5 && path.at(-1)[0] > 60),
  ).toBe(true);
  expect(batch("millBrick").max[1]).toBeCloseTo(35, 1);
  expect(batch("millClock").triangles).toBe(8);
  expect(batch("millLocks").max[1]).toBeLessThan(batch("millBulb").min[1]);
});

test("the CN Tower is a single landmark with both decks and a walkable entrance canopy", async () => {
  const tower = batch("cnTower");
  expect(tower.max[1]).toBeCloseTo(553.33, 2);
  const roles = new Set();
  const feet = new Set();
  let lower = 0, upper = 0;
  for (const [x, h, z, role, light] of tower.points) {
    const radius = Math.hypot(x + 209, z + 357);
    roles.add(role);
    if (!(light > 0)) throw Error("unlit tower surface");
    if (role === 1 && h === 0 && radius > 27) feet.add([x.toFixed(2), z.toFixed(2)].join(","));
    if (role === 6 && h > 340 && h < 355) lower = Math.max(lower, radius);
    if (role === 6 && h > 440) upper = Math.max(upper, radius);
  }
  expect(roles).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));
  expect(lower).toBeCloseTo(22.57, 2);
  expect(upper).toBeCloseTo(10.61, 2);
  expect(feet.size).toBe(6);
  const { buildings } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  const base = buildings.find((ring) => ring.every(([x, z]) => Math.hypot(x + 209, z + 357) < 29));
  for (const corner of feet) {
    const [x, z] = corner.split(",").map(Number);
    expect(base.some(([u, v]) => Math.hypot(x - u, z - v) < 0.03)).toBeTrue();
  }
  expect(base.filter(([x, z]) => Math.hypot(x + 209, z + 357) > 25)).toHaveLength(6);
});
