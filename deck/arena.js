// one block of graphics memory holds all the scenery around the player.
//
// with buffers of its own for every piece of every cell, a view over the city would take
// thousands of draw calls. here the cells share one set of buffers, so each material stays
// one call. a file borrows whole pages of it and gives them back when the player has moved
// on. pages need no neighbours, so the memory never breaks into gaps that are too small,
// and its size does not depend on the size of the city.
import * as T from "./three.js";
import { cornerPage, vertexPage } from "./cells.js";

// a phone copies this much at a time without a longer frame.
const slice = 64 * 1024;

export function pageLedger(count) {
  const free = new Uint8Array(count).fill(1);
  let left = count;
  return {
    get left() {
      return left;
    },
    // a file in one piece takes the fewest draws. otherwise the lowest free pages do.
    take(n) {
      if (n > left) return null;
      let start = 0;
      for (let page = 0, run = 0; page < count && run < n; page++) {
        run = free[page] ? run + 1 : 0;
        if (run === n) start = page - n + 1;
      }
      const pages = new Uint16Array(n);
      for (let page = start, i = 0; i < n; page++) {
        if (!free[page]) continue;
        free[page] = 0;
        pages[i++] = page;
      }
      left -= n;
      return pages;
    },
    give(pages) {
      for (const page of pages) free[page] = 1;
      left += pages.length;
    },
  };
}

export const pagesFor = ({ vertices, corners }) => ({
  vertexPages: Math.ceil(vertices / vertexPage), cornerPages: Math.ceil(corners / cornerPage),
});
// a vertex takes 24 bytes and a corner four.
export const pageBytes = { vertexPages: vertexPage * 24, cornerPages: cornerPage * 4 };

export function createArena(renderer, size) {
  const gl = renderer.getContext();
  const vertices = pageLedger(size.vertexPages), corners = pageLedger(size.cornerPages);
  const streams = [
    { key: "positions", name: "position", type: gl.FLOAT, width: 3, bytes: 12, page: vertexPage },
    // three signed numbers of ten bits.
    { key: "normals", name: "normal", type: gl.INT_2_10_10_10_REV, width: 4, bytes: 4, page: vertexPage, normalized: true },
    { key: "uv", name: "uv", type: gl.FLOAT, width: 2, bytes: 8, page: vertexPage },
    { key: "corners", type: gl.UNSIGNED_INT, width: 1, bytes: 4, page: cornerPage },
  ];
  const geometry = new T.BufferGeometry();
  // a buffer belongs to the kind of its first use. leave the renderer's own state alone.
  gl.bindVertexArray(null);
  for (const stream of streams) {
    const target = stream.name ? gl.ARRAY_BUFFER : gl.ELEMENT_ARRAY_BUFFER;
    const count = stream.page * (stream.name ? size.vertexPages : size.cornerPages);
    stream.buffer = gl.createBuffer();
    gl.bindBuffer(target, stream.buffer);
    gl.bufferData(target, count * stream.bytes, gl.DYNAMIC_DRAW);
    gl.bindBuffer(target, null);
    const attribute = new T.GLBufferAttribute(
      stream.buffer, stream.type, stream.width, stream.name ? stream.bytes / stream.width : 4, count, stream.normalized);
    if (stream.name) geometry.setAttribute(stream.name, attribute);
    else geometry.setIndex(attribute);
  }
  renderer.resetState();
  geometry.setDrawRange(0, 0);
  // every mesh knows its own bounds. three.js must not work them out from the buffers.
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), Infinity);

  return {
    geometry, size,
    take(need) {
      if (need.vertexPages > vertices.left || need.cornerPages > corners.left) return null;
      return { vertexPages: vertices.take(need.vertexPages), cornerPages: corners.take(need.cornerPages) };
    },
    give(pages) {
      vertices.give(pages.vertexPages);
      corners.give(pages.cornerPages);
    },
    // copy one file in small pieces. each step says how many bytes it moved.
    *copy(pages, data) {
      for (const { key, name, buffer, page, bytes } of streams) {
        const list = name ? pages.vertexPages : pages.cornerPages, array = data[key];
        if (!list.length) continue;
        const most = Math.floor(slice / (page * bytes)) || 1, each = page * bytes / array.BYTES_PER_ELEMENT;
        for (let i = 0; i < list.length;) {
          let n = 1;
          while (n < most && i + n < list.length && list[i + n] === list[i] + n) n++;
          const from = i * each, count = Math.min(n * each, array.length - from);
          // this target takes a buffer of either kind and is not part of a vertex array.
          gl.bindBuffer(gl.COPY_WRITE_BUFFER, buffer);
          gl.bufferSubData(gl.COPY_WRITE_BUFFER, list[i] * page * bytes, array, from, count);
          i += n;
          yield count * array.BYTES_PER_ELEMENT;
        }
      }
    },
    dispose() {
      geometry.dispose();
      for (const { buffer } of streams) gl.deleteBuffer(buffer);
    },
  };
}
