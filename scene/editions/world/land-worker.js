// paints the tiles of the land away from the drawing thread. it opens the packs of
// scene/editions/land.py and sends back pixels that the graphics card can take as they are.
import { side, rim, relief, spare, pack, far, posts, planes, planar, survey } from "./land-grid.js";

const full = side + 2 * rim,
  samples = relief + 2 * spare + 1;
const canvas = (w, h) => new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
const board = canvas(full, full),
  tall = canvas(full, full),
  masks = canvas(planes.length * full, full);

const load = async (name) => {
  const response = await fetch(new URL("land/" + name, import.meta.url));
  if (!response.ok) throw Error("Missing land " + name);
  return response.arrayBuffer();
};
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

// the relief is a picture of what each sample differs from the plane through three neighbours.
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
const fetchPack = shelf(24, async (name) => unpack(await load(name + ".bin"), 0, pack));

// the coarse levels follow the survey in one file.
function unpackFar(buffer) {
  land = survey(new Uint8Array(buffer));
  const levels = Math.log2(128 >> far) + 1,
    sizes = new Uint32Array(buffer.slice(land.length, land.length + 4 * levels));
  let at = land.length + sizes.byteLength;
  return [...sizes].map((size, k) => ((at += size), unpack(buffer, at - size, 128 >> (far + k))));
}

const open = shelf(40, async (id, level, i, j) => {
  let tile;
  if (level >= far) tile = coarse[level - far][i * (128 >> level) + j];
  else tile = (await fetchPack(`${level}-${i >> 2}-${j >> 2}`))[(i % pack) * pack + (j % pack)];
  const plain = { colorSpaceConversion: "none", premultiplyAlpha: "none" };
  const [relief, colour, cover] = await Promise.all([tile.relief, tile.colour, tile.planes].map((part) => createImageBitmap(part, plain)));
  const pixels = (picture) => {
    board.drawImage(picture, 0, 0);
    const { data } = board.getImageData(0, 0, picture.width, picture.height);
    picture.close();
    return data;
  };
  return {
    heights: heights(pixels(relief), tile.base, tile.unit),
    colour: pixels(colour),
    cover,
    houses: tile.houses.byteLength ? boxes(await inflate(tile.houses)) : [],
  };
}, ({ cover }) => cover.close());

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
function levels(pixels, tallest) {
  const list = [pixels];
  for (let size = full; list.length < 5; size >>= 1) list.push(shrink(list.at(-1), size, tallest));
  return list;
}

// a tile of its own level takes its source as it is. a finer one enlarges a part of level nought.
async function paint({ level, i, j, size, nodes, strokes, roofs, flying }) {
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
  const shape = new Uint8Array(full * full * 4);
  const metres = [size[0] / side, size[1] / side];
  relieve(h, { level, parts, row, col, metres, i, j }, pixels, cover, shape);
  if (level < 0) {
    const inside = ([r, c, w, d]) => Math.max(-r, -c, r - size[0], c - size[1]) < (w + d) / 2;
    // the survey of the game holds the houses at the roads, the tile holds the others. those have
    // no walls in the game, so they rise only for an eye that looks down on them.
    const near = Array.from({ length: roofs.length / 6 }, (_, k) => roofs.subarray(6 * k, 6 * k + 6)).filter(inside),
      others = houses.map(([r, c, ...rest]) => [(r * parts - row) * size[0], (c * parts - col) * size[1], ...rest]).filter(inside),
      all = [...others, ...near];
    const marks = mark(flying ? all : near, strokes, size);
    plant({ level, i, j, metres }, pixels, cover, shape, marks);
    board.putImageData(picture, 0, 0);
    build(all, strokes, size, colour, { x, y, parts, row, col });
  } else {
    board.putImageData(picture, 0, 0);
    streets(board, size, strokes, asphalt);
  }
  const painted = new Uint8Array(board.getImageData(0, 0, full, full).data.buffer);
  for (let k = 0; k < full * full; k++) painted[4 * k + 3] = cover[plane(3, k)];
  return { paint: levels(painted), shape: levels(shape, true), ...ground(h, level, parts, row, col, nodes) };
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
      const open = cover[plane(4, q)];
      if (near) {
        const m = (r + i * side - rim) & (size - 1),
          n = (c + j * side - rim) & (size - 1),
          g = rough[m * size + n],
          lean = Math.sqrt(nx * nx + nz * nz);
        const crowns = cover[plane(0, q)] / 255,
          wild = 1 - Math.max(cover[plane(1, q)], cover[plane(2, q)]) / 255;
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
        for (let p = 0; p < 3; p++) {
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

// a crown as the satellite sees it, in the same shares of light as the pictures.
const leaf = [0.05, 0.072, 0.036];
const warmth = [-0.05, 0.01, 0.07];

// set the crowns that the soil has lost, one by one, but not on a road or a house. every
// level plants the same trees.
function plant({ level, i, j, metres }, pixels, cover, shape, marks) {
  const rows = 48 << (level + 3),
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
        const crowns = cover[plane(0, (y | 0) * full + (x | 0))] / 255;
        const wanted = -Math.log(1 - Math.min(0.97, crowns)) / wide / 2;
        const luck = ((d >> 16) & 255) / 256;
        if (luck > wanted) continue;
        const size = (0.62 + 0.76 * (d >>> 24) / 255) * Math.min(1.5, Math.max(1, Math.sqrt(wanted)));
        crown(x, y, (3 * size) / metres[0], (4.5 + 3 * luck) * size, 0.7 + 0.6 * ((d >> 4) & 255) / 255, pixels, shape, marks);
      }
  // a roof is flat, whatever the slope below it does.
  for (let k = 0; k < marks.length; k += 4)
    if (marks[k] > 20) {
      shape[k] = shape[k + 1] = 128;
      shape[k + 3] = marks[k];
    }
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

// the heights of a tile, twice: as they are drawn from afar, and as the wheels feel them.
function ground(h, level, parts, row, col, nodes) {
  const out = new Float32Array(posts * posts * 2);
  const cells = nodes && Math.sqrt(nodes.length) - 1;
  const wide = cells + 1;
  let low = Infinity,
    high = -Infinity;
  for (let r = 0, k = 0; r < posts; r++)
    for (let c = 0; c < posts; c++, k += 2) {
      const v = ((r / (posts - 1) + row) / parts) * relief,
        u = ((c / (posts - 1) + col) / parts) * relief;
      const a = Math.min(relief - 1, Math.floor(v)),
        b = Math.min(relief - 1, Math.floor(u)),
        s = v - a,
        t = u - b,
        o = (spare + a) * samples + spare + b;
      let y = mix(mix(h[o], h[o + 1], t), mix(h[o + samples], h[o + samples + 1], t), s),
        felt = y;
      if (nodes) {
        const p = (v * cells) / relief,
          q = (u * cells) / relief,
          m = Math.min(cells - 1, Math.floor(p)),
          n = Math.min(cells - 1, Math.floor(q)),
          e = p - m,
          f = q - n;
        const node = (d, g) => nodes[(m + d) * wide + n + g];
        const miss = (d, g) => node(d, g) - h[(spare + ((m + d) * relief) / cells) * samples + spare + ((n + g) * relief) / cells];
        felt = planar(e, f, node(0, 0), node(1, 0), node(0, 1), node(1, 1));
        // the true relief passes through the same corners, so a road or a house never hangs in the air.
        y += mix(mix(miss(0, 0), miss(0, 1), f), mix(miss(1, 0), miss(1, 1), f), e);
      }
      out[k] = y;
      out[k + 1] = felt;
      low = Math.min(low, y, felt);
      high = Math.max(high, y, felt);
    }
  return { ground: out, low, high };
}

// roads and houses are drawn in metres south and east of the corner of the tile.
const measure = (c, [south, east]) => c.setTransform(side / east, 0, 0, side / south, rim, rim);

const asphalt = "rgb(134 131 127)",
  dust = "rgb(150 141 126 / .45)",
  verge = 3;
function streets(c, size, strokes, style, wider = 0) {
  if (!strokes?.length) return;
  measure(c, size);
  c.lineCap = "round";
  c.strokeStyle = style;
  for (let k = 0; k < strokes.length; k += 5) {
    c.lineWidth = strokes[k + 4] + wider;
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

// where nothing can grow: red is the height of a house in decimetres, green a road.
function mark(houses, strokes, size) {
  tall.globalCompositeOperation = "source-over";
  tall.fillStyle = "#000";
  tall.fillRect(0, 0, full, full);
  tall.globalCompositeOperation = "lighten";
  streets(tall, size, strokes, "#0f0", verge);
  measure(tall, size);
  for (const house of houses) box(tall, house, `rgb(${Math.min(255, 10 * house[4])} 0 0)`);
  tall.resetTransform();
  return tall.getImageData(0, 0, full, full).data;
}

function build(houses, strokes, size, colour, { x, y, parts, row, col }) {
  streets(board, size, strokes, dust, verge);
  measure(board, size);
  for (const house of houses) {
    const [r, c] = house;
    // a roof has the colour that the satellite saw there, only stronger, for it saw the yard too.
    const v = Math.max(1, Math.min(full - 2, Math.round(y + (rim + (r / size[0]) * side) / parts - 0.5))),
      u = Math.max(1, Math.min(full - 2, Math.round(x + (rim + (c / size[1]) * side) / parts - 0.5))),
      o = 4 * (v * full + u);
    const luck = 0.86 + (dice(Math.round(r + row * size[0]), Math.round(c + col * size[1])) & 255) / 900;
    const tone = [0, 1, 2].map((p) => {
      const around = (colour[o + p - 4] + colour[o + p + 4] + colour[o + p - 4 * full] + colour[o + p + 4 * full]) / 4;
      return Math.min(235, luck * (colour[o + p] * 2.1 - around + 14));
    });
    box(board, house, `rgb(${tone.join(" ")})`);
  }
  board.resetTransform();
  streets(board, size, strokes, asphalt);
}

self.onmessage = async ({ data }) => {
  if (data.begin) {
    const buffer = await load("far.bin");
    coarse = unpackFar(buffer);
    self.postMessage({ survey: new Uint8Array(buffer.slice(0, land.length)) });
    return;
  }
  try {
    const tile = await paint(data);
    const send = [...tile.paint, ...tile.shape, tile.ground].map((part) => part.buffer);
    self.postMessage({ id: data.id, ...tile }, send);
  } catch (error) {
    console.warn("land", data.id, error);
    self.postMessage({ id: data.id, failed: true });
  }
};
