// the city arrives in square cells. x grows to the south and z to the west.
//
// everything that grows with the map belongs to one cell, so the game only ever keeps
// what lies around the player. a larger city adds files, not memory.
export const cellSize = 512;
// the boxes for the houses far away come in larger squares, see deck/far-city.js.
export const farTile = 4 * cellSize;
// points along a side of a cell that say what covers its ground, see deck/ground-cover.js.
export const coverSide = 96;

export const cellOf = (metres) => Math.floor(metres / cellSize);
export const cellKey = (i, j) => i + "_" + j;
// one number per cell, wherever the map ends. it covers 65 km in each direction.
export const cellNumber = (i, j) => (i + 128) * 256 + j + 128;

// how far a point lies from the nearest edge of a cell. zero inside it.
export function cellDistance(i, j, x, z, size = cellSize) {
  const dx = Math.max(0, i * size - x, x - (i + 1) * size);
  const dz = Math.max(0, j * size - z, z - (j + 1) * size);
  return Math.hypot(dx, dz);
}

// scenery lives in pages of this many vertices and triangle corners, see deck/arena.js.
// pages can lie far apart, so each of them holds whole triangles.
export const vertexPage = 512;
export const cornerPage = 3 * 512;
// and the ordinary buildings, four numbers each, in pages of this many.
export const rowPage = 64;

// how many metres the surface of each coarser copy may stray from the original.
export const levelErrors = [0, 0.6, 1.5, 4];
// metres that scene/build.py raises a wall above a flat roof.
export const parapet = 1;
