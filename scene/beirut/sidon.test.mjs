import { expect, test } from "bun:test";
import { join } from "node:path";
import { plugin } from "bun";

// the page has these files in one folder.
plugin({
  name: "sidon",
  setup: (build) => build.onLoad({ filter: /beirut\/deck\/(sidon(-stone|-flats)?|storefront)\.js$/ }, async ({ path }) => ({
    contents: (await Bun.file(path).text()).replace(/"\.\/(three|time)\.js"/g, (_, name) => JSON.stringify(join(import.meta.dir, "../../deck", name + ".js"))), loader: "js",
  })),
});
const { boat, kinds, pairs, paving, quarry, within } = await import("./deck/sidon-stone.js");
const { flats } = await import("./deck/sidon-flats.js");
const { works } = await import("./deck/sidon.js");

const file = (name) => Bun.file(join(import.meta.dir, name));
const read = async (name) => JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await file(name).bytes())));
const [town, world] = await Promise.all([read("region/sidon.json.gz"), read("region/world.json.gz")]);
const [posts, coarse] = (await Promise.all([file("region/sidon.bin").arrayBuffer(), file("../lebanon/lebanon-height.bin").arrayBuffer()])).map((bytes) => new Int16Array(bytes));
const { bounds: [north, east, south, west], cells: [rows, cols], coast, walks } = town;
const step = (south - north) / rows;

// the distance to the shore in metres, positive on land.
const shore = Bun.gunzipSync(await file("region/sidon-coast.bin.gz").bytes()), [high, wide] = coast.cells;
for (let k = 0; k < high * wide; k++) if (k % wide) shore[k] += shore[k - 1];
const away = (x, z) => shore[Math.round((x - coast.at[0]) / coast.step) * wide + Math.round((coast.at[1] - z) / coast.step)] / 2 - 64;

function height(x, z) {
  const i = (x - north) / step, j = (west - z) / step, r = Math.min(rows - 1, Math.floor(i)), c = Math.min(cols - 1, Math.floor(j));
  const a = i - r, b = j - c, at = (r, c) => posts[r * (cols + 1) + c] / 10;
  return a + b <= 1 ? (1 - a - b) * at(r, c) + a * at(r + 1, c) + b * at(r, c + 1) : (a + b - 1) * at(r + 1, c + 1) + (1 - a) * at(r, c + 1) + (1 - b) * at(r + 1, c);
}
const beside = ([x, z], [a, b], [c, d]) => {
  const dx = c - a, dz = d - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a - t * dx, z - b - t * dz);
};
const streets = world.roads.filter(([, , layer]) => layer >= 0).flatMap(([, width, , , p]) =>
  Array.from({ length: p.length / 2 - 1 }, (_, k) => [[p[2 * k], p[2 * k + 1]], [p[2 * k + 2], p[2 * k + 3]], width / 2]))
  .filter(([[x, z], [u, v]]) => Math.max(x, u) > north && Math.min(x, u) < south && Math.max(z, v) > east && Math.min(z, v) < west);
// how deep a place lies inside a box of the wheels, or how far it is from it.
const reach = ([x, z], [a, b, w, d, , turn]) => {
  const c = Math.cos(turn), s = Math.sin(turn), u = Math.abs((x - a) * c + (z - b) * s) - w / 2, v = Math.abs((z - b) * c - (x - a) * s) - d / 2;
  return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(0, Math.max(u, v));
};

test("the ground of sidon meets the coarse ground around it without a step", () => {
  expect(posts.length).toBe((rows + 1) * (cols + 1));
  expect(180 / step).toBe(16);
  const plain = (x, z) => {
    const r = (x + 184320) / 180, c = (138240 - z) / 180, i = Math.floor(r), j = Math.floor(c), at = (i, j) => coarse[i * 2049 + j];
    return r === i ? at(i, j) + (c - j) * (at(i, j + 1) - at(i, j)) : at(i, j) + (r - i) * (at(i + 1, j) - at(i, j));
  };
  let worst = 0;
  const look = (r, c) => (worst = Math.max(worst, Math.abs(posts[r * (cols + 1) + c] / 10 - plain(north + r * step, west - c * step))));
  for (let r = 0; r <= rows; r++) look(r, 0), look(r, cols);
  for (let c = 0; c <= cols; c++) look(0, c), look(rows, c);
  expect(worst).toBeLessThan(0.06);
});

test("the sea is where the map has it, and it is flat", () => {
  // the harbour of the fishermen, the bay at the castle, the open sea. then the breakwater, the sea road, the old city.
  for (const [x, z] of [[36560, 12300], [36380, 12100], [36300, 12600], [37200, 12500]]) {
    expect(away(x, z)).toBeLessThan(-8);
    expect(height(x, z)).toBe(0);
  }
  for (const [x, z] of [[36470, 12380], [36404, 11964], [36800, 12200]]) expect(away(x, z)).toBeGreaterThan(8);
  expect(away(36296, 12082)).toBeGreaterThan(10);
  // the wheels never stand in the water.
  const wet = streets.flatMap(([[x, z], [u, v]]) => Array.from({ length: 5 }, (_, k) => [x + ((u - x) * k) / 4, z + ((v - z) * k) / 4]))
    .filter(([x, z]) => x > north + 300 && x < south - 300 && z > 10570 && z < 13380 && away(x, z) < 0);
  expect(wet).toEqual([]);
});

test("every house of the town is there, and none stands on a street or in the sea", () => {
  expect(town.buildings.length).toBeGreaterThan(8000);
  expect(town.houses.length).toBeGreaterThan(220);
  const cell = 64, near = new Map(), key = (x, z) => Math.floor(x / cell) + "," + Math.floor(z / cell);
  for (const street of streets) {
    const [[x, z], [u, v]] = street, count = Math.ceil(Math.hypot(u - x, v - z) / 40) || 1, seen = new Set();
    for (let k = 0; k <= count; k++) for (const dx of [-cell, 0, cell]) for (const dz of [-cell, 0, cell]) seen.add(key(x + ((u - x) * k) / count + dx, z + ((v - z) * k) / count + dz));
    for (const id of seen) near.has(id) ? near.get(id).push(street) : near.set(id, [street]);
  }
  let onStreet = 0, inSea = 0;
  for (const [x, z, w, d, h, turn] of [...town.buildings, ...town.walls]) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)], spots = [[0, 0], [w / 2, 0], [-w / 2, 0], [0, d / 2], [0, -d / 2]].map(([a, b]) => [x + a * c - b * s, z + a * s + b * c]);
    if ((near.get(key(x, z)) ?? []).some(([a, b, half]) => spots.some((p) => beside(p, a, b) < half - 0.3))) onStreet++;
    if (h > 3.5 && z > 10570 && z < 13380 && away(x, z) < -2) inSea++;
  }
  expect(onStreet).toBeLessThan(5);
  expect(inSea).toBeLessThan(5);
});

test("somebody can walk from the sea road through the gate into the castle, and never falls off", () => {
  const over = (x, z) => Math.max(height(x, z), ...walks.map(([a, b, c, d, half, from, to]) => {
    const dx = c - a, dz = d - b, long = dx * dx + dz * dz, t = ((x - a) * dx + (z - b) * dz) / long, off = (x - a) * dz - (z - b) * dx;
    return t >= 0 && t <= 1 && off * off <= half * half * long ? from + (to - from) * t : -9;
  }));
  const path = [[36437, 12040], [36416, 12036.4], [36332, 12068], [36331, 12074.2], [36318, 12077.7], [36312.6, 12078.3], [36308.5, 12078.3]];
  const close = town.walls.filter(([x, z]) => Math.hypot(x - 36360, z - 12070) < 120);
  let before = over(...path[0]);
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.25);
    for (let k = 1; k <= count; k++) {
      const p = [a[0] + ((b[0] - a[0]) * k) / count, a[1] + ((b[1] - a[1]) * k) / count], y = over(...p);
      expect(Math.abs(y - before)).toBeLessThan(0.45);
      expect(Math.min(...close.map((wall) => reach(p, wall)))).toBeGreaterThan(0.3);
      before = y;
    }
  }
  // the ramp and its posts begin beside the street, not on it.
  const street = (p) => Math.min(...streets.map(([a, b, half]) => beside(p, a, b) - half));
  for (const p of town.castle.posts) expect(street(p)).toBeGreaterThan(0.4);
  for (const [a, b, c, d, half] of walks.slice(0, 2))
    for (let t = 0; t <= 1; t += 0.05) for (const side of [-half, half]) {
      const long = Math.hypot(c - a, d - b);
      expect(street([a + (c - a) * t - ((d - b) / long) * side, b + (d - b) * t + ((c - a) / long) * side])).toBeGreaterThan(0.8);
    }
  // two steps to the side of the causeway there is a wall.
  for (let t = 0.12; t < 0.95; t += 0.05) {
    const [a, b, c, d] = walks[1], long = Math.hypot(c - a, d - b), [x, z] = [a + (c - a) * t, b + (d - b) * t];
    for (const side of [-2.1, 2.1]) expect(Math.min(...close.map((wall) => reach([x - ((d - b) / long) * side, z + ((c - a) / long) * side], wall)))).toBeLessThan(0.3);
  }
});

test("nobody is walled in: the lanes of the old city are open", () => {
  const old = pairs(town.old), solid = town.walls.filter(([x, z, , , h]) => h > 2 && x > 36400 && x < 37050 && z > 11980 && z < 12450);
  let closed = 0, seen = 0;
  for (const [, flat] of town.lanes) {
    const line = pairs(flat);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
      for (let k = 0; k < count; k++) {
        const p = [a[0] + ((b[0] - a[0]) * k) / count, a[1] + ((b[1] - a[1]) * k) / count];
        if (!within(p, old)) continue;
        seen++;
        if (solid.some((wall) => Math.hypot(wall[0] - p[0], wall[1] - p[1]) < 60 && reach(p, wall) < 0.25)) closed++;
      }
    }
  }
  expect(seen).toBeGreaterThan(1500);
  expect(closed / seen).toBeLessThan(0.02);
});

test("every square of the town is whole, and the card can carry it", () => {
  let faces = 0;
  const look = (q) => {
    const { position, stone, wall, index } = q.done();
    for (const list of [position, stone, wall]) expect(list.every(Number.isFinite)).toBe(true);
    expect(index.every((k) => 3 * k < position.length)).toBe(true);
    for (let k = 3; k < stone.length; k += 4) if (!Object.values(kinds).includes(stone[k])) throw Error("no such kind " + stone[k]);
    faces += index.length / 3;
  };
  for (const block of works(town, height)) {
    const q = quarry(block.x, block.z);
    for (const work of block.works) work(q);
    look(q);
  }
  const q = quarry(36700, 12200), before = faces;
  paving(q, pairs(town.old), height, town.bounds, 0);
  for (const one of town.boats) boat(q, one);
  look(q);
  expect(faces - before).toBeGreaterThan(10_000);
  expect(faces).toBeLessThan(400_000);
  // each boat floats.
  for (const [x, z] of town.boats) expect(away(x, z)).toBeLessThan(1);
});

test("the atlas leads to a street that looks at each place", () => {
  for (const [name, x, z] of town.places) {
    const [a, b, heading] = town.driveStarts[name];
    expect(Math.hypot(a - x, b - z)).toBeLessThan(220);
    const [p, q] = streets.reduce((best, s) => (beside([a, b], ...s) < beside([a, b], ...best) ? s : best));
    expect(beside([a, b], p, q)).toBeLessThan(1.5);
    expect(Math.abs(Math.cos(heading - Math.atan2(q[0] - p[0], p[1] - q[1])))).toBeGreaterThan(0.99);
  }
});

test("the shop stands in the wall of its house and looks at the street over a paved yard", () => {
  const { at: [name, x, z, turn], yard } = town.shop, out = [Math.sin(turn), Math.cos(turn)], before = (v) => [x + out[0] * v, z + out[1] * v];
  expect(town.places.some(([other, a, b]) => other === name && Math.hypot(a - x, b - z) < 1)).toBe(true);
  // its house is behind it, and the way to the street is free.
  const near = town.buildings.filter(([a, b]) => Math.hypot(a - x, b - z) < 60);
  expect(Math.min(...near.map((one) => reach(before(-1), one)))).toBeLessThan(0);
  const close = [...near, ...town.walls.filter(([a, b]) => Math.hypot(a - x, b - z) < 60)];
  for (let v = 1.2; v < 14; v += 0.5) expect(Math.min(...close.map((one) => reach(before(v), one)))).toBeGreaterThan(0.4);
  for (let v = 1; v < 9; v++) expect(within(before(v), pairs(yard))).toBe(true);
  expect(Math.min(...streets.map(([a, b, half]) => beside(before(9.5), a, b) - half))).toBeLessThan(1.5);
});

test("the block of flats behind the shop fills its outline, and a car can reach its drive", () => {
  const { ring: flat, floors, plot } = town.flats, ring = pairs(flat), q = quarry(ring[0][0], ring[0][1]);
  const wall = (p) => Math.min(...ring.map((a, i) => beside(p, a, ring[(i + 1) % ring.length]))), nearby = streets.filter(([a, b]) => beside(ring[0], a, b) < 90);
  const street = (p) => Math.min(...nearby.map(([a, b, half]) => beside(p, a, b) - half));
  // the pin of the map lies on it, and no other house of the town stands there.
  expect(within([37361.9, 11723.4], ring)).toBe(true);
  expect(town.buildings.filter((one) => ring.some((p) => reach(p, one) < 1))).toEqual([]);
  flats(q, town.flats, height);
  const { position } = q.done(), ground = height(...ring[0]), top = ground + 3.9 + 3.2 * (floors - 1);
  let highest = 0;
  for (let k = 0; k < position.length; k += 3) {
    const p = [position[k] + ring[0][0], position[k + 2] + ring[0][1]], y = position[k + 1];
    highest = Math.max(highest, y);
    // balconies reach over the yard, never over the street. what stands on the roof stays on it.
    expect(street(p)).toBeGreaterThan(1);
    if (y > top + 1.5) expect(within(p, ring)).toBe(true);
    else if (y > ground + 4) expect(within(p, ring) || wall(p) < 1.6).toBe(true);
  }
  expect(highest - top).toBeLessThan(6);
  // the wheels feel each wall, and nothing stops them on the way through the open half of the gate.
  const close = [...town.buildings, ...town.walls].filter(([x, z]) => Math.hypot(x - ring[0][0], z - ring[0][1]) < 60);
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    for (const t of [0.05, 0.5, 0.95]) expect(Math.min(...close.map((one) => reach([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], one)))).toBeLessThan(0.1);
  }
  const [a, b] = ring, long = Math.hypot(b[0] - a[0], b[1] - a[1]), [x, z] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  for (let v = -5; v < 16; v += 0.5) expect(Math.min(...close.map((one) => reach([a[0] - 2.5 * x - z * v, a[1] - 2.5 * z + x * v], one)))).toBeGreaterThan(1.1);
  // the garden behind it has trees, and none grows into a wall.
  const trees = town.trees.filter(([x, z]) => within([x, z], pairs(plot)));
  expect(trees.length).toBeGreaterThan(8);
  for (const [x, z, , high] of trees) {
    expect(within([x, z], ring)).toBe(false);
    expect(wall([x, z])).toBeGreaterThan(high > 3 ? 2 : 0.8);
    expect(street([x, z])).toBeGreaterThan(1);
  }
});
