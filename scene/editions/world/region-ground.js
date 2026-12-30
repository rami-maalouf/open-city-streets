// what the simulation must know of the land beyond the streets of a city: how high it is, and which houses
// stand there. it asks for the squares around the player, see logic/src/ground.rs, and the page makes them
// from what it has anyway. so a larger region needs neither a larger program nor a second download.
// scene/editions/region.mjs writes the squares of the start and of the tests with the same code.
import { cell, clearOf, key, tile } from "./region-survey.js";

// the first number that differs decides.
const inOrder = (a, b) => {
  const part = a.findIndex((n, k) => n !== b[k]);
  return part < 0 ? 0 : a[part] - b[part];
};

// metres around its middle in which a house of this size can touch a car or a wing. it is never more than a chunk.
export const reach = (width, depth) => Math.hypot(width, depth) / 2 + 3;

// the heights of the land lie on a raster. a square takes so many of its steps that it measures 600 m or more.
export function sideOf(step) {
  let side = 1;
  while (side * step < 600) side *= 2;
  return side;
}

// chunks are the houses of the survey, see chunkMap and settle. only the houses of the city with a model of their
// own are not in them. level() is how high the land is at a place.
export function regionGround({ raster, core, airports, modelled = [], walls = [] }, level, chunks) {
  const { north, west, step: [down, across], cells: [rows, cols], side, unit, detail = [] } = raster;
  const clear = clearOf(core, airports);
  // walls and buildings with custom models never become ordinary houses on screen.
  const others = new Map();
  for (const house of [...modelled, ...walls]) {
    const [x, z] = house;
    if (!clear(x, z)) continue;
    const id = key(cell(x), cell(z));
    if (!others.has(id)) others.set(id, []);
    others.get(id).push(house);
  }

  // every house that reaches into a box, in centimetres and always in the same order. it brings the height of its roof.
  function housesIn(x0, z0, x1, z1) {
    const found = [];
    const take = (list, k) => {
      const x = list[k], z = list[k + 1], w = list[k + 2], d = list[k + 3], r = reach(w, d);
      if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r)
        found.push([...[x, z, w, d, level(x, z) + list[k + 4]].map((n) => Math.round(n * 100)), Math.round(list[k + 5] * 1e4)]);
    };
    for (let i = cell(x0 - tile); i <= cell(x1 + tile); i++)
      for (let j = cell(z0 - tile); j <= cell(z1 + tile); j++) {
        const id = key(i, j), { houses = [], homes = [] } = chunks.get(id) ?? {};
        for (let k = 0; k < houses.length; k += 6) take(houses, k);
        for (const home of homes) if (clear(home[0], home[1])) take(home, 0);
        for (const house of others.get(id) ?? []) take(house, 0);
      }
    return found.sort(inOrder);
  }

  // the square is a list of whole numbers: its heights, the number of its houses and the houses, each value as the
  // way from the one before where that is shorter. nothing at all is flat land without a house.
  function square(i, j) {
    const bytes = [];
    const put = (value) => {
      let left = value < 0 ? -2 * value - 1 : 2 * value;
      for (; left > 127; left = Math.floor(left / 128)) bytes.push((left & 127) | 128);
      bytes.push(left);
    };
    let last = 0, flat = true;
    const scale = detail.find(([a, b, c, d]) => i >= a && j >= b && i < c && j < d)?.[4] ?? 1;
    const steps = side * scale;
    // in the part of a fine square outside the town, keep fractions of a normal step.
    for (let r = i * steps; r <= (i + 1) * steps; r++)
      for (let c = j * steps; c <= (j + 1) * steps; c++) {
        const height = Math.round(level(north + r * down / scale, west - c * across / scale) * scale / unit);
        put(height - last);
        flat &&= !height;
        last = height;
      }
    const x = north + i * side * down, z = west - j * side * across;
    const houses = housesIn(x, z - side * across, x + side * down, z);
    if (flat && !houses.length) return new Uint8Array();
    put(houses.length);
    let place = [0, 0];
    for (const [x, z, ...size] of houses) {
      for (const n of [x - place[0], z - place[1], ...size]) put(n);
      place = [x, z];
    }
    return Uint8Array.from(bytes);
  }
  // the lines in the east and in the west between which the country must be here for a square of this column.
  const needs = (j) => [west - (j + 1) * side * across - tile, west - j * side * across + tile];
  return { rows: rows / side, cols: cols / side, needs, square };
}

// a square as the simulation reads it from a message.
export function inText(bytes) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
