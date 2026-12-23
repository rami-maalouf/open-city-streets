// draw the map of the whole city as square pictures. the open map takes the level that fits its
// size, so a larger city never needs more of them at once. closer than the finest level it shows
// the streets themselves, see deck/town-map.js. north is up, like on every map of the game.
import { deflateSync } from "node:zlib";
import { cellSize } from "../../deck/cells.js";
import { ground, layers } from "../../deck/map-streets.js";
import { spatialGrid } from "../../deck/spatial.js";

// pixels along the side of a picture. on level one it shows two cells in each direction, so a
// pixel is two metres, and twice as many on every next level.
const side = 512;
// the last level is the one where so many pictures show the whole city.
const most = 9;
// sixteen samples in every pixel say how much of it a shape covers. the picture knows five
// steps of that: more of them would not show, but double the size of the file.
const fine = 4, rows = side * fine, steps = 4;

const bits = Uint8Array.from({ length: 1 << fine }, (_, n) => n.toString(2).replaceAll("0", "").length);
const rgb = ink => [1, 3, 5].map(at => parseInt(ink.slice(at, at + 2), 16));

// mark the samples of one row from a to b, in pixels.
function span(mask, row, a, b) {
  const from = Math.max(0, Math.ceil(a * fine - 0.5)), to = Math.min(rows, Math.ceil(b * fine - 0.5));
  const line = (row >> 2) * side, shift = (row & 3) * fine;
  for (let k = from; k < to; ) {
    const pixel = k >> 2, end = Math.min(to, (pixel + 1) * fine);
    mask[line + pixel] |= ((1 << (end - k)) - 1) << ((k & 3) + shift);
    k = end;
  }
}

function polygon(mask, points) {
  const crossings = new Map();
  let [u, v] = points.at(-1);
  for (const [a, b] of points) {
    if (v !== b) {
      const down = v < b, [x0, y0, x1, y1] = down ? [u, v, a, b] : [a, b, u, v];
      const last = Math.min(rows - 1, Math.ceil(y1 * fine - 0.5) - 1);
      for (let row = Math.max(0, Math.ceil(y0 * fine - 0.5)); row <= last; row++) {
        const x = x0 + (((row + 0.5) / fine - y0) * (x1 - x0)) / (y1 - y0);
        if (!crossings.has(row)) crossings.set(row, []);
        crossings.get(row).push([x, down ? 1 : -1]);
      }
    }
    u = a;
    v = b;
  }
  for (const [row, list] of crossings) {
    list.sort((p, q) => p[0] - q[0]);
    for (let i = 0, wound = 0; i < list.length - 1; i++) {
      wound += list[i][1];
      if (wound) span(mask, row, list[i][0], list[i + 1][0]);
    }
  }
}

function disc(mask, u, v, radius) {
  const last = Math.min(rows - 1, Math.ceil((v + radius) * fine - 0.5) - 1);
  for (let row = Math.max(0, Math.ceil((v - radius) * fine - 0.5)); row <= last; row++) {
    const half = Math.sqrt(Math.max(0, radius ** 2 - ((row + 0.5) / fine - v) ** 2));
    span(mask, row, u - half, u + half);
  }
}

function stroke(mask, points, width) {
  const r = width / 2;
  points.forEach(([u, v], i) => {
    disc(mask, u, v, r);
    if (!i) return;
    const [a, b] = points[i - 1], length = Math.hypot(u - a, v - b);
    if (!length) return;
    const nu = ((v - b) / length) * r, nv = ((a - u) / length) * r;
    polygon(mask, [[a + nu, b + nv], [u + nu, v + nv], [u - nu, v - nv], [a - nu, b - nv]]);
  });
}

// the pictures of one level, as red, green, blue and alpha.
function* drawLevel(shapes, [north, east, south, west], level) {
  const span = cellSize << level, density = side / span, base = rgb(ground);
  const sheets = shapes.map(({ ink, list }) => {
    const grid = spatialGrid(span);
    for (const shape of list) {
      const pad = (shape.width ?? 0) / 2 + 1 / density, xs = shape.points.map(p => p[0]), zs = shape.points.map(p => p[1]);
      grid.add(Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad, shape);
    }
    return { ink: rgb(ink), grid };
  });
  const mask = new Uint16Array(side * side);
  for (let x = Math.floor(north / span); x * span < south; x++) for (let z = Math.floor(east / span); z * span < west; z++) {
    const left = (z + 1) * span, top = x * span, pixels = new Uint8ClampedArray(side * side * 4);
    const place = ([u, v]) => [(left - v) * density, (u - top) * density];
    for (let k = 0; k < mask.length; k++) pixels.set(base, k * 4);
    for (const { ink, grid } of sheets) {
      mask.fill(0);
      for (const { points, width } of grid.at(top + span / 2, left - span / 2)) {
        if (width) stroke(mask, points.map(place), width * density);
        else if (points.length > 2) polygon(mask, points.map(place));
      }
      for (let k = 0; k < mask.length; k++) if (mask[k]) {
        const samples = bits[mask[k] & 15] + bits[(mask[k] >> 4) & 15] + bits[(mask[k] >> 8) & 15] + bits[mask[k] >> 12];
        const part = Math.round((samples / 16) * steps) / steps;
        for (let c = 0; c < 3; c++) pixels[k * 4 + c] += (ink[c] - pixels[k * 4 + c]) * part;
      }
    }
    // the map ends at the edge of the city.
    mask.fill(0);
    polygon(mask, [[north, east], [south, east], [south, west], [north, west]].map(place));
    for (let k = 0; k < mask.length; k++) if (mask[k]) pixels[k * 4 + 3] = 255;
    yield { level, x, z, pixels };
  }
}

function encode(pixels) {
  const lines = Buffer.alloc((side * 4 + 1) * side);
  for (let v = 0; v < side; v++) lines.set(pixels.subarray(v * side * 4, (v + 1) * side * 4), v * (side * 4 + 1) + 1);
  const number = n => Buffer.from([n >>> 24, n >>> 16, n >>> 8, n]);
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    return Buffer.concat([number(data.length), body, number(Bun.hash.crc32(body))]);
  };
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", Buffer.concat([number(side), number(side), Buffer.from([8, 6, 0, 0, 0])])),
    chunk("IDAT", deflateSync(lines, { level: 1 })), chunk("IEND", Buffer.alloc(0)),
  ]);
  return new Bun.Image(png).webp({ lossless: true }).bytes();
}

// every level until a few pictures show the whole city: { level, x, z, bytes }.
export async function drawMap({ bounds, roads = [], ...plans }, viaducts = []) {
  const lines = { streets: roads, viaducts: viaducts.map(points => ({ points })) };
  const shapes = layers.filter(({ name }) => name !== "brims").map(({ name, ink, width }) => ({
    ink, list: lines[name]?.map(line => ({ points: line.points, width: width ?? line.width })) ?? (plans[name] ?? []).map(points => ({ points })),
  }));
  const files = [];
  for (let level = 1; ; level++) {
    let count = 0;
    for (const { pixels, ...place } of drawLevel(shapes, bounds, level)) {
      count++;
      files.push({ ...place, bytes: await encode(pixels) });
    }
    if (count <= most) return files;
  }
}
