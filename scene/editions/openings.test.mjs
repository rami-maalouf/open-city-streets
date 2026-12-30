import { expect, test } from "bun:test";
import { onDeck } from "../pack/stage.mjs";
import { groundOpenings } from "./openings.mjs";

// each road leaves the city towards the west. the heights of its points are in centimetres above the ground.
const core = [-100, -100, 100, 100], half = 8 / 2 + 0.68 + 0.07;
const road = (x, layer, ...points) => ["Low Road", 8, layer, 1, points.flatMap(([z]) => [x, z]), points.map(([, up]) => up)];
const openings = (...roads) => onDeck("sf", ["roads.js"], (load) => groundOpenings(load, { roads, core, level: () => 0 }));

test("the ground is open where a road lies below it, and closed above a tunnel", async () => {
  const [one, ...more] = await openings(road(0, -1, [60, 0], [110, 0], [190, -800], [240, -800]));
  expect(more).toEqual([]);
  // a road that goes down one metre in ten has left the ground after 1.5 m, and has a roof after 53 m.
  [0, 111.5, 0, 163, half].forEach((n, i) => expect(one[i]).toBeCloseTo(n, 1));
}, 30_000);

test("the ground stays closed below a bridge, far from the city, and where the page draws no road", async () => {
  expect(await openings(road(0, 1, [110, 0], [190, 600], [240, 600]))).toEqual([]);
  expect(await openings(road(400, 0, [110, 0], [190, -400], [240, -400]))).toEqual([]);
  // the streets of the city lie above this one until it crosses the border.
  const all = await openings(road(0, 0, [-60, 0], [0, -300], [160, -300]));
  expect(all.length).toBeGreaterThan(0);
  for (const [, from, , to] of all) expect(Math.min(from, to)).toBeGreaterThan(90);
  expect(Math.max(...all.map(([, , , to]) => to))).toBeCloseTo(160, 1);
}, 30_000);
