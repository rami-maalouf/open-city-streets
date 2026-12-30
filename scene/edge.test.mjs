import { expect, test } from "bun:test";
import { hoistFlags, slotOf } from "../deck/flags.js";
import { dropped, fallen, gutter, scatterLitter } from "../deck/litter.js";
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

test("leaves whirl behind a car and come to rest, and nothing else moves", () => {
  const trees = Array.from({ length: 12 }, (_, i) => [6 * i, 3, "norwayMaple", 11]), scene = new T.Scene();
  const rows = roadRows([{ name: "Huron Street", one: false, width: 8, points: [[-60, -2], [160, -2]] }]), ways = { has: () => true, roads: () => rows };
  const litter = scatterLitter(scene, around(openLife({ district: { props: [] }, planted: { trees } })), ways, () => 0, picture), mesh = scene.getObjectByName("litter");
  const { data } = mesh.geometry.attributes.spot, places = () => Array.from({ length: mesh.geometry.instanceCount }, (_, i) => [...data.array.slice(i * 12, i * 12 + 3)]);
  const own = { x: 30, z: 0, speed: 0, car: null };
  expect(litter.update(own, [], 1 / 60)).toBeFalse();
  const before = places();
  expect(before.length).toBeGreaterThan(30);
  // a parked car moves nothing, and a fast one passes along the trees.
  const car = { x: -10, z: 0.2, dx: 1, dz: 0, speed: 0 };
  expect(litter.update(own, [car], 1 / 60)).toBeFalse();
  // a car on a road in the air drives over them.
  for (let i = 0; i < 60; i++) expect(litter.update(own, [{ ...car, x: i, speed: 14, roadY: 8 }], 1 / 60)).toBeFalse();
  car.speed = 14;
  let high = 0, moving = false;
  for (let i = 0; i < 400; i++) {
    moving = litter.update(own, [car], 1 / 60);
    car.x += car.speed / 60;
    high = Math.max(high, ...places().map(([, y]) => y));
  }
  expect(high).toBeGreaterThan(0.5);
  expect(high).toBeLessThan(5);
  const after = places(), moved = after.map(([x, , z], i) => Math.hypot(x - before[i][0], z - before[i][2]));
  expect(moved.filter((far) => far > 0.3).length).toBeGreaterThan(40);
  before.forEach(([, , z], i) => { if (z > 5) expect(moved[i]).toBeLessThan(0.01); });
  for (let i = 0; i < 600 && moving; i++) moving = litter.update(own, [], 1 / 60);
  expect(moving).toBeFalse();
  expect(Math.max(...places().map(([, y]) => y))).toBeCloseTo(0.015);
});

test("the same tree always has the same leaves, and a palm has none", () => {
  expect(fallen(10, 20, "norwayMaple", 11, [1, 1, 1])).toEqual(fallen(10, 20, "norwayMaple", 11, [1, 1, 1]));
  expect(fallen(10, 20, "datePalm", 11, [1, 1, 1])).toEqual([]);
  const bins = Array.from({ length: 60 }, (_, i) => dropped(7 * i, 3)).filter((heap) => heap.length);
  expect(bins.length).toBeGreaterThan(8);
  expect(bins.length).toBeLessThan(40);
});

test("the wind leaves most of them in the gutter, and never on a corner or on a road in the air", () => {
  const road = { name: "Huron Street", one: false, width: 8, points: [[0, 0], [100, 0]] }, other = { name: "Sussex Avenue", one: false, width: 8, points: [[100, -50], [100, 0], [100, 50]] };
  const rows = roadRows([road, other]), kerb = gutter(rows, 50, 5.2);
  expect([kerb.x, kerb.z]).toEqual([50, 3.92]);
  expect(gutter(rows, 50, -5.2).z).toBeCloseTo(-3.92);
  expect(gutter(rows, 50, 12)).toBeUndefined();
  expect(gutter(rows, 95.5, 5.2)).toBeUndefined();
  expect(gutter(roadRows([{ ...road, deck: 1 }]), 50, 5.2)).toBeUndefined();
  const heap = fallen(50, 5.2, "norwayMaple", 11, [1, 1, 1], kerb), swept = heap.filter(({ z }) => z > 3.3 && z < 3.93);
  expect(swept.length).toBeGreaterThan(6);
  for (const { x } of swept) expect(Math.abs(x - 50)).toBeLessThan(7);
});
