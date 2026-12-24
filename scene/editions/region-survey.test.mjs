import { expect, test } from "bun:test";
import { join } from "node:path";
import { packSurvey } from "./region-survey.mjs";
import { Roads, chunkMap, readSurvey, sortChunks } from "./world/region-survey.js";

const cities = ["nyc", "beirut", "dubai", "sf", "calgary"];
async function region(city) {
  const file = await Bun.file(join(import.meta.dir, "..", city, "region/world.json.gz")).bytes();
  const data = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(file)));
  return { ...data, core: [-1500, -1500, 1500, 1500] };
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
    const now = chunkMap(sortChunks(read)), was = chunkMap(sortChunks(data));
    expect([...now.keys()]).toEqual([...was.keys()]);
    for (const [id, chunk] of was) {
      const { i, j, refs, blocks } = now.get(id);
      if (i !== chunk.i || j !== chunk.j || refs.some((n, k) => n !== chunk.refs[k]) || refs.length !== chunk.refs.length) wrong++;
      if (JSON.stringify(blocks) !== JSON.stringify(chunk.blocks)) wrong++;
    }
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
});
