import { randomStream } from "../random.js";
import { obstructions, cell, key, tile } from "./shared.js";

// the detailed sites supply their own groves, including street trees.
export function regionalTrees(groves, data, roads, height, cover) {
  const live = new Set();
  const sites = [...data.campuses, ...(data.centres ?? [])].map(({ grid }) => grid);
  function grow(i, j) {
    const id = key(i, j),
      random = randomStream(id);
    const list = [];
    const nearby = sites.filter(([n, e, s, w]) =>
      n - 3 < (i + 1) * tile && s + 3 > i * tile && e - 3 < (j + 1) * tile && w + 3 > j * tile);
    let blocked;
    for (let a = 0; a < tile; a += 16) {
      for (let b = 0; b < tile; b += 16) {
        const x = i * tile + a + 2 + 12 * random();
        const z = j * tile + b + 2 + 12 * random();
        const tall = 6.5 + random() * 9;
        if (100 * random() >= cover(x, z) || roads.gap(x, z) < 7) continue;
        if (nearby.some(([n, e, s, w]) => n - 3 < x && x < s + 3 && e - 3 < z && z < w + 3)) continue;
        blocked ??= obstructions(roads, data, { i, j }, 3.4);
        if (!blocked(x, z)) list.push([x, height(x, z) - 0.35, z, null, tall]);
      }
    }
    live.add(id);
    groves.plant(id, list);
  }

  let center;
  const pending = [];
  function dispose() {
    for (const id of live) groves.clear(id);
    live.clear();
    pending.length = 0;
    center = undefined;
  }
  function update(p) {
    if (!p || roads.gap(p.x, p.z) < -tile) {
      if (center !== undefined) dispose();
      return;
    }
    const i = cell(p.x),
      j = cell(p.z);
    if (center !== key(i, j)) {
      center = key(i, j);
      pending.length = 0;
      const keep = new Set();
      for (let a = i - 1; a <= i + 1; a++)
        for (let b = j - 1; b <= j + 1; b++) {
          const id = key(a, b);
          keep.add(id);
          if (!live.has(id)) pending.push([a, b]);
        }
      for (const id of live)
        if (!keep.has(id)) {
          groves.clear(id);
          live.delete(id);
        }
      const distance = ([a, b]) => Math.hypot((a + 0.5) * tile - p.x, (b + 0.5) * tile - p.z);
      pending.sort((a, b) => distance(b) - distance(a));
    }
    // plant the nearest cell first. spread the remaining work over frames.
    if (pending.length) grow(...pending.pop());
  }
  return { update, dispose };
}
