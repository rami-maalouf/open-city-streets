import { expect, test } from "bun:test";
import { byCell, cellSize, marks, roadRows, streetMap, touchTracks, trackMap, trackRows } from "../deck/street-map.js";
import { cities, ground, surfaceAt, touch } from "../deck/street-surface.js";

const { roads, tracks } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
const road = (name, width, ...points) => ({ name, width, points, one: false });
const city = cities["midtown-drive"];

function lay(roads) {
  const map = streetMap();
  for (const [name, rows] of byCell(roadRows(roads))) map.add(...name.split(",").map(Number), rows, touch(city));
  return map;
}

test("lines stop before a crossing and leave room for the people who cross", () => {
  const [first, second] = roadRows([road("a", 12, [10, 10], [60, 10], [110, 10]), road("b", 8, [60, 10], [60, 90])]);
  // half of the other street, the kerb, and the crosswalk.
  expect(first.slice(8, 10)).toEqual([0, 50 - 4 - 3.4 - 4.2]);
  expect(second.slice(8, 10)).toEqual([50 + 4 + 3.4 + 4.2, 100]);
  expect(first[7] & marks.crossingAhead).toBeTruthy();
  expect(second[7] & marks.crossingBehind).toBeTruthy();
  expect(second[7] & marks.crossingAhead).toBeFalsy();
});

test("a street of one name goes straight on, and crosses itself at a corner", () => {
  const [straight] = roadRows([road("a", 8, [0, 0], [50, 0]), road("a", 8, [50, 0], [90, 3])]);
  expect(straight[9]).toBe(50);
  const [turned] = roadRows([road("a", 8, [0, 0], [50, 0]), road("a", 8, [50, 0], [50, 40])]);
  expect(turned[9]).toBeLessThan(50);
});

test("the wider road owns a junction, and the kerb turns its corner", () => {
  const map = lay([road("wide", 14, [100, 20], [100, 100], [100, 180]), road("side", 8, [100, 100], [180, 100])]);
  const middle = map.at(104, 100);
  expect(map.rows[middle.row + 5]).toBe(7);
  expect(middle.kerb).toBeGreaterThan(3);
  expect(map.at(150, 100).aside).toBeCloseTo(0);
  // right of the way is positive: this road runs south, along x, and west lies on its right.
  expect(map.at(150, 102).aside).toBeCloseTo(2);
  expect(map.at(150, 102).kerb).toBeCloseTo(2);
  expect(map.at(150, 106).kerb).toBeCloseTo(-2);
  // the two kerbs would meet in a point at (107, 104). a wheel cuts across there.
  expect(map.at(107.3, 104.3).kerb).toBeGreaterThan(0);
  expect(map.at(108.5, 105.5).kerb).toBeLessThan(0);
});

test("every place in a dense cell finds the widest road that holds it", () => {
  const cells = byCell(roadRows(roads)), map = streetMap(), [i, j] = [-2, -2];
  const rows = cells.get(i + "," + j);
  map.add(i, j, rows, touch(city));
  const spot = {};
  let held = 0, wrong = 0;
  for (let n = 0; n < 20000; n++) {
    const x = (i + (n * 0.6180339887) % 1) * cellSize, z = (j + (n * 0.7548776662) % 1) * cellSize;
    let widest = 0;
    for (const [ax, az, bx, bz, , half] of rows) {
      const length = Math.hypot(bx - ax, bz - az), along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length;
      const aside = ((z - az) * (bx - ax) - (x - ax) * (bz - az)) / length;
      if (along >= 0 && along <= length && Math.abs(aside) < half) widest = Math.max(widest, half);
    }
    if (!widest) continue;
    held++;
    map.at(x, z, spot);
    if (spot.row < 0 || Math.abs(map.rows[spot.row + 5] - widest) > 1e-4) wrong++;
  }
  expect(held).toBeGreaterThan(3000);
  // a square of four metres keeps four pieces. where more meet, a corner may name the next one.
  expect(wrong / held).toBeLessThan(0.002);
});

test("a cell gives its place to the next one, and the table never grows", () => {
  const map = streetMap(), list = roadRows([road("a", 8, [10, 10], [400, 10])]);
  const size = map.index.length + map.rows.length;
  const layer = map.add(0, 0, list);
  expect(map.at(200, 10).kerb).toBeCloseTo(4);
  expect(map.at(200, 10 + 4 * cellSize).row).toBe(-1);
  expect(map.add(0, 4, roadRows([road("b", 6, [10, 4 * cellSize + 10], [400, 4 * cellSize + 10])]))).toBe(layer);
  expect(map.at(200, 10).row).toBe(-1);
  expect(map.at(200, 10 + 4 * cellSize).kerb).toBeCloseTo(3);
  expect(map.remove(0, 0)).toBe(-1);
  expect(map.remove(0, 4)).toBe(layer);
  expect(map.at(200, 10 + 4 * cellSize).row).toBe(-1);
  expect(map.index.length + map.rows.length).toBe(size);
});

test("a square says which works touch it, and forgets none", () => {
  const map = lay([road("a", 14, [20, 30], [480, 470])]), spot = {}, seen = new Set();
  const marked = {}, asked = {};
  for (let along = 0; along < 630; along += 0.21)
    for (let aside = -6.9; aside < 7; aside += 0.3) {
      const x = 20 + along * 0.7226 - aside * 0.6912, z = 30 + along * 0.6912 + aside * 0.7226;
      map.at(x, z, spot);
      if (spot.row < 0) continue;
      surfaceAt(city, map.rows, spot, marked);
      surfaceAt(city, map.rows, { ...spot, works: 0xfff }, asked);
      expect(marked.piece).toBe(asked.piece);
      seen.add(marked.ground);
    }
  for (const name of ["asphalt", "patch", "seal", "iron"]) expect(seen.has(ground[name])).toBe(true);
});

test("every place on a track lies in a square that says so", () => {
  const rows = byCell(trackRows(tracks, cities["toronto-drive"].tracks), 0), spot = {};
  let asked = 0;
  for (const [name, list] of [...rows].filter((_, n) => n % 9 === 0)) {
    const map = streetMap(), rails = trackMap(), [i, j] = name.split(",").map(Number);
    map.add(i, j, [], (_, mark) => touchTracks(list, mark));
    rails.add(i, j, list, null);
    for (let n = 0; n < 40000; n++) {
      const x = (i + ((n * 0.7548776662) % 1)) * cellSize, z = (j + ((n * 0.5698402909) % 1)) * cellSize;
      if (rails.at(x, z, spot).bed < -0.2) continue;
      const square = map.find(x, z);
      expect((map.index[square.from + 1] >> 15) & 1).toBe(1);
      asked++;
    }
  }
  expect(asked).toBeGreaterThan(2000);
});

test("a place in the hole of a tree knows how far it stands, also where two cells meet", () => {
  const map = lay([road("a", 12, [20, 500], [900, 500])]), trees = { count: 4, x: [100.3, 511.4, 640.02, 640], z: [508.2, 508.1, 511.9, 492] };
  expect([...map.plant(trees)].sort()).toEqual([...new Set([map.find(100, 508).from, map.find(600, 508).from, map.find(640, 513).from].map((from) => Math.floor(from / 65536)))].sort());
  for (let n = 0; n < trees.count; n++)
    for (const u of [-0.7, 0, 0.6]) for (const v of [-0.6, 0.1, 0.7]) {
      const { south, west } = map.at(trees.x[n] + u, trees.z[n] + v);
      expect(Math.hypot(south - u, west - v)).toBeLessThan(0.09);
    }
  // the rest of the pavement has none, and nothing changes for trees that are known.
  expect(map.at(300, 508).south).toBe(1e3);
  expect(map.plant(trees).size).toBe(0);
  expect(map.at(100.3, 508.2).works).toBe(lay([road("a", 12, [20, 500], [900, 500])]).at(100.3, 508.2).works);
});

test("the flags of the works leave room for the one of the rails", () => {
  for (const { works } of Object.values(cities)) expect(works.length).toBeLessThan(12);
});

test("a road on a bridge and the road under it keep their own lines", () => {
  const bridge = { ...road("bridge", 14, [20, 100], [180, 100]), deck: 1 }, below = road("below", 8, [100, 20], [100, 180]);
  const map = lay([bridge, below]);
  expect(map.rows[map.at(103, 101).row + 5]).toBe(4);
  expect(map.rows[map.at(103, 101, {}, 1).row + 5]).toBe(7);
  expect(map.at(103, 101, {}, 2).row).toBe(-1);
});

test("nobody stops on a highway, and its lanes leave a shoulder", () => {
  const [first] = roadRows([{ ...road("highway", 14.5, [0, 0], [100, 0]), one: true, highway: true }, road("ramp", 7, [100, 0], [150, 30])]);
  expect(first.slice(8, 10)).toEqual([0, 100]);
  expect(first[7] & (marks.crossingAhead | marks.crossingBehind)).toBe(0);
  expect((first[7] >> 4) & 15).toBe(4);
});

test("a repair ends before the middle of a junction", () => {
  const rows = roadRows([road("a", 12, [10, 100], [250, 100], [490, 100]), road("b", 12, [250, 10], [250, 100], [250, 490])]);
  const free = streetMap(), found = {};
  for (const [name, list] of byCell(rows)) free.add(...name.split(",").map(Number), list, touch(city));
  for (let x = 246; x < 254; x += 0.5) for (let z = 96; z < 104; z += 0.5) expect(surfaceAt(city, free.rows, free.at(x, z), found).ground).toBe(ground.asphalt);
});

test("the rails stay half a gauge from the middle of a track, also where it bends", () => {
  const map = trackMap(), curves = tracks.filter(([, points]) => points.length > 5);
  expect(curves.length).toBeGreaterThan(100);
  for (const track of curves)
    for (const [name, rows] of byCell(trackRows([track], cities["toronto-drive"].tracks), 0)) {
      const [i, j] = name.split(",").map(Number);
      map.add(i, j, rows, null);
      for (const [ax, az, bx, bz, , , , code] of rows)
        for (const t of [0, 0.25, 0.5, 1]) {
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t, half = (code & 4095) / 1000;
          if (Math.floor(x / cellSize) !== i || Math.floor(z / cellSize) !== j) continue;
          const { rail } = map.at(x, z);
          expect(rail).toBeLessThan(-0.8 * half);
          expect(rail).toBeGreaterThan(-half - 1e-4);
        }
      map.remove(i, j);
    }
});

test("no cell of a city has more pieces than its table", () => {
  const most = (cells) => Math.max(...[...cells.values()].map((rows) => rows.length));
  expect(most(byCell(roadRows(roads)))).toBeLessThan(1023);
  expect(most(byCell(trackRows(tracks, cities["toronto-drive"].tracks), 0))).toBeLessThan(1023);
});

test("between gardens the footpath has grass on both sides, and it ends before a corner", () => {
  const street = { ...road("garden", 8, [20, 100], [220, 100]), leafy: true }, side = road("side", 8, [220, 20], [220, 100], [220, 180]);
  const map = lay([street, side]), plain = lay([{ ...street, leafy: false }, side]), calgary = cities["calgary-drive"], [near, far] = calgary.footpath;
  const under = (map, x, out) => {
    const spot = map.at(x, 104 + out);
    return surfaceAt(calgary, map.rows, { ...spot, works: 0, south: 1e3, west: 1e3 }, {}).ground;
  };
  for (const [out, grass] of [[0.6, true], [near - 0.1, true], [near + 0.1, false], [far - 0.1, false], [far + 0.1, true], [4.7, true]]) {
    expect([out, under(map, 100, out)]).toEqual([out, grass ? ground.soil : ground.flags]);
    expect(under(plain, 100, out)).toBe(ground.flags);
    // people turn the corner on stone.
    expect(under(map, 211, out)).toBe(ground.flags);
  }
  // a little concrete leads through the grass at the kerb, but none through the lawn behind the footpath.
  const along = Array.from({ length: 1600 }, (_, i) => 25 + i / 10), paved = along.filter((x) => under(map, x, 0.6) === ground.flags);
  const ways = paved.filter((x, i) => !(x - paved[i - 1] < 0.15)).length;
  expect(ways).toBeGreaterThan(3);
  expect(paved.length / 10 / ways).toBeWithin(1, 3.1);
  expect(along.every((x) => under(map, x, 4) === ground.soil)).toBe(true);
  // the people of scene/footways.py walk 2.2 metres from the kerb, two beside each other.
  expect(near).toBeLessThan(2.2 - 0.8);
  expect(far).toBeGreaterThan(2.2 + 0.8);
});

// the finished map of toronto is in git. after a change of scene/land.py it must be built again, see README.md.
test("nothing stands outside of toronto, where the simulation would not find it", async () => {
  const { bounds: [north, east, south, west], props, obstacles } = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();
  const outside = (x, z) => x < north || x > south || z < east || z > west;
  expect(props.filter(({ x, z }) => outside(x, z))).toEqual([]);
  expect(obstacles.filter(([x, z]) => outside(x, z))).toEqual([]);
});

test("no tree of toronto stands in the footpath between gardens", async () => {
  const { trees } = await Bun.file(new URL("../deck/city/planted.json", import.meta.url)).json(), [near, far] = cities["toronto-drive"].footpath;
  const size = 32, cells = new Map(), key = (x, z) => Math.floor(x / size) * 4096 + Math.floor(z / size);
  for (const { points, width, leafy } of roads)
    points.slice(1).forEach(([u, v], i) => {
      const [x, z] = points[i], room = width / 2 + far, piece = { x, z, dx: u - x, dz: v - z, width, leafy };
      for (let a = Math.floor((Math.min(x, u) - room) / size); a <= Math.floor((Math.max(x, u) + room) / size); a++)
        for (let b = Math.floor((Math.min(z, v) - room) / size); b <= Math.floor((Math.max(z, v) + room) / size); b++) {
          const name = key(a * size, b * size);
          cells.set(name, [...(cells.get(name) ?? []), piece]);
        }
    });
  let beside = 0, inside = 0;
  for (const [x, z] of trees) {
    let kerb = Infinity, garden = false;
    for (const road of cells.get(key(x, z)) ?? []) {
      const t = Math.min(1, Math.max(0, ((x - road.x) * road.dx + (z - road.z) * road.dz) / (road.dx ** 2 + road.dz ** 2 || 1)));
      const off = Math.hypot(x - road.x - t * road.dx, z - road.z - t * road.dz) - road.width / 2;
      if (off < kerb) [kerb, garden] = [off, Boolean(road.leafy)];
    }
    if (!garden || kerb > far + 1) continue;
    beside++;
    inside += kerb > near + 0.15 && kerb < far - 0.15;
  }
  expect(beside).toBeGreaterThan(5000);
  // a few have a house, a lamp or another corner on both sides.
  expect(inside).toBeLessThan(beside / 100);
});
