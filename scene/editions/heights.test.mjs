import { expect, test } from "bun:test";
import { liftRoads } from "./heights.mjs";

// roads on flat land, far from the inner city. a road is [name, width, layer, one way, line], and x is the first number of a place.
const lift = (...roads) => liftRoads(roads, { gap: () => 1000 });
// how high a road is where it comes closest to a place, in metres.
function high([, , , , p, up], x, z) {
  let best = Infinity, found = 0;
  for (let k = 0; k < p.length - 2; k += 2) {
    const dx = p[k + 2] - p[k], dz = p[k + 3] - p[k + 1], t = Math.max(0, Math.min(1, ((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz || 1)));
    const far = Math.hypot(x - p[k] - t * dx, z - p[k + 1] - t * dz);
    if (far < best) [best, found] = [far, up ? (up[k / 2] + t * (up[k / 2 + 1] - up[k / 2])) / 100 : 0];
  }
  return found;
}
const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, n) => from + n * step);
const most = (list) => Math.max(...list), least = (list) => Math.min(...list);

test("a ramp stays beside its bridge until their lanes are apart", () => {
  // the ramp leaves slowly, so the lanes are apart after 75 m. its end is so near that it has to go down at once.
  const [, bridge, ramp] = lift(
    ["Road", 10, 0, 1, [0, -300, 0, 0]],
    ["Bridge", 10, 1, 1, [0, 0, 0, 240]],
    ["Ramp", 6, 0, 1, [0, 0, 10, 100]],
    ["Road", 10, 0, 1, [0, 240, 0, 540]],
  );
  const steps = range(0, 72, 4).map((z) => Math.abs(high(bridge, 0, z) - high(ramp, z / 10, z)));
  expect(most(steps)).toBeLessThan(0.36);
});

test("a long bridge keeps its height, and a ramp beside it does not pull it down", () => {
  const [, bridge] = lift(
    ["Road", 10, 0, 1, [0, -300, 0, 0]],
    ["Bridge", 10, 1, 1, [0, 0, 0, 600]],
    ["Ramp", 6, 0, 1, [0, 0, 6, 60]],
    ["Road", 10, 0, 1, [0, 600, 0, 900]],
  );
  expect(least(range(20, 580, 10).map((z) => high(bridge, 0, z)))).toBeGreaterThan(2.9);
});

test("a bridge without room for its road crosses it like a street", () => {
  // two streets hold the ends of the bridge at the ground, and the road below it ends so many metres from it.
  const cross = (far) => lift(
    ["Bridge", 10, 1, 0, [0, -12, 0, 12]],
    ["Street", 10, 0, 0, [-far, 0, far, 0]],
    ...[-1, 1].flatMap((way) => [
      ["Road", 10, 0, 0, [0, 12 * way, 0, 20 * way]],
      ["Side Street", 8, 0, 0, [-50, 20 * way, 0, 20 * way, 50, 20 * way]],
    ]),
  );
  const [bridge, street] = cross(100);
  expect(high(bridge, 0, 0) - high(street, 0, 0)).toBeGreaterThan(4.7);
  const [low, below] = cross(12);
  for (const [x, z] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) expect(Math.abs(high(low, 0, z) - high(below, x, 0))).toBeLessThan(0.36);
});

test("the two decks of a bridge go apart where they begin, and stay above each other", () => {
  const roads = (x, layer) => [["Road", 8, 0, 1, [x, -300, 0, 0]], ["Bridge", 8, layer, 1, [0, 0, 0, 500]], ["Road", 8, 0, 1, [0, 500, x, 800]]];
  const [, lower, , , upper] = lift(...roads(-60, 1), ...roads(60, 2));
  expect(high(upper, 0, 0)).toBe(high(lower, 0, 0));
  expect(least(range(80, 420, 10).map((z) => high(upper, 0, z) - high(lower, 0, z)))).toBeGreaterThan(4.7);
});
