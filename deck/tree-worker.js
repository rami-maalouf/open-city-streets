// grow the trees of a city away from the page, which has enough to do at a start.
import { grow } from "./growth.js";
import { randomStream } from "./random.js";

// a corner of a tree takes 40 bytes. each part of it is written as whole numbers.
function pack({ vertices, index, ends, indexNew, endsNew, wide, high }) {
  const parts = { position: new Float32Array(vertices.flatMap(({ at }) => at)) };
  const write = (name, List, size, scale, read) => {
    const list = (parts[name] = new List(vertices.length * size));
    vertices.forEach((vertex, i) => list.set(read(vertex).map((x) => Math.round(x * scale)), i * size));
  };
  write("uv", Uint16Array, 2, 65535, ({ u, v }) => [u, v]);
  write("reach", Int16Array, 4, 32767, ({ reach: [x, y, z], fixed }) => [x / 8, y / 8, z / 8, +fixed]);
  write("face", Int8Array, 4, 127, ({ face, leaf }) => [...face, leaf]);
  write("across", Int8Array, 4, 127, ({ across, turn }) => [...across, turn]);
  write("soft", Int8Array, 4, 127, ({ light: { from, open } }) => [...from, open]);
  write("extra", Uint8Array, 4, 255, ({ rank, flex, phase }) => [rank, flex / 2.55, phase, 0]);
  const List = vertices.length > 65535 ? Uint32Array : Uint16Array;
  return { parts, index: new List(index), ends, indexNew: new List(indexNew), endsNew, wide, high, corners: vertices.length };
}

globalThis.onmessage = ({ data: { kinds, tiles } }) => {
  const trees = kinds.map((kind) => pack(grow(kind, tiles, randomStream(327))));
  // hand the memory over instead of copying it.
  postMessage(trees, trees.flatMap(({ parts, index, indexNew }) => [index.buffer, indexNew.buffer, ...Object.values(parts).map(({ buffer }) => buffer)]));
};
