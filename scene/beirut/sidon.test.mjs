import { expect, test } from "bun:test";
import { join } from "node:path";
import { plugin } from "bun";

// the page has these files in one folder.
plugin({
  name: "sidon",
  setup: (build) => build.onLoad({ filter: /beirut\/deck\/(sidon(-stone|-quarter)?|storefront|kerbside|shopnames)\.js$/ }, async ({ path }) => ({
    contents: (await Bun.file(path).text()).replace(/"\.\/(three|time|wheels|mobile)\.js"/g, (_, name) => JSON.stringify(join(import.meta.dir, "../../deck", name + ".js"))), loader: "js",
  })),
});
const { boat, kinds, pairs, paving, quarry, within } = await import("./deck/sidon-stone.js");
const { block, boards, topOf, wallOf, words } = await import("./deck/sidon-quarter.js");
const { layout, lines, sheet } = await import("./deck/shopnames.js");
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
  expect(faces).toBeLessThan(600_000);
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

const { quarter } = town, outlines = quarter.houses.map((one) => [one, pairs(one.ring)]);
const rim = (p, ring) => Math.min(...ring.map((a, i) => beside(p, a, ring[(i + 1) % ring.length])));
const [frameNorth, frameSouth] = [Math.min, Math.max].map((most) => most(...pairs(quarter.frame).map(([x]) => x)));
const nearby = streets.filter(([[x], [u]]) => Math.max(x, u) > frameNorth - 20 && Math.min(x, u) < frameSouth + 20).filter(([[, z], [, v]]) => Math.max(z, v) > 11540 && Math.min(z, v) < 11880);
const street = (p) => Math.min(...nearby.map(([a, b, half]) => beside(p, a, b) - half));
const stops = [...town.buildings, ...town.walls].filter(([x, z]) => x > frameNorth - 40 && x < frameSouth + 40 && z > 11530 && z < 11890);

test("the shop stands in the wall of its house and looks over the open ground before it", () => {
  const { at: [name, x, z, turn] } = town.shop, out = [Math.sin(turn), Math.cos(turn)], before = (v) => [x + out[0] * v, z + out[1] * v];
  expect(town.places.some(([other, a, b]) => other === name && Math.hypot(a - x, b - z) < 5)).toBe(true);
  // its house is behind all of its front, and a visitor can walk up to it.
  const [, ring] = outlines.find(([one]) => one.name === "33");
  for (const u of [-5.2, 0, 5.2]) expect(within([before(-0.8)[0] + out[1] * u, before(-0.8)[1] - out[0] * u], ring)).toBe(true);
  for (let v = 0.5; v < 8; v++) expect(within(before(v), ring)).toBe(false);
  const close = stops.filter(([a, b]) => Math.hypot(a - x, b - z) < 60);
  for (let v = 1.2; v < 8; v += 0.5) expect(Math.min(...close.map((one) => reach(before(v), one)))).toBeGreaterThan(0.4);
  for (let v = 1; v < 8; v++) expect(quarter.ground.some(([, flat]) => within(before(v), pairs(flat)))).toBe(true);
});

test("the houses of the measured quarter keep to their outlines, and the wheels feel each wall", () => {
  // a pin that somebody dropped on a picture from above lies a few steps beside the foot of its block.
  const pin = [37361.9, 11723.4], [[nearest, ring]] = outlines.toSorted(([, a], [, b]) => rim(pin, a) - rim(pin, b));
  expect(nearest.name).toBe("41");
  expect(rim(pin, ring)).toBeLessThan(4);
  for (const [one, ring] of outlines) {
    // each wall has its word, and a word is a part of the wall.
    expect([one.walls.length, one.shops.length]).toEqual([ring.length, ring.length]);
    for (const [kind, from, to] of [...one.walls, ...Object.values(one.front?.floor ?? {}).flatMap(Object.values)].flatMap(words)) {
      expect("bwsngklp").toContain(kind);
      if (kind !== "n") expect(from >= 0 && to <= 1 && to >= from).toBe(true);
    }
    const heart = ring[0], q = quarry(...heart), grounds = ring.map((p) => height(...p)), top = grounds.reduce((a, b) => a + b) / ring.length + topOf(one);
    block(q, one, height);
    const { position } = q.done();
    let worst = 0, over = Infinity, highest = 0;
    for (let k = 0; k < position.length; k += 3) {
      const p = [position[k] + heart[0], position[k + 2] + heart[1]], y = position[k + 1];
      highest = Math.max(highest, y);
      // the deck of a podium runs on along the house that it stands against.
      if (!within(p, ring)) worst = Math.max(worst, rim(p, ring) < 1.8 ? rim(p, ring) : Math.min(...outlines.map(([, other]) => (within(p, other) ? 0 : rim(p, other)))));
      if (y < top - 1) over = Math.min(over, street(p));
    }
    // balconies and cloths reach over the pavement, never over the street. a board that hangs across the wall reaches further.
    if (worst > Math.max(1.8, ...(one.front?.signs ?? []).map((sign) => (sign.blade?.[1] ?? 0) + 0.05))) throw Error(one.name + " reaches out of its outline: " + worst);
    if (over < 0) throw Error(one.name + " hangs over a street: " + over);
    expect(highest - top).toBeLessThan(6);
    const close = stops.filter(([x, z]) => Math.hypot(x - heart[0], z - heart[1]) < 90);
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.6) for (const t of [0.05, 0.5, 0.95]) expect(Math.min(...close.map((wall) => reach([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], wall)))).toBeLessThan(0.1);
    }
    // no box of the map stands in a measured house.
    for (const box of town.buildings) if (Math.hypot(box[0] - heart[0], box[1] - heart[1]) < 60 && within(box, ring)) throw Error("a box stands in " + one.name);
  }
}, 30_000);

test("the boards of the shops hang on their own wall, read from the street and have a place of their own on the picture", () => {
  const all = outlines.flatMap(([one, ring]) => boards(one, height).map((board) => ({ ...board, name: one.name, ring })));
  expect(all.length).toBeGreaterThan(80);
  for (const { sign, wide, tall, corners: [a, b, , d], name, ring } of all) {
    expect(sign.wall).toBeLessThan(ring.length);
    expect([sign.at].flat().every((t) => t >= 0 && t <= 1)).toBe(true);
    expect(wide > 0.4 && tall > 0.25).toBe(true);
    expect(d[1] - a[1]).toBeCloseTo(tall, 6);
    // a board starts above the heads, and none hangs over a street.
    expect(sign.y[0]).toBeGreaterThan(1.9);
    for (const [x, , z] of [a, b]) if (street([x, z]) < 0) throw Error("a board of " + name + " hangs over a street");
    // the first letter is on the left of somebody who stands before the wall.
    const { out: [ox, oz] } = wallOf(ring, sign.wall);
    if (!sign.blade) expect((b[0] - a[0]) * oz - (b[2] - a[2]) * ox).toBeGreaterThan(0);
    for (const [text, u, v, size] of lines(sign)) expect(text.length > 0 && u > 0 && u < 1 && v > 0 && v < 1 && size < 1).toBe(true);
  }
  const { spots, high } = layout(all);
  expect(high).toBeLessThanOrEqual(2 * sheet);
  for (const [k, one] of spots.entries()) {
    expect(one.x >= 0 && one.y >= 0 && one.x + one.w <= sheet && one.y + one.h <= high).toBe(true);
    for (const other of spots.slice(k + 1)) expect(one.x + one.w <= other.x || other.x + other.w <= one.x || one.y + one.h <= other.y || other.y + other.h <= one.y).toBe(true);
  }
  // some that anybody can find on the public map, and no telephone number.
  const text = all.flatMap(({ sign }) => lines(sign).map(([one]) => one));
  for (const name of ["RAMZI TEL", "SONAR", "CHAMPION", "\u0645\u062d\u0645\u0635\u0629 \u0648\u0628\u0646 \u0646\u0627\u0647\u062f"]) expect(text).toContain(name);
  expect(text.some((one) => /\d{4}/.test(one.replaceAll(" ", "")))).toBe(false);
});

test("a link to haj hafez street stops the car on it, with the block of flats ahead on the right", () => {
  const [x, z, heading] = town.driveStarts["Haj Hafez Street"], [[, ring]] = outlines.filter(([one]) => one.name === "41");
  expect(street([x, z])).toBeLessThan(-1);
  const ahead = ring.map(([a, b]) => (a - x) * Math.sin(heading) - (b - z) * Math.cos(heading)), right = ring.map(([a, b]) => (a - x) * Math.cos(heading) + (b - z) * Math.sin(heading));
  expect(Math.min(...ahead)).toBeGreaterThan(5);
  expect(Math.min(...right)).toBeGreaterThan(2);
  expect(Math.hypot(...[0, 1].map((k) => ring[0][k] - [x, z][k]))).toBeLessThan(45);
});

test("the ground, the cars and the trees of the quarter leave the streets and the houses free", () => {
  // a street that leads nowhere is cut straight at its end, and the ground goes on behind it.
  const tips = nearby.flatMap((one) => one.slice(0, 2).filter((tip) => nearby.every((other) => other === one || beside(tip, ...other) > 0.9)));
  const areas = quarter.ground.map(([, flat]) => pairs(flat));
  for (const ring of areas) for (const p of ring) expect(street(p) > 0.5 || tips.some((tip) => Math.hypot(p[0] - tip[0], p[1] - tip[1]) < 6)).toBe(true);
  // and there is no hole in it.
  const bare = [], frame = pairs(quarter.frame), boxes = town.buildings.filter((box) => Math.hypot(box[0] - 37366, box[1] - 11712) < 260);
  for (let x = frameNorth + 1; x < frameSouth; x += 1.5) for (let z = 11573; z < 11852; z += 1.5)
    if (within([x, z], frame) && street([x, z]) > 0.8 && !outlines.some(([, ring]) => within([x, z], ring) || rim([x, z], ring) < 0.1) && !areas.some((ring) => within([x, z], ring)) && !boxes.some((box) => reach([x, z], box) < 0.3)) bare.push([x, z]);
  expect(bare.length).toBeLessThan(12);
  expect(quarter.cars.length).toBeGreaterThan(120);
  const corners = ([x, z, turn], long = 2.2, half = 0.9) => [[long, half], [long, -half], [-long, half], [-long, -half]].map(([a, b]) => [x + a * Math.cos(turn) - b * Math.sin(turn), z + a * Math.sin(turn) + b * Math.cos(turn)]);
  for (const car of quarter.cars) {
    for (const p of [car, ...corners(car)]) {
      expect(street(p)).toBeGreaterThan(0.2);
      expect(outlines.some(([, ring]) => within(p, ring))).toBe(false);
    }
    // a car stops the wheels like a wall does.
    expect(stops.some(([x, z, w]) => Math.hypot(x - car[0], z - car[1]) < 0.1 && w === 4.4)).toBe(true);
  }
  const trees = town.trees.filter(([x, z]) => within([x, z], pairs(quarter.frame)));
  expect(trees.length).toBeGreaterThan(300);
  for (const [x, z, , high] of trees) {
    expect(street([x, z])).toBeGreaterThan(0.9);
    expect(outlines.some(([, ring]) => within([x, z], ring) || rim([x, z], ring) < (high > 8 ? 0.55 : 0.5))).toBe(false);
  }
}, 30_000);

test("somebody can drive through each street of the quarter", () => {
  for (const [a, b, half] of nearby) {
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
    for (let k = 0; k <= count; k++) {
      const p = [a[0] + ((b[0] - a[0]) * k) / count, a[1] + ((b[1] - a[1]) * k) / count];
      if (!within(p, pairs(quarter.frame))) continue;
      const free = Math.min(...stops.map((one) => reach(p, one)));
      if (free < Math.min(half, 1.6)) throw Error("closed at " + p + ": " + free);
    }
  }
}, 30_000);
