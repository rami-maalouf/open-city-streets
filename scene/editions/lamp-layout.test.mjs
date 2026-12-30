import { expect, test } from "bun:test";
import { lampLayout } from "./world/lamp-layout.js";

function fixture(roads, { blocks = [], homes = 8, gap = () => 100, rise = () => 0, highways, shoulder } = {}) {
  const chunk = { i: 0, j: 0, blocks, refs: [] };
  for (let r = 0; r < roads.length; r++)
    for (let k = 0; k < roads[r][4].length - 2; k += 2) chunk.refs.push(r, k);
  // the houses of the town stand in the cell next to it.
  const town = { blocks: Array.from({ length: homes }, (_, i) => [25 * i, 700, 12, 12, 9, 0]), refs: [] };
  const height = (x, z) => x * 0.045 - z * 0.02, surface = (r, k, t, x, z) => height(x, z) + rise(r, k, t, x, z);
  const index = { highways, gap, rise, surface, shoulder, chunks: new Map([[0, chunk], [1, town]]) };
  const layout = lampLayout({ roads }, index, height);
  return { chunk, layout };
}

const avenue = ["Test avenue", 10, 0, false, [0, 60, 340, 60]];
test("the same street keeps curb spacing through short survey segments", () => {
  const { layout, chunk } = fixture([avenue]);
  const lamps = layout(chunk);
  const segmented = fixture([
    ["Test avenue", 10, 0, false, [0, 60, 9, 60, 60, 60, 83, 60, 124, 60, 152, 60, 320, 60, 340, 60]],
  ]);
  expect(lamps.length).toBe(10);
  const split = segmented.layout(segmented.chunk);
  expect(split.length).toBe(lamps.length);
  for (const [i, lamp] of lamps.entries()) {
    const { x, y, z, ...fixture } = lamp;
    expect(split[i]).toMatchObject(fixture);
    expect(split[i].x).toBeCloseTo(x, 7);
    expect(split[i].y).toBeCloseTo(y, 7);
    expect(split[i].z).toBeCloseTo(z, 7);
  }
  expect(layout(chunk)).toEqual(lamps);
  for (const [i, p] of lamps.entries()) {
    expect(p.x).toBeCloseTo(i * 34 + 17);
    expect(Math.abs(p.z - 60)).toBeCloseTo(5.39);
    expect(Math.abs(p.z - 60 - p.nz * 2.82 * p.size)).toBeLessThan(5);
    expect(p.y).toBeCloseTo(p.x * 0.045 - p.z * 0.02 + 0.12);
    if (i) expect(p.nz).toBe(-lamps[i - 1].nz);
  }
});

test("no poles on crossing lanes, in tunnel bores or under the downtown lamp layer", () => {
  const { layout, chunk } = fixture(
    [
      avenue,
      ["Cross", 10, 0, true, [85, 0, 85, 200]],
      ["Tunnel", 14, -1, true, [0, 140, 300, 140]],
      ["Minor road", 4, 0, true, [0, 170, 300, 170]],
    ],
    { gap: (x) => x - 10 },
  );
  const lamps = layout(chunk);
  expect(lamps.length).toBeGreaterThan(5);
  for (const p of lamps) {
    expect(p.x).toBeGreaterThan(10);
    expect(Math.abs(p.z - 60)).toBeGreaterThan(5);
    expect(Math.abs(p.x - 85)).toBeGreaterThan(5);
    expect(Math.abs(p.z - 60) < 6 || Math.abs(p.x - 85) < 6).toBeTrue();
  }
});

test("a motorway lamp rests on the parapet and the lower road leaves the overpass clear", () => {
  const deck = ["Overpass", 10, 1, true, [85, 0, 85, 200], [680, 680], true];
  const { layout, chunk } = fixture([avenue, deck], {
    rise: (r) => r ? 6.8 : 0,
    shoulder: (r) => r ? 2 : 0,
  });
  const lamps = layout(chunk);
  const upper = lamps.filter((p) => p.nx);
  expect(upper.length).toBeGreaterThan(3);
  for (const p of upper) {
    expect(Math.abs(p.x - 85)).toBeCloseTo(7.23);
    expect(p.y).toBeCloseTo(p.x * 0.045 - p.z * 0.02 + 6.8 + 0.96);
  }
  for (const p of lamps.filter((p) => p.nz)) expect(Math.abs(p.x - 85)).toBeGreaterThan(7);
});

test("a lamp of a deck in a city stands on its kerb, and not beyond its wall", () => {
  const deck = ["Viaduct", 10, 1, true, [85, 0, 85, 200], [680, 680]];
  const { layout, chunk } = fixture([deck], { rise: () => 6.8, shoulder: () => 2 });
  const lamps = layout(chunk);
  expect(lamps.length).toBeGreaterThan(3);
  for (const p of lamps) {
    expect(Math.abs(p.x - 85)).toBeCloseTo(7.39);
    expect(p.y).toBeCloseTo(p.x * 0.045 - p.z * 0.02 + 6.8 + 0.12);
  }
});

test("the pole switches curbs for a facade and skips blocked stretches", () => {
  const { layout, chunk } = fixture([["One way", 10, 0, true, [0, 60, 340, 60]]], {
    blocks: [
      [17, 65.4, 4, 3, 7, 0],
      [51, 65.4, 4, 3, 7, 0],
      [51, 54.6, 4, 3, 7, Math.PI / 4],
    ],
  });
  const lamps = layout(chunk);
  expect(lamps[0].z).toBeLessThan(60);
  expect(lamps[1].x).toBeCloseTo(85);
  expect(lamps[1].z).toBeGreaterThan(60);
});

test("matching the road renderer assigns each span to only one chunk", () => {
  const { layout, chunk } = fixture([["Bridge", 10, 1, true, [530, 45, 770, 45]]], {
    rise: (r, k, t, x, z) => 5 + x * 0.01,
  });
  expect(layout(chunk)).toEqual([]);
  const lamps = layout({ ...chunk, i: 1 });
  expect(lamps.length).toBeGreaterThan(2);
  for (const lamp of lamps) expect(lamp.y).toBeCloseTo(lamp.x * 0.055 - lamp.z * 0.02 + 5.12);
});

test("sparse rural lanes and streets replaced by a separate motorway renderer stay clear", () => {
  const { layout, chunk } = fixture([["Lane", 5.6, 0, false, [15, 15, 345, 15]], avenue], {
    highways: { replaces: (r) => r === 1 },
  });
  expect(layout(chunk)).toEqual([]);
});

test("narrow one-way carriageways like riad el solh get lamps in town only", () => {
  const road = ["Riad El Solh Street", 3.9, 0, 1, [0, 60, 340, 60]];
  const blocks = Array.from({ length: 8 }, (_, i) => [25 * i, 130, 12, 12, 15, 0]);
  const town = fixture([road], { blocks });
  const rural = fixture([road]);
  expect(town.layout(town.chunk).length).toBe(8);
  expect(rural.layout(rural.chunk)).toEqual([]);
});

test("a highway between two towns is dark", () => {
  const { layout, chunk } = fixture([avenue], { homes: 7 });
  expect(layout(chunk)).toEqual([]);
});
