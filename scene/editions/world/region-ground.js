// what the simulation must know of the land beyond the streets of a city: how high it is, and which houses
// stand there. it asks for the squares around the player, see logic/src/ground.rs, and the page makes them
// from what it has anyway. so a larger region needs neither a larger program nor a second download.
// scene/editions/region.mjs writes the squares of the start and of the tests with the same code.
import { cell, clearOf, key, lotsOf } from "./region-survey.js";

// the first number that differs decides.
const inOrder = (a, b) => {
  const part = a.findIndex((n, k) => n !== b[k]);
  return part < 0 ? 0 : a[part] - b[part];
};

// metres around its middle in which a house of this size can touch a car or a wing.
const reach = (width, depth) => Math.hypot(width, depth) / 2 + 3;

// the heights of the land lie on a raster. a square takes so many of its steps that it measures 600 m or more.
export function sideOf(step) {
  let side = 1;
  while (side * step < 600) side *= 2;
  return side;
}

// chunks are the houses of the survey, see chunkMap. some houses are not in them: lots with a house of their own
// kind, and houses with a model of their own.
export function regionGround({ cells, imageBounds, core, airports, modelled = [], ...rest }, heights, chunks) {
  const [north, east, south, west] = imageBounds, stride = cells + 1;
  const down = (south - north) / cells, across = (west - east) / cells, side = sideOf(Math.max(down, across));
  const clear = clearOf(core, airports);
  const others = [...lotsOf(rest), modelled].flat().filter(([x, z]) => clear(x, z));
  let widest = 0;
  for (const [, , w, d] of others) widest = Math.max(widest, reach(w, d));
  for (const { houses } of chunks.values())
    for (let k = 0; k < houses.length; k += 6) widest = Math.max(widest, reach(houses[k + 2], houses[k + 3]));

  // the seam of a step runs from the south-west to the north-east, as in regional.rs.
  function level(x, z) {
    const u = Math.min(cells, Math.max(0, (x - north) / down)), v = Math.min(cells, Math.max(0, (west - z) / across));
    const r = Math.min(cells - 1, Math.floor(u)), c = Math.min(cells - 1, Math.floor(v)), a = u - r, b = v - c;
    const at = (i, j) => heights[(r + i) * stride + c + j];
    return a + b <= 1
      ? (1 - a - b) * at(0, 0) + a * at(1, 0) + b * at(0, 1)
      : (a + b - 1) * at(1, 1) + (1 - a) * at(0, 1) + (1 - b) * at(1, 0);
  }

  // every house that reaches into a box, in centimetres and always in the same order. it brings the height of its roof.
  function housesIn(x0, z0, x1, z1) {
    const found = [];
    const take = (x, z, w, d, h, angle) => {
      const r = reach(w, d);
      if (x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r)
        found.push([...[x, z, w, d, level(x, z) + h].map((n) => Math.round(n * 100)), Math.round(angle * 1e4)]);
    };
    for (let i = cell(x0 - widest); i <= cell(x1 + widest); i++)
      for (let j = cell(z0 - widest); j <= cell(z1 + widest); j++) {
        const houses = chunks.get(key(i, j))?.houses ?? [];
        for (let k = 0; k < houses.length; k += 6) take(...houses.subarray(k, k + 6));
      }
    for (const lot of others) take(...lot);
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
    for (let r = i * side; r <= (i + 1) * side; r++)
      for (let c = j * side; c <= (j + 1) * side; c++) {
        const height = heights[r * stride + c];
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
  return { side, count: cells / side, square };
}

// a square as the simulation reads it from a message.
export function inText(bytes) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
