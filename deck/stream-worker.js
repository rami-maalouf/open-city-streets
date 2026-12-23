// fetch and unpack the cells of the city away from the page, so a frame never waits for
// them. the page only copies the finished numbers to the graphics card.
import {
  bounds, copyParts, drawable, pavementOf, positions, readCell, rehouse, repage, rooflinesOf, wallsOf,
} from "./cell-file.js";
import { MeshoptDecoder } from "./meshopt.js";

const running = new Map();

async function open({ id, url, kind, x, z, vertexPages, cornerPages, rowPages, copied }) {
  const control = new AbortController();
  running.set(id, control);
  try {
    const response = await fetch(url, { signal: control.signal });
    if (!response.ok) throw Error(url + " returned " + response.status);
    const plain = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    await MeshoptDecoder.ready;
    if (control.signal.aborted) return;
    const cell = readCell(plain, MeshoptDecoder), metres = positions(cell, x, z);
    rehouse(cell, rowPages);
    const result = {
      id, positions: metres, normals: cell.normals, uv: cell.uv, corners: cell.corners, rows: cell.rows,
      box: bounds(cell.parts), parts: drawable(cell.parts, cornerPages),
      copies: copied.length ? copyParts(cell, metres, new Set(copied)) : [],
      ...(kind === "base" && {
        pavement: pavementOf(cell, metres, x, z), rooflines: rooflinesOf(cell, metres, x, z),
        walls: wallsOf(cell, metres),
      }),
    };
    repage(cell.corners, vertexPages);
    // hand the memory over instead of copying it.
    const large = [result, result.pavement, result.rooflines].flatMap(item => Object.values(item ?? {}));
    postMessage(result, large.filter(ArrayBuffer.isView).map(array => array.buffer));
  } catch (error) {
    if (!control.signal.aborted) postMessage({ id, error: String(error?.message ?? error) });
  } finally {
    running.delete(id);
  }
}

onmessage = ({ data }) => {
  if (data.cancel) running.get(data.cancel)?.abort();
  else open(data);
};
