// the horizontal top edges of the walls around the player, for the reflections on a car.
// every cell brings its own, see rooflinesOf in deck/cell-file.js.
import { cellNumber, cellOf, cellSize } from "./cells.js";
import { roofTile } from "./cell-file.js";

const side = cellSize / roofTile;
const clamp = (n) => Math.max(0, Math.min(side - 1, n));

export function cityRooflines() {
  const cells = new Map();
  let round = 0;
  return {
    // grows with every change, so a picture of the skyline knows when it is out of date.
    version: 0,
    add(x, z, lines) {
      cells.set(cellNumber(x, z), { ...lines, seen: new Uint32Array(lines.edges.length / 6) });
      this.version++;
    },
    remove(x, z) {
      cells.delete(cellNumber(x, z));
      this.version++;
    },
    // visit every edge near a point once, as an offset into a list of x, z, u, v, y and length.
    near(x, z, range, visit) {
      round++;
      for (let i = cellOf(x - range); i <= cellOf(x + range); i++)
        for (let j = cellOf(z - range); j <= cellOf(z + range); j++) {
          const cell = cells.get(cellNumber(i, j));
          if (!cell) continue;
          const { first, items, edges, seen } = cell, left = x - i * cellSize, top = z - j * cellSize;
          const right = clamp(Math.floor((left + range) / roofTile)), bottom = clamp(Math.floor((top + range) / roofTile));
          for (let a = clamp(Math.floor((left - range) / roofTile)); a <= right; a++)
            for (let b = clamp(Math.floor((top - range) / roofTile)); b <= bottom; b++)
              for (let k = first[a * side + b]; k < first[a * side + b + 1]; k++) {
                const edge = items[k];
                if (seen[edge] === round) continue;
                seen[edge] = round;
                visit(edges, edge * 6);
              }
        }
    },
  };
}
