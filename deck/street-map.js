// which road lies under a place, how far along it and how far from its middle.
//
// the shader of the road, the wheels, the camera and the sound all read this table, so
// a seam lies in one place for all of them. it holds the cells of 512 metres around the
// player and nothing else, and its size never grows. x points south and z west.

export const cellSize = 512;
// the cells form a square that wraps around. an index of 4 metre squares names the
// pieces of road that can own a place, and a second table holds those pieces. the upper
// bits of the first two names say which works of street-surface.js touch the square.
const side = 4, texel = 4, texels = cellSize / texel, layers = side * side;
const rowWidth = 12, rowsAcross = 32, rowLimit = 1023, nameBits = 10, workBits = 6;
export const mapSize = { layers, texels, across: (rowsAcross * rowWidth) / 4, down: (rowLimit + 1) / rowsAcross };
// the pavement beside a road belongs to it too.
const beside = 7;
// the kerb turns the corner between two streets with this radius.
const corner = 2.3;

// what a piece of road says about itself, besides its lanes and its kind.
export const marks = { oneWay: 1, crossingBehind: 2, crossingAhead: 4 };

// the same dice in both languages. a road takes its number from its first point, so it
// keeps its cracks and repairs when the map around it grows.
export function dice(a, b) {
  let h = Math.imul(a, 0x9e3779b1) ^ b;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}
const numberOf = ([[x, z]]) => dice(Math.round(x * 10), Math.round(z * 10)) >>> 12;

const legs = (points, i) => [points[i - 1], points[i + 1]].filter(Boolean).map(([x, z]) => {
  const u = x - points[i][0], v = z - points[i][1], length = Math.hypot(u, v) || 1;
  return [u / length, v / length];
});

// a straight piece of road for every row: its two ends, the metres along the road at
// the first one, half its width, the number of the road, its code, and where the lines
// between two junctions start and end. two roads meet where they share a point, and the
// widest street that crosses there sets the gap, as it does for scene/build.py.
export function roadRows(roads, kindOf = () => 0) {
  const met = new Map(), key = ([x, z]) => Math.round(x * 100) * 0x1000000 + Math.round(z * 100);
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
  function crossed({ name, points }, i) {
    const here = met.get(key(points[i]));
    let width = 0;
    if (here.length > 1)
      for (const meeting of here)
        if (meeting[0].points !== points && (meeting[0].name !== name || turns(points, i, meeting)))
          width = Math.max(width, meeting[0].width);
    return width;
  }
  const rows = [];
  for (const road of roads) {
    const { width, one, points } = road, at = [0];
    for (let i = 1; i < points.length; i++)
      at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
    const length = at.at(-1), gaps = [];
    points.forEach((_, i) => {
      const other = crossed(road, i);
      if (other) gaps.push({ i, from: at[i] - other / 2 - 3.4, to: at[i] + other / 2 + 3.4 });
    });
    const number = numberOf(points), lanes = one ? Math.max(1, Math.round(width / 3.6)) : width > 13 ? 4 : 2;
    let n = 0, start = 0, flags = one * marks.oneWay;
    for (let i = 1; i < points.length; i++) {
      for (; n < gaps.length && gaps[n].i < i; n++) {
        const { to } = gaps[n], next = gaps[n + 1]?.from ?? length + 10;
        start = Math.max(start, to + 4.2);
        flags = one * marks.oneWay + (to <= length - 3.2 && next - to > 9) * marks.crossingBehind;
      }
      const { from } = gaps[n] ?? {}, before = gaps[n - 1]?.to ?? -10;
      const ahead = (from >= 3.2 && from - before > 9) * marks.crossingAhead;
      rows.push([...points[i - 1], ...points[i], at[i - 1], width / 2, number, flags + ahead + 8 * lanes + 128 * kindOf(road),
        start, from === undefined ? length : from - 4.2, 0, 0]);
    }
  }
  return rows;
}

// share the rows among the cells that they or their pavements touch.
export function byCell(rows) {
  const cells = new Map();
  for (const row of rows) {
    const [ax, az, bx, bz, , half] = row, reach = half + beside;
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

const layerOf = (i, j) => (i & (side - 1)) * side + (j & (side - 1));

// the owner of a place. the widest road that contains it wins, and near a bend the
// closer piece of that road. a piece that ends short of the place comes last.
// streetAt in the shader below must say the same.
function choose(rows, base, list, from, count, x, z, out) {
  let rank = -1, inside = -1e9, number = -1, other = -1e9, row = -1;
  for (let i = from; i < from + count; i++) {
    const at = base + ((list[i] & rowLimit) - 1) * rowWidth, own = rows[at + 6];
    const dx = rows[at + 2] - rows[at], dz = rows[at + 3] - rows[at + 1], length = Math.sqrt(dx * dx + dz * dz);
    const u = x - rows[at], v = z - rows[at + 1], along = (u * dx + v * dz) / length;
    const over = Math.max(0, -along, along - length);
    let aside = (v * dx - u * dz) / length;
    if (over > 0) aside = Math.sqrt(aside * aside + over * over) * (aside < 0 ? -1 : 1);
    const deep = rows[at + 5] - Math.abs(aside), level = deep < 0 ? 0 : over > 0 ? 1 : 2;
    if (level > rank || (level === rank && (level === 0 || own === number) && deep > inside)) {
      if (own !== number) other = Math.max(other, inside);
      rank = level;
      inside = deep;
      number = own;
      row = at;
      out.along = rows[at + 4] + Math.min(Math.max(along, 0), length);
      out.aside = aside;
    } else if (own !== number) other = Math.max(other, deep);
  }
  out.row = row;
  out.kerb = Math.hypot(Math.max(corner + inside, 0), Math.max(corner + other, 0)) - Math.max(corner, -Math.max(inside, other));
  return out;
}

// touch(row, mark) calls mark(work, x, z) for every metre of the works on a piece.
export function streetMap(touch) {
  const index = new Uint16Array(texels * texels * 4 * layers);
  const rowSpace = (rowLimit + 1) * rowWidth, rows = new Float32Array(rowSpace * layers);
  const held = new Array(layers);
  const most = 12, near = new Uint16Array(texels * texels * most), count = new Uint8Array(texels * texels);

  // fill one cell of the square and say which layer it took.
  function add(i, j, list) {
    const layer = layerOf(i, j), base = layer * rowSpace, first = layer * texels * texels * 4;
    const left = i * cellSize, top = j * cellSize;
    // wide roads first, and the pieces of one road together.
    const sorted = [...list].sort((a, b) => b[5] - a[5] || a[6] - b[6] || a[4] - b[4]).slice(0, rowLimit);
    count.fill(0);
    sorted.forEach((row, n) => {
      rows.set(row, base + n * rowWidth);
      const ax = row[0] - left, az = row[1] - top, dx = row[2] - row[0], dz = row[3] - row[1], square = dx * dx + dz * dz;
      const reach = row[5] + beside + texel * Math.SQRT1_2;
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
    });
    index.fill(0, first, first + texels * texels * 4);
    for (let at = 0; at < texels * texels; at++) {
      const from = at * most, target = first + at * 4;
      if (count[at] > 4) owners(base, from, count[at], left + (at % texels) * texel, top + Math.floor(at / texels) * texel, target);
      else for (let k = 0; k < count[at]; k++) index[target + k] = near[from + k];
    }
    const mark = (work, x, z) => {
      const u = Math.floor((x - left) / texel), v = Math.floor((z - top) / texel);
      if (Math.min(u, v) < 0 || Math.max(u, v) >= texels) return;
      index[first + (v * texels + u) * 4 + Math.floor(work / workBits)] |= 1 << (nameBits + (work % workBits));
    };
    for (const row of sorted) touch(row, mark);
    held[layer] = i + "," + j;
    return layer;
  }

  // most pieces near a square own nothing in it. keep the four that own the most.
  const found = {}, votes = new Uint8Array(most);
  function owners(base, from, count, x, z, target) {
    votes.fill(0);
    for (let u = 0.5; u < texel; u++)
      for (let v = 0.5; v < texel; v++) {
        const { row } = choose(rows, base, near, from, count, x + u, z + v, found);
        votes[near.indexOf((row - base) / rowWidth + 1, from) - from]++;
      }
    const kept = [...votes.keys()].filter((k) => votes[k]).sort((a, b) => votes[b] - votes[a]).slice(0, 4);
    kept.sort((a, b) => a - b).forEach((k, n) => (index[target + n] = near[from + k]));
  }

  function remove(i, j) {
    const layer = layerOf(i, j);
    if (held[layer] !== i + "," + j) return -1;
    held[layer] = undefined;
    index.fill(0, layer * texels * texels * 4, (layer + 1) * texels * texels * 4);
    return layer;
  }

  // out.row is the place of the piece in rows, or -1 where no road is near, and out.works
  // has a bit for each work that is near enough to ask for.
  function at(x, z, out = {}) {
    const i = Math.floor(x / cellSize), j = Math.floor(z / cellSize), layer = layerOf(i, j);
    out.row = -1;
    out.kerb = -1e9;
    if (held[layer] !== i + "," + j) return out;
    const u = Math.floor((x - i * cellSize) / texel), v = Math.floor((z - j * cellSize) / texel);
    const from = (layer * texels * texels + v * texels + u) * 4;
    let count = 0;
    while (count < 4 && index[from + count] & rowLimit) count++;
    out.works = (index[from] >> nameBits) | ((index[from + 1] >> nameBits) << workBits);
    return count ? choose(rows, layer * rowSpace, index, from, count, x, z, out) : out;
  }

  const holds = (i, j) => held[layerOf(i, j)] === i + "," + j;
  return { index, rows, add, remove, holds, at };
}

// the same lookup for a pixel. streetCorner is the first cell of the square.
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

  Street streetAt(vec2 world) {
    Street street = Street(vec2(1., 0.), world.x, world.y, 1., -1e9, vec2(0.), 0, 0, 1, 0, 0);
    ivec2 square = ivec2(floor(world / ${texel}.)), cell = square >> ${Math.log2(texels)}, place = cell - streetCorner;
    if (min(place.x, place.y) < 0 || max(place.x, place.y) >= ${side}) return street;
    int layer = (cell.x & ${side - 1}) * ${side} + (cell.y & ${side - 1}), rank = -1, number = -1;
    uvec4 list = texelFetch(streetIndex, ivec3(square & ${texels - 1}, layer), 0);
    float inside = -1e9, other = -1e9;
    ivec3 row = ivec3(-1);
    for (int i = 0; i < 4; i++) {
      int n = int(list[i] & ${rowLimit}u) - 1;
      if (n < 0) break;
      ivec3 at = ivec3((n & ${rowsAcross - 1}) * ${rowWidth / 4}, n / ${rowsAcross}, layer);
      vec4 ends = texelFetch(streetRows, at, 0), about = texelFetch(streetRows, at + ivec3(1, 0, 0), 0);
      vec2 way = ends.zw - ends.xy, from = world - ends.xy;
      float size = length(way);
      way /= size;
      float along = dot(from, way), aside = from.y * way.x - from.x * way.y;
      float over = max(0., max(-along, along - size));
      if (over > 0.) aside = length(vec2(aside, over)) * (aside < 0. ? -1. : 1.);
      float deep = about.y - abs(aside);
      int level = deep < 0. ? 0 : over > 0. ? 1 : 2, own = int(about.z);
      if (level > rank || (level == rank && (level == 0 || own == number) && deep > inside)) {
        if (own != number) other = max(other, inside);
        rank = level;
        inside = deep;
        number = own;
        row = at;
        int code = int(about.w);
        street = Street(way, about.x + clamp(along, 0., size), aside, about.y, 0., vec2(0.), own, code & 7, code >> 3 & 15, code >> 7, 0);
      } else if (own != number) other = max(other, deep);
    }
    street.kerb = length(max(vec2(inside, other) + ${corner}, 0.)) - max(${corner}, -max(inside, other));
    street.works = int(list.x >> ${nameBits} | list.y >> ${nameBits} << ${workBits});
    if (row.x >= 0) street.lines = texelFetch(streetRows, row + ivec3(2, 0, 0), 0).xy;
    return street;
  }
`;
