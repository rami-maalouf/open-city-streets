// which road lies under a place, how far along it and how far from its middle.
//
// the shader of the road, the wheels, the camera and the sound all read this table, so
// a seam lies in one place for all of them. it holds the cells of 512 metres around the
// player and nothing else, and its size never grows. x points south and z west.

export const cellSize = 512;
// the cells form a square that wraps around. an index of small squares names the pieces
// that can own a place, and a second table holds those pieces. the upper bits of the
// first two names say which works of street-surface.js touch the square, and those of the
// other two where the closest tree stands. a rail is thinner than a pixel at some
// distance, so its table is finer and smaller.
const rowWidth = 12, rowsAcross = 32, rowLimit = 1023, nameBits = 10, workBits = 6;
const size = (side, texel) => ({
  side, texel, texels: cellSize / texel, layers: side * side, across: (rowsAcross * rowWidth) / 4, down: (rowLimit + 1) / rowsAcross,
});
export const streetSize = size(4, 4), trackSize = size(2, 2);
// the pavement beside a road belongs to it too.
const beside = 7;
// the kerb turns the corner between two streets with this radius. two pieces whose ways
// differ less than this, as a cosine, go on from each other and make no corner.
export const corner = 2.3, straight = 0.9;

// the last two floats of a street row describe the left and right kerbs independently.
// three bytes fit exactly in a float: the extra width at each end in steps of 5 cm,
// and the length of the transition in decimetres. the lanes themselves stay put.
export function taper(from, to, available) {
  if ((!from && !to) || available <= 0) return 0;
  const run = Math.max(1, Math.floor(Math.min(available, 20) * 10));
  const width = (m) => Math.min(255, Math.round(m * 20));
  return width(from) | (width(to) << 8) | (run << 16);
}
const runOf = (code) => (code >> 16) / 10;
export const reachOf = (code) => Math.max(code & 255, (code >> 8) & 255) / 20;
// the visible kerb and the simulation trace the same short chords of this curve.
export function taperCuts(code, length) {
  const cuts = [];
  for (let n = 0; n <= 10; n++) {
    const s = runOf(code) * n / 10;
    if (code & 255) cuts.push(s);
    if ((code >> 8) & 255) cuts.push(length - s);
  }
  return cuts.sort((a, b) => a - b);
}
export function extraWidth(code, along, length) {
  if (!code) return 0;
  const run = runOf(code);
  const share = (distance) => {
    const t = Math.max(0, Math.min(distance / run, 1));
    return 1 - t * t * (3 - 2 * t);
  };
  return ((code & 255) * share(along) + ((code >> 8) & 255) * share(length - along)) / 20;
}
const widest = (row) => row[5] + Math.max(reachOf(row[10]), reachOf(row[11]));

// a tree stands in a hole of its pavement. a square knows the trees whose holes reach into
// it, in small steps from its corner. nought is no tree.
const hole = { reach: 1.8, step: 0.125 };
// a rail reaches this far past the end of its piece.
const joint = 0.12;

// what a piece of road says about itself, besides its lanes, its kind and its deck.
export const marks = { oneWay: 1, crossingBehind: 2, crossingAhead: 4, highway: 8, leafy: 2048 };
// a road crosses over or under another one on a deck of its own. the streets have nought, each level above them an odd number
// and each one below them an even number.
export const deckOf = (layer) => (layer > 0 ? 2 * layer - 1 : -2 * layer);
// the lanes of a highway leave a shoulder at each side.
export const laneOf = (width, lanes, highway) => (highway ? Math.min(3.6, (width - 0.45) / lanes) : width / lanes);

// the same dice in both languages. a road takes its number from its first point, so it
// keeps its cracks and repairs when the map around it grows.
export function dice(a, b) {
  let h = Math.imul(a, 0x9e3779b1) ^ b;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}
// one number for a point where roads meet.
export const pointKey = (x, z) => Math.round(x * 100) * 0x1000000 + Math.round(z * 100);
export const numberOf = ([[x, z]]) => dice(Math.round(x * 10), Math.round(z * 10)) >>> 12;

const legs = (points, i) => [points[i - 1], points[i + 1]].filter(Boolean).map(([x, z]) => {
  const u = x - points[i][0], v = z - points[i][1], length = Math.hypot(u, v) || 1;
  return [u / length, v / length];
});

// a straight piece of road for every row: its two ends, the metres along the road at
// the first one, half its width, the number of the road, its code, and where the lines
// between two junctions start and end. two roads meet where they share a point, and the
// widest street that crosses there sets the gap, as it does for scene/build.py. nobody
// stops on a highway. a part of a longer road brings its number and the metres before it.
// the kind of a road can change from block to block: kindOf(road, from, to). nobody crosses where roads only join, split or
// take another name, if the caller has no signals there either.
export function roadRows(roads, kindOf = () => 0, joins = false) {
  const met = new Map(), key = ([x, z]) => pointKey(x, z);
  roads.forEach((road) => road.points.forEach((point, i) => {
    const at = key(point), here = met.get(at);
    if (here) here.push([road, i]);
    else met.set(at, [[road, i]]);
  }));
  // a road of the same name goes on here, unless it leaves to the side.
  const turns = (points, i, [other, k]) => {
    const [[u, v]] = legs(points, i);
    return legs(other.points, k).some(([a, b]) => Math.abs(u * b - v * a) > 0.5);
  };
  // everything that leaves this place runs on along the road.
  const runsOn = (points, i, here) => {
    const [[u, v]] = legs(points, i), arms = here.flatMap(([other, k]) => legs(other.points, k));
    return arms.length < 4 && arms.every(([a, b]) => Math.abs(u * b - v * a) < 0.5);
  };
  function crossed({ name, points }, i) {
    const here = met.get(key(points[i]));
    let width = 0;
    if (here.length > 1 && !(joins && runsOn(points, i, here)))
      for (const meeting of here)
        if (meeting[0].points !== points && (meeting[0].name !== name || turns(points, i, meeting)))
          width = Math.max(width, meeting[0].width);
    return width;
  }
  const rows = [];
  for (const road of roads) {
    const { width, one, points, start: before = 0, number = numberOf(points) } = road, at = [before];
    for (let i = 1; i < points.length; i++)
      at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const length = at.at(-1), gaps = [];
    if (!road.highway) points.forEach((_, i) => {
      const other = crossed(road, i);
      if (other) gaps.push({ i, from: at[i] - other / 2 - 3.4, to: at[i] + other / 2 + 3.4 });
    });
    const lanes = road.highway ? Math.max(1, Math.round((width - 1.8) / 3.5)) : one ? Math.max(1, Math.round(width / 3.6)) : width > 13 ? 4 : 2;
    const own = one * marks.oneWay + (road.highway ? marks.highway : 0) + (road.leafy ? marks.leafy : 0);
    let n = 0, start = 0, flags = own;
    for (let i = 1; i < points.length; i++) {
      for (; n < gaps.length && gaps[n].i < i; n++) {
        const { to } = gaps[n], next = gaps[n + 1]?.from ?? length + 10;
        start = Math.max(start, to + 4.2);
        flags = own + (to <= length - 3.2 && next - to > 9) * marks.crossingBehind;
      }
      const { from } = gaps[n] ?? {}, last = gaps[n - 1]?.to ?? before - 10;
      const ahead = (from >= before + 3.2 && from - last > 9) * marks.crossingAhead;
      const kind = kindOf(road, points[gaps[n - 1]?.i ?? 0], points[gaps[n]?.i ?? points.length - 1]);
      const extra = road.widen?.(i - 1);
      rows.push([...points[i - 1], ...points[i], at[i - 1], width / 2, number, flags + ahead + 16 * lanes + 256 * kind + 4096 * (road.deck ?? 0),
        start, from === undefined ? length : from - 4.2, extra?.[0] ?? 0, extra?.[1] ?? 0]);
    }
  }
  return rows;
}

// the same rows for the rails, each with half the width of its bed. the code holds half
// the gauge in millimetres, and says if a cable runs between the rails and if the track
// has a way of its own beside the street.
export const trackRows = (tracks, kinds) => tracks.flatMap(([kind, points]) => {
  const apart = kind === "tramway", { gauge, bed } = kinds[apart ? "tram" : kind], number = numberOf(points);
  const code = Math.round(gauge * 500) + 4096 * (kind === "cable") + 8192 * apart;
  let start = 0;
  return points.slice(1).map((b, i) => {
    const a = points[i], row = [...a, ...b, start, bed, number, code, 0, 0, 0, 0];
    start += Math.hypot(b[0] - a[0], b[1] - a[1]);
    return row;
  });
});

// the flag of a square that a track passes, after the flags of the works. most pixels
// have no track near them, and need not ask.
export const railed = 11;
export function touchTracks(rows, mark) {
  for (const [ax, az, bx, bz] of rows) {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
    for (let n = 0; n <= steps; n++)
      for (const u of [-3, 0, 3]) for (const v of [-3, 0, 3]) mark(railed, ax + ((bx - ax) * n) / steps + u, az + ((bz - az) * n) / steps + v);
  }
}

// share the rows among the cells that they or their pavements touch.
export function byCell(rows, beside_ = beside) {
  const cells = new Map();
  for (const row of rows) {
    const [ax, az, bx, bz] = row, reach = widest(row) + beside_;
    const last = Math.floor((Math.max(az, bz) + reach) / cellSize);
    for (let i = Math.floor((Math.min(ax, bx) - reach) / cellSize); i <= Math.floor((Math.max(ax, bx) + reach) / cellSize); i++)
      for (let j = Math.floor((Math.min(az, bz) - reach) / cellSize); j <= last; j++) {
        const name = i + "," + j;
        if (!cells.has(name)) cells.set(name, []);
        cells.get(name).push(row);
      }
  }
  return cells;
}

// the owner of a place on one deck. the widest road that contains it wins, and near a
// bend the closer piece of that road. a piece that ends short of the place comes last.
// streetAt in the shader below must say the same.
function choose(rows, base, list, from, count, x, z, out, deck) {
  let rank = -1, inside = -1e9, number = -1, other = -1e9, row = -1, u1 = 0, v1 = 0, before = false;
  for (let i = from; i < from + count; i++) {
    const at = base + ((list[i] & rowLimit) - 1) * rowWidth, own = rows[at + 6];
    if (rows[at + 7] >> 12 !== deck) continue;
    const dx = rows[at + 2] - rows[at], dz = rows[at + 3] - rows[at + 1], length = Math.sqrt(dx * dx + dz * dz);
    const u = x - rows[at], v = z - rows[at + 1], along = (u * dx + v * dz) / length;
    const over = Math.max(0, -along, along - length);
    let aside = (v * dx - u * dz) / length;
    if (over > 0) aside = Math.sqrt(aside * aside + over * over) * (aside < 0 ? -1 : 1);
    const extra = extraWidth(rows[at + (aside > 0 ? 11 : 10)], along, length);
    // the round cap of the next piece must not paint over the curving pavement.
    // a lane that crosses it still wins.
    const deep = rows[at + 5] + extra - Math.abs(aside);
    const tapered = rows[at + 10] || rows[at + 11];
    const level = deep < 0 ? (!over && tapered && deep > -beside ? 2 : 0) : over > 0 ? 1 : 3;
    const turns = Math.abs(dx * u1 + dz * v1) < straight * length;
    if (level > rank || (level === rank && (deep < 0 || own === number) && deep > inside)) {
      if (turns && before) other = Math.max(other, inside);
      rank = level;
      u1 = dx / length;
      v1 = dz / length;
      before = !over;
      inside = deep;
      number = own;
      row = at;
      out.along = rows[at + 4] + Math.min(Math.max(along, 0), length);
      out.aside = aside;
    } else if (turns && !over) other = Math.max(other, deep);
  }
  out.row = row;
  out.kerb = Math.hypot(Math.max(corner + inside, 0), Math.max(corner + other, 0)) - Math.max(corner, -Math.max(inside, other));
  return out;
}

// one table of cells. choose(base, near, from, count, x, z) names the four entries of
// near that matter most in the square at x and z.
function cellTable({ side, texel, texels, layers }, beside, choose) {
  const index = new Uint16Array(texels * texels * 4 * layers);
  const rowSpace = (rowLimit + 1) * rowWidth, rows = new Float32Array(rowSpace * layers);
  const layerOf = (i, j) => (i & (side - 1)) * side + (j & (side - 1));
  // the cell in each layer, how much came to it, and the cell that its picture shows: that stays while the
  // cell is filled again. doubts are the layers to which more may have come.
  const held = new Array(layers), weights = new Array(layers), shown = new Array(layers), doubts = new Set();
  const most = 24, near = new Uint16Array(texels * texels * most), count = new Uint8Array(texels * texels);

  // fill one cell of the square, in parts that are short enough for a frame, and say at
  // last which layer it took. touch(rows, mark, i, j) calls mark(work, x, z) for every
  // metre of the works on the pieces.
  function* fill(i, j, list, touch, weight = list.length) {
    const layer = layerOf(i, j), base = layer * rowSpace, first = layer * texels * texels * 4;
    held[layer] = undefined;
    doubts.delete(layer);
    const left = i * cellSize, top = j * cellSize;
    // wide roads first, and the pieces of one road together.
    const sorted = [...list].sort((a, b) => b[5] - a[5] || a[6] - b[6] || a[4] - b[4]).slice(0, rowLimit);
    count.fill(0);
    for (const [n, row] of sorted.entries()) {
      rows.set(row, base + n * rowWidth);
      const ax = row[0] - left, az = row[1] - top, dx = row[2] - row[0], dz = row[3] - row[1], square = dx * dx + dz * dz;
      const reach = widest(row) + beside + texel * Math.SQRT1_2;
      const z0 = Math.max(0, Math.floor((az + Math.min(0, dz) - reach) / texel));
      const z1 = Math.min(texels - 1, Math.floor((az + Math.max(0, dz) + reach) / texel));
      for (let v = z0; v <= z1; v++) {
        // only the part of the piece that passes this line of squares counts.
        const z = (v + 0.5) * texel - az;
        const a = dz ? Math.min(Math.max((z - reach) / dz, 0), 1) : 0, b = dz ? Math.min(Math.max((z + reach) / dz, 0), 1) : 1;
        const x0 = Math.max(0, Math.floor((ax + Math.min(a * dx, b * dx) - reach) / texel));
        const x1 = Math.min(texels - 1, Math.floor((ax + Math.max(a * dx, b * dx) + reach) / texel));
        for (let u = x0; u <= x1; u++) {
          const at = v * texels + u, x = (u + 0.5) * texel - ax;
          const along = Math.min(Math.max((x * dx + z * dz) / square, 0), 1), p = x - dx * along, q = z - dz * along;
          if (p * p + q * q < reach * reach && count[at] < most) near[at * most + count[at]++] = n + 1;
        }
      }
      if (n % 64 === 63) yield;
    }
    index.fill(0, first, first + texels * texels * 4);
    for (let at = 0; at < texels * texels; at++) {
      const from = at * most, target = first + at * 4, all = count[at];
      const kept = all > 4 ? choose(rows, base, near, from, all, left + (at % texels) * texel, top + Math.floor(at / texels) * texel) : null;
      for (let k = 0; k < Math.min(all, kept?.length ?? 4); k++) index[target + k] = near[from + (kept ? kept[k] : k)];
      if (at % 2048 === 2047) yield;
    }
    const mark = (work, x, z) => {
      const u = Math.floor((x - left) / texel), v = Math.floor((z - top) / texel);
      if (Math.min(u, v) < 0 || Math.max(u, v) >= texels) return;
      index[first + (v * texels + u) * 4 + Math.floor(work / workBits)] |= 1 << (nameBits + (work % workBits));
    };
    held[layer] = shown[layer] = i + "," + j;
    weights[layer] = weight;
    touch?.(sorted, mark, i, j);
    return layer;
  }
  function add(...cell) {
    const parts = fill(...cell);
    for (;;) {
      const { done, value } = parts.next();
      if (done) return value;
    }
  }

  function remove(i, j) {
    const layer = layerOf(i, j);
    if (!shows(i, j)) return -1;
    held[layer] = shown[layer] = undefined;
    doubts.delete(layer);
    index.fill(0, layer * texels * texels * 4, (layer + 1) * texels * texels * 4);
    return layer;
  }
  const holds = (i, j) => held[layerOf(i, j)] === i + "," + j, shows = (i, j) => shown[layerOf(i, j)] === i + "," + j;
  // more pieces may have come to a cell. it wants its turn, and stays as it is if nothing came to it.
  const doubt = (i, j) => holds(i, j) && doubts.add(layerOf(i, j)), wants = (i, j) => !holds(i, j) || doubts.has(layerOf(i, j));
  const keeps = (i, j, weight) => holds(i, j) && weights[layerOf(i, j)] === weight && doubts.delete(layerOf(i, j));

  // the entries of the square around a place: where they start, how many, and where the
  // rows of its cell start.
  const square = { from: -1, count: 0, base: 0 };
  function find(x, z) {
    const i = Math.floor(x / cellSize), j = Math.floor(z / cellSize), layer = layerOf(i, j);
    square.count = 0;
    square.from = -1;
    if (held[layer] !== i + "," + j) return square;
    const u = Math.floor((x - i * cellSize) / texel), v = Math.floor((z - j * cellSize) / texel);
    square.from = (layer * texels * texels + v * texels + u) * 4;
    square.base = layer * rowSpace;
    while (square.count < 4 && index[square.from + square.count] & rowLimit) square.count++;
    return square;
  }
  return { index, rows, side, fill, add, remove, shows, doubt, wants, keeps, find };
}

export function streetMap() {
  // most pieces near a square own nothing in it. keep the four that own the most.
  const found = {}, votes = new Uint8Array(24), decks = new Set(), { texel } = streetSize;
  const table = cellTable(streetSize, beside, (rows, base, near, from, count, x, z) => {
    votes.fill(0);
    decks.clear();
    for (let k = 0; k < count; k++) decks.add(rows[base + (near[from + k] - 1) * rowWidth + 7] >> 12);
    for (let u = 0.5; u < texel; u++)
      for (let v = 0.5; v < texel; v++)
        for (const deck of decks) {
          const { row } = choose(rows, base, near, from, count, x + u, z + v, found, deck);
          if (row >= 0) votes[near.indexOf((row - base) / rowWidth + 1, from) - from]++;
        }
    const kept = [...votes.keys()].filter((k) => votes[k]).sort((a, b) => votes[b] - votes[a]).slice(0, 4);
    return kept.sort((a, b) => a - b);
  });

  // out.row is the place of the piece in rows, or -1 where no road is near, out.works has a
  // bit for each work that is near enough to ask for, and out.south and out.west are the
  // metres from the closest tree.
  function at(x, z, out = {}, deck = 0) {
    const { from, count, base } = table.find(x, z), { index, rows } = table;
    out.row = -1;
    out.kerb = -1e9;
    if (!count) return out;
    out.works = (index[from] >> nameBits) | ((index[from + 1] >> nameBits) << workBits);
    out.south = away(x, index[from + 2]);
    out.west = away(z, index[from + 3]);
    return choose(rows, base, index, from, count, x, z, out, deck);
  }
  const away = (metres, name) => name >> nameBits ? metres - Math.floor(metres / texel) * texel - ((name >> nameBits) - 1) * hole.step + hole.reach : 1e3;

  // put trees into the squares that their holes can touch, and say which layers changed. of
  // two trees, a square keeps the one that stands closer to its middle.
  function plant({ count, x, z }) {
    const changed = new Set(), { index } = table, ends = [-hole.reach, hole.reach];
    const steps = (metres) => (Math.round((metres + hole.reach) / hole.step) + 1) << nameBits;
    const far = (south, west) => Math.hypot(away(texel / 2, south), away(texel / 2, west));
    for (let n = 0; n < count; n++)
      for (const u of ends) for (const v of ends) {
        const a = Math.floor((x[n] + u) / texel) * texel, b = Math.floor((z[n] + v) / texel) * texel, { from } = table.find(a, b);
        const south = steps(x[n] - a), west = steps(z[n] - b);
        if (from < 0 || far(south, west) >= far(index[from + 2], index[from + 3])) continue;
        index[from + 2] = (index[from + 2] & rowLimit) | south;
        index[from + 3] = (index[from + 3] & rowLimit) | west;
        changed.add(Math.floor(from / (4 * streetSize.texels ** 2)));
      }
    return changed;
  }
  return Object.assign(table, { at, plant });
}

export function trackMap() {
  const { texel } = trackSize;
  // the pieces that pass closest to the middle of the square.
  const table = cellTable(trackSize, 0, (rows, base, near, from, count, x, z) => {
    const far = Array.from({ length: count }, (_, k) => reach(rows, base + (near[from + k] - 1) * rowWidth, x + texel / 2, z + texel / 2, {}).off);
    return [...far.keys()].sort((a, b) => far[a] - far[b]).slice(0, 4);
  });
  // how far a place lies from the middle of a track, how far along it, and how far past
  // its end.
  function reach(rows, at, x, z, out) {
    const dx = rows[at + 2] - rows[at], dz = rows[at + 3] - rows[at + 1], length = Math.sqrt(dx * dx + dz * dz);
    const u = x - rows[at], v = z - rows[at + 1], along = (u * dx + v * dz) / length;
    out.past = Math.max(0, -along, along - length);
    out.aside = Math.abs(v * dx - u * dz) / length;
    out.off = Math.hypot(out.aside, out.past);
    out.along = rows[at + 4] + along;
    return out;
  }
  // out.bed is the metres inside the bed of the tracks, and out.rail the distance to the
  // closest rail, below nought between the two. a rail ends just past its piece, so that
  // it stays whole where a curve bends.
  const one = {};
  function at(x, z, out = {}) {
    const { from, count, base } = table.find(x, z), { index, rows } = table;
    out.bed = -1e9;
    out.rail = 1e9;
    for (let k = 0; k < count; k++) {
      const row = base + ((index[from + k] & rowLimit) - 1) * rowWidth;
      reach(rows, row, x, z, one);
      const code = rows[row + 7], rail = one.aside - (code & 4095) / 1000;
      out.bed = Math.max(out.bed, rows[row + 5] - one.off);
      if (one.past > joint || Math.abs(rail) >= Math.abs(out.rail)) continue;
      out.rail = rail;
      out.along = one.along;
      out.number = rows[row + 6];
      out.apart = code >> 13;
    }
    return out;
  }
  return Object.assign(table, { at });
}

// the same lookup for a pixel. streetCorner is the first cell of the square.
const { side, texel, texels } = streetSize;
export const streetCode = `
  uniform highp usampler2DArray streetIndex;
  uniform highp sampler2DArray streetRows;
  uniform ivec2 streetCorner;

  uint dice(int a, int b) {
    uint h = uint(a) * 0x9e3779b1u ^ uint(b);
    h = (h ^ h >> 16) * 0x7feb352du;
    h = (h ^ h >> 15) * 0x846ca68bu;
    return h ^ h >> 16;
  }

  struct Street {
    vec2 way;          // along the road
    float along, aside;  // metres, to the right of its middle
    float wide, kerb;  // half its width, and the metres inside the kerb
    vec2 lines;        // where the lines between two junctions start and end
    int number, marks, lanes, kind, works;
  };

  // metres from the closest tree, for the last place that streetAt found.
  vec2 fromTree = vec2(1e3);

  Street streetAt(vec2 world, int deck) {
    Street street = Street(vec2(1., 0.), world.x, world.y, 1., -1e9, vec2(0.), 0, 0, 1, 0, 0);
    ivec2 square = ivec2(floor(world / ${texel}.)), cell = square >> ${Math.log2(texels)}, place = cell - streetCorner;
    if (min(place.x, place.y) < 0 || max(place.x, place.y) >= ${side}) return street;
    int layer = (cell.x & ${side - 1}) * ${side} + (cell.y & ${side - 1}), rank = -1, number = -1;
    uvec4 list = texelFetch(streetIndex, ivec3(square & ${texels - 1}, layer), 0);
    if (list.z >> ${nameBits} != 0u) fromTree = world - vec2(square * ${texel}) - (vec2(list.zw >> ${nameBits}) - 1.) * ${hole.step} + ${hole.reach};
    float inside = -1e9, other = -1e9;
    bool before = false;
    for (int i = 0; i < 4; i++) {
      int n = int(list[i] & ${rowLimit}u) - 1;
      if (n < 0) break;
      ivec3 at = ivec3((n & ${rowsAcross - 1}) * ${rowWidth / 4}, n / ${rowsAcross}, layer);
      vec4 ends = texelFetch(streetRows, at, 0), about = texelFetch(streetRows, at + ivec3(1, 0, 0), 0);
      int code = int(about.w);
      if (code >> 12 != deck) continue;
      vec2 way = ends.zw - ends.xy, from = world - ends.xy;
      float size = length(way);
      way /= size;
      float along = dot(from, way), aside = from.y * way.x - from.x * way.y;
      float over = max(0., max(-along, along - size));
      if (over > 0.) aside = length(vec2(aside, over)) * (aside < 0. ? -1. : 1.);
      vec4 lines = texelFetch(streetRows, at + ivec3(2, 0, 0), 0);
      int edge = int(aside > 0. ? lines.w : lines.z);
      float s = clamp(along, 0., size), extra = 0.;
      if (edge != 0) {
        vec2 gains = vec2(edge & 255, (edge >> 8) & 255) * .05;
        vec2 share = 1. - smoothstep(0., float(edge >> 16) * .1, vec2(s, size - s));
        extra = dot(gains, share);
      }
      float deep = about.y + extra - abs(aside);
      bool tapered = lines.z != 0. || lines.w != 0.;
      int level = deep < 0. ? (over == 0. && tapered && deep > -${beside}. ? 2 : 0) : over > 0. ? 1 : 3, own = int(about.z);
      bool turns = abs(dot(way, street.way)) < ${straight};
      if (level > rank || (level == rank && (deep < 0. || own == number) && deep > inside)) {
        if (turns && before) other = max(other, inside);
        before = over == 0.;
        rank = level;
        inside = deep;
        number = own;
        street = Street(way, about.x + s, aside, about.y, 0., lines.xy, own, code & ${15 | marks.leafy}, code >> 4 & 15, code >> 8 & 7, 0);
      } else if (turns && over == 0.) other = max(other, deep);
    }
    street.kerb = length(max(vec2(inside, other) + ${corner}, 0.)) - max(${corner}, -max(inside, other));
    street.works = int(list.x >> ${nameBits} | list.y >> ${nameBits} << ${workBits});
    return street;
  }
`;

export const trackCode = `
  uniform highp usampler2DArray trackIndex;
  uniform highp sampler2DArray trackRows;
  uniform ivec2 trackCorner;

  struct Track {
    vec2 way;
    float along, rail, bed;  // metres along, to the closest rail, and inside the bed
    float off, near;         // from the middle of the track, and from nought at the end of the map to one
    int number, cable, apart;
  };

  Track trackAt(vec2 world) {
    Track track = Track(vec2(1., 0.), 0., 1e3, -1e3, 1e3, 0., 0, 0, 0);
    ivec2 square = ivec2(floor(world / ${trackSize.texel}.)), cell = square >> ${Math.log2(trackSize.texels)}, place = cell - trackCorner;
    if (min(place.x, place.y) < 0 || max(place.x, place.y) >= ${trackSize.side}) return track;
    int layer = (cell.x & ${trackSize.side - 1}) * ${trackSize.side} + (cell.y & ${trackSize.side - 1});
    uvec4 list = texelFetch(trackIndex, ivec3(square & ${trackSize.texels - 1}, layer), 0);
    for (int i = 0; i < 4; i++) {
      int n = int(list[i] & ${rowLimit}u) - 1;
      if (n < 0) break;
      ivec3 at = ivec3((n & ${rowsAcross - 1}) * ${rowWidth / 4}, n / ${rowsAcross}, layer);
      vec4 ends = texelFetch(trackRows, at, 0), about = texelFetch(trackRows, at + ivec3(1, 0, 0), 0);
      vec2 way = ends.zw - ends.xy, from = world - ends.xy;
      float size = length(way);
      way /= size;
      float along = dot(from, way), past = max(0., max(-along, along - size)), off = abs(from.y * way.x - from.x * way.y);
      int code = int(about.w);
      float rail = off - float(code & 4095) * .001;
      track.bed = max(track.bed, about.y - length(vec2(off, past)));
      if (past <= ${joint} && abs(rail) < abs(track.rail)) {
        track.way = way;
        track.along = about.x + along;
        track.rail = rail;
        track.off = off;
        track.number = int(about.z);
        track.cable = code >> 12 & 1;
        track.apart = code >> 13;
      }
    }
    if (track.bed > -1.) {
      vec2 rim = min(world - vec2(trackCorner) * ${cellSize}., vec2(trackCorner + ${trackSize.side}) * ${cellSize}. - world);
      track.near = smoothstep(0., 60., min(rim.x, rim.y));
    }
    return track;
  }
`;
