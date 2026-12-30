// the houses of the cells that are not in graphics memory, for a view from the air.
//
// the memory for the real city has a fixed size, see roomFor in deck/scenery.js. from the air every
// other district shows its houses as boxes, with their own place, size, roof and colours, see
// scene/pack/far.mjs. they stand in the material of the houses around the map, so they need no
// shader of their own, and it leaves out each house whose cell is here.
import { cellOf, cellSize, farTile } from "./cells.js";

export function farCity(held) {
  const tiles = new Map(), side = farTile / cellSize;
  let stand, group, raised;

  function raise(tile) {
    if (!stand || tile.mesh) return;
    tile.mesh = stand(tile.spots, tile.codes, tile.bounds);
    // the card has its own copy now.
    delete tile.spots;
    delete tile.codes;
    group.add(tile.mesh);
    raised?.(tile.mesh);
    check(tile);
  }
  // a tile whose houses are all here costs nothing.
  function check(tile) {
    if (tile.mesh) tile.mesh.visible = tile.cells.some(([i, j]) => !held.has(i, j));
  }
  return {
    // the group of a view from the air, and what makes a mesh of houses, see deck/far-houses.js.
    show(make, parent) {
      [stand, group] = [make, parent];
      for (const tile of tiles.values()) raise(tile);
    },
    // call this for every mesh that comes from now on.
    watch(heard) {
      raised = heard;
    },
    add({ x, z }, houses) {
      const tile = { ...houses };
      tiles.set(x + "_" + z, tile);
      raise(tile);
    },
    remove({ x, z }) {
      const key = x + "_" + z, { mesh } = tiles.get(key);
      mesh?.removeFromParent();
      mesh?.geometry.dispose();
      tiles.delete(key);
    },
    // a cell of the real city has come or gone.
    follow({ x, z }) {
      const tile = tiles.get(Math.floor(x / side) + "_" + Math.floor(z / side));
      if (tile) check(tile);
    },
    get count() {
      return tiles.size;
    },
  };
}

// what the card needs of one tile. runs in the worker, see scene/pack/far.mjs for the numbers.
export function readFar(plain, decoder, x, z) {
  const count = new DataView(plain).getUint32(0, true), words = new Uint32Array(count * 8), short = new Int16Array(words.buffer);
  decoder.decodeGltfBuffer(new Uint8Array(words.buffer), count, 32, new Uint8Array(plain, 4), "ATTRIBUTES");
  const spots = new Float32Array(count * 8), codes = new Uint32Array(count * 4), cells = new Map();
  let [top, south, west, north, east] = [0, -Infinity, -Infinity, Infinity, Infinity];
  for (let i = 0; i < count; i++) {
    const [u, v, long, wide, angle, climb] = short.subarray(i * 16, i * 16 + 6);
    const px = x * farTile + (u & 65535) / 16, pz = z * farTile + (v & 65535) / 16, high = (words[i * 8 + 5] >>> 16 & 8191) / 10;
    spots.set([px, 0, pz, (angle & 65535) / 65535 * Math.PI * 2, long / 10, wide / 10, high, climb / 100], i * 8);
    codes.set(words.subarray(i * 8 + 4, i * 8 + 8), i * 4);
    const cell = [cellOf(px), cellOf(pz)], reach = Math.hypot(long, wide) / 20 + 1;
    cells.set(cell.join(), cell);
    top = Math.max(top, high + Math.abs(climb) / 100);
    [south, west] = [Math.max(south, px + reach), Math.max(west, pz + reach)];
    [north, east] = [Math.min(north, px - reach), Math.min(east, pz - reach)];
  }
  return { spots, codes, cells: [...cells.values()], bounds: [north, -9, east, south, top, west] };
}
