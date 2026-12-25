import { expect, test } from "bun:test";
import { strand } from "../deck/strands.js";
import * as T from "../deck/three.js";
import { hangWires, hung, kinds } from "../deck/wires.js";
import { openLife } from "./pack/life.mjs";

// two poles beside a street that runs along z, a rope over it that lamps 3 and 4 hold, and a cable without a pole.
const wires = [
  ["poles", [], [6, 0, 0], [6, 36, 0], [6, 72, 0]],
  ["rope", [3, 4], [-6, 20, 7.1], [0, 20, 5.64], [6, 20, 7.1]],
  ["cable", [], [6, 36, 8.7], [14, 40, 6]],
];
const drawn = (mesh) => Array.from({ length: mesh.visible ? mesh.geometry.instanceCount : 0 }, (_, i) =>
  Array.from(mesh.geometry.attributes.from.data.array.subarray(i * strand, (i + 1) * strand)));

test("each kind hangs its ropes side by side, and they sag below the straight line", () => {
  const life = openLife({ district: { wires } }), [{ wires: table }] = life.over(0, 0, 100, 100);
  expect(table.count).toBeGreaterThan(0);
  const cells = life.over(-100, -100, 100, 100).filter((cell) => cell.wires).map((cell) => hung(cell.wires));
  const rows = cells.flatMap(({ rows }) => Array.from({ length: rows.length / strand }, (_, i) => Array.from(rows.subarray(i * strand, (i + 1) * strand))));
  // six cables on the poles in two pieces, two pieces of the rope and one cable.
  expect(rows.length).toBe(6 * 2 + 2 + 1);
  const top = rows.filter(([, y, , , v]) => y > 10.5 && v > 10.5);
  expect(new Set(top.map(([x]) => +x.toFixed(2)))).toEqual(new Set([4.95, 6, 7.05]));
  for (const [x, y, z, u, v, w, thick, sag] of rows) {
    expect(thick).toBeGreaterThan(0.01);
    expect(sag).toBeLessThan(0.05 * Math.hypot(u - x, w - z));
    // nothing hangs so low that a truck could touch it.
    expect(Math.min(y, v) - sag).toBeGreaterThan(5);
  }
});

test("a rope goes with the lamp that held it, and comes back with a new race", () => {
  const scene = new T.Scene(), broken = new Map(), all = openLife({ district: { wires } }), added = [];
  const life = { use: (user) => all.over(-100, -100, 100, 100).forEach((cell) => added.push(cell) && user.add(cell)) };
  const lines = hangWires(scene, life, broken), mesh = scene.getObjectByName("wires");
  lines.follow({ x: 0, z: 0 });
  expect(drawn(mesh).length).toBe(15);
  broken.set(4, {});
  lines.follow({ x: 0, z: 0 });
  expect(drawn(mesh).length).toBe(13);
  expect(drawn(mesh).every(([, , z]) => Math.abs(z - 20) > 1)).toBeTrue();
  broken.clear();
  lines.follow({ x: 0, z: 0 });
  expect(drawn(mesh).length).toBe(15);
  // far away nothing of it is drawn.
  lines.follow({ x: 2000, z: 0 });
  expect(mesh.visible).toBeFalse();
  expect(kinds.length).toBe(5);
});
