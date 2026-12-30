// the map of the whole city, for the open map and for a plane.
//
// from far away it is made of pictures, see scene/pack/map.mjs. there are levels of them, each
// half as fine as the one before, so any view needs about the same number. closer than that the
// streets come as cells: first the pictures that the worker drew of them, and once their pixels
// would show the shapes themselves. all of it leaves again when the map closes.
import { pictureFile, readText, townFile } from "./cell-file.js";
import { cellSize } from "./cells.js";
import { lines, readTables } from "./life-file.js";
import { brim, ground, paintStreets, pictureDensity } from "./map-streets.js";
import { patience } from "./survey.js";

// a picture may be this much larger on the screen than it is.
const stretch = 1.25;
// pictures out of sight that stay for the way back.
const spare = 12;
const side = 512;

export function createTownMap({ index, directory, survey, mobile, signal, changed }) {
  const { bounds } = index, [north, east, south, west] = bounds;
  const drawn = pictureDensity[mobile ? "phone" : "desktop"];
  const pictures = new Map(), labels = new Map();
  let levels = [], loading, version = 0, ready = false;

  function news() {
    version++;
    changed();
  }

  async function read(name) {
    const response = await fetch(new URL(name, directory), { signal });
    if (!response.ok) throw Error(name + " returned " + response.status);
    return response.blob();
  }

  // the list of the pictures and the coarsest ones. they stay as files, which are small, so the
  // map has something to show the moment it opens.
  function prepare() {
    return loading ??= (async () => {
      const { names, pictures: list, labels: signs } = readTables(
        await readText(new URL(townFile(index, "atlas"), directory), signal));
      for (let i = 0; i < list.count; i++) {
        const level = list.level[i], x = list.row[i], z = list.column[i], hash = names[list.file[i]];
        (levels[level] ??= { density: side / (cellSize << level), span: cellSize << level, tiles: [] })
          .tiles.push({ name: pictureFile(level, x, z, hash), x, z });
      }
      levels = levels.filter(Boolean);
      if (signs) lines(signs);
      for (let i = 0; i < (signs?.count ?? 0); i++) {
        const name = names[signs.name[i]], [x, u] = signs.x.subarray(i * 2, i * 2 + 2), [z, v] = signs.z.subarray(i * 2, i * 2 + 2);
        if (!labels.has(name)) labels.set(name, []);
        labels.get(name).push({ x, z, dx: u - x, dz: v - z, square: (u - x) ** 2 + (v - z) ** 2, name });
      }
      await Promise.all(levels.at(-1).tiles.map(async (tile) => (tile.file = await read(tile.name))));
      ready = true;
      news();
    })().catch((error) => {
      levels = [];
      labels.clear();
      if (signal.aborted) return;
      console.warn("the map will ask again", error);
      setTimeout(() => (loading = null), patience);
    });
  }

  async function fetchPicture(tile) {
    const entry = { image: null };
    pictures.set(tile, entry);
    try {
      const image = await createImageBitmap(tile.file ?? await read(tile.name));
      // the map may have closed or moved on in the meantime.
      if (pictures.get(tile) !== entry) return image.close();
      entry.image = image;
      news();
    } catch (error) {
      if (signal.aborted) return;
      console.warn("the map will ask again for", tile.name, error);
      setTimeout(() => pictures.get(tile) === entry && pictures.delete(tile), patience);
    }
  }

  function drop(tile) {
    pictures.get(tile)?.image?.close();
    pictures.delete(tile);
  }

  // the part of the map that a view shows. X and Y give the place of a point on the canvas, and
  // scale the pixels of the page for a metre.
  const boxOf = (X, Y, scale, w, h) => [-Y(0) / scale, (X(0) - w) / scale, (h - Y(0)) / scale, X(0) / scale];

  // draw the city into a view. dpr is the pixels of the screen for one of the page.
  function paint(pen, { X, Y, scale, w, h, dpr }) {
    const box = boxOf(X, Y, scale, w, h);
    if (box[0] > south || box[1] > west || box[2] < north || box[3] < east) return;
    if (!ready) prepare();
    // clip on the same device pixels as the tiles. a fractional edge leaves
    // a hairline against the regional layer when both maps share a shoreline.
    const whole = (n) => Math.round(n * dpr) / dpr;
    pen.save();
    pen.beginPath();
    pen.rect(whole(X(west)), whole(Y(north)), whole(X(east)) - whole(X(west)), whole(Y(south)) - whole(Y(north)));
    pen.clip();
    pen.fillStyle = ground;
    pen.fillRect(0, 0, w, h);
    const sharp = scale * dpr, used = new Set();
    function square(x, z, span) {
      const left = whole(X((z + 1) * span)), top = whole(Y(x * span));
      return [left, top, whole(X(z * span)) - left, whole(Y((x + 1) * span)) - top];
    }
    function show({ span, tiles }) {
      for (const tile of tiles) {
        const top = tile.x * span, left = (tile.z + 1) * span;
        if (top > box[2] || top + span < box[0] || left < box[1] || left - span > box[3]) continue;
        used.add(tile);
        const { image } = pictures.get(tile) ?? {};
        if (image) pen.drawImage(image, ...square(tile.x, tile.z, span));
        else if (!pictures.has(tile)) fetchPicture(tile);
      }
    }
    if (ready) {
      const last = levels.at(-1), best = levels.findLast(({ density }) => density * stretch >= sharp) ?? levels[0];
      show(last);
      if (best !== last) show(best);
    }
    for (const tile of [...pictures.keys()]) if (!used.has(tile) && pictures.size > used.size + spare) drop(tile);
    if (!levels.length || sharp > levels[0].density * stretch) {
      const cells = survey.over(box) ?? [];
      if (sharp > drawn * stretch) {
        for (const { x, z } of cells) pen.fillRect(...square(x, z, cellSize));
        pen.translate(X(0), Y(0));
        pen.scale(scale, scale);
        paintStreets(pen, cells, box);
      } else for (const cell of cells) paintCell(pen, cell, X, Y, scale);
    }
    pen.restore();
  }

  return {
    paint, prepare,
    // where the names of the large streets fit, and the cells of a view for all the others.
    labels, over: (...view) => survey.over(boxOf(...view)) ?? [],
    // a new number whenever a view would look different.
    get version() { return version + survey.version; },
    close() {
      for (const tile of [...pictures.keys()]) drop(tile);
      survey.clear();
    },
  };
}

// one cell as the worker drew it.
export function paintCell(pen, { x, z, picture }, X, Y, scale) {
  const size = (cellSize + 2 * brim) * scale;
  if (picture) pen.drawImage(picture, X((z + 1) * cellSize + brim), Y(x * cellSize - brim), size, size);
}
