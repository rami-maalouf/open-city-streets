import { expect, test } from "bun:test";
import { route } from "../deck/route.js";
import toronto from "../deck/district.json";
import { townOf } from "./pack/scenery.mjs";
import { runOffs } from "./run-offs.mjs";

// how far a place lies to the left of a way, or nothing when it lies before or behind it.
function left([points], x, z) {
  const way = route(points.map((point) => ({ point, name: "" }))), { along, d } = way.closest([x, z]);
  if (along < 0.5 || along > way.length - 0.5) return 0;
  const [u, v] = way.at(along), h = way.heading(along);
  return (x - u) * Math.cos(h) + (z - v) * Math.sin(h) > 0 ? -d : d;
}

test("a bend at the limit has a run-off on its outside, and a straight street has none", () => {
  // north for 200 metres, then to the right for as long.
  const roads = [
    { name: "Main Street", width: 9, points: [[0, 0], [-200, 0]] },
    { name: "Side Street", width: 9, points: [[-200, 0], [-200, -200]] },
  ];
  const drive = (...stops) => runOffs(roads, [{ id: "trial/block", stops, stride: 3, length: 2.4 }]);
  expect(drive([0, 0], [-200, 0])).toEqual([]);
  const [bend, ...more] = drive([0, 0], [-200, -200]);
  expect(more).toEqual([]);
  expect(bend[1]).toBeGreaterThan(0);
  // it begins in the bend, and ends when a car has found its line again.
  const [first, last] = [bend[0][0], bend[0].at(-1)];
  expect(first[0]).toBeLessThan(-185);
  expect(last[1]).toBeLessThan(-20);
  expect(last[1]).toBeGreaterThan(-45);
  expect(left(bend, -206, -15)).toBeCloseTo(6, 1);
  expect(left(bend, -194, -15)).toBeCloseTo(-6, 1);
  // back the same way the bend turns to the left, and its outside is on the right.
  expect(drive([-200, -200], [0, 0])[0][1]).toBeLessThan(0);
  const island = { name: "Island", width: 9, points: [[500, 500], [600, 500]] };
  expect(() => runOffs([...roads, island], [{ id: "trial/far", stops: [[0, 0], [600, 500]] }])).toThrow("trial/far");
});

// the finished map of toronto is in git. after a change of a course or of the furniture it must be built again, see README.md.
test("no furniture of toronto stands where a racing car runs wide", async () => {
  const old = new Set(["lamp", "signal", "parking", "bollard"]), added = new Set(["mast", "flag", "stack"]), { courses } = await townOf("toronto");
  const all = runOffs(toronto.roads, courses), things = toronto.props.filter(({ kind, look }) => !old.has(kind) || added.has(look));
  expect(all.length).toBeGreaterThan(50);
  expect(things.length).toBeGreaterThan(20_000);
  const inside = things.filter(({ x, z }) => all.some((one) => {
    const [[[u, v]], reach] = one;
    if (Math.hypot(x - u, z - v) > 160) return false;
    const away = left(one, x, z) * Math.sign(reach);
    return away > 0 && away < Math.abs(reach);
  }));
  expect(inside.map(({ kind, x, z }) => `${kind} ${x} ${z}`)).toEqual([]);
}, 30_000);
