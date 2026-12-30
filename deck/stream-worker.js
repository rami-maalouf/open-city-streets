// fetch and unpack the cells of the city away from the page, so a frame never waits for
// them. the page only copies the finished numbers to the graphics card.
import {
  bounds, copyParts, drawable, joinPlates, lampsOf, pavementOf, positions, readCell, rehouse, repage, rooflinesOf, wallsOf,
} from "./cell-file.js";
import { readFar } from "./far-city.js";
import { openTables, readLife } from "./life-file.js";
import { MeshoptDecoder } from "./meshopt.js";
import { drawCell } from "./map-streets.js";

const running = new Map();
// what holds for every file: the parts to copy, how dense the map is, and the streets with a plate.
let copied, density, streets;

// hand the memory over instead of copying it.
function send(result) {
  const large = new Set();
  (function find(item) {
    if (ArrayBuffer.isView(item)) large.add(item.buffer);
    else if (item instanceof ImageBitmap) large.add(item);
    else if (item && typeof item === "object") Object.values(item).forEach(find);
  })({ ...result, parts: null, copies: null });
  postMessage(result, [...large]);
}

// births asks for the year of every corner too, and only for that when the cell is here already.
async function open({ id, url, kind, x, z, vertexPages, cornerPages, rowPages, births, only }) {
  const control = new AbortController();
  running.set(id, control);
  try {
    const response = await fetch(url, { signal: control.signal });
    if (!response.ok) throw Error(url + " returned " + response.status);
    const plain = new Response(response.body.pipeThrough(new DecompressionStream("gzip")));
    if (kind === "life") {
      const life = readLife(await plain.text(), x, z);
      if (control.signal.aborted) return;
      life.picture = drawCell(life, density);
      send({ id, life });
      return;
    }
    const packed = await plain.arrayBuffer();
    await MeshoptDecoder.ready;
    if (control.signal.aborted) return;
    if (kind === "far") return send({ id, far: readFar(packed, MeshoptDecoder, x, z) });
    const cell = readCell(packed, MeshoptDecoder), metres = positions(cell, x, z);
    let born;
    if (births) {
      const { yearsOf } = await import("./past-worker.js");
      born = await yearsOf(cell, metres);
      if (control.signal.aborted) return;
      if (only) return send({ id, births: born });
    }
    rehouse(cell, rowPages);
    joinPlates(cell, streets);
    const result = {
      births: born,
      id, positions: metres, normals: cell.normals, uv: cell.uv, corners: cell.corners, rows: cell.rows,
      box: bounds(cell.parts), parts: drawable(cell.parts, cornerPages),
      copies: copied.length ? copyParts(cell, metres, new Set(copied)) : [],
      ...(kind === "base" && {
        pavement: pavementOf(cell, metres, x, z), rooflines: rooflinesOf(cell, metres, x, z), lamps: lampsOf(cell, x, z),
        ways: openTables(cell.ways, x, z), walls: wallsOf(cell, metres), cover: cell.cover,
      }),
    };
    repage(cell.corners, vertexPages);
    send(result);
  } catch (error) {
    if (!control.signal.aborted) postMessage({ id, error: String(error?.message ?? error) });
  } finally {
    running.delete(id);
  }
}

// the years of plain houses, see deck/far-houses.js.
async function date({ id, spots }) {
  try {
    const { yearsOfSpots } = await import("./past-worker.js");
    send({ id, births: await yearsOfSpots(spots) });
  } catch (error) {
    postMessage({ id, error: String(error?.message ?? error) });
  }
}

onmessage = ({ data }) => {
  if (data.streets) ({ copied, density, streets } = data);
  else if (data.spots) date(data);
  else if (data.cancel) running.get(data.cancel)?.abort();
  else open(data);
};
