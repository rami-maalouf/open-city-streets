// the pieces of road and track of the cells that are here, for the map of deck/street-finish.js.
//
// scene/pack/ways.mjs cuts them. a piece is in every cell that it or its pavement touches, so
// one cell answers for any place inside it.
import { cellNumber } from "./cells.js";

// a list of these numbers is a row of deck/street-map.js. a piece starts at x and z, and goes u
// metres south and v metres west.
export const columns = ["x", "z", "u", "v", "along", "half", "number", "code", "from", "to"];
const rowOf = (at) => (_, i) => {
  const [x, z, u, v, ...rest] = columns.map((name) => at[name]?.[i] ?? 0);
  return [x, z, x + u, z + v, ...rest, 0, 0];
};

export function cityWays(files) {
  const cells = new Map(), listed = new Set(files.map(({ x, z }) => cellNumber(x, z)));
  const rows = (name) => (x, z) => {
    const table = cells.get(cellNumber(x, z))?.[name];
    return Array.from({ length: table?.count ?? 0 }, table && rowOf(table));
  };
  return {
    add: (x, z, ways) => cells.set(cellNumber(x, z), ways),
    remove: (x, z) => cells.delete(cellNumber(x, z)),
    // false while the file of a cell is still missing. where the city ends there is none.
    has: (x, z) => cells.has(cellNumber(x, z)) || !listed.has(cellNumber(x, z)),
    roads: rows("roads"),
    tracks: rows("tracks"),
  };
}
