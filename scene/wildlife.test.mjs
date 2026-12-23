import { expect, test } from "bun:test";
import district from "../deck/district.json";
import walks from "../deck/footways.json";
import { openGround, streetClearance } from "../deck/spatial.js";
import { raccoonLife } from "../deck/wildlife.js";
import { openLife } from "./pack/life.mjs";

const bremner = { x: 21.745, z: -268.604, walking: true };
const ground = () => 0.145;
const life = openLife({ district, footways: walks, raccoons: true });
const clearance = streetClearance(life, { radius: 0.24 }), clear = openGround(life, district.bounds);
function wildlife() {
  const animals = raccoonLife(life, ground, clearance, clear);
  life.work();
  return animals;
}
const pair = (animals) => animals.filter((a) => a.home.opening);

test("raccoons live throughout toronto, with more foraging sites active after dark", () => {
  const city = wildlife();
  const [north, east, south, west] = district.bounds;
  function population(darkness) {
    city.reset();
    const homes = new Set(), parks = new Set();
    let largest = 0;
    for (let x = north; x < south; x += 100)
      for (let z = east; z < west; z += 100) {
        const nearby = city.update({ x, z, walking: true }, 0, darkness, [], []);
        largest = Math.max(largest, nearby.length);
        for (const a of nearby) {
          if (!clear(a.x, a.z)) throw Error("blocked raccoon spawn at " + [a.x, a.z]);
          homes.add(a.home);
          if (a.home.park) parks.add(a.home);
        }
      }
    expect(largest).toBeLessThanOrEqual(32);
    expect(parks.size).toBeGreaterThan(200);
    return homes.size;
  }
  const day = population(0);
  expect(day).toBeGreaterThan(1000);
  expect(population(1)).toBeGreaterThan(day * 1.4);
});

test("the tower, ferry, union, yonge, kensington, queen's park and distillery have daytime sightings", () => {
  const city = wildlife();
  const stops = [
    [-209, -357], [-53, -1180], [-571, -952], [-1696, -872],
    [-1569, 855], [-2508, 36], [-1133, -2600],
  ];
  for (const [x, z] of stops) {
    const nearby = city.update({ x, z, walking: true }, 0, 0, [], []);
    expect(nearby.some((a) => a.distance2 < 40 ** 2)).toBe(true);
  }
});

test("the bremner pair keeps its identity, reacts to a walker, and resets on restart", () => {
  const city = wildlife();
  const [a, b] = pair(city.update(bremner, 0, 0, [], []));
  const { x, z, style } = a;
  expect(b.scale).toBeLessThan(a.scale);
  expect(city.update({ ...bremner, x: 38 }, 0, 1, [], [])).toContain(a);
  const foot = { x, z: z + 4, walking: true };
  for (let i = 0; i < 30; i++) city.update(foot, 1 / 60, 0, [], []);
  expect(a.alert).toBeGreaterThan(0.9);
  foot.z = z + 1;
  for (let i = 0; i < 60; i++) city.update(foot, 1 / 60, 0, [], []);
  expect(Math.hypot(a.x - x, a.z - z)).toBeGreaterThan(1);
  expect(a.gait).toBeGreaterThan(0);
  expect(city.update(foot, 0, 0, [], [], true)).toHaveLength(0);
  const [fresh] = pair(city.update(bremner, 0, 0, [], []));
  expect([fresh.style, fresh.x, fresh.z]).toEqual([style, x, z]);
  expect(fresh).not.toBe(a);
});

test("a passing car startles wildlife on the street but not on an elevated roadway", () => {
  const city = wildlife();
  const [a] = pair(city.update(bremner, 0, 0, [], []));
  const x = a.x, z = a.z + 8;
  const car = { x, z, carX: x, carZ: z, carHeading: 0, speed: 17 };
  city.update({ ...car, carriageway: 1, roadY: 11 }, 1 / 60, 0, [], []);
  expect(a.flee).toBe(0);
  city.update(car, 1 / 60, 0, [], []);
  expect(a.flee).toBeGreaterThan(0);
  expect(a.fall).toBeUndefined();
});
