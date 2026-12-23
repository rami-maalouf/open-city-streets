// the picture of trees and railway gravel that moves along with the player.
import { expect, test } from "bun:test";
import { cellSize, coverSide } from "../deck/cells.js";
import { coverLevels, groundCover, leavesOf } from "../deck/ground-cover.js";
import { nowhere } from "../deck/held-cells.js";

const flat = (trees, gravel = 0) => new Uint8Array(coverSide ** 2).fill(trees | gravel);
const middle = (n) => (n + 0.5) * cellSize;

// remember what each place of the picture got last, by its cell in the finest copy.
function card() {
  const places = new Map(), parameters = [];
  return {
    places, parameters,
    initTexture() {}, state: { bindTexture() {} }, properties: { get: () => ({}) },
    getContext: () => ({ TEXTURE_2D: 1, TEXTURE_MAX_LEVEL: 2, texParameteri: (...all) => parameters.push(all) }),
    copyTextureToTexture({ image }, picture, region, at, from, level) {
      expect([at.x % image.width, at.y % image.width]).toEqual([0, 0]);
      places.set([at.x / image.width, at.y / image.width, level].join(), image.data[1]);
    },
  };
}

test("a cell keeps its trees and its gravel in every coarser copy", () => {
  const cell = flat(0);
  // the first quarter is a wood, and one row of points is a railway.
  for (let z = 0; z < 48; z++) for (let x = 0; x < 48; x++) cell[z * coverSide + x] = 15;
  for (let x = 0; x < coverSide; x++) cell[80 * coverSide + x] = 128;
  const levels = coverLevels(cell);
  expect(levels.map(({ length }) => Math.sqrt(length / 2))).toEqual([96, 48, 24, 12, 6, 3]);
  const at = (level, x, z) => [...levels[level].subarray((z * (96 >> level) + x) * 2, (z * (96 >> level) + x) * 2 + 2)];
  expect([at(0, 3, 80), at(0, 3, 81), at(0, 10, 10), at(0, 60, 10)]).toEqual([[255, 0], [0, 0], [0, 255], [0, 0]]);
  expect([at(1, 3, 40), at(3, 2, 2), at(3, 9, 2)]).toEqual([[128, 0], [0, 255], [0, 0]]);
  expect(leavesOf(cell)).toBe(Math.round(255 / 4));
  expect(leavesOf(flat(15, 128))).toBe(255);
});

test("the picture of the ground has a fixed size and follows the player", () => {
  const renderer = card(), cover = groundCover(renderer, nowhere);
  const image = cover.uniforms.groundCover.value.image;
  expect([image.width, image.height, image.data]).toEqual([13 * coverSide, 13 * coverSide, null]);
  expect(renderer.parameters).toEqual([[1, 2, 5]]);

  // forty cells in a row. only those near the player go to the card.
  for (let x = 0; x < 40; x++) cover.add({ x, z: 0 }, flat(x % 16));
  expect(renderer.places.size).toBe(0);
  cover.aim(middle(10), middle(0));
  const seen = () => [...Array(13)].map((_, i) => renderer.places.get([i, 0, 0].join()));
  // cells 4 to 16, and each stands at its number modulo thirteen.
  expect(seen()).toEqual([13, 14, 15, 0, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => n * 17));
  expect(cover.work()).toBe(false);
  expect(cover.uniforms.coverCentre.value).toEqual([middle(10), middle(0)]);

  // one step on brings one cell, in its turn, to the place of the one that fell behind.
  cover.aim(middle(11), middle(0));
  expect(seen()[4]).toBe(4 * 17);
  expect(cover.work()).toBe(true);
  expect(seen()[4]).toBe(1 * 17);
  expect(cover.work()).toBe(false);

  // a jump is complete at once. a new file goes to its place without a wait.
  cover.aim(middle(30), middle(0));
  expect(seen()).toEqual([26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 24, 25].map((n) => (n % 16) * 17));
  expect(cover.work()).toBe(false);
  cover.add({ x: 30, z: 1 }, flat(9));
  expect(renderer.places.get("4,1,0")).toBe(9 * 17);

  // a cell that left memory is not written any more, and comes back with its file.
  cover.remove({ x: 37, z: 0 });
  cover.aim(middle(31), middle(0));
  expect(cover.work()).toBe(false);
  cover.add({ x: 37, z: 0 }, flat(7));
  expect(seen()[37 % 13]).toBe(7 * 17);
});
