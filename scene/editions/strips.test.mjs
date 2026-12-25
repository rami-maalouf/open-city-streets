import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { cutStrips } from "./strips.mjs";
import { createStrips } from "./world/strips.js";

const region = (file) => Bun.file(join(import.meta.dir, "../calgary/region", file)).bytes();
const survey = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await region("world.json.gz"))));
const heights = new Int16Array((await region("valley.bin")).buffer);
const roadside = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await region("roadside.json.gz"))));
const cut = cutStrips(survey, heights, roadside), { from, long, count } = cut.profile;

// the page, with a server that sends the strips and counts the visits.
const visits = [];
let down = false;
const fetched = globalThis.fetch;
afterEach(() => void (globalThis.fetch = fetched));
function serve() {
  visits.length = 0;
  globalThis.fetch = async (url) => {
    const n = Number(String(url).match(/valley\/(\d+)\.json\.gz$/)[1]);
    visits.push(n);
    return down ? new Response("", { status: 503 }) : new Response(Bun.gzipSync(JSON.stringify(cut.strips[n])));
  };
}

test("the city and its strips hold every road once under one number, and every house", () => {
  const roads = [...cut.roads];
  for (const strip of cut.strips) for (const [r, road] of Object.entries(strip.roads)) {
    expect(roads[r] ?? road).toBe(road);
    roads[r] = road;
  }
  expect(roads).toHaveLength(survey.roads.length);
  expect(new Set(roads)).toEqual(new Set(survey.roads));
  expect([cut, ...cut.strips].reduce((sum, { buildings }) => sum + buildings.length, 0)).toBe(survey.buildings.length);
  // nothing of the city waits for a strip.
  for (const [, , , , path] of cut.roads) expect(path.some((z, k) => k % 2 && z < from)).toBe(true);
});

test("a road lies in every strip that it touches", () => {
  cut.strips.forEach((strip, n) => {
    const here = new Set(Object.values(strip.roads));
    for (const road of survey.roads) {
      const west = road[4].filter((_, k) => k % 2);
      if (Math.min(...west) < from || Math.max(...west) < from + n * long || Math.min(...west) >= from + (n + 1) * long) continue;
      expect(here.has(road)).toBe(true);
    }
  });
});

test("every square beside the highway comes once, with the strip on which it lies", () => {
  const all = [cut, ...cut.strips].flatMap((part) => Object.entries(part.roadside ?? {}));
  expect(all.length).toBe(Object.keys(roadside).length);
  expect(Object.fromEntries(all)).toEqual(roadside);
  cut.strips.forEach((strip, n) => {
    for (const { signs = [] } of Object.values(strip.roadside ?? {}))
      for (const [, z] of signs) expect(Math.floor((z - from) / long)).toBe(n);
  });
});

test("the strips bring the heights of the valley to the last bit", () => {
  const { rows, cols } = cut.profile, across = cols * count + 1;
  cut.strips.forEach((strip, n) => {
    let k = 0;
    for (let r = 0; r <= rows; r++)
      for (let c = 0, h = 0; c <= cols; c++) {
        h += strip.heights[k++];
        if (h !== heights[r * across + (count - 1 - n) * cols + c]) throw Error("another height in strip " + n);
      }
    expect(k).toBe(strip.heights.length);
  });
});

test("a strip comes once, when somebody comes near, and nothing comes for a drive in the city", async () => {
  serve();
  const joined = [], strips = createStrips(cut.profile, new AbortController().signal, (n) => joined.push(n));
  expect(strips.over(-9000, from - 1)).toBe(true);
  expect(visits).toEqual([]);
  expect(strips.over(from - 9000, from + 5000)).toBe(false);
  await strips.ready(from - 9000, from + 5000);
  expect(strips.over(from - 9000, from + 5000)).toBe(true);
  await strips.ready(from + 1.5 * long, from + 2.5 * long);
  expect(joined.sort()).toEqual([0, 1, 2]);
  expect(visits.sort()).toEqual([0, 1, 2]);
  expect(strips.count).toBe(3);
});

test("a place without a connection asks again later", async () => {
  serve();
  down = true;
  const said = console.warn, later = globalThis.setTimeout, waits = [];
  [console.warn, globalThis.setTimeout] = [() => {}, (run) => waits.push(run)];
  try {
    const strips = createStrips(cut.profile, new AbortController().signal, () => {});
    expect(await strips.ready(from, from + 1).then(() => true, () => false)).toBe(false);
    expect(visits).toEqual([0]);
    down = false;
    waits.forEach((run) => run());
    await strips.ready(from, from + 1);
    expect(strips.over(from, from + 1)).toBe(true);
  } finally {
    [console.warn, globalThis.setTimeout, down] = [said, later, false];
  }
});
