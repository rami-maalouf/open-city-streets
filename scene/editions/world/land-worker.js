// paints the tiles of the land away from the drawing thread. it opens the packs of
// scene/editions/land.py and sends back pixels that the graphics card can take as they are.
import { side, rim, relief, spare, samples, pack, far, finest, quarter, scan, posts, planes, planar, flaws, heights, crest, survey, still } from "./land-grid.js";
import { shadeBytes, shadeLevel, shadeSize, shadeTiles, shadowEdge } from "./land-shade.js";

const full = side + 2 * rim;
const canvas = (w, h) => new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
const board = canvas(full, full),
  tall = canvas(full, full),
  masks = canvas(planes.length * full, full);

const load = async (name) => {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw Error("Missing " + name);
  return response.arrayBuffer();
};
const plain = { colorSpaceConversion: "none", premultiplyAlpha: "none" };
const inflate = async (bytes) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());

// one file: a row of six numbers for each tile, then its relief, its colour, its planes and its houses.
function unpack(buffer, start, count) {
  const row = 24,
    table = new DataView(buffer, start, row * count * count);
  let at = start + row * count * count;
  return Array.from({ length: count * count }, (_, k) => {
    const part = (n) => buffer.slice(at, (at += table.getUint32(row * k + 4 * n, true)));
    const picture = (n) => new Blob([part(n)], { type: "image/webp" });
    if (!table.getUint32(row * k, true)) return null;
    return {
      relief: picture(0),
      colour: picture(1),
      planes: picture(2),
      houses: part(3),
      base: table.getFloat32(row * k + 16, true),
      unit: table.getFloat32(row * k + 20, true),
    };
  });
}

// eight bytes for a house, column by column: its place on the tile, its sides, its height and its angle.
function boxes(bytes) {
  const n = bytes.length / 8,
    column = (k, i) => bytes[k * n + i];
  return Array.from({ length: n }, (_, i) => [
    (column(0, i) + 256 * column(1, i)) / 65536,
    (column(2, i) + 256 * column(3, i)) / 65536,
    column(4, i) / 2,
    column(5, i) / 2,
    column(6, i) / 2,
    (column(7, i) * Math.PI) / 256,
  ]);
}

// keep the newest few of anything that is costly to make again.
function shelf(size, make, drop) {
  const kept = new Map();
  return (id, ...rest) => {
    let item = kept.get(id);
    if (item) kept.delete(id);
    else item = make(id, ...rest);
    kept.set(id, item);
    if (kept.size > size) {
      const [oldest, gone] = kept.entries().next().value;
      kept.delete(oldest);
      if (drop) gone.then(drop, () => {});
    }
    // a failed fetch may try again.
    item.catch(() => kept.delete(id));
    return item;
  };
}

let land, coarse;
const fetchPack = shelf(24, async (name) => unpack(await load(`land/${name}.bin`), 0, pack));

// the coarse levels follow the survey in one file.
function unpackFar(buffer) {
  land = survey(new Uint8Array(buffer));
  const levels = Math.log2(128 >> far) + 1,
    sizes = new Uint32Array(buffer.slice(land.length, land.length + 4 * levels));
  let at = land.length + sizes.byteLength;
  return [...sizes].map((size, k) => ((at += size), unpack(buffer, at - size, 128 >> (far + k))));
}

const find = async (level, i, j) =>
  level >= far
    ? coarse[level - far][i * (128 >> level) + j]
    : (await fetchPack(`${level}-${i >> 2}-${j >> 2}`))[(i % pack) * pack + (j % pack)];
function pixels(picture) {
  board.drawImage(picture, 0, 0);
  const { data } = board.getImageData(0, 0, picture.width, picture.height);
  picture.close();
  return data;
}

const open = shelf(40, async (id, level, i, j) => {
  const tile = await find(level, i, j);
  const [relief, colour, cover] = await Promise.all([tile.relief, tile.colour, tile.planes].map((part) => createImageBitmap(part, plain)));
  return {
    heights: heights(pixels(relief), tile.base, tile.unit),
    colour: pixels(colour),
    cover,
    houses: tile.houses.byteLength ? boxes(await inflate(tile.houses)) : [],
  };
}, ({ cover }) => cover.close());

// the heights of a square of tiles as one picture. where the land has no fine tile, `rest` knows them.
const mosaic = shelf(3, async (id, level, i, j, count, rest) => {
  const wide = count * relief,
    out = new Float32Array(wide * wide);
  for (let a = 0; a < count; a++)
    for (let b = 0; b < count; b++) {
      const known = Math.min(i + a, j + b) >= 0 && Math.max(i + a, j + b) < 128 >> level && land.has(level, i + a, j + b);
      const tile = known && (await find(level, i + a, j + b)),
        h = tile && heights(pixels(await createImageBitmap(tile.relief, plain)), tile.base, tile.unit);
      for (let r = 0; r < relief; r++)
        for (let c = 0; c < relief; c++) {
          const k = (a * relief + r) * wide + b * relief + c;
          out[k] = h ? h[(spare + r) * samples + spare + c] : rest(i + a + r / relief, j + b + c / relief);
        }
    }
  return out;
});

// the shadows of the hills, close to the eye and over the whole land.
async function shade({ sun, i, j, pitch }) {
  const whole = await mosaic("whole", far, 0, 0, 128 >> far),
    ratio = 2 ** (far - shadeLevel);
  const edge = shadowEdge(whole, shadeSize, pitch.map((v) => v * ratio), sun);
  const from = (map) => (v, u) => {
    const at = (n) => Math.max(0, Math.min(shadeSize - 1.001, (n * relief) / ratio)),
      a = Math.floor(at(v)),
      b = Math.floor(at(u)),
      k = a * shadeSize + b,
      t = at(u) - b;
    return mix(mix(map[k], map[k + 1], t), mix(map[k + shadeSize], map[k + shadeSize + 1], t), at(v) - a);
  };
  const near = await mosaic(`${i}/${j}`, shadeLevel, i, j, shadeTiles, from(whole)),
    enter = from(edge);
  const edgeNear = shadowEdge(near, shadeSize, pitch, sun, (r, c) => enter(i + r / relief, j + c / relief));
  return [shadeBytes(edgeNear, near), shadeBytes(edge, whole)];
}

// near flat ground a small change of the slope matters most, so a slope is kept as its root.
const root = (n) => 128 + 127 * Math.sign(n) * Math.sqrt(Math.abs(n));
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
// the pictures hold display codes, but light mixes in linear shares.
const share = Float32Array.from({ length: 256 }, (_, k) => (k < 11 ? k / 3294.6 : ((k / 255 + 0.055) / 1.055) ** 2.4));
const code = Uint8Array.from({ length: 4097 }, (_, k) => 255 * (k < 13 ? (12.92 * k) / 4096 : 1.055 * (k / 4096) ** (1 / 2.4) - 0.055) + 0.5);

// a mix of the two numbers of a place. the same place always gives the same answer.
function dice(a, b) {
  let t = Math.imul(a ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(b + 0x9e3779b9, 0x165667b1);
  t = Math.imul(t ^ (t >>> 15), 0x85ebca6b);
  return (t ^ (t >>> 13)) >>> 0;
}

// soil and rock are rough at every size. this square repeats after 512 pixels of the
// finest level, and each coarser level takes the mean of four pixels of the one before.
const grain = (() => {
  const size = 512,
    fine = new Float32Array(size * size);
  for (let cells = 8, weight = 1; cells <= size; cells *= 2, weight *= 0.8) {
    const step = size / cells,
      knot = (r, c) => dice((r % cells) + cells * 977, c % cells) / 2147483648 - 1;
    for (let r = 0, k = 0; r < size; r++)
      for (let c = 0; c < size; c++, k++) {
        const a = Math.floor(r / step),
          b = Math.floor(c / step);
        let s = r / step - a,
          t = c / step - b;
        s *= s * (3 - 2 * s);
        t *= t * (3 - 2 * t);
        fine[k] += weight * mix(mix(knot(a, b), knot(a, b + 1), t), mix(knot(a + 1, b), knot(a + 1, b + 1), t), s);
      }
  }
  const maps = [fine];
  for (let n = size; maps.length < 3; n /= 2) {
    const from = maps.at(-1),
      to = new Float32Array((n * n) / 4);
    for (let k = 0; k < to.length; k++) {
      const a = 2 * n * Math.floor((2 * k) / n) + 2 * (k % (n / 2));
      to[k] = (from[a] + from[a + 1] + from[a + n] + from[a + n + 1]) / 4;
    }
    maps.push(to);
  }
  return maps;
})();

// halve a picture for the next mip level. of the heights the tallest stays, so that a
// house still throws its shadow when it is smaller than a pixel.
function shrink(from, size, tallest) {
  const less = size >> 1,
    to = new Uint8Array(less * less * 4);
  for (let r = 0, k = 0; r < less; r++)
    for (let c = 0; c < less; c++)
      for (let n = 0, a = (r * size + c) * 8; n < 4; n++, a++, k++) {
        const b = a + 4 * size;
        to[k] = tallest && n === 3 ? Math.max(from[a], from[a + 4], from[b], from[b + 4]) : (from[a] + from[a + 4] + from[b] + from[b + 4] + 2) >> 2;
      }
  return to;
}
function levels(pixels, size, count, tallest) {
  const list = [pixels];
  for (; list.length < count; size >>= 1) list.push(shrink(list.at(-1), size, tallest));
  return list;
}

// a scan holds its colour above and its height below. the height goes into the fourth number.
// the ground needs only the tone and the height of a scan, because its colour comes from the
// satellite. so two scans share one picture.
async function earth(names) {
  const pixels = new Uint8Array(scan * scan * 4);
  for (const [k, name] of names.entries()) {
    const picture = await createImageBitmap(new Blob([await load(`earth/${name}.webp`)], { type: "image/webp" }), plain),
      c = canvas(scan, 2 * scan);
    c.drawImage(picture, 0, 0);
    const { data } = c.getImageData(0, 0, scan, 2 * scan);
    for (let q = 0; q < pixels.length; q += 4) {
      const [r, g, b] = [0, 1, 2].map((n) => (data[q + n] / 255) ** 2.2);
      pixels[q + 2 * k] = 255 * (0.21 * r + 0.72 * g + 0.07 * b);
      pixels[q + 2 * k + 1] = data[pixels.length + q];
    }
  }
  return levels(pixels, scan, Math.log2(scan) + 1);
}

// some coasts are known better than the satellite saw them: how far a place is from the shore, and how open the
// sea lies there. a harbour is calm.
let coasts;
async function openCoast({ file, at: [north, west], step, cells: [rows, cols], open: [high, wide] }) {
  const bytes = await inflate(await load(file)),
    away = bytes.subarray(0, rows * cols),
    open = bytes.subarray(rows * cols);
  // a row begins with a number and goes on with what is added to it.
  for (let k = 0; k < away.length; k++) if (k % cols) away[k] += away[k - 1];
  const blend = (map, rows, cols, v, u) => {
    const a = Math.min(rows - 2, v | 0),
      b = Math.min(cols - 2, u | 0),
      k = a * cols + b;
    return mix(mix(map[k], map[k + 1], u - b), mix(map[k + cols], map[k + cols + 1], u - b), v - a);
  };
  return {
    north, west, south: north + (rows - 1) * step, east: west - (cols - 1) * step,
    away: (x, z) => blend(away, rows, cols, (x - north) / step, (west - z) / step) / 2 - 64,
    open: (x, z) => blend(open, high, wide, Math.min(high - 1.01, ((x - north) / step) * ((high - 1) / (rows - 1))), Math.min(wide - 1.01, ((west - z) / step) * ((wide - 1) / (cols - 1)))),
  };
}
// the ground that the satellite took for water, and the water that it took for ground.
const quay = [0.3, 0.27, 0.215],
  bed = [0.022, 0.05, 0.06];
function shoreline(level, [x0, z0], size, pixels, cover) {
  for (const coast of level < 4 ? coasts : []) {
    if (x0 > coast.south || x0 + size[0] < coast.north || z0 < coast.east || z0 - size[1] > coast.west) continue;
    const unit = 8 / (11.25 * 2 ** Math.max(0, level));
    for (let r = 0, q = 0; r < full; r++)
      for (let c = 0; c < full; c++, q++) {
        const x = x0 + ((r + 0.5 - rim) / side) * size[0],
          z = z0 - ((c + 0.5 - rim) / side) * size[1];
        // it takes over from the satellite within some hundred metres.
        const known = ramp(Math.min(x - coast.north, coast.south - x, z - coast.east, coast.west - z), 0, 300);
        if (!known) continue;
        const away = coast.away(x, z),
          sign = away < 0 ? -1 : 1,
          at = plane(3, q),
          seen = cover[at];
        // behind the last number that the picture has, the satellite is right again.
        const near = 128 + away * unit,
          beyond = sign < 0 ? Math.min(near, seen) : Math.max(near, seen);
        const shore = mix(near, beyond, ramp(sign * away, 40, 62));
        cover[at] = mix(seen, shore, known) + 0.5;
        const wrong = known * (sign > 0 ? ramp(140 - seen, 0, 10) : ramp(seen, 118, 128));
        if (sign < 0) cover[plane(5, q)] = mix(cover[plane(5, q)], coast.open(x, z), known);
        if (!wrong) continue;
        const own = sign > 0 ? quay : bed;
        for (let p = 0; p < 3; p++) pixels[4 * q + p] = code[(4096 * mix(share[pixels[4 * q + p]], own[p], 0.9 * wrong)) | 0];
        // neither trees nor grass stand on a quay.
        cover[plane(0, q)] *= 1 - wrong;
        if (sign > 0) cover[plane(2, q)] = Math.max(cover[plane(2, q)], 255 * wrong);
      }
  }
}

// a tile of its own level takes its source as it is. a finer one enlarges a part of level nought.
async function paint({ level, i, j, corner, size, nodes, strokes, roofs, banks, flying }) {
  const parts = 2 ** Math.max(0, -level),
    row = i % parts,
    col = j % parts;
  const source = [Math.max(level, 0), Math.floor(i / parts), Math.floor(j / parts)];
  const { colour, cover: grey, houses, heights: h } = await open(source.join("/"), ...source);
  const start = (part) => rim + (side * part - rim) / parts,
    x = start(col),
    y = start(row),
    extent = full / parts;
  planes.forEach((p, k) =>
    masks.drawImage(grey, p.x + x / p.scale, p.y + y / p.scale, extent / p.scale, extent / p.scale, k * full, 0, full, full),
  );
  const picture = level < 0 ? enlarge(colour, x, y, { level, parts, i, j }) : new ImageData(colour.slice(), full),
    pixels = picture.data,
    cover = masks.getImageData(0, 0, planes.length * full, full).data;
  shoreline(level, corner, size, pixels, cover);
  const shape = new Uint8Array(full * full * 4);
  const metres = [size[0] / side, size[1] / side];
  relieve(h, { level, parts, row, col, metres, i, j }, pixels, cover, shape);
  let crowns = [],
    lush = false;
  if (level < 0) {
    const inside = ([r, c, w, d]) => Math.max(-r, -c, r - size[0], c - size[1]) < (w + d) / 2;
    // the survey of the game holds the houses at the roads, the tile holds the others. those have
    // no walls in the game, so they rise only for an eye that looks down on them. a driver sees
    // their roofs far away, and close to the road their lots are empty.
    const near = Array.from({ length: roofs.length / 6 }, (_, k) => roofs.subarray(6 * k, 6 * k + 6)).filter(inside),
      others = houses.map(([r, c, ...rest]) => [(r * parts - row) * size[0], (c * parts - col) * size[1], ...rest]).filter(inside),
      all = [...others, ...near];
    const marks = mark(flying ? all : near, strokes, size, corner, banks);
    if (paved) pave(pixels, cover, marks);
    crowns = plant({ level, i, j, metres }, pixels, cover, shape, marks);
    // grass is lower than anything else that stands here.
    for (let k = 3; !lush && k < shape.length; k += 4) lush = shape[k] > 0 && shape[k] < 11;
    board.putImageData(picture, 0, 0);
    streets(board, size, banks, "rgb(128 118 98 / .8)");
    build(flying || level > finest ? all : near, strokes, size, colour, { x, y, parts, row, col });
    shelter(strokes, size, shape);
  } else {
    board.putImageData(picture, 0, 0);
    streets(board, size, strokes, asphalt);
  }
  const painted = new Uint8Array(board.getImageData(0, 0, full, full).data.buffer);
  // the way to the shore. it only matters close to the water, so the rest of the scale is free
  // for the pavement of a town.
  for (let k = 0; k < full * full; k++) {
    const shore = cover[plane(3, k)];
    painted[4 * k + 3] = mix(Math.min(180, shore), 220, level < 0 ? town(cover[plane(2, k)]) * ramp(shore, 132, 140) : 0);
  }
  const drawn = ground(h, level, parts, row, col, nodes);
  const standing = level === finest ? stand(crowns, corner, size, drawn.ground) : null;
  return { paint: levels(painted, full, 5), shape: levels(shape, full, 5, true), ...drawn, lush, crowns: standing };
}

// the crowns of the finest tiles stand on the ground: a place, a radius, a height, a tone, some luck, and how
// likely the tree is a spruce.
function stand(crowns, [x, z], [south, east], ground) {
  const rows = [];
  for (const [r, c, radius, tall, tone, luck, spruce] of crowns) {
    const v = (r - rim) / side,
      u = (c - rim) / side;
    if (v < 0 || u < 0 || v >= 1 || u >= 1) continue;
    const a = v * (posts - 1),
      b = u * (posts - 1),
      node = (d, g) => ground[2 * (((a | 0) + d) * posts + (b | 0) + g) + 1];
    rows.push(x + v * south, planar(a % 1, b % 1, node(0, 0), node(1, 0), node(0, 1), node(1, 1)) - 0.22, z - u * east, radius, tall, tone, luck, spruce);
  }
  return new Float32Array(rows);
}
// the planes lie side by side in one wide picture.
const plane = (n, k) => 4 * (Math.floor(k / full) * planes.length * full + n * full + (k % full));

// a field ends at a line and a rock at its edge, but an enlarged pixel ends in a blur. so
// the step from one pixel of the satellite to the next is made short and ragged.
function enlarge(from, x, y, { level, parts, i, j }) {
  const picture = new ImageData(full, full),
    to = picture.data;
  const rough = grain[level + 3],
    size = 512 >> (level + 3);
  const short = (t) => ramp(t, 0.28, 0.72);
  for (let r = 0, k = 0; r < full; r++)
    for (let c = 0; c < full; c++, k += 4) {
      const m = (r + i * side - rim) & (size - 1),
        n = (c + j * side - rim) & (size - 1);
      const v = Math.max(0, Math.min(full - 1.001, y + (r + 0.5) / parts - 0.5 + 0.3 * rough[m * size + n])),
        u = Math.max(0, Math.min(full - 1.001, x + (c + 0.5) / parts - 0.5 + 0.3 * rough[n * size + m]));
      const a = Math.floor(v),
        b = Math.floor(u),
        s = short(v - a),
        t = short(u - b),
        o = 4 * (a * full + b);
      for (let p = 0; p < 3; p++)
        to[k + p] = mix(mix(from[o + p], from[o + p + 4], t), mix(from[o + p + 4 * full], from[o + p + 4 * full + 4], t), s);
      to[k + 3] = 255;
    }
  return picture;
}

// the slope of the ground at every pixel. close up, soil and rock get a grain, and the
// slopes break into ledges along their contour lines.
function relieve(h, { level, parts, row, col, metres, i, j }, pixels, cover, shape) {
  const spacing = [2 * metres[0] * parts, 2 * metres[1] * parts];
  const at = (r, c) => h[r * samples + c];
  const near = level < 0,
    rough = near && grain[level + 3],
    size = near && 512 >> (level + 3),
    // the grain is a few decimetres high.
    bump = near && 0.35 / metres[0],
    ledges = [1, 0.8, 0.3][level + 3];
  for (let r = 0, k = 0, q = 0; r < full; r++) {
    const v = spare + ((r + 0.5 - rim) / side + row) * (relief / parts),
      a = Math.floor(v - 0.5),
      s = v - 0.5 - a;
    for (let c = 0; c < full; c++, k += 4, q++) {
      const u = spare + ((c + 0.5 - rim) / side + col) * (relief / parts),
        b = Math.floor(u - 0.5),
        t = u - 0.5 - b;
      // the slope lies half a sample away from the heights, and is blended between them.
      const south = mix(mix(at(a + 1, b) - at(a, b), at(a + 1, b + 1) - at(a, b + 1), 0.5), mix(at(a + 2, b) - at(a + 1, b), at(a + 2, b + 1) - at(a + 1, b + 1), 0.5), s);
      const east = mix(mix(at(a, b + 1) - at(a, b), at(a + 1, b + 1) - at(a + 1, b), 0.5), mix(at(a, b + 2) - at(a, b + 1), at(a + 1, b + 2) - at(a + 1, b + 1), 0.5), t);
      let nx = -south / spacing[0],
        nz = east / spacing[1];
      const open = cover[plane(3, q)] < 128 ? mix(still, 255, cover[plane(5, q)] / 255) : cover[plane(4, q)];
      if (near) {
        const m = (r + i * side - rim) & (size - 1),
          n = (c + j * side - rim) & (size - 1),
          g = rough[m * size + n],
          lean = Math.sqrt(nx * nx + nz * nz);
        const crowns = cover[plane(0, q)] / 255,
          farm = cover[plane(1, q)] / 255,
          wild = 1 - Math.max(farm, cover[plane(2, q)] / 255);
        // grass stands in patches on open ground and evenly on a field, up to half a metre high.
        if (cover[plane(3, q)] > 132) shape[k + 3] = 10 * grass * (wild * (0.12 + 0.3 * ramp(g, -0.4, 0.5)) + 0.3 * farm);
        // a pixel of the satellite is a mix. take the crowns out of it, and split what
        // is left into bare rock and darker soil, with the same mean.
        const covered = Math.min(0.75, crowns),
          rock = 2 * ramp(g, -0.3, 0.3) - 1,
          tint = 1 + rock * (0.07 + wild * (0.17 + 0.35 * Math.min(1, 2 * lean))) + 0.08 * g;
        const y0 = Math.floor(v),
          x0 = Math.floor(u);
        const y = mix(mix(at(y0, x0), at(y0, x0 + 1), u - x0), mix(at(y0 + 1, x0), at(y0 + 1, x0 + 1), u - x0), v - y0);
        const rise = (y + 1.6 * g) / 5,
          step = rise - Math.floor(rise);
        const ledge = ledges * wild * ramp(lean, 0.1, 0.3);
        // a flat tread and a steep riser. the sun draws them.
        const tilt = 1 + ledge * (step < 0.25 ? 1.6 : -0.45);
        nx = nx * tilt - bump * wild * (rough[((m + 1) & (size - 1)) * size + n] - rough[((m - 1) & (size - 1)) * size + n]);
        nz = nz * tilt + bump * wild * (rough[m * size + ((n + 1) & (size - 1))] - rough[m * size + ((n - 1) & (size - 1))]);
        // the ground of the sea has neither.
        for (let p = 0; p < 3 && cover[plane(3, q)] >= 128; p++) {
          const seen = share[pixels[k + p]],
            soil = Math.max((seen - covered * leaf[p]) / (1 - covered), 0.35 * seen);
          // rock is greyer than the soil between it.
          pixels[k + p] = code[Math.min(4096, soil * (tint + rock * warmth[p] * wild) * 4096) | 0];
        }
      }
      const length = Math.sqrt(1 + nx * nx + nz * nz);
      shape[k] = root(nx / length);
      shape[k + 1] = root(nz / length);
      shape[k + 2] = open;
    }
  }
}

// how much of the ground is paved where this many of 255 parts are built up.
const town = (built) => (paved ? ramp(built, 100, 180) : 0);
// the pavement beside a street is light. a yard keeps the light that the satellite saw there, but not its colour.
function pave(pixels, cover, marks) {
  for (let q = 0, k = 0; q < full * full; q++, k += 4) {
    const built = town(cover[plane(2, q)]);
    if (!built) continue;
    const seen = Math.max(0.45, Math.min(1, share[pixels[k + 1]] / (1.5 * paved[1]))),
      light = 1.5 * mix(seen, 1, marks[k + 2] / 255);
    for (let p = 0; p < 3; p++) pixels[k + p] = code[(4096 * mix(share[pixels[k + p]], light * paved[p], 0.8 * built)) | 0];
  }
}

// a crown as the satellite sees it, in the same shares of light as the pictures.
const leaf = [0.05, 0.072, 0.036];
const warmth = [-0.05, 0.01, 0.07];

// set the crowns that the soil has lost, one by one, but not on a road or a house. every
// level plants the same trees.
function plant({ level, i, j, metres }, pixels, cover, shape, marks) {
  const trees = [],
    rows = 48 << (level + 3),
    pitch = side / rows,
    // the mean crown covers this many of the squares that it stands in.
    wide = (Math.PI * 9) / (pitch * pitch * metres[0] * metres[1]);
  for (let r = -1; r <= rows; r++)
    for (let c = -1; c <= rows; c++)
      for (let twin = 0; twin < 2; twin++) {
        const d = dice(2 * (i * rows + r) + twin, j * rows + c);
        const y = rim + (r + (d & 255) / 256) * pitch,
          x = rim + (c + ((d >> 8) & 255) / 256) * pitch;
        if (x < 0 || y < 0 || x >= full || y >= full) continue;
        const q = (y | 0) * full + (x | 0),
          crowns = cover[plane(0, q)] / 255;
        // the satellite sees a crown at the shore also in the pixel of water beside it.
        if (cover[plane(3, q)] < 134) continue;
        const wanted = -Math.log(1 - Math.min(0.97, crowns)) / wide / 2;
        const luck = ((d >> 16) & 255) / 256;
        if (luck > wanted || marks[4 * q + 2] > 128) continue;
        const size = (0.62 + 0.76 * (d >>> 24) / 255) * Math.min(1.5, Math.max(1, Math.sqrt(wanted))),
          tall = (4.5 + 3 * luck) * size * stature,
          tone = 0.7 + 0.6 * ((d >> 4) & 255) / 255;
        // spruces are dark all year. where the satellite saw more light, the trees lose their leaves in autumn.
        const light = share[pixels[4 * q + 1]];
        crown(x, y, (3 * size) / metres[0], tall, tone, pixels, shape, marks);
        trees.push([y, x, 2.7 * size, tall, tone, (d & 4095) / 4096, 1 - ramp(light, 0.03, 0.085)]);
      }
  // a roof is flat, whatever the slope below it does, and no grass stands on a road or at a wall in a paved place.
  for (let k = 0; k < marks.length; k += 4)
    if (marks[k] > 20) {
      shape[k] = shape[k + 1] = 128;
      shape[k + 3] = marks[k + 1] > 40 ? 0 : marks[k];
    } else if (marks[k + 1] > 40) shape[k + 3] = 0;
    else if (marks[k + 1] > 12) shape[k + 3] = Math.min(shape[k + 3], 3);
  return trees;
}
function crown(x, y, radius, tall, tone, pixels, shape, marks) {
  const reach = Math.max(1, radius + 0.5);
  // a crown that is smaller than a pixel only tints it.
  const solid = radius < 0.6 ? (Math.PI * radius * radius) / 2.2 : 1;
  for (let r = Math.max(0, Math.ceil(y - reach - 0.5)); r + 0.5 <= y + reach && r < full; r++)
    for (let c = Math.max(0, Math.ceil(x - reach - 0.5)); c + 0.5 <= x + reach && c < full; c++) {
      const dy = r + 0.5 - y,
        dx = c + 0.5 - x,
        away = Math.sqrt(dx * dx + dy * dy);
      const cover = solid * Math.max(0, Math.min(1, reach - away));
      const k = 4 * (r * full + c);
      if (!cover || marks[k + 1] > 128 || marks[k] > 20) continue;
      const dome = Math.sqrt(Math.max(0, 1 - (away / reach) ** 2));
      for (let p = 0; p < 3; p++) {
        const now = share[pixels[k + p]];
        pixels[k + p] = code[Math.min(4096, 4096 * mix(now, leaf[p] * tone * (p === 1 ? 1 : 0.4 + 0.6 * tone), cover)) | 0];
      }
      const lean = 0.75 * cover;
      shape[k] = root(mix(unroot(shape[k]), dy / reach, lean));
      shape[k + 1] = root(mix(unroot(shape[k + 1]), -dx / reach, lean));
      shape[k + 3] = Math.max(shape[k + 3], cover * tall * (0.45 + 0.55 * dome) * 10);
    }
}
const unroot = (v) => ((v - 128) / 127) * Math.abs((v - 128) / 127);

// the relief between its samples. the posts of a town are closer together than those.
function sample(h, v, u) {
  const a = Math.min(relief - 1, Math.floor(v)),
    b = Math.min(relief - 1, Math.floor(u)),
    o = (spare + a) * samples + spare + b;
  return mix(mix(h[o], h[o + 1], u - b), mix(h[o + samples], h[o + samples + 1], u - b), v - a);
}

// the heights of a tile, twice: as they are drawn from afar, and as the wheels feel them.
function ground(h, level, parts, row, col, nodes) {
  const out = new Float32Array(posts * posts * 2);
  const cells = nodes && Math.sqrt(nodes.length) - 1;
  const wide = cells + 1;
  // the lowest and the highest place of each quarter.
  const ranges = new Float32Array(8);
  for (let k = 0; k < 8; k++) ranges[k] = k & 1 ? -Infinity : Infinity;
  for (let r = 0, k = 0; r < posts; r++)
    for (let c = 0; c < posts; c++, k += 2) {
      const v = ((r / (posts - 1) + row) / parts) * relief,
        u = ((c / (posts - 1) + col) / parts) * relief;
      let y = sample(h, v, u),
        felt = y;
      if (nodes) {
        const p = (v * cells) / relief,
          q = (u * cells) / relief,
          m = Math.min(cells - 1, Math.floor(p)),
          n = Math.min(cells - 1, Math.floor(q)),
          e = p - m,
          f = q - n;
        const node = (d, g) => nodes[(m + d) * wide + n + g];
        const miss = (d, g) => node(d, g) - sample(h, ((m + d) * relief) / cells, ((n + g) * relief) / cells);
        felt = planar(e, f, node(0, 0), node(1, 0), node(0, 1), node(1, 1));
        // the true relief passes through the same corners, so a road or a house never hangs in the air.
        y += mix(mix(miss(0, 0), miss(0, 1), f), mix(miss(1, 0), miss(1, 1), f), e);
      }
      // the levels above the second one are only seen from more than six kilometres away.
      if (level > 2) y = crest(h, Math.round(v), Math.round(u), y);
      out[k] = y;
      out[k + 1] = felt;
      for (let q = 0; q < 4; q++) {
        if (r < (q >> 1) * quarter || r > ((q >> 1) + 1) * quarter || c < (q & 1) * quarter || c > ((q & 1) + 1) * quarter) continue;
        ranges[2 * q] = Math.min(ranges[2 * q], y, felt);
        ranges[2 * q + 1] = Math.max(ranges[2 * q + 1], y, felt);
      }
    }
  return { ground: out, ranges, flaws: flaws(out) };
}

// roads and houses are drawn in metres south and east of the corner of the tile.
const measure = (c, [south, east]) => c.setTransform(side / east, 0, 0, side / south, rim, rim);

const asphalt = "rgb(134 131 127)",
  dust = "rgb(150 141 126 / .45)",
  verge = 3;
// a stroke is a piece of a road: its two ends, its width, and its kind. a highway in open country is one and a deck high
// above the ground is two, and each of them can have another width. nought is none.
function streets(c, size, strokes, style, wider = 0, open = wider, deck = wider) {
  if (!strokes?.length) return;
  measure(c, size);
  c.lineCap = "round";
  c.strokeStyle = style;
  for (let k = 0; k < strokes.length; k += 6) {
    const more = [wider, open, deck][strokes[k + 5]];
    if (more == null) continue;
    c.lineWidth = strokes[k + 4] + more;
    c.beginPath();
    c.moveTo(strokes[k + 1], strokes[k]);
    c.lineTo(strokes[k + 3], strokes[k + 2]);
    c.stroke();
  }
  c.resetTransform();
}
function box(c, [south, east, w, d, , angle], style) {
  c.save();
  c.translate(east, south);
  c.rotate(angle);
  c.fillStyle = style;
  c.fillRect(-d / 2, -w / 2, d, w);
  c.restore();
}

// where nothing can grow: red is the height of a house in decimetres, green a road or a
// paved place, and blue the ground beside it, where no tree stands.
function mark(houses, strokes, size, [x, z], banks) {
  tall.globalCompositeOperation = "source-over";
  tall.fillStyle = "#000";
  tall.fillRect(0, 0, full, full);
  tall.globalCompositeOperation = "lighten";
  streets(tall, size, strokes, "#00f", verge + 5, 26);
  // a trace of green is grass that somebody mows.
  streets(tall, size, strokes, "#001800", verge, 14);
  streets(tall, size, strokes, "#0f0", verge, 1);
  streets(tall, size, banks, "#0ff");
  streets(tall, size, runways.flatMap(([a, b, c, d, width]) => [a - x, z - b, c - x, z - d, width, 0]), "#0ff", 200);
  measure(tall, size);
  tall.fillStyle = "#0ff";
  tall.fillRect(z - core[3], core[0] - x, core[3] - core[1], core[2] - core[0]);
  for (const house of houses) box(tall, house, `rgb(${Math.min(255, 10 * house[4])} 0 0)`);
  tall.resetTransform();
  return tall.getImageData(0, 0, full, full).data;
}

// the sky does not see the ground below a deck.
function shelter(strokes, size, shape) {
  let any = false;
  for (let k = 5; k < strokes?.length; k += 6) any ||= strokes[k] === 2;
  if (!any) return;
  tall.globalCompositeOperation = "source-over";
  tall.fillStyle = "#fff";
  tall.fillRect(0, 0, full, full);
  streets(tall, size, strokes, "#000", null, null, 0.7);
  const { data } = tall.getImageData(0, 0, full, full);
  for (let k = 2; k < data.length; k += 4) shape[k] = Math.min(shape[k], data[k]);
}

function build(houses, strokes, size, colour, { x, y, parts, row, col }) {
  streets(board, size, strokes, dust, verge, verge, null);
  measure(board, size);
  for (const house of houses) {
    const [r, c] = house;
    // the satellite saw a roof together with its yard. so a roof has one of the colours of the
    // country, and only a part of what the satellite saw there.
    const v = Math.max(1, Math.min(full - 2, Math.round(y + (rim + (r / size[0]) * side) / parts - 0.5))),
      u = Math.max(1, Math.min(full - 2, Math.round(x + (rim + (c / size[1]) * side) / parts - 0.5))),
      o = 4 * (v * full + u);
    const luck = dice(Math.round(r + row * size[0]), Math.round(c + col * size[1])),
      own = roofing[(luck >>> 8) % roofing.length];
    const tone = own.map((part, p) => {
      const around = (colour[o + p - 4] + colour[o + p + 4] + colour[o + p - 4 * full] + colour[o + p + 4 * full]) / 4;
      return Math.min(240, (0.88 + (luck & 255) / 1000) * (0.75 * part + 0.25 * (colour[o + p] * 2.1 - around + 14)));
    });
    box(board, house, `rgb(${tone.join(" ")})`);
  }
  board.resetTransform();
  streets(board, size, strokes, asphalt);
}

// the streets of the city and its runways keep their own ground. `grass` and `stature` say how
// well the grass and the trees grow here.
let core, runways, grass, stature, roofing, paved;
self.onmessage = async ({ data }) => {
  if (data.begin) {
    ({ core, runways, grass, stature, roofing, paved } = data.begin);
    const [buffer, ...shores] = await Promise.all([load("land/far.bin"), ...(data.begin.coasts ?? []).map(openCoast)]);
    coasts = shores;
    coarse = unpackFar(buffer);
    self.postMessage({ survey: new Uint8Array(buffer.slice(0, land.length)) });
    return;
  }
  if (data.earth) {
    const [bare, grown, ...hard] = data.earth;
    self.postMessage({ earth: await Promise.all([[bare, grown], hard].map(earth)) });
    return;
  }
  if (data.shade) {
    const shades = await shade(data.shade);
    self.postMessage({ shades, ...data.shade }, shades.map((part) => part.buffer));
    return;
  }
  try {
    const tile = await paint(data);
    const send = [...tile.paint, ...tile.shape, tile.ground, tile.crowns].filter(Boolean).map((part) => part.buffer);
    self.postMessage({ id: data.id, ...tile }, send);
  } catch (error) {
    console.error("land", data.id, error);
    self.postMessage({ id: data.id, failed: true });
  }
};
