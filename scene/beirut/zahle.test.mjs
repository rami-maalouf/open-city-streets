import { expect, test } from "bun:test";
import { join } from "node:path";
import { plugin } from "bun";

// the page has these files in one folder.
plugin({
  name: "deck",
  setup: (build) => build.onLoad({ filter: /beirut\/deck\/berdawni\.js$/ }, async ({ path }) => ({
    contents: (await Bun.file(path).text()).replace("./three.js", join(import.meta.dir, "../../deck/three.js")), loader: "js",
  })),
});
const { kinds, masonry, opening, pieces, sections, squares, surface, trace } = await import("./deck/berdawni.js");

const file = (name) => Bun.file(join(import.meta.dir, name));
const read = async (name) => JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await file(name).bytes())));
const [town, world] = await Promise.all([read("region/zahle.json.gz"), read("region/world.json.gz")]);
const [posts, coarse] = (await Promise.all([file("region/zahle.bin").arrayBuffer(), file("../lebanon/lebanon-height.bin").arrayBuffer()])).map((bytes) => new Int16Array(bytes));
const { river, bounds: [north, east, south, west], cells: [rows, cols] } = town;
const step = (south - north) / rows;

// two flat triangles in each cell, as the wheels feel them.
function height(x, z) {
  const i = (x - north) / step, j = (west - z) / step, r = Math.min(rows - 1, Math.floor(i)), c = Math.min(cols - 1, Math.floor(j));
  const a = i - r, b = j - c, at = (r, c) => posts[r * (cols + 1) + c] / 10;
  return a + b <= 1 ? (1 - a - b) * at(r, c) + a * at(r + 1, c) + b * at(r, c + 1) : (a + b - 1) * at(r + 1, c + 1) + (1 - a) * at(r, c + 1) + (1 - b) * at(r + 1, c);
}
const away = ([x, z], [a, b], [c, d]) => {
  const dx = c - a, dz = d - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a - t * dx, z - b - t * dz);
};
const streets = world.roads.filter(([, , layer]) => layer >= 0).flatMap(([, width, , , p]) =>
  Array.from({ length: p.length / 2 - 1 }, (_, k) => [[p[2 * k], p[2 * k + 1]], [p[2 * k + 2], p[2 * k + 3]], width / 2]))
  .filter(([[x, z], [u, v]]) => Math.max(x, u) > north && Math.min(x, u) < south && Math.max(z, v) > east && Math.min(z, v) < west);

test("the ground of zahlé meets the coarse ground around it without a step", () => {
  expect(posts.length).toBe((rows + 1) * (cols + 1));
  // the coarse posts lie 180 metres apart, and the land worker expects sixteen fine ones between two of them.
  expect(180 / step).toBe(16);
  const plain = (x, z) => {
    const r = (x + 184320) / 180, c = (138240 - z) / 180, i = Math.floor(r), j = Math.floor(c), at = (i, j) => coarse[i * 2049 + j];
    return r === i ? at(i, j) + (c - j) * (at(i, j + 1) - at(i, j)) : at(i, j) + (r - i) * (at(i + 1, j) - at(i, j));
  };
  let worst = 0;
  for (let k = 0; k <= rows; k++)
    for (const [r, c] of [[0, k], [rows, k], [k, 0], [k, cols]])
      worst = Math.max(worst, Math.abs(posts[r * (cols + 1) + c] / 10 - plain(north + r * step, west - c * step)));
  expect(worst).toBeLessThan(0.06);
});

test("every house of the town is there, and none stands on a street or in the river", () => {
  expect(town.buildings.length).toBeGreaterThan(24000);
  const cell = 64, near = new Map(), key = (x, z) => Math.floor(x / cell) + "," + Math.floor(z / cell);
  for (const street of streets) {
    const [[x, z], [u, v]] = street, count = Math.ceil(Math.hypot(u - x, v - z) / 40) || 1, seen = new Set();
    for (let k = 0; k <= count; k++) for (const dx of [-cell, 0, cell]) for (const dz of [-cell, 0, cell]) seen.add(key(x + ((u - x) * k) / count + dx, z + ((v - z) * k) / count + dz));
    for (const id of seen) near.has(id) ? near.get(id).push(street) : near.set(id, [street]);
  }
  let onStreet = 0;
  for (const [x, z, w, d, h, turn] of town.buildings) {
    expect(Math.min(w, d)).toBeGreaterThan(2);
    expect(h).toBeGreaterThan(3);
    expect(h).toBeLessThan(47);
    // its middle and the middle of its walls.
    const [c, s] = [Math.cos(turn), Math.sin(turn)], spots = [[0, 0], [w / 2, 0], [-w / 2, 0], [0, d / 2], [0, -d / 2]].map(([a, b]) => [x + a * c - b * s, z + a * s + b * c]);
    if ((near.get(key(x, z)) ?? []).some(([a, b, half]) => spots.some((p) => away(p, a, b) < half - 0.3))) onStreet++;
  }
  expect(onStreet).toBeLessThan(5);
});

test("the berdawni falls from the gorge to the fields and stays below its banks", () => {
  const list = sections(river, height);
  expect(list.at(-1).s).toBeGreaterThan(9000);
  for (let i = 1; i < list.length; i++) expect(list[i].water).toBeLessThanOrEqual(list[i - 1].water + 1e-6);
  for (const p of list) expect(Math.min(p.left, p.right) - p.water).toBeGreaterThan(0.8);
  expect(list[0].water - list.at(-1).water).toBeGreaterThan(250);
});

test("the land opens over the river alone, and never below a wheel on a street", () => {
  const { data, rows, cols, at: [z0, x0, wide, long] } = opening(river);
  // blended between the four nearest pixels, as on the card.
  const value = (x, z) => {
    const v = (x - x0) * long * rows - 0.5, u = (z - z0) * wide * cols - 0.5, r = Math.floor(v), c = Math.floor(u), a = v - r, b = u - c;
    const at = (r, c) => (r >= 0 && c >= 0 && r < rows && c < cols ? data[r * cols + c] : 255);
    return (1 - a) * ((1 - b) * at(r, c) + b * at(r, c + 1)) + a * ((1 - b) * at(r + 1, c) + b * at(r + 1, c + 1));
  };
  const line = trace(river.course);
  for (const [from, to] of river.open) for (const p of pieces(line, from + 4, to - 4, 20)) expect(value(p.x, p.z)).toBeLessThan(100);
  // where a street crosses the opening there is a deck.
  const inside = ([x, z], ring) => {
    let odd = false;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2)
      if (ring[i + 1] > z !== ring[j + 1] > z && x < ((ring[j] - ring[i]) * (z - ring[i + 1])) / (ring[j + 1] - ring[i + 1]) + ring[i]) odd = !odd;
    return odd;
  };
  const bare = [];
  for (const [[x, z], [u, v]] of streets) {
    const count = Math.ceil(Math.hypot(u - x, v - z));
    for (let k = 0; k <= count; k++) {
      const p = [x + ((u - x) * k) / count, z + ((v - z) * k) / count];
      if (value(...p) >= 127.5) continue;
      if (!river.decks.some((ring) => inside(p, ring))) bare.push(p.map(Math.round));
    }
  }
  expect(bare).toEqual([]);
});

test("a wall stands on every bank, and the wheels feel the same walls that the eye sees", () => {
  const long = river.walls.reduce((sum, p) => sum + trace(Array.from({ length: p.length / 2 }, (_, i) => [p[2 * i], p[2 * i + 1]])).at(-1).s, 0);
  const banks = 2 * river.open.reduce((sum, [a, b]) => sum + b - a, 0);
  expect(long / banks).toBeGreaterThan(0.95);
  const boxes = town.walls.filter(([, , , , h]) => h < 2);
  for (const p of river.walls.filter((_, i) => i % 5 === 0))
    for (let i = 2; i < p.length; i += 2) {
      const middle = [(p[i] + p[i - 2]) / 2, (p[i + 1] + p[i - 1]) / 2];
      expect(Math.min(...boxes.map(([x, z]) => Math.hypot(x - middle[0], z - middle[1])))).toBeLessThan(0.15);
    }
  // no wall closes a street.
  for (const [x, z, w, , , turn] of boxes)
    for (const t of [-0.5, 0, 0.5]) {
      const p = [x + t * w * Math.cos(turn), z + t * w * Math.sin(turn)];
      for (const [a, b, half] of streets) if (Math.abs(a[0] - p[0]) < 1500 && away(p, a, b) < half) throw Error("a wall stands on a street at " + p);
    }
});

test("a square of the river is small and whole", () => {
  let faces = 0;
  for (const block of squares(river, height)) {
    const stone = masonry(block, river.width, height), water = surface(block, river.width);
    for (const { position, index } of [stone, water]) {
      expect(position.every(Number.isFinite)).toBe(true);
      expect(index.every((k) => 3 * k < position.length)).toBe(true);
      faces += index.length / 3;
    }
    for (let k = 3; k < stone.stone.length; k += 4) expect(Object.values(kinds)).toContain(stone.stone[k]);
  }
  expect(faces).toBeLessThan(150_000);
});

test("the tower stands beside its street, and the atlas leads to it", async () => {
  const [x, z] = town.shrine, clear = Math.min(...streets.map(([a, b, half]) => away([x, z], a, b) - half));
  expect(clear).toBeGreaterThan(18.5);
  const bytes = Bun.gunzipSync(await file("deck/zahle-tower.bin").bytes()), [count, ...parts] = new Uint32Array(bytes.slice(0, 20).buffer);
  expect(bytes.length).toBe(20 + 6 * count + 2 * parts.reduce((a, b) => a + b));
  const up = new Int16Array(bytes.slice(20, 20 + 6 * count).buffer).filter((_, k) => k % 3 === 1);
  expect(Math.max(...up) / 100).toBeGreaterThan(60);
  for (const [name, x, z] of town.places) {
    const [a, b, heading] = town.driveStarts[name];
    expect(Math.hypot(a - x, b - z)).toBeLessThan(130);
    const [p, q] = streets.reduce((best, s) => (away([a, b], ...s) < away([a, b], ...best) ? s : best));
    expect(away([a, b], p, q)).toBeLessThan(1.5);
    expect(Math.abs(Math.cos(heading - Math.atan2(q[0] - p[0], p[1] - q[1])))).toBeGreaterThan(0.99);
  }
});
