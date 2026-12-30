// the old toronto of the time run: when each building came, and the brick streets that stood there before.
//
//   bun scene/past.mjs [--check]
//
// it writes deck/past/. the game asks for these files only when somebody starts the run.
//   years.bin   a header, a row for each building [year, height, known], and a map with one building per metre in cells
//   town.bin    a brick house in each row: x, z, the way it faces, width, floors, style with open walls, torn down in
//   poles.bin   a wooden pole in each row: x, z, the place of the next one, the street lamp that stands there today
//   ground.json what a car can touch of both, for the simulation. logic/src/ground.rs reads these bytes
//   eras.json   for a plane: since when something stands on each square of four metres, and the brick houses there
//   hall.json   the outline of old city hall. the map of today leaves it out, because it has a courtyard
//
// scene/past/years.json has the recorded years: the heritage register of toronto, openstreetmap, wikidata and wikipedia.
// every other year is a guess, from the look of the building in looks.json or from its height. the brick houses are
// stand-ins, because no map in the game knows the houses that were torn down.
import { join } from "node:path";
import { pieceFile, readText } from "../deck/cell-file.js";
import { cellOf, cellSize } from "../deck/cells.js";
import { writer } from "./pack/ground.mjs";
import { readRoofs, square } from "./pack/roofs.mjs";

const { max, min, hypot, round, floor, ceil, abs, sign } = Math;
const here = import.meta.dir, json = (path) => Bun.file(join(here, path)).json();
const [{ buildings }, massing, years, looks, hall, { roads, parks, props }] = await Promise.all(
  ["toronto.json", "massing.json", "past/years.json", "past/looks.json", "past/hall.json", "../deck/district.json"].map(json));
const files = {}, floats = (list) => new Uint8Array(Float32Array.from(list).buffer);

// the same dice in every run.
let seed = 7;
const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// the map of the buildings. x runs south and z west, as in the game. the records count z to the east.
// it covers whole cells, as far as the city goes.
const x0 = -16 * cellSize, z0 = -7 * cellSize, wide = 12 * cellSize, high = 18 * cellSize;
const map = new Uint16Array(wide * high), rows = [[0, 0, 0]];
const spot = (x, z) => {
  const r = floor(x - x0), c = floor(z - z0);
  return r < 0 || c < 0 || r >= high || c >= wide ? -1 : r * wide + c;
};
// call visit for every square metre of an outline.
function fill(points, visit) {
  const xs = points.map(([x]) => x);
  for (let x = floor(min(...xs)); x <= max(...xs); x++) {
    const cuts = [];
    points.forEach(([a, b], i) => {
      const [u, v] = points.at(i - 1);
      if (a > x + 0.5 !== u > x + 0.5) cuts.push(b + ((x + 0.5 - a) * (v - b)) / (u - a));
    });
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) for (let z = round(cuts[k]); z < round(cuts[k + 1]); z++) {
      const at = spot(x, z);
      if (at >= 0) visit(at);
    }
  }
}
const tops = new Map(massing.map(({ id, roofs }) => [id, max(0, ...(roofs ?? []).map(([h]) => h))]));
function guess({ id, top }) {
  const chance = (Math.imul(id, 2654435761) >>> 0) / 2 ** 32;
  let [first, last] = looks[id] ?? (top >= 60 ? [1966, 2000] : top >= 22 ? [1962, 2017] : [1880, 1950]);
  // the old towers of the city are all on record.
  if (top >= 42 && last < 1962) [first, last] = [1962, 2000];
  return round(first + chance * (last - first));
}
const houses = buildings.map((b) => ({ id: b.id, points: b.points.map(([x, z]) => [x, -z]), top: max(b.height, tops.get(b.id) ?? 0) }))
  .filter(({ points: [[x, z]] }) => spot(x, z) >= 0);
// the clock tower is higher, but no house of today may take its year from it.
houses.push({ id: "hall", points: hall.find(({ role }) => role === "outer").points, top: 36 });
// sankofa square is not a building, but its roofs and its stage came with it. the houses there had to go four years
// before. metres to the east of yonge street and to the north, as in scene/sankofa.py.
const plaza = [[10.8, 386], [68, 386], [91, 388], [93, 416], [49, 446], [22, 447], [9, 435]];
houses.push({ id: "square", points: plaza.map(([e, n]) => [-1301.68 - 0.29 * e - 0.957 * n, -987.07 - 0.957 * e + 0.29 * n]), top: 12.5 });
const recorded = { hall: 1899, square: 2002, ...years }, cleared = new Map();
houses.sort((a, b) => a.top - b.top);
for (const house of houses) {
  const known = recorded[house.id], n = rows.push([known ?? guess(house), ceil(house.top) + 9, known ? 1 : 0]) - 1;
  if (house.id === "square") cleared.set(n, 1998);
  fill(house.points, (at) => (map[at] = n));
}
// each cell is packed alone, so the game only unpacks those around the player.
const sheets = [], places = {};
let end = 0;
for (let i = 0; i < high / cellSize; i++) for (let j = 0; j < wide / cellSize; j++) {
  const sheet = new Uint16Array(cellSize ** 2);
  for (let r = 0; r < cellSize; r++) {
    const from = (i * cellSize + r) * wide + j * cellSize;
    sheet.set(map.subarray(from, from + cellSize), r * cellSize);
  }
  if (!sheet.some(Boolean)) continue;
  const bytes = Bun.gzipSync(new Uint8Array(sheet.buffer), { level: 9 });
  places[`${x0 / cellSize + i}_${z0 / cellSize + j}`] = [end, bytes.length];
  end += bytes.length;
  sheets.push(bytes);
}
const table = Bun.gzipSync(new Uint8Array(Uint16Array.from(rows.flat()).buffer), { level: 9 });
const head = Buffer.from(JSON.stringify({ rows: table.length, cells: places })), length = Buffer.alloc(4);
length.writeUInt32LE(head.length);
files["years.bin"] = Buffer.concat([length, head, table, ...sheets]);
const yearAt = (at) => (at < 0 ? 0 : rows[map[at]][0]);
// when the ground was made free for what stands there now.
const freeAt = (at) => (at < 0 ? 0 : cleared.get(map[at]) ?? yearAt(at));

// what the ground is already used for. a street with its pavements is no place for a house.
const STREET = 1, TAKEN = 2, PARK = 4, ground = new Uint8Array(wide * high), walk = 3.9, deep = 12;
for (const { points, width } of roads) for (let i = 1; i < points.length; i++) {
  const [a, b] = points[i - 1], [u, v] = points[i], r = width / 2 + walk - 0.6, long = (u - a) ** 2 + (v - b) ** 2 || 1;
  for (let x = floor(min(a, u) - r); x <= max(a, u) + r; x++) for (let z = floor(min(b, v) - r); z <= max(b, v) + r; z++) {
    const t = max(0, min(1, ((x + 0.5 - a) * (u - a) + (z + 0.5 - b) * (v - b)) / long)), at = spot(x, z);
    if (at >= 0 && hypot(x + 0.5 - a - t * (u - a), z + 0.5 - b - t * (v - b)) < r) ground[at] |= STREET;
  }
}
for (const park of parks) fill(park, (at) => (ground[at] |= PARK));

// front street was the shore. the railways and the water lay south of it.
const front = roads.filter(({ name }) => /^Front Street/.test(name)).flatMap(({ points }) => points);
const shore = (z) => front.reduce((a, b) => (abs(b[1] - z) < abs(a[1] - z) ? b : a))[0];
const king = [-745, -949], reach = 2300;
const main = /^(Bay|King|Queen|Yonge|Front|Wellington|Adelaide|Richmond|Spadina|Church|York|Dundas|University|Jarvis|College|Carlton|Bloor)\b/;
const streets = roads.filter(({ name }) => !/Queen.s Park/.test(name)).toSorted((a, b) => main.test(b.name) - main.test(a.name));

// one lot after the other, on both sides of every street. a lot is free only when none of the houses of today is older.
const town = [];
for (const { points, width, name } of streets) for (const side of [-1, 1]) {
  let same = 0, floors = 3, style = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1], [u, v] = points[i], long = hypot(u - a, v - b);
    if (long < 5) continue;
    const dx = (u - a) / long, dz = (v - b) / long, nx = dz * side, nz = -dx * side;
    for (let m = 0; m < long - 4;) {
      const lot = min(6.4 + dice() * 3.4, long - m), x = a + dx * (m + lot / 2), z = b + dz * (m + lot / 2), far = hypot(x - king[0], z - king[1]);
      m += lot;
      if (far > reach || x > shore(z) + 30) continue;
      // away from the street: past a second roadway, and back to the wall of today when it stands a little behind.
      let off = width / 2 + walk;
      const most = off - walk + 26;
      while (off < most && ground[spot(x - nx * off, z - nz * off)] & STREET) off += 0.5;
      if (off >= most) continue;
      for (let more = 0; more < 6; more += 0.5) if (yearAt(spot(x - nx * (off + more), z - nz * (off + more)))) {
        off += more;
        break;
      }
      const fx = x - nx * off, fz = z - nz * off, under = [];
      let used = false, taken = 0, park = 0, all = 0;
      for (let s = -lot / 2 + 0.4; s <= lot / 2 - 0.3; s++) for (let d = 0.6; d < deep; d++) {
        const at = spot(fx + dx * s - nx * d, fz + dz * s - nz * d), year = freeAt(at);
        all++;
        used ||= at < 0 || (ground[at] & STREET) > 0;
        if (ground[at] & TAKEN) taken++;
        if (ground[at] & PARK) park++;
        if (year) under.push(year);
      }
      if (used || taken > all * 0.04 || park > all * 0.4) continue;
      let gone = under.length ? min(...under) : 0;
      if (gone && gone < 1912) continue;
      if (!gone) {
        // an open place belongs to the tower behind it. a car park came in the years after the war.
        for (let d = deep; d < 46 && !gone; d += 2) gone = yearAt(spot(fx - nx * d, fz - nz * d));
        if (gone < 1930) gone = 1950 + round(dice() * 22);
      }
      if (same-- <= 0) {
        same = floor(dice() * 3);
        floors = max(2, round((main.test(name) ? 4.6 : 3.4) - far / 1100 + dice() * 1.5 - 0.6));
        style = floor(dice() * 8);
      }
      town.push([fx, fz, nx, nz, lot + 0.05, floors, style, gone]);
      for (let s = -lot / 2; s <= lot / 2; s += 0.5) for (let d = 0; d < deep; d += 0.5) {
        const at = spot(fx + dx * s - nx * d, fz + dz * s - nz * d);
        if (at >= 0) ground[at] |= TAKEN;
      }
    }
  }
}
// a wall without a neighbour has windows. eight is added for the right wall, sixteen for the left one.
for (const house of town) {
  const [x, z, nx, nz, w] = house;
  const open = (s) => {
    const at = spot(x + nz * s * (w / 2 + 1.2) - nx * 5, z - nx * s * (w / 2 + 1.2) - nz * 5), year = yearAt(at);
    return at < 0 || !(ground[at] & TAKEN || (year && year < 1912));
  };
  house[6] += (open(1) ? 8 : 0) + (open(-1) ? 16 : 0);
}
files["town.bin"] = floats(town.flat());

// a wooden pole stands where the game has a lamp on a large street. its wires run to the next one on the same side.
const lamps = props.map((prop, id) => ({ ...prop, id }))
  .filter(({ kind, x, z }) => kind === "lamp" && hypot(x - king[0], z - king[1]) < 1700 && x < shore(z) + 40)
  .map(({ id, x, z }) => {
    let best = 1e9, lamp;
    for (const { points, name } of roads) for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1], [u, v] = points[i], long = hypot(u - a, v - b);
      if (!long) continue;
      const t = max(0, min(1, ((x - a) * (u - a) + (z - b) * (v - b)) / long ** 2)), d = hypot(x - a - t * (u - a), z - b - t * (v - b));
      if (d >= best) continue;
      best = d;
      const way = u < a || (u === a && v < b) ? -1 : 1;
      lamp = { id, x, z, name, along: [(way * (u - a)) / long, (way * (v - b)) / long], side: sign(((x - a) * (v - b) - (z - b) * (u - a)) * way) };
    }
    return lamp;
  }).filter(({ name }) => main.test(name));
const poles = lamps.map((lamp) => {
  let near = 72, next = { x: lamp.x + lamp.along[0], z: lamp.z + lamp.along[1] };
  for (const other of lamps) {
    if (other === lamp || other.name !== lamp.name || other.side !== lamp.side) continue;
    const dx = other.x - lamp.x, dz = other.z - lamp.z, d = hypot(dx, dz);
    if (d >= near || d < 9 || (dx * lamp.along[0] + dz * lamp.along[1]) / d < 0.93) continue;
    near = d;
    next = other;
  }
  return [lamp.x, lamp.z, next.x, next.z, lamp.id];
});
files["poles.bin"] = floats(poles.flat());

// the same for the simulation, in its cells. a shape is in every cell that it reaches.
const cells = new Map(), pad = 4, cm = (n) => round(n * 100) / 100;
function put(kind, points, item) {
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z);
  for (let i = cellOf(min(...xs) - pad); i <= cellOf(max(...xs) + pad); i++) for (let j = cellOf(min(...zs) - pad); j <= cellOf(max(...zs) + pad); j++) {
    const key = `${i}_${j}`;
    if (!cells.has(key)) cells.set(key, { i, j, houses: [], poles: [] });
    cells.get(key)[kind].push(item);
  }
}
for (const [x, z, nx, nz, w, , , gone] of town) {
  const corners = [[-1, 0], [1, 0], [1, deep], [-1, deep]].map(([s, d]) => [cm(x + (nz * s * w) / 2 - nx * d), cm(z - (nx * s * w) / 2 - nz * d)]);
  put("houses", corners, { corners, gone });
}
for (const [x, z, , , id] of poles) put("poles", [[x, z]], { id, x, z });
files["ground.json"] = Buffer.from(JSON.stringify(Object.fromEntries([...cells].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, { i, j, ...kinds }]) => {
  const { bytes, number, go, from } = writer();
  from(i, j);
  number(kinds.houses.length);
  for (const { corners, gone } of kinds.houses) {
    for (const corner of corners) go(...corner);
    number(gone);
  }
  let last = 0;
  from(i, j);
  number(kinds.poles.length);
  for (const { id, x, z } of kinds.poles) {
    number(id - last);
    last = id;
    go(x, z);
  }
  return [key, Buffer.from(bytes).toString("base64")];
}))));

// what a plane can hit. today's roofs come from the packed city, and each square of them belongs to the building there
// that is high enough, or to the next one: some towers are models that stand a little outside their outline.
const city = join(here, "../deck/city/"), { pieces } = await Bun.file(city + "index.json").json(), side = cellSize / square, eras = {};
const brick = new Map(), rings = [0, 3, 5, 8, 11, 15, 20, 26];
const lay = (points, tall, gone) => {
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z);
  for (let u = floor(min(...xs) / square); u <= floor(max(...xs) / square); u++) for (let v = floor(min(...zs) / square); v <= floor(max(...zs) / square); v++) {
    const key = u * 65536 + v;
    if (!(brick.get(key)?.[0] >= tall)) brick.set(key, [tall, gone]);
  }
};
for (const [x, z, nx, nz, w, floors, , gone] of town)
  lay([[-1, 0], [1, 0], [1, deep], [-1, deep]].map(([s, d]) => [x + (nz * s * w) / 2 - nx * d, z - (nx * s * w) / 2 - nz * d]), ceil(5.8 + floors * 3.75), gone);
// old city hall is not on the map of today, so it stands in every year.
lay(hall.find(({ role }) => role === "outer").points, 41, 3000);
lay([[-1288, -792], [-1277, -781]], 104, 3000);
for (const [i, j, hash] of pieces.roofs) {
  const heights = readRoofs(Buffer.from(await readText(new URL("file://" + city + pieceFile("roofs", i, j, hash))), "base64")), { bytes, number } = writer();
  const era = (at) => {
    const u = i * side + floor(at / side), v = j * side + (at % side), x = (u + 0.5) * square, z = (v + 0.5) * square, tall = heights[at];
    let best = 0;
    if (tall > 0) search: for (const far of tall < 12 ? [0, 3] : rings) for (let k = 0; k < (far ? 16 : 1); k++) {
      const spotted = spot(x + Math.cos((k / 8) * Math.PI) * far, z + Math.sin((k / 8) * Math.PI) * far), n = spotted < 0 ? 0 : map[spotted];
      if (!n) continue;
      if (!best || rows[n][1] > rows[best][1]) best = n;
      if (rows[n][1] >= tall) break search;
    }
    return [rows[best][0], ...(brick.get(u * 65536 + v) ?? [0, 0])];
  };
  let last = [0, 0, 0], now = era(0);
  for (let at = 0, run = 0; at < side * side; at++) {
    const next = at + 1 < side * side ? era(at + 1) : null;
    run++;
    if (next && next.every((n, k) => n === now[k])) continue;
    number(run);
    now.forEach((n, k) => number(n - last[k]));
    [last, now, run] = [now, next, 0];
  }
  eras[`${i}_${j}`] = Buffer.from(bytes).toString("base64");
}
files["eras.json"] = Buffer.from(JSON.stringify(eras));
files["hall.json"] = Buffer.from(JSON.stringify(hall));

for (const [name, content] of Object.entries(files)) {
  const file = Bun.file(join(here, "../deck/past", name));
  if (!process.argv.includes("--check")) await Bun.write(file, content);
  else if (!(await file.exists()) || !Buffer.from(await file.bytes()).equals(Buffer.from(content))) throw Error(name + " is out of date. run bun scene/past.mjs");
  console.log(name.padEnd(12), (content.length / 1000).toFixed(1).padStart(7), "KB");
}
console.log(houses.length, "buildings,", rows.filter(([, , known]) => known).length, "with a recorded year,", town.length, "brick houses,", poles.length, "poles,", cells.size, "cells");
