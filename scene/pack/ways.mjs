// the pieces of road and track that own the ground of each cell. deck/ways.js hands them to the
// map of the streets, and deck/street-map.js says what the numbers of a row mean.
import { cellKey } from "../../deck/cells.js";
import { byCell, roadRows, trackRows } from "../../deck/street-map.js";
import { cities, kindOf } from "../../deck/street-surface.js";
import { columns } from "../../deck/ways.js";
import { sheet, write } from "./life.mjs";

// a junction or a seam is a matter of the whole map, so this happens before the cut.
export function cutWays({ roads = [], tracks = [] } = {}, key) {
  const city = cities[key], cells = new Map();
  if (!city) throw Error("nobody knows what the roads of " + key + " are made of");
  const lists = { roads: byCell(roadRows(roads, kindOf(city))), tracks: byCell(trackRows(tracks, city.tracks), 0) };
  for (const [name, list] of Object.entries(lists)) for (const [place, rows] of list) {
    const [x, z] = place.split(",").map(Number), at = cellKey(x, z);
    if (!cells.has(at)) cells.set(at, sheet(x, z));
    for (const [ax, az, bx, bz, ...rest] of rows) {
      const row = [ax, az, bx - ax, bz - az, ...rest];
      write(cells.get(at), name, Object.fromEntries(columns.map((column, i) => [column, row[i]])));
    }
  }
  return cells;
}
