import { expect, test } from "bun:test";
import { kinds } from "../../deck/barriers.js";
import { cellSize } from "../../deck/cells.js";
import { createLife } from "../../deck/life.js";
import { carGap, readLife } from "../../deck/life-file.js";
import { polesOf } from "../../deck/poles.js";
import { furniture } from "../../deck/props.js";
import district from "../../deck/district.json";
import { clip, cutLife, openLife, writeLife } from "./life.mjs";

const trees = [[-3629.99, -2999.98], [0, 0], [-0.01, 0.01, "fanPalm", 12.25], [379.5, 1799.25]];
const parking = [[43.75, -172.11, -0.121922], [-600, 511.99, 3.1]];
const read = (map) => cutLife(map).map((cell) => readLife(writeLife(cell), cell.x, cell.z));

test("every tree, parked car and prop is in the cell where it stands, exactly as the map has it", () => {
  const cells = read({ district, planted: { trees, parking } }), props = [], cars = [], planted = [];
  for (const { x, z, names, ...cell } of cells) {
    for (const name of ["trees", "parking", "props"]) for (let i = 0; i < (cell[name]?.count ?? 0); i++) {
      expect([cell[name].x[i], cell[name].z[i]].map((n) => Math.floor(n / cellSize))).toEqual([x, z]);
    }
    const { trees: t, parking: c, props: p } = cell;
    for (let i = 0; i < (t?.count ?? 0); i++) planted.push([t.x[i], t.z[i], ...(names[t.kind[i]] ? [names[t.kind[i]], t.height[i]] : [])]);
    for (let i = 0; i < (c?.count ?? 0); i++) cars[c.id[i]] = [c.x[i], c.z[i], c.angle[i]];
    for (let i = 0; i < (p?.count ?? 0); i++) props[p.id[i]] = {
      kind: furniture[p.kind[i]], x: p.x[i], z: p.z[i], angle: p.angle[i], side: p.side[i], look: p.look[i],
      ...(names[p.sign[i]] && { sign: names[p.sign[i]] }),
    };
  }
  const poles = polesOf("toronto-drive");
  expect(props).toEqual(district.props.map((prop) =>
    ({ ...prop, look: poles.kinds.includes(prop.kind) ? poles.number(prop.kind, prop.look) : +(prop.look === "park") })));
  expect(cars).toEqual(parking);
  expect(planted.sort()).toEqual([...trees].sort());
});

test("a chair and a bench say where people can sit, and which way they look", () => {
  // the houses are in the east of this street.
  const thing = (kind, x) => ({ kind, x, z: 100, angle: 0 });
  const [{ spots, names }] = read({ district: { props: [thing("bin", 90), thing("chair", 100), thing("bench", 110)] } });
  const rows = Array.from({ length: spots.count }, (_, i) => ["x", "y", "z", "dx", "dz", "prop"].map((key) => spots[key][i]));
  expect(rows).toEqual([[100, 0.6, 100, -1, 0, 1], [110, 0.6, 99.5, -1, 0, 2], [110, 0.6, 100.5, -1, 0, 2]]);
  expect(names[spots.use[0]]).toBe("sit");
});

test("a fence keeps its height and its whole line in the cells that it runs through", () => {
  const barriers = [["stone", 2.1, [500, 40], [530, 40], [530, 60]]], long = { chain: 0, stone: 0 };
  for (const { barriers: b } of read({ district: { barriers } })) for (let i = 0; i < b.count; i++) {
    expect(b.height[i]).toBeCloseTo(2.1);
    for (let k = b.start[i] + 1; k < b.start[i + 1]; k++) long[kinds[b.kind[i]]] += Math.hypot(b.x[k] - b.x[k - 1], b.z[k] - b.z[k - 1]);
  }
  expect(long.chain).toBe(0);
  expect(long.stone).toBeCloseTo(50, 1);
});

test("around any place the cells know every wall and every round thing of the whole map", () => {
  const life = openLife({ district });
  const walls = district.buildings.flatMap((outline) => outline.map((b, i) => [outline.at(i - 1), b]));
  let found = 0;
  for (const [x, z] of [[0, 0], [-1024, -512], [-512.5, 700], [-2048, 1024.2], [370, 100]]) {
    const box = [x - 90, z - 90, x + 90, z + 90], seen = { walls: new Set(), obstacles: new Set() };
    life.near("walls", ...box, ({ data }, i) => seen.walls.add([...data.subarray(i * 5, i * 5 + 2)].join()));
    life.near("obstacles", ...box, (table, i) => seen.obstacles.add([table.x[i], table.z[i], table.r[i]].join()));
    for (const [a, b] of walls) {
      if (Math.max(a[0], b[0]) < box[0] || Math.max(a[1], b[1]) < box[1] || Math.min(a[0], b[0]) > box[2] || Math.min(a[1], b[1]) > box[3]) continue;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) <= 0.001) continue;
      expect(seen.walls.has(a.join())).toBe(true);
      found++;
    }
    for (const [u, v, r] of district.obstacles) {
      if (Math.max(Math.abs(u - x), Math.abs(v - z)) > 90) continue;
      expect(seen.obstacles.has([u, v, r].join())).toBe(true);
      found++;
    }
  }
  expect(found).toBeGreaterThan(500);
});

test("a parked car brings its own discs, so the map leaves them out", () => {
  const [[x, z]] = parking, disc = (d) => [x + d, z, 0.99];
  const [cell] = read({ district: { obstacles: [disc(-1.27), disc(0), disc(1.27), [x + 20, z, 0.99], [x, z, 0.2]] }, planted: { parking } })
    .filter(({ obstacles }) => obstacles);
  expect([...cell.obstacles.r]).toEqual([0.99, 0.2]);
});

test("each cell has the part of a lake that lies in it", () => {
  const lake = [[-100, -100], [1500, -100], [1500, 400], [700, 400], [700, 1100], [-100, 1100]];
  const area = (points) => Math.abs(points.reduce((sum, [x, z], i) => sum + x * points.at(i - 1)[1] - z * points.at(i - 1)[0], 0)) / 2;
  let total = 0;
  for (const { x, z, water } of read({ district: { water: [lake] } })) {
    const outline = Array.from(water.x, (n, i) => [n, water.z[i]]), left = x * cellSize, top = z * cellSize;
    for (const [u, v] of outline) expect(Math.max(left - u, u - left - cellSize, top - v, v - top - cellSize)).toBeLessThanOrEqual(2 * carGap + 0.01);
    const inner = clip(outline, left, top, left + cellSize, top + cellSize);
    if (inner.length) total += area(inner);
  }
  expect(total).toBeCloseTo(area(lake), 0);
});

test("a system hears of every cell once, a slice at a time, and never of one that left in between", () => {
  const life = createLife(), log = [];
  life.add({ x: 0, z: 0 });
  life.use({
    *add({ x }) {
      for (const step of "ab") {
        log.push("add " + x + step);
        yield;
      }
    },
    remove: ({ x }) => { log.push("remove " + x); },
  });
  life.add({ x: 1, z: 0 });
  // no patience is no work.
  expect([life.work(0), log.length]).toEqual([true, 0]);
  life.remove(1, 0);
  expect(life.work()).toBe(false);
  expect(log.splice(0)).toEqual(["add 0a", "add 0b"]);
  life.remove(0, 0);
  life.work();
  expect(log).toEqual(["remove 0"]);
});
