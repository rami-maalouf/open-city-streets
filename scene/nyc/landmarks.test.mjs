import { expect, test } from "bun:test";
import { readCity } from "../pack/read.mjs";
import midtown from "./midtown.json";

test("the extract retains the historic sites and ground-floor businesses", () => {
  const buildings = new Set(midtown.buildings.map((entry) => entry.id));
  for (const id of [266170801, 266170808, 138141251, 258646144]) expect(buildings.has(id)).toBe(true);
  expect(midtown.retail.length).toBeGreaterThan(3000);
  expect(
    midtown.retail.every(
      ([x, y, type]) => Number.isFinite(x) && Number.isFinite(y) && ["food", "shop"].includes(type),
    ),
  ).toBe(true);
});

// x points south and y points east here.
const within = (ring, [x, y]) =>
  ring.reduce((odd, [a, b], i) => {
    const [c, d] = ring.at(i - 1);
    return b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b) ? !odd : odd;
  }, false);

test("the extract keeps the rivers beside midtown, and every tunnel below them has an end ashore", () => {
  const wet = (point) => midtown.water.some((ring) => within(ring, point));
  // the east river beyond 38th street, and the hudson beside the cruise terminal.
  expect([[1250, 1500], [-1200, -1000]].map(wet)).toEqual([true, true]);
  expect(midtown.roads.flatMap(({ points }) => points).filter(wet)).toEqual([]);
  expect(midtown.tunnels.length).toBeGreaterThan(0);
  const [north, west, south, east] = midtown.bounds;
  for (const tunnel of midtown.tunnels) {
    const ashore = [tunnel[0], tunnel.at(-1)].filter(([x, y]) => x > north && x < south && y > west && y < east && !wet([x, y]));
    expect(ashore.length).toBe(1);
    expect(tunnel.some(wet)).toBe(true);
  }
});

const output = process.env.MIDTOWN_OUTPUT;
test.if(!!output)("the built scene batches ordinary walls and landmark displays", async () => {
  const { batch } = await readCity(output + "/deck/city");
  const walls = batch("wall");
  expect(walls.triangles).toBeGreaterThan(50000);
  expect(walls.max[0] - walls.min[0]).toBeGreaterThan(2400);
  expect(batch("nycampaign").triangles).toBeGreaterThan(8);
  const displays = batch("nydisplay");
  expect(displays.min[2]).toBeLessThan(-570); // plaza flags
  expect(displays.max[2]).toBeGreaterThan(700); // arena
  expect(displays.max[1]).toBeGreaterThan(110); // annual numerals
  expect(batch("rink").max[1]).toBeLessThan(0.3);
});
