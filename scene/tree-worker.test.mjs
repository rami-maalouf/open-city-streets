import { expect, test } from "bun:test";
import { species } from "../deck/species.js";

const tile = { x: 0, y: 0, w: 0.5, h: 0.5 };
const tiles = { sprays: [tile, tile], bark: { ...tile, wide: 0.8, high: 1.2 } };

test("a worker grows one tree of each kind and sends it as plain numbers", async () => {
  const worker = new Worker(new URL("../deck/tree-worker.js", import.meta.url), { type: "module" });
  const trees = await new Promise((done, fail) => {
    worker.onmessage = ({ data }) => done(data);
    worker.onerror = fail;
    worker.postMessage({ kinds: [species.elm, species.spruce], tiles });
  });
  worker.terminate();
  expect(trees).toHaveLength(2);
  for (const { parts, index, ends, corners, high } of trees) {
    const bytes = Object.values(parts).reduce((sum, { byteLength }) => sum + byteLength, 0);
    expect(bytes / corners).toBe(40);
    expect(parts.position).toHaveLength(corners * 3);
    expect(index.reduce((most, i) => Math.max(most, i), 0)).toBe(corners - 1);
    // a far tree draws only the beginning of the list, up to the end of a spray.
    expect(ends.every((end, i) => end > (ends[i - 1] ?? 0) && end < index.length)).toBe(true);
    expect(high).toBeGreaterThan(3);
  }
});
