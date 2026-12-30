// the survey of a region: its roads, its houses, and what else its maps show. a country has more roads
// than anybody ever sees, so they stay columns of numbers, and a road or the houses of a chunk become
// lists when somebody asks for them. scene/editions/region-survey.mjs writes the file, region-worker.js reads it.

// the ground is cut into square chunks.
export const tile = 560;
export const cell = (n) => Math.floor(n / tile);
export const key = (i, j) => i * 4096 + j;

// a street leans with the hillside that it runs on, and so does a road that is up to so many metres from the ground. from the
// second number on it is level from one side to the other: a bridge high above a valley, and a tunnel behind its mouth. this says how
// much of that a road has at a height. scene/editions/heights.mjs compares roads with the same rule.
const leaning = { bridge: [7, 11], tunnel: [2.5, 6] };
export function levelAt(high) {
  const [from, to] = high < 0 ? leaning.tunnel : leaning.bridge;
  return Math.max(0, Math.min(1, (Math.abs(high) - from) / (to - from)));
}

const text = new TextDecoder();
// the heights come last, so a map without them reads as before.
export const streams = ["name", "kind", "count", "south", "west", "souths", "wests", "houses", "highs"];

// one road is [name, width, layer, one way, line]. its line goes south, west, south, west. a road that leaves the ground also
// has a list of heights, in centimetres above the ground, one for each point of its line. see scene/editions/heights.mjs. such
// a road stands between walls, or on banks of earth if there is a true behind its heights.
export class Roads {
  #made;
  constructor(columns) {
    this.columns = columns;
    this.length = columns.kind.length;
    this.#made = new Array(this.length);
  }
  #make(r) {
    const { names, kinds, name, kind, first, points, highs } = this.columns;
    if (!(r in kind)) return;
    const [width, layer, one, raised] = kinds[kind[r]], road = [names[name[r]], width, layer, one, points.subarray(2 * first[r], 2 * first[r + 1])];
    if (raised) road.push(highs.subarray(first[r], first[r + 1]));
    return road;
  }
  at(r) {
    return (this.#made[r] ??= this.#make(r));
  }
  // the country beyond the city brings its roads later, and each one has its number already.
  add(r, road) {
    this.#made[r] = road;
    this.length = Math.max(this.length, r + 1);
  }
  // whoever looks at all of them does not have to keep them. there are holes where nobody has been yet.
  *entries() {
    for (let r = 0; r < this.length; r++) {
      const road = this.#made[r] ?? this.#make(r);
      if (road) yield [r, road];
    }
  }
  *[Symbol.iterator]() {
    for (const [, road] of this.entries()) yield road;
  }
  findIndex(test) {
    for (const [r, road] of this.entries()) if (test(road)) return r;
    return -1;
  }
}

// the pieces of road and the houses in a square of the ground. refs has two numbers for each piece: the
// road, and the place of the first of its two points in the line of the road.
class Chunk {
  #houses;
  #blocks;
  constructor(id, refs, houses) {
    this.id = id;
    this.i = Math.round(id / 4096);
    this.j = id - 4096 * this.i;
    this.refs = refs;
    this.#houses = houses;
  }
  // all their numbers in one row.
  get houses() {
    return this.#houses;
  }
  // each house is [south, west, width, depth, height, angle] of its middle.
  get blocks() {
    return (this.#blocks ??= Array.from({ length: this.#houses.length / 6 }, (_, n) => [
      ...this.#houses.subarray(6 * n, 6 * n + 6),
    ]));
  }
  // more roads and houses in the same square.
  join(more) {
    const both = (a, b) => {
      const all = new a.constructor(a.length + b.length);
      all.set(a);
      all.set(b, a.length);
      return all;
    };
    this.refs = both(this.refs, more.refs);
    this.#houses = both(this.#houses, more.#houses);
    this.#blocks = undefined;
  }
}

export function chunkMap({ ids, refs, firstRef, houses, firstHouse }) {
  const chunks = new Map();
  ids.forEach((id, n) =>
    chunks.set(
      id,
      new Chunk(
        id,
        refs.subarray(2 * firstRef[n], 2 * firstRef[n + 1]),
        houses.subarray(6 * firstHouse[n], 6 * firstHouse[n + 1]),
      ),
    ),
  );
  return chunks;
}

// lots with a house of their own kind. they lie in lists of their own.
export const lotsOf = ({ hills, eastBay, campus }) => [hills?.homes, eastBay?.lots, campus?.lots].map((lots) => lots ?? []);

// a house that has no row in its chunk stands beside them: on a lot of its own kind, or with a model of its own.
export function settle(chunks, houses) {
  for (const house of houses) {
    const chunk = chunks.get(key(cell(house[0]), cell(house[1])));
    if (chunk) (chunk.homes ??= []).push(house);
  }
}

// whether a house may stand at a place: neither in the district, which has its own, nor on an airfield.
export function clearOf([north, east, south, west], airports) {
  const runways = airports.flatMap((site) => site.runways);
  return (x, z) => {
    if (Math.max(north - x, east - z, x - south, z - west) <= 5) return false;
    for (const [, , a, b, c, d] of runways) {
      const dx = c - a,
        dz = d - b;
      const t = Math.max(-0.25, Math.min(1.25, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < 122 ** 2) return false;
    }
    return true;
  };
}

// find what lies in each chunk. a chunk also lists a piece of road that only passes through. a house with a
// model of its own is not in the list.
export function sortChunks({ roads, buildings, sortedHouses, airports, core, ...rest }, custom) {
  const chunks = new Map();
  function add(i, j) {
    const id = key(i, j);
    if (!chunks.has(id)) chunks.set(id, { refs: [], houses: sortedHouses ? 0 : [] });
    return chunks.get(id);
  }
  function street(r, p, from, to) {
    for (let k = from; k < to - 2; k += 2) {
      const x = p[k],
        z = p[k + 1],
        u = p[k + 2],
        v = p[k + 3];
      if (u === x && v === z) continue;
      const steps = 2 * Math.ceil(Math.max(Math.abs(u - x), Math.abs(v - z)) / (tile * 1.2));
      let prev;
      for (let a = 0; a <= steps; a++) {
        const t = a / steps,
          i = cell(x + t * (u - x)),
          j = cell(z + t * (v - z));
        if (prev !== key(i, j)) add(i, j).refs.push(r, k - from);
        prev = key(i, j);
      }
    }
  }
  if (sortedHouses) {
    const { points, first } = roads.columns;
    for (let r = 0; r < roads.length; r++) street(r, points, 2 * first[r], 2 * first[r + 1]);
  } else {
    for (const [r, [, , , , p]] of roads.entries()) street(r, p, 0, p.length);
  }
  for (const lots of lotsOf(rest)) for (const [x, z] of lots) add(cell(x), cell(z));
  if (sortedHouses) {
    // packsurvey already filtered and sorted the houses in chunk order.
    // keep the final buffer intact instead of rebuilding a list per house.
    for (let k = 0; k < sortedHouses.length; k += 6)
      add(cell(sortedHouses[k]), cell(sortedHouses[k + 1])).houses++;
  } else {
    const clear = clearOf(core, airports);
    for (const house of buildings) {
      const [x, z] = house;
      if (!clear(x, z)) continue;
      const { houses } = add(cell(x), cell(z));
      if (!custom?.(house)) houses.push(...house);
    }
  }
  const list = [...chunks.values()],
    ids = Int32Array.from(chunks.keys());
  function flat(name, width, Format) {
    const first = new Uint32Array(list.length + 1);
    list.forEach((chunk, n) => (first[n + 1] = first[n] + chunk[name].length / width));
    const all = new Format(first.at(-1) * width);
    list.forEach((chunk, n) => all.set(chunk[name], first[n] * width));
    return [all, first];
  }
  const [refs, firstRef] = flat("refs", 2, Uint32Array);
  if (sortedHouses) {
    const firstHouse = new Uint32Array(list.length + 1);
    list.forEach((chunk, n) => (firstHouse[n + 1] = firstHouse[n] + chunk.houses));
    return { ids, refs, firstRef, houses: sortedHouses, firstHouse };
  }
  const [houses, firstHouse] = flat("houses", 6, Float64Array);
  return { ids, refs, firstRef, houses, firstHouse };
}

// more of the country arrives, see strips.js. its roads have their numbers already, and a road that crosses two
// strips comes with both. it gives back the squares that nobody knew before.
export function joinSurvey(chunks, { roads, airports, core }, { roads: ways, buildings }, custom) {
  const fresh = Object.entries(ways).map(([r, road]) => [+r, road]).filter(([r]) => !roads.at(r)), added = [];
  for (const [r, road] of fresh) roads.add(r, road);
  const strip = { roads: { entries: () => fresh }, buildings, airports, core };
  for (const [id, square] of chunkMap(sortChunks(strip, custom))) {
    if (chunks.has(id)) chunks.get(id).join(square);
    else {
      chunks.set(id, square);
      added.push(square);
    }
  }
  if (custom) settle(chunks, buildings.filter(custom));
  return added;
}

// small numbers take a single byte, and a negative number lies between two others.
const signed = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);

// a file is a table of contents, the lengths of its streams, and the streams. everything is whole numbers,
// most of them the way from the one before: places in decimetres, an angle in ten thousandths.
export function readSurvey(bytes, { indexed = false } = {}) {
  if (text.decode(bytes.subarray(0, 4)) !== "RGN1") throw Error("not a survey");
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true);
  const { roads, points: many, houses, names, kinds, sizes, rest } = JSON.parse(text.decode(bytes.subarray(8, 8 + size)));
  let start = 8 + size;
  const next = {};
  streams.forEach((name, n) => {
    let at = start;
    next[name] = () => {
      let value = 0,
        weight = 1,
        byte;
      do {
        byte = bytes[at++];
        value += (byte & 127) * weight;
        weight *= 128;
      } while (byte > 127);
      return value;
    };
    start += sizes[n];
  });
  const name = new Uint32Array(roads),
    kind = new Uint16Array(roads),
    first = new Uint32Array(roads + 1),
    points = new Float64Array(2 * many),
    highs = new Int16Array(many);
  let south = 0,
    west = 0,
    k = 0;
  for (let r = 0; r < roads; r++) {
    name[r] = next.name();
    kind[r] = next.kind();
    const long = next.count();
    let x = (south += signed(next.south())),
      z = (west += signed(next.west()));
    points[k++] = x / 10;
    points[k++] = z / 10;
    for (let n = 1; n < long; n++) {
      points[k++] = (x += signed(next.souths())) / 10;
      points[k++] = (z += signed(next.wests())) / 10;
    }
    first[r + 1] = k / 2;
    for (let n = first[r], high = 0; kinds[kind[r]][3] && n < k / 2; n++) highs[n] = high += signed(next.highs());
  }
  const columns = { names, kinds, name, kind, first, points, highs };
  const sortedHouses = new Float64Array(houses * 6);
  let x = 0, z = 0;
  for (let i = 0; i < sortedHouses.length; i += 6) {
    sortedHouses[i] = (x += signed(next.houses())) / 10;
    sortedHouses[i + 1] = (z += signed(next.houses())) / 10;
    sortedHouses[i + 2] = signed(next.houses()) / 10;
    sortedHouses[i + 3] = signed(next.houses()) / 10;
    sortedHouses[i + 4] = signed(next.houses()) / 10;
    sortedHouses[i + 5] = signed(next.houses()) / 1e4;
  }
  if (indexed) {
    // the rest of the scenery is decoded once, on the receiving side.
    const layout = {};
    for (const [key, text] of rest)
      if (["airports", "core", "hills", "eastBay", "campus"].includes(key)) layout[key] = JSON.parse(text);
    const chunks = sortChunks({ ...layout, roads: new Roads(columns), sortedHouses });
    return { columns, chunks, rest };
  }
  const buildings = Array.from({ length: houses }, (_, n) => Array.from(sortedHouses.subarray(6 * n, 6 * n + 6)));
  return { columns, buildings, rest };
}

// a piece of a road is flat, but the ground has edges, and the wheels feel them. so where one lies below a road,
// smaller parts follow it: so many along each piece, and as many across it.
export function partsOf(height, [x, z, u, v], half, pieces) {
  const long = Math.hypot(u - x, v - z), at = (t, q) => height(x + t * (u - x) - (q * (v - z)) / long, z + t * (v - z) + (q * (u - x)) / long);
  let most = 0, a = at(0, -half), b = at(0, half);
  for (let m = 1; m <= pieces; m++) {
    const end = m / pieces, mid = (m - 0.5) / pieces, c = at(end, half), d = at(end, -half);
    const off = [at(mid, 0) - (a + c) / 2, at(mid, -half) - (a + d) / 2, at(mid, half) - (b + c) / 2, at(end, 0) - (c + d) / 2];
    most = Math.max(most, ...off.map(Math.abs));
    [a, b] = [d, c];
  }
  return Math.min(8, Math.max(1, Math.ceil(most / 0.06)));
}
