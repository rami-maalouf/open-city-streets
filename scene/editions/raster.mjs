// the land of a region as the simulation knows it: one raster of heights.
//
// a city has a grid of its own. where a road leads far out of it, a second grid with steps twice as long goes on in the
// west. both cut their cells along the same diagonal, so what lies halfway between two heights of the second one is
// on its planes, and the raster loses nothing.
import assert from "node:assert/strict";
import { planar } from "./world/land-grid.js";
import { sideOf } from "./world/region-ground.js";

const stepsOf = ({ bounds: [north, east, south, west], cells: [rows, cols] }) => [(south - north) / rows, (west - east) / cols];

export function rasterOf([city, valley], patches = []) {
  const { bounds: [north, , south, west], cells: [rows, cols], metre } = city, step = stepsOf(city);
  const raster = { north, west, step, cells: [rows, cols], side: sideOf(Math.max(...step)), unit: metre };
  if (valley) {
    assert.deepEqual(valley.bounds.slice(0, 3), [north, west, south]);
    assert.deepEqual(stepsOf(valley), step.map((metres) => 2 * metres));
    Object.assign(raster, { west: valley.bounds[3], cells: [rows, cols + 2 * valley.cells[1]], unit: valley.metre / 2 });
  }
  if (patches.length) {
    // refine only the squares that touch a town. a step of its grid divides an ordinary step exactly.
    raster.detail = patches.map((patch) => {
      const [n, e, s, w] = patch.bounds, [dx, dz] = stepsOf(patch);
      const scale = step[0] / dx;
      assert.ok(Number.isInteger(scale) && scale > 0 && scale === step[1] / dz);
      const row = (x) => (x - north) / (step[0] * raster.side);
      const col = (z) => (raster.west - z) / (step[1] * raster.side);
      return [Math.floor(row(n)), Math.floor(col(w)), Math.ceil(row(s)), Math.ceil(col(e)), scale];
    });
    raster.unit = Math.min(raster.unit, ...patches.map((p) => p.metre));
  }
  return raster;
}

// how high the land is at a place, for a build that has every grid. the page has groundHeight.
export function levelOf(grids, patches = []) {
  return (x, z) => {
    const local = patches.find(({ bounds: [n, e, s, w] }) => x >= n && x <= s && z >= e && z <= w);
    const grid = local ?? grids.find(({ bounds }) => z <= bounds[3]) ?? grids.at(-1);
    const { bounds: [north, , , west], cells: [rows, cols], metre, samples } = grid, [down, across] = stepsOf(grid);
    const u = Math.min(rows, Math.max(0, (x - north) / down)), v = Math.min(cols, Math.max(0, (west - z) / across));
    const r = Math.min(rows - 1, Math.floor(u)), c = Math.min(cols - 1, Math.floor(v));
    const at = (i, j) => samples[(r + i) * (cols + 1) + c + j] * metre;
    return planar(u - r, v - c, at(0, 0), at(1, 0), at(0, 1), at(1, 1));
  };
}
