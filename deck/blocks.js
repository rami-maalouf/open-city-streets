// draw only the blocks of the city that a view can see, and give the far ones fewer
// triangles.
//
// the scenery around the player shares one set of buffers, see deck/arena.js, and three.js
// draws or skips a whole mesh. here one mesh stands for each material, and a view is a list
// of ranges in the index buffer. so a material stays a single draw with a single shader. the
// files also hold coarser copies of every block, see scene/pack/levels.mjs. each copy knows
// how far its surface may stray, and is drawn when that is less than a pixel.
import { levelErrors, parapet } from "./cells.js";
import { Matrix4, Mesh } from "./three.js";

export const blockSize = 256;

// neighbours in this order are mostly neighbours in the city, so the visible
// blocks form a few long ranges.
export function blockOrder(x, z) {
  let order = 0;
  for (let bit = 0; bit < 13; bit++)
    order += ((x + 4096) >> bit & 1) * 4 ** bit * 2 + ((z + 4096) >> bit & 1) * 4 ** bit;
  return order;
}

// keep complete faces together. a triangle crossing a boundary still
// contributes all three vertices to the bounds of its block.
export function sortBlocks(p, source) {
  const blocks = new Map(), owner = new Array(source.length / 3);
  for (let i = 0; i < source.length; i += 3) {
    const a = source[i] * 3, b = source[i + 1] * 3, c = source[i + 2] * 3;
    const order = blockOrder(Math.floor((p[a] + p[b] + p[c]) / 3 / blockSize),
      Math.floor((p[a + 2] + p[b + 2] + p[c + 2]) / 3 / blockSize));
    let block = blocks.get(order);
    if (!block) blocks.set(order, block = { order, count: 0, box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] });
    owner[i / 3] = block;
    block.count += 3;
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) {
      block.box[k] = Math.min(block.box[k], p[v + k]);
      block.box[k + 3] = Math.max(block.box[k + 3], p[v + k]);
    }
  }
  const sorted = [...blocks.values()].sort((a, b) => a.order - b.order);
  let start = 0;
  for (const block of sorted) {
    block.next = start;
    start += block.count;
  }
  const index = new source.constructor(source.length);
  for (let i = 0; i < source.length; i += 3) {
    const block = owner[i / 3];
    for (let k = 0; k < 3; k++) index[block.next++] = source[i + k];
  }
  return { index, boxes: sorted.map(b => b.box), counts: [sorted.map(b => b.count)], errors: [0] };
}

// the starts are places in the index buffer, in bytes.
export const rangeList = () => ({ starts: new Int32Array(32), counts: new Int32Array(32), length: 0 });

// blocks next to each other in the index buffer become one range.
export function addRange(list, start, count) {
  const last = list.length - 1;
  if (last >= 0 && list.starts[last] + list.counts[last] * 4 === start) {
    list.counts[last] += count;
    return;
  }
  if (list.length === list.starts.length) for (const key of ["starts", "counts"]) {
    const longer = new Int32Array(list.length * 2);
    longer.set(list[key]);
    list[key] = longer;
  }
  list.starts[list.length] = start;
  list.counts[list.length++] = count;
}

// the six sides of a view: how much deeper a point comes to lie with each metre along the three axes, and the depth
// in the middle of the world. a view asks about hundreds of boxes, so it works its sides out once.
export function sidesOf(m, sides = new Float64Array(24)) {
  for (let side = 0; side < 6; side++) {
    const row = side >> 1, sign = side & 1 ? -1 : 1;
    for (let k = 0; k < 4; k++) sides[4 * side + k] = m[4 * k + 3] + sign * m[4 * k + row];
  }
  return sides;
}
function outside(sides, box, at) {
  for (let i = 0; i < 24; i += 4) {
    const x = sides[i], y = sides[i + 1], z = sides[i + 2];
    if (x * box[at + (x > 0 ? 3 : 0)] + y * box[at + (y > 0 ? 4 : 1)] + z * box[at + (z > 0 ? 5 : 2)] + sides[i + 3] < 0) return true;
  }
  return false;
}
// 0 when a box lies outside one side of the view, 2 when it lies inside all of them.
export function sight(sides, box, at) {
  if (outside(sides, box, at)) return 0;
  for (let i = 0; i < 24; i += 4) {
    const x = sides[i], y = sides[i + 1], z = sides[i + 2];
    if (x * box[at + (x > 0 ? 0 : 3)] + y * box[at + (y > 0 ? 1 : 4)] + z * box[at + (z > 0 ? 2 : 5)] + sides[i + 3] < 0) return 1;
  }
  return 2;
}

// the nearest depth of a block gives the size of a pixel there. the first blocks hold walls
// that face outward. where a parapet is smaller than a pixel, nothing shows their inner side,
// so those go into the far ranges.
export function chooseBlocks({ blocks, outward, box, total, first, ranges }, m, scale, whole, near, far, sides = sidesOf(m)) {
  const levels = total.length / blocks, x = m[3], y = m[7], z = m[11];
  for (let i = 0, b = 0; i < blocks; i++, b += 6) {
    if (!whole && outside(sides, box, b)) continue;
    const depth = m[15] + x * box[b + (x < 0 ? 3 : 0)] + y * box[b + (y < 0 ? 4 : 1)] + z * box[b + (z < 0 ? 5 : 2)];
    let level = levels - 1;
    // minus one stands for a level that would save too little.
    while (level && (levelErrors[level] * scale > depth || total[level * blocks + i] < 0)) level--;
    const at = level * blocks + i, list = i < outward && parapet * scale < depth ? far : near;
    for (let r = first[at]; r < first[at + 1]; r++) addRange(list, ranges[r * 2] * 4, ranges[r * 2 + 1]);
  }
}

// one way to look at the city: the ranges to draw for each material. files are the resident
// ones, nearest first, with a version that grows when they change. two materials may share a
// list, and one without a list is not drawn.
export function cityView(files, lists) {
  const clip = new Matrix4(), last = new Float64Array(17).fill(NaN), sides = new Float64Array(24);
  let version;
  return (camera, scale) => {
    const m = clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    if (version === files.version && last[16] === scale && m.every((n, i) => n === last[i])) return;
    last.set(m);
    last[16] = scale;
    version = files.version;
    for (const list of lists) if (list) list.near.length = list.far.length = 0;
    sidesOf(m, sides);
    for (const { box, parts } of files.list) {
      const seen = sight(sides, box, 0);
      if (!seen) continue;
      for (const part of parts) {
        const list = lists[part.id];
        if (list) chooseBlocks(part, m, scale, seen === 2, list.near, list.far, sides);
      }
    }
  };
}

// three.js draws the first range itself. the rest follow with the same program, buffers and
// uniforms still bound, so they cost next to nothing.
export function firstRange(geometry, { starts, counts, length }) {
  geometry.setDrawRange(length && starts[0] / 4, length && counts[0]);
}
export function drawRanges(renderer, { starts, counts, length }, first) {
  if (length <= first) return;
  const gl = renderer.getContext(), many = renderer.extensions.get("WEBGL_multi_draw");
  let total = 0;
  for (let i = first; i < length; i++) {
    total += counts[i];
    if (!many) gl.drawElements(gl.TRIANGLES, counts[i], gl.UNSIGNED_INT, starts[i]);
  }
  many?.multiDrawElementsWEBGL(gl.TRIANGLES, counts, first, gl.UNSIGNED_INT, starts, first, length - first);
  renderer.info.update(total, gl.TRIANGLES, 1);
}

// one draw of the listed ranges. choose fills the list for the camera at hand.
export function rangeMesh(geometry, material, list, choose) {
  const mesh = new Mesh(geometry, material);
  mesh.matrixAutoUpdate = mesh.frustumCulled = false;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    choose(camera);
    firstRange(geometry, list);
  };
  mesh.onAfterRender = (renderer) => {
    drawRanges(renderer, list, 1);
    geometry.setDrawRange(0, 0);
  };
  return mesh;
}
