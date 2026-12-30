import { expect, test } from "bun:test";
import { openGround } from "./openings.mjs";

// a mesh from places and triangles. its texture follows the place, as scene/build.py lays it.
const meshOf = (name, places, triangles, normal = [0, 127, 0]) => ({
  node: { name }, positions: Float32Array.from(places.flat()), normals: Int16Array.from(places.flatMap(() => [...normal, 0])),
  uv: Float32Array.from(places.flatMap(([x, , z]) => [x / 3.5, z / 3.5])), indices: Uint32Array.from(triangles.flat()),
});
// a floor of 100 by 100 metres in squares, which has two triangles for each square.
function floor(y, squares) {
  const at = (i, j) => i * (squares + 1) + j, size = 100 / squares, places = [], triangles = [];
  for (let i = 0; i <= squares; i++) for (let j = 0; j <= squares; j++) places.push([i * size, y, j * size]);
  for (let i = 0; i < squares; i++) for (let j = 0; j < squares; j++) triangles.push([at(i, j), at(i, j + 1), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i + 1, j)]);
  return meshOf("path", places, triangles);
}
const trianglesOf = ({ positions: p, indices }) => Array.from({ length: indices.length / 3 }, (_, i) => [0, 1, 2].map((n) => Array.from(p.subarray(indices[i * 3 + n] * 3, indices[i * 3 + n] * 3 + 3))));
// how many triangles lie above a place, and how many of them look down.
function above(triangles, x, z) {
  const side = ([a, , b], [c, , d]) => (c - a) * (z - b) - (d - b) * (x - a);
  const all = triangles.map(([a, b, c]) => [side(a, b), side(b, c), side(c, a)]);
  return [all.filter((sides) => sides.every((n) => n < 0)).length, all.filter((sides) => sides.every((n) => n > 0)).length];
}
// how far a place is outside of an opening. less than nothing is inside.
const away = ([x, z, u, w, half], a, b) => {
  const long = Math.hypot(u - x, w - z), s = (u - x) / long, t = (w - z) / long, along = (a - x) * s + (b - z) * t;
  return Math.max(-along, along - long, Math.abs((a - x) * t - (b - z) * s) - half);
};
function expectOpen(mesh, openings) {
  const triangles = trianglesOf(mesh);
  for (let x = 0.37; x < 100; x += 2.13)
    for (let z = 0.41; z < 100; z += 2.17) {
      const far = Math.min(...openings.map((one) => away(one, x, z)));
      if (Math.abs(far) > 0.01) expect([x, z, ...above(triangles, x, z)]).toEqual([x, z, far > 0 ? 1 : 0, 0]);
    }
}
// the corners that lie on the side of a triangle and are none of its own. a small gap opens at each of them.
function loose(mesh) {
  const triangles = trianglesOf(mesh), corners = [...new Map(triangles.flat().map((corner) => [corner.join(), corner])).values()];
  return triangles.flatMap((triangle) => triangle.flatMap((a, n) => {
    const b = triangle[(n + 1) % 3], way = b.map((v, k) => v - a[k]), long = Math.hypot(...way);
    return corners.filter((corner) => {
      const from = corner.map((v, k) => v - a[k]), t = from.reduce((sum, v, k) => sum + v * way[k], 0) / long ** 2;
      return t * long > 0.01 && (1 - t) * long > 0.01 && Math.hypot(...from.map((v, k) => v - t * way[k])) < 0.001;
    });
  }));
}

// a road that turns while it goes down, as its pieces overlap in the bends. and two pieces with one more after each of them that
// has no length: without a look at the area of each part, they cut the floor into loops of nothing.
const bend = [[-10, 20, 30, 24, 5.4], [29, 23.8, 52, 40, 5.4], [51, 39, 60, 64, 5.4], [59.8, 63, 60, 88, 5.4]];
const empty = [
  [36.501556502888704, 33.32028810089467, 47.89856526252946, 29.564200863799147, 5], [47.89856526252946, 29.564200863799147, 47.89856526347921, 29.56420086348614, 5],
  [47.89856526252946, 29.564200863799147, 58.82232528716208, 24.597162820433834, 5], [58.82232528716208, 24.597162820433834, 58.82232528807239, 24.597162820019914, 5],
];

for (const squares of [1, 12])
  test(`the ground is open above a road that goes down, and nowhere else (${2 * squares ** 2} triangles)`, () => {
    for (const openings of [[[20, 30, 70, 60, 5]], bend, empty]) {
      const open = openGround(floor(-0.055, squares), openings), real = openings.filter(([x, z, u, w]) => Math.hypot(u - x, w - z) > 0.01);
      expectOpen(open, real);
      expect(loose(open)).toEqual([]);
      expect(open.indices.length).toBe(openGround(floor(-0.055, squares), real).indices.length);
      // the texture goes on where it was.
      open.uv.forEach((n, i) => expect(n).toBeCloseTo(open.positions[(i >> 1) * 3 + (i % 2) * 2] / 3.5, 3));
    }
  });

test("a raised pavement opens with its kerb", () => {
  const openings = [[-5, 50, 105, 50, 4]], pavement = openGround(floor(0.145, 3), openings);
  expectOpen(pavement, openings);
  // the kerb stands along the road that crosses it.
  const kerb = openGround(meshOf("path", [[40, -0.08, 0], [40, 0.145, 0], [40, 0.145, 100], [40, -0.08, 100]], [[0, 1, 2], [0, 2, 3]], [127, 0, 0]), openings);
  const area = trianglesOf(kerb).reduce((sum, [a, b, c]) => sum + Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2])) / 2, 0);
  expect(area).toBeCloseTo(92 * 0.225, 3);
  for (const triangle of trianglesOf(kerb)) expect(Math.abs(triangle.reduce((sum, [, , z]) => sum + z / 3, 0) - 50)).toBeGreaterThan(4);
  expect(loose(kerb)).toEqual([]);
});

test("what no road goes below stays as it is", () => {
  const openings = [[10, 10, 30, 10, 4]], whole = floor(-0.055, 12);
  // another mesh, a bridge for people, and a floor without an opening.
  for (const mesh of [meshOf("steel", [[0, 0, 0], [0, 0, 50], [50, 0, 50]], [[0, 1, 2]]), floor(3, 2)]) expect(openGround(mesh, openings)).toBe(mesh);
  expect(openGround(whole)).toBe(whole);
  expect(openGround(whole, [[200, 10, 230, 10, 4]])).toBe(whole);
  // the triangles away from the opening keep their corners and their order, so their cells stay the same files.
  const far = ({ indices }) => Array.from({ length: indices.length / 3 }, (_, i) => Array.from(indices.subarray(i * 3, i * 3 + 3))).filter((triangle) => triangle.every((v) => v < 169 && Math.floor(v / 13) > 5));
  expect(far(openGround(whole, openings))).toEqual(far(whole));
  expect(far(whole).length).toBe(144);
});
