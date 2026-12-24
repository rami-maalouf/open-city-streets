// the ordinary houses of the city as boxes with a roof, for the cells that are not in memory.
//
// deck/far-city.js draws them below a plane until the real ones arrive. a box keeps the place,
// the size, the roof and the colours of its house, so hardly anything changes then. one house
// takes 32 bytes, where its walls and its roof take a thousand.
import { blockOrder } from "../../deck/blocks.js";
import { cellOf, farTile } from "../../deck/cells.js";
import { buildingOf, isGable, kindOf } from "./cells.mjs";
import { attributes } from "./encode.mjs";

// what scene/architecture.py calls a slope and a wall to the street.
const slope = 1, front = 0;
// square metres. a smaller shed is less than a pixel from a plane.
const least = 20;

const turn = ([ax, az], [bx, bz], [cx, cz]) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);

function hull(points) {
  const half = (list) => {
    const line = [];
    for (const p of list) {
      while (line.length > 1 && turn(line.at(-2), line.at(-1), p) <= 0) line.pop();
      line.push(p);
    }
    return line.slice(0, -1);
  };
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return [...half(points), ...half(points.toReversed())];
}

// the smallest box around some points with its long side along an angle.
function boxAlong(points, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const along = points.map(([x, z]) => x * c + z * s), across = points.map(([x, z]) => z * c - x * s);
  const [a, b, u, v] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
  const p = (a + b) / 2, q = (u + v) / 2;
  return { x: p * c - q * s, z: p * s + q * c, long: b - a, wide: v - u, angle };
}

function smallestBox(points) {
  let best;
  points.forEach(([x, z], i) => {
    const [u, v] = points[(i + 1) % points.length], box = boxAlong(points, Math.atan2(v - z, u - x));
    if (!best || box.long * box.wide < best.long * best.wide) best = box;
  });
  return best.long >= best.wide ? best : { ...best, long: best.wide, wide: best.long, angle: best.angle + Math.PI / 2 };
}

// what the triangles of a model tell about each house: its outline from above, the slopes of its
// roof and the walls that face a street.
function gather(meshes) {
  const houses = new Map();
  for (const { node: { name }, positions: p, houses: numbers, indices } of meshes) {
    if (!numbers || (name !== "wall" && name !== "roofing")) continue;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3], number = numbers[indices[i]];
      const row = buildingOf(number), kind = kindOf(number), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]);
      const v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
      // twice the area, along the normal.
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (!houses.has(row)) houses.set(row, { points: [], area: 0, peak: 0, slopes: [], fronts: [], street: 0 });
      const house = houses.get(row);
      if (name === "wall") {
        if (isGable(kind)) continue;
        house.street = kind >> 2 & 15;
        if ((kind & 3) === front) house.fronts.push([n[0], n[2]]);
      } else if (kind <= slope) {
        house.area += Math.abs(n[1]) / 2;
        for (const at of [a, b, c]) {
          house.points.push([p[at], p[at + 2]]);
          house.peak = Math.max(house.peak, p[at + 1]);
        }
        if (kind === slope && Math.hypot(n[0], n[2]) > 0.02 * Math.abs(n[1])) house.slopes.push([n[0], n[2]]);
      }
    }
  }
  return houses;
}

// the box of one house: where it stands, its sides, its turn and how far the roof climbs above the
// eaves. a roof with four slopes climbs less than nought.
function boxOf({ points, area, peak, slopes, fronts }, high) {
  const outline = hull(points), [first] = slopes.toSorted((a, b) => Math.hypot(...b) - Math.hypot(...a));
  const beside = ([x, z]) => Math.abs(x * first[1] - z * first[0]) < 0.3 * Math.hypot(x, z) * Math.hypot(...first);
  // the ridge between two slopes runs across both of them.
  const gable = first && slopes.every(beside);
  const box = gable ? boxAlong(outline, Math.atan2(first[1], first[0]) + Math.PI / 2) : smallestBox(outline);
  // a house with wings fills only a part of its box. keep most of its silhouette.
  const fill = Math.max(0.8, Math.sqrt(area / (box.long * box.wide)));
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  let [ends, sides] = [0, 0];
  for (const [x, z] of fronts) if (Math.abs(x * c + z * s) > Math.abs(z * c - x * s)) ends++; else sides++;
  return {
    ...box, long: box.long * fill, wide: box.wide * fill, high,
    climb: first ? (gable ? 1 : -1) * Math.max(0, peak - high) : 0, row: ends > 0 && !sides,
  };
}

// the tiles of a city: { x, z, houses, top, bytes }. buildings are the rows of scene/architecture.py.
export function cutFar(meshes, buildings) {
  const tiles = new Map();
  for (const [row, house] of gather(meshes)) {
    const code = buildings.slice(row * 4, row * 4 + 4);
    if (house.area < least) continue;
    const box = boxOf(house, (code[1] >>> 16 & 8191) / 10), x = Math.floor(box.x / farTile), z = Math.floor(box.z / farTile);
    // the row of a box has the kind of its street in the place of the kind of its roof.
    code[3] = (code[3] & 0x7ff0ffff | house.street << 16 | (box.row ? 0x80000000 : 0)) >>> 0;
    const key = x + "_" + z;
    if (!tiles.has(key)) tiles.set(key, { x, z, list: [] });
    tiles.get(key).list.push({ ...box, code });
  }
  return [...tiles.values()].sort((a, b) => a.x - b.x || a.z - b.z).map(({ x, z, list }) => {
    // neighbours have similar numbers, which packs well.
    const order = (h) => blockOrder(cellOf(h.x), cellOf(h.z)) * 2 ** 14 + blockOrder(Math.floor(h.x / 16), Math.floor(h.z / 16)) % 2 ** 14;
    list.sort((a, b) => order(a) - order(b));
    const words = new Uint32Array(list.length * 8), short = new Int16Array(words.buffer);
    list.forEach((h, i) => {
      const round = Math.PI * 2, angle = ((h.angle % round) + round) % round;
      short.set([
        (h.x - x * farTile) * 16, (h.z - z * farTile) * 16, h.long * 10, h.wide * 10, angle / round * 65535,
        Math.max(-3000, Math.min(3000, h.climb * 100)),
      ].map(Math.round), i * 16);
      words.set(h.code, i * 8 + 4);
    });
    const count = Buffer.alloc(4);
    count.writeUInt32LE(list.length);
    return {
      x, z, houses: list.length, top: Math.ceil(Math.max(...list.map((h) => h.high + Math.abs(h.climb)))),
      bytes: Buffer.concat([count, attributes(words, list.length)]),
    };
  });
}
