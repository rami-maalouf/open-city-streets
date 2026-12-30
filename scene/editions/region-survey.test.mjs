import { expect, test } from "bun:test";
import { join } from "node:path";
import { packSurvey } from "./region-survey.mjs";
import { cutStrips } from "./strips.mjs";
import { Roads, chunkMap, joinSurvey, partsOf, readSurvey, sortChunks } from "./world/region-survey.js";

const cities = ["nyc", "beirut", "dubai", "sf", "calgary"];
// the survey of a city, and the strips of the country beyond it.
async function region(city) {
  const file = (name) => Bun.file(join(import.meta.dir, "..", city, "region", name)).bytes();
  const { valley, ...data } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await file("world.json.gz"))));
  data.core = [-1500, -1500, 1500, 1500];
  if (!valley) return data;
  const { roads, buildings, strips } = cutStrips({ ...data, valley }, new Int16Array((await file("valley.bin")).buffer));
  return Object.defineProperty({ ...data, roads, buildings }, "strips", { value: strips });
}
function unpack(bytes) {
  const { columns, buildings, rest } = readSurvey(bytes);
  const data = Object.fromEntries(rest.map(([name, text]) => [name, JSON.parse(text)]));
  return { ...data, roads: new Roads(columns), buildings };
}

for (const city of cities)
  test(`the survey of ${city} brings every road and every house that shows`, async () => {
    const data = await region(city), bytes = packSurvey(data), read = unpack(bytes);
    const { roads, buildings, ...rest } = data;
    expect(read.roads.length).toBe(roads.length);
    let wrong = 0, r = 0;
    for (const [name, width, layer, one, line] of read.roads) {
      const was = roads[r++];
      if (name !== was[0] || width !== was[1] || layer !== was[2] || one !== was[3]) wrong++;
      if (line.length !== was[4].length || line.some((n, k) => n !== was[4][k])) wrong++;
    }
    expect(wrong).toBe(0);
    for (const name in rest) expect(read[name]).toEqual(rest[name]);
    // the game finds the same things in the same order in every chunk.
    const { chunks } = readSurvey(bytes, { indexed: true });
    expect(chunks).toEqual(sortChunks(read));
    const now = chunkMap(chunks), was = chunkMap(sortChunks(data));
    expect([...now.keys()]).toEqual([...was.keys()]);
    for (const [id, chunk] of was) {
      const { i, j, refs, blocks } = now.get(id);
      if (i !== chunk.i || j !== chunk.j || refs.some((n, k) => n !== chunk.refs[k]) || refs.length !== chunk.refs.length) wrong++;
      if (JSON.stringify(blocks) !== JSON.stringify(chunk.blocks)) wrong++;
    }
    expect(wrong).toBe(0);
  }, 30000);

test("the strips of the country join the squares of the city, in any order", async () => {
  const data = await region("calgary"), { strips } = data, read = unpack(packSurvey(data)), chunks = chunkMap(sortChunks(read));
  const roads = [...data.roads], buildings = [...data.buildings];
  for (const strip of strips) {
    for (const [r, road] of Object.entries(strip.roads)) roads[r] = road;
    buildings.push(...strip.buildings);
  }
  for (const strip of [5, 0, 9, 7, 1, 2, 6, 8, 4, 3].map((n) => strips[n])) {
    const before = new Set(chunks.keys()), added = joinSurvey(chunks, read, strip);
    expect(added.length).toBe(chunks.size - before.size);
    expect(added.some(({ id }) => before.has(id))).toBe(false);
  }
  expect(strips).toHaveLength(10);
  expect(read.roads.length).toBe(roads.length);
  // the same as if everything had been there from the start.
  const all = chunkMap(sortChunks({ ...data, roads, buildings })), pairs = ({ refs }) => Array.from({ length: refs.length / 2 }, (_, k) => refs[2 * k] + ":" + refs[2 * k + 1]).sort().join();
  const houses = ({ blocks }) => blocks.map(String).sort().join(";");
  expect(chunks.size).toBe(all.size);
  let wrong = 0;
  for (const [id, chunk] of all) if (pairs(chunk) !== pairs(chunks.get(id)) || houses(chunk) !== houses(chunks.get(id))) wrong++;
  expect(wrong).toBe(0);
}, 30000);

test("a road is made once, and a survey with finer numbers is refused", async () => {
  const rest = { airports: [], core: [0, 0, 1, 1], buildings: [[600, 700, 8, 9, 10, 0.5]] };
  const { roads, buildings } = unpack(packSurvey({ ...rest, roads: [["a", 5, 0, 1, [1, 2, 3.5, -4]], ["b", 7.4, -1, 0, [0, 0, 9, 9, 8, 8]]] }));
  expect(roads.at(1)).toBe(roads.at(1));
  expect([...roads.at(1)[4]]).toEqual([0, 0, 9, 9, 8, 8]);
  expect(roads.findIndex(([name]) => name === "b")).toBe(1);
  expect(roads.findIndex(([name]) => name === "c")).toBe(-1);
  expect(buildings).toEqual([[600, 700, 8, 9, 10, 0.5]]);
  expect(() => packSurvey({ ...rest, roads: [["a", 5, 0, 1, [1.23, 2, 3, 4]]] })).toThrow("more digits");
  expect([...unpack(packSurvey({ ...rest, roads: [["a", 5, 0, 1, [1, 2, 3, 4], [0, 90]]] })).roads.at(0)[5]]).toEqual([0, 90]);
  expect(() => packSurvey({ ...rest, roads: [["a", 5, 0, 1, [1, 2, 3, 4, 5, 6], [0, 90]]] })).toThrow("each of its places");
  expect(() => packSurvey({ ...rest, roads: [["a", 5, 0, 1, [1, 2, 3, 4], [0, 90], true]] })).toThrow("only a strip");
});

test("a road that comes later has its number, and there are holes before it", () => {
  const roads = new Roads({ names: ["a"], kinds: [[5, 0, 1]], name: [0], kind: [0], first: [0, 2], points: new Float64Array([1, 2, 3, 4]) });
  const late = ["b", 7, 0, 0, [5, 6, 7, 8], [0, 90]];
  roads.add(3, late);
  expect(roads.length).toBe(4);
  expect([1, 2, 4, -1].map((r) => roads.at(r))).toEqual([undefined, undefined, undefined, undefined]);
  expect(roads.at(3)).toBe(late);
  expect([...roads.entries()].map(([r, [name]]) => r + name)).toEqual(["0a", "3b"]);
  expect([...roads].map(([name]) => name)).toEqual(["a", "b"]);
  expect(roads.findIndex(([name]) => name === "b")).toBe(3);
});

test("a road lies on even ground in one part, and follows the edges of the ground in smaller ones", () => {
  // a road of ten metres goes 100 m to the south, in ten pieces.
  const parts = (ground) => partsOf(ground, [0, 0, 100, 0], 5, 10);
  expect(parts(() => 300)).toBe(1);
  expect(parts((x, z) => 0.2 * x - 0.3 * z)).toBe(1);
  // an edge across the road in the middle of a piece, a ridge below its middle, and a hollow.
  expect(parts((x) => -0.02 * Math.abs(x - 35))).toBe(2);
  expect(parts((x, z) => -0.05 * Math.abs(z))).toBe(5);
  expect(parts((x, z) => 0.05 * Math.abs(z))).toBe(5);
  // a cliff does not make a road of a thousand parts.
  expect(parts((x) => (x > 35 ? 40 : 0))).toBe(8);
});
