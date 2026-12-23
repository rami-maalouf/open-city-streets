import { afterEach, expect, test } from "bun:test";
import { createTownMap } from "../deck/town-map.js";
import { townFile } from "../deck/cell-file.js";
import { cellSize } from "../deck/cells.js";
import { createDirections } from "../deck/directions.js";
import { streetGraph } from "../deck/route.js";
import { harbour, start } from "../deck/routes.js";
import { createSurvey } from "../deck/survey.js";
import index from "../deck/city/index.json";
import toronto from "../deck/district.json";

const city = new URL("../deck/city/", import.meta.url);
const real = { createImageBitmap: globalThis.createImageBitmap };
afterEach(() => Object.assign(globalThis, real));
const soon = () => Bun.sleep(0);

// a row of cells along x, answered by hand.
function street({ most = 4, here = new Set() } = {}) {
  const files = Array.from({ length: 9 }, (_, x) => ({ name: "cell " + x, x, z: 0 })), asked = [], closed = [];
  const events = new AbortController();
  let changes = 0;
  const survey = createSurvey({
    files, most, signal: events.signal, changed: () => changes++,
    life: { cell: (x) => here.has(x) },
    open: (file) => new Promise((resolve) => asked.push(() => resolve({ life: { x: file.x, z: 0, picture: { close: () => closed.push(file.x) } } }))),
  });
  const box = (from, to) => [from * cellSize + 1, 1, to * cellSize + 1, 2];
  async function arrive() {
    for (const answer of asked.splice(0)) answer();
    await soon();
  }
  return { survey, asked, closed, box, arrive, changes: () => changes };
}

test("a look at the map loads what it shows, keeps a little and gives the rest back", async () => {
  const { survey, asked, closed, box, arrive, changes } = street();
  expect(survey.over(box(0, 2))).toEqual([]);
  expect(asked.length).toBe(3);
  // the same view again asks for nothing twice.
  survey.over(box(0, 2));
  expect(asked.length).toBe(3);
  const before = survey.version;
  await arrive();
  expect([survey.version - before, changes()]).toEqual([3, 3]);
  expect(survey.over(box(0, 2)).map(({ x }) => x)).toEqual([0, 1, 2]);
  survey.over(box(2, 5));
  await arrive();
  expect(survey.over(box(2, 5)).map(({ x }) => x)).toEqual([2, 3, 4, 5]);
  expect(closed).toEqual([0, 1]);
  // a view of too much gets no answer, so a large screen cannot fill the memory.
  expect(survey.over(box(0, 8))).toBeNull();
  expect(asked.length).toBe(0);
  survey.clear();
  expect(closed.sort()).toEqual([0, 1, 2, 3, 4, 5]);
});

test("a cell that nobody looks at any more does not stay when it arrives", async () => {
  const { survey, closed, box, arrive, changes } = street();
  survey.over(box(0, 1));
  survey.clear();
  await arrive();
  expect([closed.sort(), changes()]).toEqual([[0, 1], 0]);
});

test("a place to arrive waits for all of its streets, and not at all beside the player", async () => {
  const { survey, asked, box, arrive } = street({ here: new Set([0, 1]) });
  const life = await survey.load(box(0, 1));
  expect([life.cell(0), asked.length]).toEqual([true, 0]);
  const job = survey.load(box(1, 2));
  expect(asked.length).toBe(2);
  await arrive();
  expect((await job).over(...box(1, 2)).map(({ x }) => x)).toEqual([1, 2]);
});

test("the open map covers any view with few pictures, and with the streets themselves close up", async () => {
  // no canvas here: remember where each picture goes.
  let drawn = [];
  const nothing = () => {};
  const pen = new Proxy({ drawImage: (image, x, y, w, h) => drawn.push({ image, x, y, w, h }) }, { get: (own, key) => own[key] ?? nothing, set: () => true });
  globalThis.createImageBitmap = async (blob) => ({ bytes: blob.size, close: nothing });
  const asked = [], events = new AbortController();
  const town = createTownMap({ index, directory: city, mobile: false, signal: events.signal, changed: nothing,
    survey: { version: 0, over: (box) => (asked.push(box), []), clear: nothing } });
  await town.prepare();
  const [north, east, south, west] = index.bounds, w = 1200, h = 800, seen = new Set();
  const fit = Math.min(w / (west - east), h / (south - north));
  for (const dpr of [1, 2]) for (let scale = fit; scale < 8; scale *= 1.7) {
    const middle = [(north + south) / 2, (east + west) / 2];
    const view = { X: (z) => w / 2 - (z - middle[1]) * scale, Y: (x) => h / 2 + (x - middle[0]) * scale, scale, w, h, dpr };
    town.paint(pen, view);
    await Bun.sleep(5);
    drawn = [];
    asked.length = 0;
    town.paint(pen, view);
    expect(drawn.length).toBeLessThan(40);
    seen.add(drawn.length);
    for (let i = 0; i < 40; i++) {
      const x = (((i * 7919) % 997) / 997) * w, y = (((i * 104729) % 991) / 991) * h;
      const z = middle[1] - (x - w / 2) / scale, across = middle[0] + (y - h / 2) / scale;
      if (z < east || z > west || across < north || across > south) continue;
      expect(drawn.some((p) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h)).toBe(true);
    }
    // a pixel of the finest picture is two metres.
    expect(asked.length).toBe(scale * dpr > 0.5 * 1.25 ? 1 : 0);
  }
  expect(seen.size).toBeGreaterThan(1);
  events.abort();
});

test("directions come from a worker that reads the packed streets", async () => {
  const events = new AbortController();
  const directions = createDirections(new URL(townFile(index, "streets"), city), events.signal);
  const here = streetGraph(toronto.roads);
  const [there, back, nowhere] = await Promise.all([directions(start, harbour), directions(harbour, start), directions([1e6, 1e6], start)]);
  for (const [way, stops] of [[there, [start, harbour]], [back, [harbour, start]]]) {
    const want = here(...stops);
    expect(way.length).toBeCloseTo(want.length, 1);
    expect(way.points.length).toBe(want.points.length);
  }
  expect(nowhere?.length ?? null).toEqual(here([1e6, 1e6], start)?.length ?? null);
  events.abort();
});
