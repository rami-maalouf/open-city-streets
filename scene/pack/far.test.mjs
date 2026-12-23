import { expect, test } from "bun:test";
import { farCity, readFar } from "../../deck/far-city.js";
import { heldCells } from "../../deck/held-cells.js";
import { MeshoptDecoder } from "../../deck/meshopt.js";
import { cutFar } from "./far.mjs";

await MeshoptDecoder.ready;

// one house as scene/build.py writes it: a rectangle at a place with a turn, walls all around and
// a roof with two slopes. the number of a wall says what it faces and the kind of its street.
function house(row, { x, z, long, wide, turn, eaves, climb = 0, streets = [0, 0, 0, 0] }) {
  const c = Math.cos(turn), s = Math.sin(turn), at = (u, y, v) => [x + u * c - v * s, y, z + u * s + v * c];
  const [a, b] = [long / 2, wide / 2], faces = { wall: [], roofing: [] };
  const quad = (name, kind, p, q, r, t) => faces[name].push([kind, p, q, r], [kind, p, r, t]);
  const ring = [[-a, b], [a, b], [a, -b], [-a, -b]];
  ring.forEach(([u, v], i) => {
    const [m, n] = ring[(i + 1) % 4];
    quad("wall", streets[i] | 3 << 2, at(u, 0, v), at(m, 0, n), at(m, eaves, n), at(u, eaves, v));
  });
  const ridge = [at(-a, eaves + climb, 0), at(a, eaves + climb, 0)], slope = climb ? 1 : 0;
  quad("roofing", slope, at(-a, eaves, b), at(a, eaves, b), ridge[1], ridge[0]);
  quad("roofing", slope, at(a, eaves, -b), at(-a, eaves, -b), ridge[0], ridge[1]);
  return Object.entries(faces).map(([name, list]) => ({
    node: { name }, positions: Float32Array.from(list.flatMap(([, ...points]) => points.flat())),
    houses: Float64Array.from(list.flatMap(([kind]) => [kind, kind, kind].map((k) => row * 65536 + k))),
    indices: Uint32Array.from({ length: list.length * 3 }, (_, i) => i),
  }));
}

// words of a building with this height to the eaves.
const words = (high) => [5 | 77 << 7 | 0x1234 << 16, 0x4321 | Math.round(high * 10) << 16 | 3 << 29, 0x0f0f, 0xabcd | 1 << 16 | 55 << 20 | 6 << 28].map((n) => n >>> 0);

test("a box keeps the place, the size, the turn, the roof and the colours of its house", () => {
  // beyond 65536 buildings, on both sides of the middle of the map.
  const first = 70000, plans = [
    { x: 100.5, z: -40.25, long: 24, wide: 9, turn: 0.4, eaves: 7.5, climb: 3 },
    { x: -2100, z: 900, long: 30, wide: 20, turn: -1.1, eaves: 60 },
  ];
  const table = new Uint32Array((first + plans.length) * 4);
  plans.forEach(({ eaves }, i) => table.set(words(eaves), (first + i) * 4));
  const tiles = cutFar(plans.flatMap((plan, i) => house(first + i, plan)), table);
  expect(tiles.map(({ x, z, houses }) => [x, z, houses])).toEqual([[-2, 0, 1], [0, -1, 1]]);
  for (const plan of plans) {
    const tile = tiles.find(({ x }) => x === Math.floor(plan.x / 2048)), plain = Uint8Array.from(tile.bytes).buffer;
    const { spots: [x, y, z, turn, long, wide, high, climb], codes, cells, bounds } = readFar(plain, MeshoptDecoder, tile.x, tile.z);
    expect(Math.hypot(x - plan.x, z - plan.z)).toBeLessThan(0.1);
    expect(y).toBe(0);
    expect(long).toBeCloseTo(plan.long, 1);
    expect(wide).toBeCloseTo(plan.wide, 1);
    // half a turn is the same house.
    expect(Math.abs(Math.sin(turn - plan.turn))).toBeLessThan(0.001);
    expect(high).toBeCloseTo(plan.eaves, 1);
    expect(climb).toBeCloseTo(plan.climb ?? 0, 1);
    const [style, trim, accent, roof] = words(plan.eaves);
    expect([...codes.slice(0, 3)]).toEqual([style, trim, accent]);
    // the kind of the street takes the place of the kind of the roof.
    expect(codes[3]).toBe((roof & 0x7ff0ffff | 3 << 16) >>> 0);
    expect(cells).toEqual([[Math.floor(plan.x / 512), Math.floor(plan.z / 512)]]);
    expect(bounds[0]).toBeLessThan(plan.x - plan.wide / 2);
    expect(bounds[4]).toBeGreaterThanOrEqual(plan.eaves);
  }
});

test("a house in a row shows its front at the ends, and a shed is left out", () => {
  const table = new Uint32Array(words(6).concat(words(6), words(3)));
  const row = house(0, { x: 10, z: 10, long: 14, wide: 6, turn: 0, eaves: 6, streets: [1, 0, 1, 2] });
  const free = house(1, { x: 60, z: 10, long: 14, wide: 6, turn: 0, eaves: 6, streets: [0, 0, 1, 2] });
  const shed = house(2, { x: 90, z: 10, long: 4, wide: 3, turn: 0, eaves: 3 });
  const [tile] = cutFar([...row, ...free, ...shed], table);
  expect(tile.houses).toBe(2);
  const { codes } = readFar(Uint8Array.from(tile.bytes).buffer, MeshoptDecoder, tile.x, tile.z);
  expect([codes[3] >>> 31, codes[7] >>> 31]).toEqual([1, 0]);
});

test("a tile shows until all of its cells are here", () => {
  const held = heldCells({ cells: [[-1, 0], [0, 0], [1, 0], [4, 1]], bounds: [-512, 0, 2560, 1024] }), far = farCity(held);
  const made = [], parent = { add: (mesh) => made.push(mesh) };
  const lie = (x, z, here) => {
    held.mark(x, z, here);
    far.follow({ x, z });
  };
  far.add({ x: 0, z: 0 }, { spots: new Float32Array(16), codes: new Uint32Array(8), cells: [[0, 0], [1, 0]], bounds: [0, 0, 0, 1, 1, 1] });
  lie(0, 0, true);
  far.show(() => ({ visible: true, geometry: { dispose() {} }, removeFromParent() {} }), parent);
  expect(made).toHaveLength(1);
  expect(made[0].visible).toBeTrue();
  lie(1, 0, true);
  expect(made[0].visible).toBeFalse();
  lie(0, 0, false);
  expect(made[0].visible).toBeTrue();
  // cells without any house and cells outside the map change nothing.
  lie(4, 1, true);
  expect([held.has(4, 1), held.has(5, 1), held.has(-2, 0)]).toEqual([true, false, false]);
  const { heldFrame, heldCells: { value } } = held.uniforms;
  expect(heldFrame.value).toEqual([-1, 0, 6, 2]);
  // the first number of a cell says that it is here, the second how much lies below trees.
  expect([...value.image.data].filter((_, i) => i % 2 === 0)).toEqual([0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 255]);
  far.remove({ x: 0, z: 0 });
  expect(far.count).toBe(0);
});
