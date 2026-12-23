// how the map shows the streets.
//
// the worker draws a picture of every cell that arrives, for the corner of the screen. the open
// map draws the shapes themselves once somebody looks closer than that. scene/pack/map.mjs uses
// the same colours for its pictures of the whole city.
import { cellSize } from "./cells.js";

export const ground = "#142334";
const road = "#8396a6";
// a table of the life files and its colour. lines have a width in metres, here or in the table.
// what comes later covers what came before.
export const layers = [
  { name: "parks", ink: "#244b43" },
  { name: "buildings", ink: "#2b3c4d" },
  { name: "water", ink: "#174968" },
  // the parts of the streets next door that reach over the edge of the cell.
  { name: "brims", ink: road },
  { name: "streets", ink: road },
  // a motorway on pillars.
  { name: "viaducts", ink: "#172435", width: 10 },
  { name: "viaducts", ink: "#d8ab61", width: 6 },
];

// metres that a picture shows of the cells around, so that two of them never leave a gap.
export const brim = 2;
// pixels for each metre in the picture of a cell.
export const pictureDensity = { phone: 0.75, desktop: 1 };

// west is at the left and south at the bottom. the pen counts metres from the middle of the map.
export function paintStreets(pen, cells, [north, east, south, west] = [-Infinity, -Infinity, Infinity, Infinity]) {
  pen.lineJoin = pen.lineCap = "round";
  for (const { name, ink, width } of layers) {
    pen.fillStyle = pen.strokeStyle = ink;
    for (const cell of cells) {
      const table = cell[name];
      if (!table) continue;
      const { x, z, start, box, count, width: widths } = table, lines = Boolean(widths || width);
      for (let i = 0; i < count; i++) {
        const thick = width ?? widths?.[i] ?? 0, pad = thick / 2, k = i * 4;
        if (box[k] - pad > south || box[k + 1] - pad > west || box[k + 2] + pad < north || box[k + 3] + pad < east) continue;
        pen.beginPath();
        for (let n = start[i]; n < start[i + 1]; n++) pen.lineTo(-z[n], x[n]);
        if (lines) {
          pen.lineWidth = thick;
          pen.stroke();
        } else pen.fill();
      }
    }
  }
}

// one cell as a picture. it is ready for the screen, so a frame only has to copy it.
export function drawCell(cell, density) {
  const metres = cellSize + 2 * brim, side = Math.round(metres * density), scale = side / metres;
  const canvas = new OffscreenCanvas(side, side);
  const pen = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  pen.fillStyle = ground;
  pen.fillRect(0, 0, side, side);
  pen.setTransform(scale, 0, 0, scale, ((cell.z + 1) * cellSize + brim) * scale, (brim - cell.x * cellSize) * scale);
  paintStreets(pen, [cell]);
  return canvas.transferToImageBitmap();
}
