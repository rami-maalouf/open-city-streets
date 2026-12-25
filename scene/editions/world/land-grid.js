// the land is a tree of square tiles. level 0 holds the finest satellite pixels, each
// level above it covers twice the length, and the levels below nought are painted from
// level 0 with the roads and roofs of the survey. x points south, z points west.
export const side = 256,
  rim = 4,
  relief = 128,
  spare = 4,
  samples = relief + 2 * spare + 1;
export const pack = 4,
  far = 4,
  top = 7,
  finest = -3;
// the scans of soil, grass and rock are squares of this many pixels.
export const scan = 512;
// what grows and stands on a tile lies in one grey picture beside its colour. each plane has
// a corner, and one of its pixels covers this many pixels of the land.
const half = side / 2 + rim;
export const planes = [
  { x: 0, y: 0, scale: 2 }, // crowns
  { x: 2 * half, y: 0, scale: 4 }, // fields
  { x: 2 * half, y: half / 2, scale: 4 }, // built
  { x: half, y: 0, scale: 2 }, // the way to the shore, eight steps to a pixel
  { x: 2.5 * half, y: 0, scale: 4 }, // the open sky
  { x: 2.5 * half, y: half / 2, scale: 4 }, // the open water
];
// one number says how open the sky is above the land, and how high the waves run on the water. water without any wave has
// this one, because only the ground and the water below a deck lie darker.
export const still = 90;
// a tile is drawn in four quarters, so that a finer tile can stand in for one of them.
// a cell of a quarter is about ten pixels wide on the screen. the pictures hold the finer slopes.
export const quarter = 16,
  posts = 2 * quarter + 1;

// the tiles lie on the first grid of the simulation, whose bounds and cells come first.
export function landGrid({ bounds: [north, east, south, west], cells: [rows, cols] }, { span, at }) {
  const step = (south - north) / rows,
    column = (west - east) / cols;
  const x0 = north - at[0] * span * step,
    z0 = west + at[1] * span * column;
  return {
    step,
    column,
    // the size of a tile, south and east.
    size: (level) => [span * step * 2 ** level, span * column * 2 ** level],
    corner: (level, i, j) => [x0 + i * span * step * 2 ** level, z0 - j * span * column * 2 ** level],
    // the row and the column of the tile at a place, with the part of the tile as a fraction.
    place: (level, x, z) => [(x - x0) / (span * step * 2 ** level), (z0 - z) / (span * column * 2 ** level)],
  };
}

export const key = (level, i, j) => ((level + 8) * 4096 + i) * 4096 + j;

// the card has so many shelves for tiles. a tile that arrives takes a free one, or the one of the tile that nobody has looked
// at for the longest time. what the last look has shown stays, and so does everything that has arrived after it.
export function createShelves(count, tiles) {
  const free = Array.from({ length: count }, (_, k) => count - 1 - k);
  return function place(tile, look, now) {
    if (!free.length) {
      let oldest = null;
      for (const one of tiles.values()) if (one.layer >= 0 && one.level < top && one.used < look && (!oldest || one.used < oldest.used)) oldest = one;
      if (!oldest) return false;
      tiles.delete(oldest.id);
      free.push(oldest.layer);
    }
    tile.layer = free.pop();
    // nobody has looked at it yet. without a date the next one would take its shelf at once.
    tile.used = now;
    return true;
  };
}

// far.bin opens with the place of the tiles on the physics, then one bit for each tile of
// the levels that travel in packs.
export function survey(bytes) {
  const [span, ...at] = new Int32Array(bytes.slice(0, 12).buffer);
  const starts = [12];
  for (let level = 0; level < far; level++) starts.push(starts[level] + (128 >> level) ** 2 / 8);
  return {
    span,
    at,
    length: starts[far],
    has(level, i, j) {
      if (level >= far) return true;
      if (level < 0) return this.has(0, i >> -level, j >> -level);
      const bit = i * (128 >> level) + j;
      return ((bytes[starts[level] + (bit >> 3)] >> (7 - (bit & 7))) & 1) === 1;
    },
  };
}

// the surface that the wheels touch: two triangles in each physics cell, with the seam
// from the south-west to the north-east.
export function planar(a, b, h, s, e, d) {
  return a + b <= 1 ? (1 - a - b) * h + a * s + b * e : (a + b - 1) * d + (1 - a) * e + (1 - b) * s;
}

// so many cells of a quarter can be drawn as one, in each direction.
export const merges = [4, 2];
// how many metres the ground of each quarter lies too high or too low when its cells are merged. `ground` holds two
// heights for each post, see land-worker.js, and so the answer has two numbers for each merge of each quarter.
export function flaws(ground) {
  const out = new Float32Array(4 * merges.length * 2),
    last = posts - 1;
  merges.forEach((wide, m) => {
    for (let r = 0, k = 0; r < posts; r++)
      for (let c = 0; c < posts; c++) {
        const a = Math.min(last - wide, r - (r % wide)),
          b = Math.min(last - wide, c - (c % wide));
        for (let p = 0; p < 2; p++, k++) {
          const at = (i, j) => ground[2 * ((a + i * wide) * posts + b + j * wide) + p],
            flaw = Math.abs(ground[k] - planar((r - a) / wide, (c - b) / wide, at(0, 0), at(1, 0), at(0, 1), at(1, 1)));
          for (let q = 0; q < 4; q++) {
            const south = r - (q >> 1) * quarter,
              west = c - (q & 1) * quarter,
              spot = 2 * (q * merges.length + m) + p;
            if (south >= 0 && south <= quarter && west >= 0 && west <= quarter) out[spot] = Math.max(out[spot], flaw);
          }
        }
      }
  });
  return out;
}

// the relief of a tile is a picture of what each sample differs from the plane through
// three neighbours. this gives metres again.
export function heights(d, base, unit) {
  const h = new Float32Array(samples * samples);
  h[0] = base / unit;
  for (let k = 1; k < h.length; k++) {
    const left = k % samples ? h[k - 1] : 0;
    h[k] = d[4 * k] - 128 + left + (k < samples ? 0 : h[k - samples] - (k % samples ? h[k - samples - 1] : 0));
  }
  for (let k = 0; k < h.length; k++) h[k] *= unit;
  return h;
}

// from afar the land is an outline, and a peak between two posts would be missing in it. so in the mountains a post
// of a far tile is as high as the highest sample around it. flat land stays as it is, and with it the far streets.
export function crest(h, row, col, y) {
  const reach = relief / (posts - 1) / 2;
  let peak = y;
  for (let r = row - reach; r <= row + reach; r++)
    for (let c = col - reach; c <= col + reach; c++) peak = Math.max(peak, h[(spare + r) * samples + spare + c]);
  return Math.max(y, peak - 15);
}

// does a ring share a point with a box? either one of its edges goes through the box, or the box lies inside it.
function meets(ring, x1, z1, x2, z2) {
  let [a, b] = ring.at(-1),
    inside = false;
  for (const [c, d] of ring) {
    const dx = c - a,
      dz = d - b;
    // the part of the edge that lies between the sides of the box, first across it and then along it.
    let from = 0,
      to = 1;
    for (const [start, by, low, high] of [[a, dx, x1, x2], [b, dz, z1, z2]]) {
      if (by) {
        const one = (low - start) / by,
          two = (high - start) / by;
        from = Math.max(from, Math.min(one, two));
        to = Math.min(to, Math.max(one, two));
      } else if (start < low || start > high) to = -1;
    }
    if (from <= to) return true;
    if (a > x1 !== c > x1 && z1 < b + ((x1 - a) / dx) * dz) inside = !inside;
    [a, b] = [c, d];
  }
  return inside;
}

// the floor of the inner city lies over the land in its whole rectangle, but for the openings where its water is.
// it tells whether it hides all the land of a box with its corner in the north-west.
export function floorOver([north, east, south, west], openings) {
  return (x, z, [wide, deep]) =>
    x >= north && x + wide <= south && z <= west && z - deep >= east && !openings.some((ring) => meets(ring, x, z - deep, x + wide, z));
}
