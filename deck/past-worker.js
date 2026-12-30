// find the year in which every corner of a cell was built, away from the page. deck/stream-worker.js
// asks this only during a drive through time.
//
// scene/past.mjs has drawn the buildings of the city into a map with one building per metre. each cell of it
// is unpacked when somebody needs it, and the last ones stay.
import { cellOf, cellSize } from "./cells.js";

let atlas;
const unpack = async (bytes) =>
  new Uint16Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
async function openAtlas() {
  const response = await fetch(new URL("./past/years.bin", import.meta.url));
  if (!response.ok) throw Error("the years of the buildings returned " + response.status);
  const packed = new Uint8Array(await response.arrayBuffer()), start = 4 + new DataView(packed.buffer).getUint32(0, true);
  const { rows, cells } = JSON.parse(new TextDecoder().decode(packed.subarray(4, start))), sheets = new Map(), first = start + rows;
  function sheet(key) {
    let found = sheets.get(key);
    sheets.delete(key);
    if (!found) {
      const place = cells[key];
      found = place ? unpack(packed.subarray(first + place[0], first + place[0] + place[1])) : Promise.resolve(null);
      if (sheets.size >= 24) sheets.delete(sheets.keys().next().value);
    }
    sheets.set(key, found);
    return found;
  }
  return { table: await unpack(packed.subarray(start, first)), sheet };
}
const opened = () => (atlas ??= openAtlas().catch((error) => {
  atlas = null;
  throw error;
}));
// the number of the building at a place, for all places in this box. nought is open ground.
async function buildingsIn([north, east, south, west]) {
  const { table, sheet } = await opened(), here = new Map(), jobs = [];
  for (let i = cellOf(north); i <= cellOf(south); i++) for (let j = cellOf(east); j <= cellOf(west); j++)
    jobs.push(sheet(i + "_" + j).then((map) => map && here.set(i * 4096 + j, map)));
  await Promise.all(jobs);
  return { table, at(x, z) {
    const i = cellOf(x), j = cellOf(z), map = here.get(i * 4096 + j);
    return map ? map[Math.floor(x - i * cellSize) * cellSize + Math.floor(z - j * cellSize)] : 0;
  } };
}

// the same for the plain houses that stand in for the rest of the city below a plane, see deck/far-houses.js.
// spots has eight numbers for each: its place first, and its height in the seventh. beyond the map of the
// buildings a year is a guess: the suburbs came after the war, and their towers later.
export async function yearsOfSpots(spots) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < spots.length; i += 8) {
    const x = spots[i], z = spots[i + 2];
    box.splice(0, 4, Math.min(box[0], x), Math.min(box[1], z), Math.max(box[2], x), Math.max(box[3], z));
  }
  const { table, at } = await buildingsIn(box), births = new Float32Array(spots.length / 4);
  for (let i = 0; i < spots.length; i += 8) {
    const x = spots[i], z = spots[i + 2], high = spots[i + 6] + Math.abs(spots[i + 7]), house = at(x, z);
    const chance = (Math.imul(Math.round(x * 7), 0x9e3779b1) ^ Math.imul(Math.round(z * 7), 0x85ebca77)) >>> 0;
    const [first, span] = high > 25 ? [1964, 50] : high > 12 ? [1950, 60] : [1925, 60];
    births.set([house ? table[house * 3] : Math.round(first + (chance / 2 ** 32) * span), Math.ceil(high) + 2], i / 4);
  }
  return births;
}

// these lie on the ground, and it stays.
const flat = /^(asphalt|path|grass|earth|scrub|track|verge|sand|beach|white|yellow|plates|gutter|drain|lake|pond|parking|hedge|seam|granite|slate|wood|street.*|nyroad.*|parasol.*|pennant|boatShadow|skates|nathan.*|amber|lift)$/;
// but some architects made walls and roofs of these stones.
const stony = /^(granite|slate|seam|wood)$/;
// no house from before the war was made of these, so an old neighbour cannot give them its year.
const modern = /^(learningCentre|tmuBlue|tenor|squarescreens|mall.*|eaton.*|cladding|mintglass|tdCentre|firstCanadian|royalBank|scotiaPlaza|commerceWest|brookfield)$/;
// these belong to houses and to nothing on the street.
const housely = /^(facade|glass|entryglass|mintglass|bronze|masonry|retail|shopfront|mallwindow|campusWindows|brookfield|royalBank|scotiaPlaza|tdCentre|firstCanadian|commerceWest|union|royalyork|eaton.*|blackSteel|redGranite|stainless|gilt|stadium.*|cladding|limestone|buffstone|clinton.*|tmuBlue|learningCentre|tenor|door)$/;
const rings = [0, 3, 5, 8, 11, 15, 20, 26];
const count = (part) => part.counts.flat().reduce((sum, n) => sum + Math.max(0, n), 0);

// corners has the year and the depth to which its house sinks, for each vertex. rows has the same for
// each row of the ordinary buildings. nought is something without a year.
export async function yearsOf({ parts, corners, codes, normals, rows }, metres) {
  let [north, east, south, west] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < metres.length; i += 3) {
    north = Math.min(north, metres[i]);
    south = Math.max(south, metres[i]);
    east = Math.min(east, metres[i + 2]);
    west = Math.max(west, metres[i + 2]);
  }
  const edge = rings.at(-1) + 1, { table, at } = await buildingsIn([north - edge, east - edge, south + edge, west + edge]);
  const total = metres.length / 3, solid = new Uint8Array(total), sure = new Uint8Array(total), owned = new Uint8Array(total), young = new Uint8Array(total);
  const height = (house) => table[house * 3 + 1], ten = (n) => (n << 22 >> 22) / 511;
  // the house behind a wall, some metres in.
  function behind(v, inward) {
    const n = normals[v], house = at(metres[v * 3] - ten(n) * inward, metres[v * 3 + 2] - ten(n >> 20) * inward);
    return house && height(house) >= metres[v * 3 + 1] ? house : 0;
  }
  // some towers are models that stand a little outside their recorded outline. the nearest house that
  // is high enough owns them. a sign on a roof is higher than every house, so the highest one carries it.
  function beside(v, top, near = Infinity) {
    let best = 0;
    const old = (house) => young[v] && table[house * 3] < 1945;
    for (const far of rings) if (far <= near) for (let i = 0; i < 16; i++) {
      const turn = i / 8 * Math.PI, house = at(metres[v * 3] + Math.cos(turn) * far, metres[v * 3 + 2] + Math.sin(turn) * far);
      if (!house || old(house)) continue;
      if (height(house) >= top) return house;
      if (!best || height(house) > height(best)) best = house;
    }
    return best;
  }

  // corners that hang together are one thing.
  const root = new Uint32Array(total).map((_, i) => i);
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  let start = 0;
  for (const part of parts) {
    const end = start + count(part);
    const ground = flat.test(part.name), stone = stony.test(part.name);
    if (!ground || stone) for (let i = start; i < end; i += 3) {
      const a = corners[i], b = corners[i + 1], c = corners[i + 2];
      if (stone && Math.max(metres[a * 3 + 1], metres[b * 3 + 1], metres[c * 3 + 1]) < 2.5) continue;
      if (modern.test(part.name)) young[a] = young[b] = young[c] = 1;
      solid[a] = solid[b] = solid[c] = 1;
      if (housely.test(part.name)) sure[a] = sure[b] = sure[c] = 1;
      if (part.houses) owned[a] = owned[b] = owned[c] = 1;
      else {
        root[find(a)] = find(b);
        root[find(b)] = find(c);
      }
    }
    start = end;
  }
  // an ordinary building has a row, and that number comes after all vertices.
  const group = (v) => (owned[v] ? total + (codes[v * 2 + 1] & 65535) : find(v)), tall = new Map(), foot = new Map(), votes = new Map();
  for (let v = 0; v < total; v++) if (solid[v]) {
    const key = group(v), y = metres[v * 3 + 1];
    tall.set(key, Math.max(tall.get(key) ?? 0, y));
    foot.set(key, Math.min(foot.get(key) ?? y, y));
  }

  // all corners of one thing vote together, so none of them stays behind. a house counts only when it
  // is as high as the whole thing: the front of a tower never goes to the low house at its foot.
  function vote(key, house) {
    if (!votes.has(key)) votes.set(key, new Map());
    votes.get(key).set(house, (votes.get(key).get(house) ?? 0) + 1);
  }
  for (let v = 0; v < total; v++) if (solid[v]) for (const inward of [0.8, 2.2]) {
    const house = behind(v, inward), key = group(v);
    if (house && height(house) >= tall.get(key) && !(young[v] && table[house * 3] < 1945)) vote(key, house);
  }
  // a low hall beside a tower goes with it, when it is as wide as a room.
  const claimed = new Set(votes.keys()), sizes = new Map();
  for (let v = 0; v < total; v++) if (sure[v] && !claimed.has(group(v))) {
    const key = group(v), x = metres[v * 3], z = metres[v * 3 + 2], [a, b, c, d] = sizes.get(key) ?? [x, x, z, z];
    sizes.set(key, [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)]);
  }
  const roomy = (key) => {
    const [a, b, c, d] = sizes.get(key) ?? [0, 0, 0, 0];
    return Math.hypot(b - a, d - c) > 5;
  };
  for (let v = 0; v < total; v++) if (solid[v]) {
    const key = group(v), top = tall.get(key), large = top >= 12 || roomy(key);
    // a window or a sign is small, and it hangs on the wall next to it. everything else on the street stays.
    if (claimed.has(key) || !(large || sure[v] || foot.get(key) > 2.5)) continue;
    const house = beside(v, top, large ? Infinity : 5);
    if (house) vote(key, house);
  }

  const won = new Map([...votes].map(([key, poll]) => {
    const house = [...poll].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    return [key, [table[house * 3], Math.max(height(house), Math.ceil(tall.get(key) ?? 0) + 1)]];
  }));
  // frames, handles and rails are apart from the glass that they hold, and they go with it. so does a bench
  // against a shop. each one takes the year of the nearest wall that it touches,
  // or of the beam above it: the doors can be in the other file of this cell.
  const loose = new Map(), squares = new Map();
  for (let v = 0; v < total; v++) if (solid[v] && !won.has(group(v))) {
    const key = group(v), x = metres[v * 3], z = metres[v * 3 + 2], [a, b, c, d] = loose.get(key) ?? [x, x, z, z];
    loose.set(key, [Math.min(a, x), Math.max(b, x), Math.min(c, z), Math.max(d, z)]);
  }
  const square = (x, z) => Math.floor(x) * 65536 + Math.floor(z), touch = 0.7;
  for (const [key, [a, b, c, d]] of loose) {
    const thing = { key, x: (a + b) / 2, z: (c + d) / 2, near: touch }, place = square(thing.x, thing.z);
    if (squares.has(place)) squares.get(place).push(thing);
    else squares.set(place, [thing]);
  }
  if (squares.size) for (let i = 0; i < corners.length; i += 3) {
    const wall = [corners[i], corners[i + 1], corners[i + 2]], [p] = wall;
    if (!solid[p] || Math.abs(ten(normals[p] >> 10)) > 0.5 || !won.has(group(p))) continue;
    if (Math.min(...wall.map((v) => metres[v * 3 + 1])) > 4) continue;
    // seen from above a wall is a line, between the two corners that are farthest apart.
    let [x, z, dx, dz, long] = [0, 0, 0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const a = wall[k] * 3, b = wall[(k + 1) % 3] * 3, ex = metres[b] - metres[a], ez = metres[b + 2] - metres[a + 2];
      if (ex * ex + ez * ez > long) [x, z, dx, dz, long] = [metres[a], metres[a + 2], ex, ez, ex * ex + ez * ez];
    }
    const seen = new Set();
    for (let t = 0, steps = Math.ceil(Math.sqrt(long) * 2); t <= steps && steps; t++) for (const ox of [-touch, 0, touch]) for (const oz of [-touch, 0, touch]) {
      const place = square(x + dx * t / steps + ox, z + dz * t / steps + oz);
      if (seen.has(place)) continue;
      seen.add(place);
      for (const thing of squares.get(place) ?? []) {
        const along = Math.max(0, Math.min(1, ((thing.x - x) * dx + (thing.z - z) * dz) / long));
        const off = Math.hypot(thing.x - x - dx * along, thing.z - z - dz * along);
        if (off < thing.near) [thing.near, thing.wall] = [off, group(p)];
      }
    }
  }
  for (const thing of [...squares.values()].flat()) if (thing.wall !== undefined) won.set(thing.key, won.get(thing.wall));
  const years = new Uint16Array(total * 2), list = new Float32Array(rows?.length ?? 0);
  for (let v = 0; v < total; v++) if (solid[v] && won.has(group(v))) years.set(won.get(group(v)), v * 2);
  for (let r = 0; r < list.length / 4; r++) if (won.has(total + r)) list.set(won.get(total + r), r * 4);
  return { corners: years, rows: list };
}
