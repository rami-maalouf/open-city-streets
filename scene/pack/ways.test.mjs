import { expect, test } from "bun:test";
import { createLife } from "../../deck/life.js";
import { openTables } from "../../deck/life-file.js";
import { byCell, cellSize, roadRows, trackRows } from "../../deck/street-map.js";
import { cities, ground, kindOf } from "../../deck/street-surface.js";
import { regionStreets, streets, underfoot } from "../../deck/street-finish.js";
import { cityWays } from "../../deck/ways.js";
import { packTables } from "./life.mjs";
import { cutWays } from "./ways.mjs";

const key = "toronto-drive";
const arrive = (ways, { x, z, ...tables }) => ways.add(x, z, openTables(JSON.parse(JSON.stringify(packTables(tables))), x, z));

test("a cell brings the pieces of its streets and tracks as the whole map has them", async () => {
  const district = await Bun.file(new URL("../../deck/district.json", import.meta.url)).json();
  const ways = cityWays([]), city = cities[key];
  for (const cell of cutWays(district, key).values()) arrive(ways, cell);
  const map = { roads: byCell(roadRows(district.roads, kindOf(city))), tracks: byCell(trackRows(district.tracks, city.tracks), 0) };
  let worst = 0, count = 0;
  for (const [name, cells] of Object.entries(map)) for (const [place, rows] of cells) {
    const list = ways[name](...place.split(",").map(Number));
    expect(list.length).toBe(rows.length);
    list.forEach((row, i) => {
      count++;
      // the number of a road throws its dice, and the code says what it is.
      expect(row.slice(6, 8)).toEqual(rows[i].slice(6, 8));
      row.forEach((n, k) => (worst = Math.max(worst, Math.abs(n - rows[i][k]))));
    });
  }
  expect(count).toBeGreaterThan(5000);
  expect(worst).toBeLessThan(0.011);
});

test("a street shows when its file arrives, and the end of the city keeps nobody waiting", () => {
  const ways = cityWays([{ x: 0, z: 0 }]), follow = streets(ways, createLife()), feel = underfoot(), out = {};
  const road = { name: "a", one: false, width: 8, points: [[20, 100], [480, 100]] };
  // another test may have left its streets in the table.
  regionStreets(null);
  expect([ways.has(0, 0), ways.has(0, 1)]).toEqual([false, true]);
  // the cells around it are empty, so they are done. nothing is left that this moment could do.
  for (let i = 0; i < 40 && follow(256, 100); i++);
  expect(follow(256, 100)).toBeFalsy();
  expect(feel(256, 100, out).piece).toBe(-1);
  for (const cell of cutWays({ roads: [road] }, key).values()) arrive(ways, cell);
  while (follow(256, 100));
  expect(feel(256, 100, out).piece).not.toBe(-1);
  expect(feel(256, 107, out).ground).toBe(ground.flags);
  // far away the table lets go of it, and takes it again without a new file.
  while (follow(256 + 8 * cellSize, 100));
  expect(feel(256, 100, out).piece).toBe(-1);
  while (follow(256, 100));
  expect(feel(256, 100, out).piece).not.toBe(-1);
});
