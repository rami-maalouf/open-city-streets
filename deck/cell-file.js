// read the files of the city. scene/pack/scenery.mjs writes them.
import { cellSize, cornerPage, rowPage, vertexPage } from "./cells.js";

const text = new TextDecoder();

// the files that belong to the whole city: "courses", "streets" and "atlas".
export const townFile = ({ town }, name) => `${name}.${town[name]}.bin`;
// what the simulation knows of a cell, its "ground" or its "roofs", see deck/map-supply.js.
export const pieceFile = (kind, x, z, hash) => `${x}_${z}.${kind}.${hash}.bin`;
// a picture of the map, see scene/pack/map.mjs.
export const pictureFile = (level, x, z, hash) => `${level}_${x}_${z}.map.${hash}.webp`;

// the text of a file that holds tables.
export async function readText(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error(url + " returned " + response.status);
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).text();
}

// every file of the index, with what the game must know before it arrives. surfaces are the
// numbers of its materials. the houses far away come in larger squares, see deck/far-city.js.
export function cityFiles({ kinds, cells, far = [] }) {
  const boxes = far.map(([x, z, hash, bytes, top]) => ({
    kind: "far", x, z, name: `${x}_${z}.far.${hash}.bin`, vertices: 0, corners: 0, bytes, top, surfaces: [], buildings: 0,
  }));
  return cells.flatMap(([x, z, ...rows]) => kinds.flatMap((kind, i) => {
    if (!rows[i]) return [];
    const [hash, vertices, corners, bytes, top, surfaces = [], buildings = 0] = rows[i];
    return { kind, x, z, name: `${x}_${z}.${kind}.${hash}.bin`, vertices, corners, bytes, top, surfaces, buildings };
  })).concat(boxes);
}

// unpack the streams of one cell. the decoder is the one from meshoptimizer.
export function readCell(plain, decoder) {
  const bytes = new Uint8Array(plain);
  if (text.decode(bytes.subarray(0, 4)) !== "CTY1") throw Error("not a city cell");
  const size = new DataView(plain).getUint32(4, true);
  const head = JSON.parse(text.decode(bytes.subarray(8, 8 + size)));
  let at = 8 + size;
  const [places, normals, textures, corners, rows] = [
    [Int32Array, 3, head.vertices, "ATTRIBUTES"], [Uint32Array, 1, head.vertices, "ATTRIBUTES"],
    [Int32Array, 2, head.vertices, "ATTRIBUTES"], [Uint32Array, 1, head.corners, "TRIANGLES"],
    ...(head.rows ? [[Uint32Array, 4, head.rows, "ATTRIBUTES"]] : []),
  ].map(([Format, width, count, mode], i) => {
    const array = new Format(count * width), source = bytes.subarray(at, at += head.streams[i]);
    decoder.decodeGltfBuffer(new Uint8Array(array.buffer), count, width * 4, source, mode);
    return array;
  });
  // a building has whole numbers in the place of a texture, see scene/pack/encode.mjs.
  const uv = Float32Array.from(textures, n => n / 4096), codes = new Uint32Array(uv.buffer);
  for (const { houses: [first, end] = [0, 0] } of head.parts) codes.set(textures.subarray(first * 2, end * 2), first * 2);
  const cover = head.cover && bytes.slice(at, at + head.cover);
  return { parts: head.parts, lamps: head.lamps ?? [], ways: head.ways ?? {}, places, normals, corners, uv, codes, rows, cover };
}

// the lamps of a cell in the coordinates of the city: x, y, z, kind and pole of each.
export const lampsOf = ({ lamps }, x, z) =>
  Float32Array.from(lamps.flatMap(([u, y, v, ...rest]) => [x * cellSize + u, y, z * cellSize + v, ...rest]));

// the whole city shares one set of coordinates, in metres.
export function positions({ places }, x, z) {
  const metres = new Float32Array(places.length);
  for (let i = 0; i < places.length; i += 3) {
    metres[i] = x * cellSize + places[i] / 512;
    metres[i + 1] = places[i + 1] / 512;
    metres[i + 2] = z * cellSize + places[i + 2] / 512;
  }
  return metres;
}

// point every corner at the page where its vertex will be.
export function repage(corners, pages) {
  const last = vertexPage - 1, shift = Math.log2(vertexPage);
  for (let i = 0; i < corners.length; i++) {
    corners[i] = (pages[corners[i] >> shift] << shift) + (corners[i] & last);
  }
}

// the names of all streets share one picture, see streetPlates in deck/surfaces.js. point the
// corners of every plate at its name there, so a hundred names are one surface and one draw.
export const isPlate = (name) => name.startsWith("nyroad_");
const abreast = 4;
export const plateSheet = (count) => ({ columns: abreast, rows: Math.ceil(count / abreast) });
export function joinPlates({ parts, corners, uv }, streets) {
  const { columns, rows } = plateSheet(streets.length), done = new Set();
  let start = 0;
  for (const part of parts) {
    const end = start + part.counts.flat().reduce((sum, n) => sum + Math.max(0, n), 0), k = streets.indexOf(part.name);
    for (let i = start; k >= 0 && i < end; i++) {
      const v = corners[i] * 2;
      if (done.has(v)) continue;
      done.add(v);
      uv[v] = (k % columns + uv[v]) / columns;
      uv[v + 1] = (Math.floor(k / columns) + uv[v + 1]) / rows;
    }
    if (k >= 0) part.name = "plates";
    start = end;
  }
}

// tell every corner of a building where its row will be.
export function rehouse({ parts, codes }, pages) {
  const last = rowPage - 1, shift = Math.log2(rowPage);
  for (const { houses: [first, end] = [0, 0] } of parts) for (let i = first * 2 + 1; i < end * 2; i += 2) {
    const row = codes[i] & 65535;
    codes[i] = codes[i] - row + (pages[row >> shift] << shift) + (row & last);
  }
}

// what to draw for each part: its blocks, and where the triangles of every copy of a block
// lie. a copy that crosses into a page elsewhere is drawn in two pieces.
export function drawable(parts, pages) {
  let start = 0;
  return parts.map(({ name, boxes, counts, outward = 0 }) => {
    const total = Int32Array.from(counts.flat()), first = new Int32Array(total.length + 1), ranges = [];
    total.forEach((count, i) => {
      first[i] = ranges.length / 2;
      for (let from = start, end = start + Math.max(0, count); from < end;) {
        const page = Math.floor(from / cornerPage), to = Math.min(end, (page + 1) * cornerPage);
        const place = pages[page] * cornerPage + from % cornerPage, last = ranges.length - 2;
        if (last >= first[i] * 2 && ranges[last] + ranges[last + 1] === place) ranges[last + 1] += to - from;
        else ranges.push(place, to - from);
        from = to;
      }
      start += Math.max(0, count);
    });
    first[total.length] = ranges.length / 2;
    return {
      name, outward, blocks: boxes.length, box: Float32Array.from(boxes.flat()),
      total, first, ranges: Int32Array.from(ranges),
    };
  });
}

// the box around everything in the file.
export function bounds(parts) {
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const { boxes } of parts) for (const b of boxes) for (let k = 0; k < 3; k++) {
    box[k] = Math.min(box[k], b[k]);
    box[k + 3] = Math.max(box[k + 3], b[k + 3]);
  }
  return Float32Array.from(box);
}

// visit the original triangles of some materials. a, b and c are places in the positions.
function eachFace({ parts, corners }, wanted, visit) {
  let start = 0;
  for (const { name, counts } of parts) {
    if (wanted.has(name)) {
      const end = start + counts[0].reduce((sum, n) => sum + n, 0);
      for (let i = start; i < end; i += 3) visit(corners[i], corners[i + 1], corners[i + 2], name);
    }
    start += counts.flat().reduce((sum, n) => sum + Math.max(0, n), 0);
  }
}

// list the things in each square tile of a cell. boxes holds four numbers for each thing,
// measured from the corner of the cell. a thing that covers several tiles is in every one.
export function tiles(boxes, size) {
  const side = cellSize / size, count = boxes.length / 4, first = new Uint32Array(side * side + 1);
  const tile = n => Math.max(0, Math.min(side - 1, Math.floor(n / size)));
  const each = visit => {
    for (let i = 0; i < count; i++) {
      const right = tile(boxes[i * 4 + 2]), bottom = tile(boxes[i * 4 + 3]);
      for (let x = tile(boxes[i * 4]); x <= right; x++)
        for (let z = tile(boxes[i * 4 + 1]); z <= bottom; z++) visit(x * side + z, i);
    }
  };
  each(at => first[at + 1]++);
  for (let i = 0; i < side * side; i++) first[i + 1] += first[i];
  const next = first.slice(), items = new Uint32Array(first[side * side]);
  each((at, i) => (items[next[at]++] = i));
  return { first, items };
}

// the raised pavement around the player carries feet and wheels. see deck/pavement.js.
export const pavementTile = 16;
const pavement = new Set(["path"]);
export function pavementOf(cell, p, x, z) {
  const faces = [], boxes = [], left = x * cellSize, top = z * cellSize;
  eachFace(cell, pavement, (i, j, k) => {
    const [a, b, c] = [i * 3, j * 3, k * 3];
    if (p[a + 1] <= 0 && p[b + 1] <= 0 && p[c + 1] <= 0) return;
    const ax = p[a] - left, az = p[a + 2] - top, bx = p[b] - left, bz = p[b + 2] - top;
    const cx = p[c] - left, cz = p[c + 2] - top;
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(det) < 1e-10) return;
    const y = p[a + 1];
    faces.push(ax, y, az, (cz - az) / det, (ax - cx) / det, (az - bz) / det, (bx - ax) / det, p[b + 1] - y, p[c + 1] - y);
    boxes.push(Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz));
  });
  return { faces: Float32Array.from(faces), ...tiles(boxes, pavementTile) };
}

// the horizontal top edges of the vertical facades. see deck/vehicle-reflections.js.
export const roofTile = 64;
const facades = new Set(["wall", "facade", "balcony", "sand", "slate", "masonry", "brick", "glass"]);
export function rooflinesOf(cell, p, x, z) {
  const edges = [], boxes = [], left = x * cellSize, top = z * cellSize;
  eachFace(cell, facades, (i, j, k) => {
    let a = i * 3, b = j * 3, c = k * 3;
    if (p[a + 1] < p[b + 1]) [a, c] = [c, a];
    if (p[b + 1] < p[a + 1]) [b, c] = [c, b];
    const y = p[a + 1];
    if (y < 3 || y !== p[b + 1] || y - p[c + 1] < 1) return;
    const length = Math.hypot(p[a] - p[b], p[a + 2] - p[b + 2]);
    if (length < 1) return;
    edges.push(p[a], p[a + 2], p[b], p[b + 2], y, length);
    boxes.push(Math.min(p[a], p[b]) - left, Math.min(p[a + 2], p[b + 2]) - top,
      Math.max(p[a], p[b]) - left, Math.max(p[a + 2], p[b + 2]) - top);
  });
  return { edges: Float32Array.from(edges), ...tiles(boxes, roofTile) };
}

// the walls with bays that show from a street or a yard: where one begins, the way along it,
// its foot and its top, and the number at its corners. deck/facades.js hangs balconies on them.
export function wallsOf({ codes, ...cell }, p) {
  const list = [], number = new Uint32Array(1), float = new Float32Array(number.buffer);
  eachFace(cell, new Set(["wall"]), (...face) => {
    const corners = face.slice(0, 3), kind = codes[corners[0] * 2 + 1] >>> 16;
    // every wall is two triangles. one of them has both ends of the foot.
    const foot = Math.min(...corners.map(v => p[v * 3 + 1])), low = corners.filter(v => p[v * 3 + 1] === foot);
    if (!(kind >> 6 & 63) || kind & 1 || low.length < 2) return;
    const [a, b] = low.sort((a, b) => (codes[a * 2] & 65535) - (codes[b * 2] & 65535)).map(v => v * 3);
    number[0] = codes[a / 3 * 2 + 1];
    list.push(p[a], p[a + 2], p[b] - p[a], p[b + 2] - p[a + 2], foot, Math.max(...corners.map(v => p[v * 3 + 1])), float[0]);
  });
  return Float32Array.from(list);
}

// the triangles of a few small parts, for code that reads their shape. five numbers for
// each corner: its place and its texture.
export function copyParts(cell, p, names) {
  const copies = {};
  eachFace(cell, names, (a, b, c, name) => {
    for (const v of [a, b, c]) (copies[name] ??= []).push(
      p[v * 3], p[v * 3 + 1], p[v * 3 + 2], cell.uv[v * 2], cell.uv[v * 2 + 1]);
  });
  return Object.entries(copies).map(([name, corners]) => ({ name, corners: Float32Array.from(corners) }));
}
