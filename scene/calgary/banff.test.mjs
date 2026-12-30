import { expect, test } from "bun:test";
import { join } from "node:path";
import { cutStrips } from "../editions/strips.mjs";
import { onDeck } from "../pack/stage.mjs";

const bytes = (file) => Bun.file(join(import.meta.dir, "region", file)).bytes();
const read = async (file) => JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await bytes(file))));
const world = await read("world.json.gz"), roadside = await read("roadside.json.gz");
const valley = new Int16Array((await bytes("valley.bin")).buffer);
const { bounds: [north, east, , west], cells: [, cols] } = world.valley;
// metres above the zero of the game, at the next post of the grid.
const height = (x, z) => valley[Math.round((x - north) / 96) * (cols + 1) + Math.round((west - z) / 96)] / 10;
const signs = Object.values(roadside).flatMap((square) => square.signs ?? []);
// the single models of the country, each with its name and its table.
const modelsOf = (squares = {}) => Object.values(squares).flatMap((square) => square.models ?? []), models = modelsOf(roadside);
const one = (kind) => models.find(([name]) => name === kind)[1];
// the gate of the national park.
const park = 94000;

test("the main street of banff ends below cascade mountain", () => {
  const [x, z, heading] = world.driveStarts.Banff, summit = [-20239, 104926];
  const way = Math.atan2(summit[0] - x, z - summit[1]), far = Math.hypot(summit[0] - x, summit[1] - z);
  // a few degrees beside the middle of the street, and as high as a third of a picture.
  expect(Math.abs(way - heading)).toBeLessThan((4 * Math.PI) / 180);
  let top = 0;
  for (let a = -960; a <= 960; a += 96) for (let b = -960; b <= 960; b += 96) top = Math.max(top, height(summit[0] + a, summit[1] + b));
  expect((Math.atan2(top - height(x, z), far) * 180) / Math.PI).toBeGreaterThan(12);
  // the town lies 1383 metres above the sea. the zero of the game is 1040.
  expect(Math.abs(height(x, z) + 1040 - 1383)).toBeLessThan(5);
  // the houses along it are the low ones of the map, and stand on both sides.
  const near = world.buildings.filter(([u, v]) => u < x - 20 && u > x - 420 && Math.abs(v - z) < 60);
  expect(near.filter(([, v]) => v < z).length).toBeGreaterThan(8);
  expect(near.filter(([, v]) => v > z).length).toBeGreaterThan(8);
  expect(Math.max(...near.map(([, , , , h]) => h))).toBeLessThan(14);
});

test("the highway goes past both exits of the town and on to sunshine, in both directions", () => {
  const roads = world.roads.filter(([name, , , one, path]) => name === "Trans-Canada Highway" && one && Math.max(path[1], path.at(-1)) > park);
  for (const way of [1, -1]) {
    const mine = roads.filter(([, , , , path]) => Math.sign(path.at(-1) - path[1]) === way);
    expect(Math.max(...mine.flatMap(([, , , , path]) => [path[1], path.at(-1)]))).toBe(west);
    expect(mine.reduce((sum, [, , , , p]) => sum + p.reduce((long, v, k) => (k > 1 && k % 2 ? long + Math.hypot(p[k - 1] - p[k - 3], v - p[k - 2]) : long), 0), 0)).toBeGreaterThan(27000);
  }
  for (const side of [1, -1]) {
    // a heading whose cosine is negative goes west.
    const exits = signs.filter(([, z, heading, kind]) => kind === "exit" && z > park && Math.sign(-Math.cos(heading)) === side).sort((a, b) => a[1] - b[1]);
    expect(exits.map(([, , , , ref, route, ...names]) => [ref, route || names[0]])).toEqual([["-", "Banff Avenue"], ["-", "Banff"], ["-", "1A"], ["-", "Sunshine"]]);
  }
  // before the park every exit has its number.
  expect(signs.filter(([, z, , kind]) => kind === "exit" && z < park).every(([, , , , ref]) => /^\d/.test(ref))).toBe(true);
});

test("the way to banff gets shorter from sign to sign", () => {
  const far = signs.filter(([, , heading, kind, ...rows]) => kind === "far" && Math.cos(heading) < 0 && rows.includes("Banff")).sort((a, b) => a[1] - b[1]);
  const left = far.map(([, , , , ...rows]) => rows[rows.indexOf("Banff") + 1]);
  expect(left.length).toBeGreaterThan(8);
  expect(left).toEqual(left.toSorted((a, b) => b - a));
  expect(left.at(-1)).toBeLessThan(25);
});

test("a high fence stands on both sides of the highway in the park, and nowhere else", () => {
  const fences = Object.values(roadside).flatMap((square) => square.fences ?? []).filter(([kind]) => kind & 1);
  const long = fences.reduce((sum, [, ...p]) => sum + p.reduce((all, v, k) => (k > 1 && k % 2 ? all + Math.hypot(p[k - 1] - p[k - 3], v - p[k - 2]) : all), 0), 0);
  expect(long).toBeGreaterThan(30000);
  for (const [, , z] of fences) expect(z).toBeGreaterThan(park - 1200);
});

test("the hotel is a wall for a car wherever it stands on the ground, and comes with its strip alone", () => {
  const { at, blocks } = one("springs"), own = world.buildings.filter((lot) => lot.length > 6 && Math.hypot(lot[0] - at[0], lot[1] - at[1]) < 400);
  expect(own.map((lot) => lot.slice(0, 6))).toEqual(blocks.filter((block) => block.length < 12).map((block) => block.slice(0, 6)));
  for (const [x, z, , , eaves, , top] of blocks) {
    expect(Math.hypot(x - at[0], z - at[1])).toBeLessThan(230);
    expect(top).toBeGreaterThan(eaves);
  }
  // the middle tower is the highest part, and both ends have a pointed one.
  expect(Math.max(...blocks.map((block) => block[6]))).toBe(46);
  const { strips, ...city } = cutStrips(world, valley, roadside);
  expect(city.buildings.some((lot) => lot.length > 6)).toBe(false);
  expect(modelsOf(city.roadside)).toEqual([]);
  strips.forEach((strip, n) => {
    for (const [, { at }] of modelsOf(strip.roadside)) expect(Math.floor((at[1] - east) / 9216)).toBe(n);
  });
  expect(strips.flatMap((strip) => modelsOf(strip.roadside))).toHaveLength(models.length);
});

test("one street runs from the bridge to wolf street, with its tubs in the middle and its trees behind the kerb", () => {
  const { line, half, corners, strips, tubs, trees, benches } = one("avenue");
  const long = line.slice(2).reduce((sum, v, k) => (k % 2 ? sum + Math.hypot(line[k + 1] - line[k - 1], v - line[k]) : sum), 0);
  expect(long).toBeWithin(550, 560);
  // nothing else of that name runs beside it.
  const beside = world.roads.filter(([name, width, , , path]) => name === "Banff Avenue" && width !== 2 * half && path.some((x, k) => k % 2 === 0 && x > -14600 && x < -14080 && Math.abs(path[k + 1] - 105490) < 30));
  expect(beside).toEqual([]);
  const solid = world.buildings.filter((lot) => lot.length > 6 && lot[4] < 1.2);
  expect(solid.map(([x, z]) => [x, z])).toEqual(tubs.map(([x, z]) => [x, z]));
  const away = (x, z) => Math.min(...line.slice(2).flatMap((_, k) => {
    if (k % 2) return [];
    const [a, b, c, d] = line.slice(k, k + 4), t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2)));
    return Math.hypot(a + t * (c - a) - x, b + t * (d - b) - z);
  }));
  for (const [x, z] of tubs) expect(away(x, z)).toBeLessThan(0.2);
  expect(trees.length).toBeGreaterThan(250);
  for (const [x, z] of [...trees, ...benches]) expect(away(x, z)).toBeGreaterThan(half + 0.2);
  // no strip closes a corner.
  for (const [a, b] of strips) for (const corner of corners) expect(corner > a - 12 && corner < b + 12).toBe(false);
  // the start stands behind the first crossing, in the outer lane.
  const [x, z] = world.driveStarts.Banff;
  expect(away(x, z)).toBeWithin(half / 2 + 1, half - 1.2);
  expect(Math.hypot(x - line[0], z - line[1])).toBeWithin(corners[0] + 11, corners[0] + 20);
});

test("both roads of the highway go through the arches of a bridge for animals, with room for their shoulders", () => {
  const bridges = models.filter(([name]) => name === "crossing").map(([, bridge]) => bridge);
  expect(bridges).toHaveLength(2);
  for (const { at: [x, z], way: [dx, dz], long, arches, half } of bridges) {
    expect(long).toBeGreaterThan(45);
    expect(arches[0] - arches[1]).toBeGreaterThan(2 * half);
    let through = 0;
    for (const [name, width, , , path] of world.roads) {
      if (name !== "Trans-Canada Highway") continue;
      for (let k = 0; k + 3 < path.length; k += 2)
        for (let t = 0; t <= 1; t += 0.05) {
          const [u, v] = [0, 1].map((n) => path[k + n] + t * (path[k + 2 + n] - path[k + n])), along = (u - x) * dx + (v - z) * dz, right = (v - z) * dx - (u - x) * dz;
          if (Math.abs(along) > long / 2 || Math.abs(right) > 60) continue;
          through++;
          // the wide shoulder lies on the outer side.
          const middle = arches[right > 0 ? 0 : 1], out = Math.sign(right) * (right - middle);
          expect(out + width / 2 + 2).toBeLessThan(half);
          expect(-out + width / 2 + 0.4).toBeLessThan(half);
        }
    }
    expect(through).toBeGreaterThan(8);
  }
});

test("a model that somebody left half built does not hold up what waits for the land around them", () =>
  onDeck("calgary", ["avenue.js", "crossing.js", "springs.js"], async (load) => {
    const trees = { plant() {}, clear() {} };
    for (const [name, reach] of [["avenue", 2200], ["crossing", 5000], ["springs", 9000]]) {
      const { [name]: make } = await load(name + ".js"), table = one(name), { line } = table;
      const [x, z] = table.at ?? [(line[0] + line.at(-2)) / 2, (line[1] + line.at(-1)) / 2];
      const model = make(table, { scene: { add() {} }, height: () => 0, trees });
      // no picture has time left for it, so it does not stand before the end of the test.
      const at = (away) => model.update({ x: x + away, z }, 12, 0);
      expect(model.busy()).toBe(false);
      at(reach / 2);
      expect(model.busy()).toBe(true);
      // the player drives on, and comes back later.
      at(reach + 100);
      expect(model.busy()).toBe(false);
      at(reach / 2);
      expect(model.busy()).toBe(true);
    }
  }));
