// where trees hide the ground, and where the gravel of a railway lies, around the player.
//
// a picture of the whole city would grow with it. this one has a fixed size and wraps around:
// a cell always goes to the same place in it, and the next cell on one side takes the place of
// the one that falls behind on the other. the numbers come with the base file of each cell, see
// scene/pack/cover.mjs.
import { cellKey, cellOf, cellSize, coverSide } from "./cells.js";
import { cellLeaves } from "./held-cells.js";
import * as T from "./three.js";

// cells along a side of the picture. the player is in the middle one.
const wide = 13, beside = (wide - 1) / 2, metres = wide * cellSize;
// cells to write in one frame while the player moves on.
const share = 3;

// get a shader ready for what follows. the mean of a cell is the same at all of its corners, so
// they bring it along. the pixels of a pavement have no texture unit left to look it up.
export function coverCorners(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = `${cellLeaves}\nvarying float coverMean;\n` + shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\n  coverMean = cellLeaves(position.xz);");
}

// what the pixels look up. far from the player, where the picture holds other streets already, the
// mean of the cell stands in. only a plane sees that far.
export const coverLooks = `
  uniform sampler2D groundCover;
  uniform vec2 coverCentre;
  varying float coverMean;
  // gravel in x and trees in y.
  vec2 coverOf(vec2 place, vec2 near) {
    vec2 off = abs(place - coverCentre);
    float far = smoothstep(${metres / 2 - 550}., ${metres / 2 - 50}., max(off.x, off.y));
    return far > 0. ? mix(near, vec2(0., coverMean), far) : near;
  }
  vec2 coverAt(vec2 place) { return coverOf(place, texture2D(groundCover, place / ${metres}.).rg); }
  // the mean of the fifty metres around a place.
  vec2 coverAround(vec2 place) { return coverOf(place, textureLod(groundCover, place / ${metres}., 3.4).rg); }
`;

// the share of a cell that lies below trees, from 0 to 255.
export const leavesOf = (bytes) => Math.round(bytes.reduce((sum, n) => sum + (n & 15), 0) * 17 / bytes.length);

// one cell for the card: gravel and trees of every point, then ever coarser copies.
export function coverLevels(bytes) {
  const fine = new Uint8Array(coverSide ** 2 * 2), levels = [fine];
  for (let i = 0; i < bytes.length; i++) {
    fine[i * 2] = bytes[i] & 128 ? 255 : 0;
    fine[i * 2 + 1] = (bytes[i] & 15) * 17;
  }
  // three points are the last whole number.
  for (let side = coverSide / 2; side >= 3; side /= 2) {
    const from = levels.at(-1), to = new Uint8Array(side * side * 2), row = side * 4;
    for (let i = 0; i < to.length; i++) {
      const at = Math.floor(i / 2 / side) * 2 * row + (i >> 1) % side * 4 + (i & 1);
      to[i] = from[at] + from[at + 2] + from[at + row] + from[at + row + 2] + 2 >> 2;
    }
    levels.push(to);
  }
  return levels;
}

export function groundCover(renderer, held) {
  const side = wide * coverSide, picture = new T.DataTexture(null, side, side, T.RGFormat);
  picture.wrapS = picture.wrapT = T.RepeatWrapping;
  picture.magFilter = T.LinearFilter;
  picture.minFilter = T.LinearMipmapLinearFilter;
  picture.generateMipmaps = true;
  // set the memory aside without a copy of it on the page.
  picture.source.dataReady = false;
  picture.needsUpdate = true;
  renderer.initTexture(picture);
  picture.generateMipmaps = false;
  const blocks = [];
  for (let n = coverSide; n >= 3; n /= 2) blocks.push(new T.DataTexture(null, n, n, T.RGFormat));
  // a coarser copy than these would mix cells that are not neighbours.
  const gl = renderer.getContext();
  renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(picture).__webglTexture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, blocks.length - 1);

  const cells = new Map(), owners = new Map(), waiting = new Set(), at = new T.Vector2();
  // the middle of the cell with the player. nothing is near before the first place.
  const centre = [Infinity, Infinity];
  const turn = (n) => ((n % wide) + wide) % wide, slot = ({ x, z }) => turn(z) * wide + turn(x);
  const near = ({ x, z }) => Math.max(Math.abs(x - cellOf(centre[0])), Math.abs(z - cellOf(centre[1]))) <= beside;
  function write(cell) {
    waiting.delete(cell);
    owners.set(slot(cell), cell);
    coverLevels(cell.bytes).forEach((data, level) => {
      const block = blocks[level], { width } = block.image;
      block.image.data = data;
      renderer.copyTextureToTexture(block, picture, null, at.set(turn(cell.x) * width, turn(cell.z) * width), 0, level);
    });
  }
  return {
    uniforms: { ...held, groundCover: { value: picture }, coverCentre: { value: centre } },
    add({ x, z }, bytes) {
      const cell = { x, z, bytes };
      cells.set(cellKey(x, z), cell);
      if (near(cell)) write(cell);
    },
    remove({ x, z }) {
      const key = cellKey(x, z);
      waiting.delete(cells.get(key));
      cells.delete(key);
    },
    // move the picture along with the player. a jump writes all of it at once, because the first
    // picture of the new place must be right.
    aim(x, z) {
      const [i, j] = [cellOf(x), cellOf(z)], step = Math.max(Math.abs(i - cellOf(centre[0])), Math.abs(j - cellOf(centre[1])));
      if (!step) return;
      centre[0] = (i + 0.5) * cellSize;
      centre[1] = (j + 0.5) * cellSize;
      waiting.clear();
      for (const cell of cells.values()) if (near(cell) && owners.get(slot(cell)) !== cell) waiting.add(cell);
      if (step > 1) waiting.forEach(write);
    },
    // write a few of the cells that wait. true when the picture has changed.
    work() {
      let left = share;
      for (const cell of waiting) if (left > 0) left--, write(cell);
      return left < share;
    },
    dispose: () => picture.dispose(),
  };
}
