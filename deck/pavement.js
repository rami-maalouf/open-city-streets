// how high the pavement lies under feet and wheels. every cell of the city brings its raised
// faces already sorted into small tiles, see pavementOf in deck/cell-file.js.
import { cellNumber, cellOf, cellSize } from "./cells.js";
import { pavementTile } from "./cell-file.js";

const side = cellSize / pavementTile;

export function cityPavement() {
  const cells = new Map();
  return {
    // grows with every cell that comes or goes. who keeps a height asks for it again then.
    version: 0,
    add(x, z, faces) {
      cells.set(cellNumber(x, z), faces);
      this.version++;
    },
    remove(x, z) {
      if (cells.delete(cellNumber(x, z))) this.version++;
    },
    height(x, z, top = 0.2) {
      const i = cellOf(x), j = cellOf(z), cell = cells.get(cellNumber(i, j));
      if (!cell) return 0;
      const { first, items, faces } = cell;
      const u = x - i * cellSize, v = z - j * cellSize;
      const tile = Math.floor(u / pavementTile) * side + Math.floor(v / pavementTile);
      let floor = 0;
      for (let k = first[tile]; k < first[tile + 1]; k++) {
        // the first corner, two weights of its triangle, and the rise to the other corners.
        const f = items[k] * 9, dx = u - faces[f], dz = v - faces[f + 2];
        const a = faces[f + 3] * dx + faces[f + 4] * dz, b = faces[f + 5] * dx + faces[f + 6] * dz;
        if (a < 0 || b < 0 || a + b > 1) continue;
        const y = faces[f + 1] + faces[f + 7] * a + faces[f + 8] * b;
        if (y > floor && y <= top) floor = y;
      }
      return floor;
    },
  };
}
