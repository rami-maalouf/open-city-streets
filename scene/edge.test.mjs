import { expect, test } from "bun:test";
import { hoistFlags, slotOf } from "../deck/flags.js";
import { polesOf } from "../deck/poles.js";
import { raiseSteam, steaming } from "../deck/steam.js";
import { roadRows } from "../deck/street-map.js";
import { cities, coversOn, ground, surfaceAt } from "../deck/street-surface.js";
import * as T from "../deck/three.js";
import { openLife } from "./pack/life.mjs";

const midtown = cities["midtown-drive"], avenue = roadRows([{ name: "6th Avenue", one: true, width: 18, points: [[0, 100], [500, 100]] }]);
const picture = () => new T.Texture();
const around = (all) => ({ use: (user) => all.over(-600, -600, 600, 600).forEach(user.add) });

test("the covers that let steam out are those that the road draws", () => {
  const covers = avenue.flatMap((row) => coversOn(midtown, row)), rows = avenue.flat();
  expect(covers.length).toBeGreaterThan(20);
  const works = (1 << midtown.works.length) - 1;
  for (const { x, z } of covers) {
    const below = surfaceAt(midtown, rows, { row: 0, along: x, aside: z - 100, kerb: 9 - Math.abs(z - 100), works }, {}).ground;
    // a steel plate of a building site may lie on one.
    expect([ground.iron, ground.steel]).toContain(below);
  }
  const leaks = steaming({ roads: () => avenue }, 0, 0, midtown);
  expect(leaks.length).toBeGreaterThan(1);
  expect(leaks.length).toBeLessThan(covers.length / 3);
});

test("only new york has the striped pipes, and every city has flagpoles", () => {
  for (const city of ["toronto", "midtown", "sf", "calgary", "beirut", "dubai"]) {
    const { number, model } = polesOf(city + "-drive");
    expect(model("lamp", "flag").bulbs).toEqual([]);
    if (city === "midtown") expect(number("lamp", "stack")).toBeGreaterThan(0);
    else expect(() => number("lamp", "stack")).toThrow();
  }
});

test("steam rises near the eye and nowhere else", () => {
  const scene = new T.Scene(), ways = { has: () => true, roads: (i, j) => (i === 0 && j === 0 ? avenue : []) };
  const steam = raiseSteam(scene, ways, around(openLife({ district: { props: [] } })), new Map(), picture), mesh = scene.getObjectByName("steam");
  steam.follow({ x: 200, z: 100 });
  expect(mesh.visible).toBeTrue();
  expect(mesh.geometry.instanceCount).toBeGreaterThan(0);
  steam.follow({ x: 5000, z: 5000 });
  expect(mesh.visible).toBeFalse();
});

test("a flag goes with its pole, and a long row shows many nations", () => {
  const props = [0, 1, 2].map((i) => ({ kind: "lamp", x: 10 * i, z: 0, angle: 0, look: "flag", sign: "canada" }));
  const scene = new T.Scene(), broken = new Map(), flags = hoistFlags(scene, around(openLife({ district: { props } })), broken, picture), mesh = scene.getObjectByName("flags");
  flags.follow({ x: 0, z: 0 });
  expect(mesh.geometry.instanceCount).toBe(3);
  broken.set(1, {});
  flags.follow({ x: 0, z: 0 });
  expect(mesh.geometry.instanceCount).toBe(2);
  expect(new Set(Array.from({ length: 40 }, (_, id) => slotOf("nations", id))).size).toBeGreaterThan(12);
  expect(slotOf("canada", 7)).toBe(0);
});
