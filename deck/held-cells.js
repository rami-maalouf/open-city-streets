// which cells of the city are in graphics memory, for the shaders that draw something in the
// place of the others: the land, its lamps and the houses far away.
//
// the card reads one point for each cell, so nothing has to be written again for every house
// when a cell comes or goes.
import { cellSize } from "./cells.js";
import * as T from "./three.js";

// the real city ends at the edge of its map. a house that stands on the edge belongs to it, so
// margin says how many metres more count.
export const cellHere = `
  uniform sampler2D heldCells;
  // the first cell of the table to the north and to the east, and how many follow.
  uniform vec4 heldFrame, heldBounds;
  bool cellHere(vec2 place, float margin) {
    if (any(lessThan(place, heldBounds.xy - margin)) || any(greaterThan(place, heldBounds.zw + margin))) return false;
    vec2 cell = floor(place / ${cellSize}.) - heldFrame.xy;
    if (any(lessThan(cell, vec2(0.))) || any(greaterThanEqual(cell, heldFrame.zw))) return false;
    return texelFetch(heldCells, ivec2(cell), 0).r > .5;
  }
`;

function sheet(width, height) {
  const picture = new T.DataTexture(new Uint8Array(width * height), width, height, T.RedFormat);
  picture.needsUpdate = true;
  return picture;
}

// for a map that is always here as a whole.
export const nowhere = {
  heldCells: { value: sheet(1, 1) }, heldFrame: { value: [0, 0, 0, 0] }, heldBounds: { value: [0, 0, 0, 0] },
};

// cells are the rows of the index, bounds the north, east, south and west of the map.
export function heldCells({ cells, bounds }) {
  const range = (k) => {
    const all = cells.map((row) => row[k]), first = Math.min(...all);
    return [first, Math.max(...all) - first + 1];
  };
  const [x, width] = range(0), [z, height] = range(1), picture = sheet(width, height);
  return {
    uniforms: {
      heldCells: { value: picture }, heldFrame: { value: [x, z, width, height] }, heldBounds: { value: bounds },
    },
    mark(i, j, here) {
      picture.image.data[(j - z) * width + i - x] = here ? 255 : 0;
      picture.needsUpdate = true;
    },
    has: (i, j) => i >= x && i < x + width && j >= z && j < z + height && picture.image.data[(j - z) * width + i - x] > 0,
  };
}
