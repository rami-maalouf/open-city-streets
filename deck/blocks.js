// draw only the blocks of a large mesh that the camera can see, and give the far
// ones fewer triangles.
//
// a city is one mesh per material, and three.js draws or skips a whole mesh. here
// the index buffer is sorted by city block. each frame picks the ranges to draw,
// so a material stays a single object with a single shader and vertex buffer. the
// hosted build adds coarser copies of every block to the same index buffer. each
// copy knows how far its surface may stray, and is drawn when that is less than
// a pixel. see hosting/scenery-levels.mjs.
import { DoubleSide, Matrix4 } from "./three.js";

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

// the original triangles come first. anything else that reads or draws the mesh
// must stop where they do.
export function showDetail(geometry) {
  const { blocks } = geometry.userData;
  if (blocks) geometry.setDrawRange(0, blocks.counts[0].reduce((sum, n) => sum + n, 0));
}

const clip = new Matrix4();

const list = size => ({ starts: new Int32Array(size), counts: new Int32Array(size), length: 0 });

// blocks next to each other in the index buffer become one range.
function add(ranges, start, count) {
  const last = ranges.length - 1;
  if (last >= 0 && ranges.starts[last] + ranges.counts[last] === start) ranges.counts[last] += count;
  else {
    ranges.starts[ranges.length] = start;
    ranges.counts[ranges.length++] = count;
  }
}

// a block is out of sight when its box lies outside one side of the view. its
// nearest depth gives the size of a pixel there. the first blocks hold walls that
// face outward. where a parapet is smaller than a pixel, nothing shows their inner
// side, so those go into the far ranges.
export function visibleRanges({ box, starts, counts, errors, parapet, outward }, m, scale, near, far) {
  near.length = far.length = 0;
  for (let i = 0, b = 0; i < starts[0].length; i++, b += 6) {
    let seen = true, depth = m[15];
    for (let k = 0; k < 3; k++) depth += Math.min(m[4 * k + 3] * box[b + k], m[4 * k + 3] * box[b + k + 3]);
    for (let side = 0; seen && side < 6; side++) {
      const row = side >> 1, sign = side & 1 ? -1 : 1;
      let reach = m[15] + sign * m[12 + row];
      for (let k = 0; k < 3; k++) {
        const slope = m[4 * k + 3] + sign * m[4 * k + row];
        reach += slope * box[b + k + (slope > 0 ? 3 : 0)];
      }
      seen = reach >= 0;
    }
    if (!seen) continue;
    let level = errors.length - 1;
    // minus one stands for a level that would save too little.
    while (level && (errors[level] * scale > depth || counts[level][i] < 0)) level--;
    if (counts[level][i]) add(i < outward && parapet * scale < depth ? far : near, starts[level][i], counts[level][i]);
  }
}

function drawRanges(renderer, geometry, { starts, counts, length }, first) {
  if (length <= first) return;
  const gl = renderer.getContext(), bytes = geometry.index.array.BYTES_PER_ELEMENT;
  const type = bytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
  const many = renderer.extensions.get("WEBGL_multi_draw");
  let total = 0;
  for (let i = first; i < length; i++) {
    total += counts[i];
    starts[i] *= bytes;
    if (!many) gl.drawElements(gl.TRIANGLES, counts[i], type, starts[i]);
  }
  many?.multiDrawElementsWEBGL(gl.TRIANGLES, counts, first, type, starts, first, length - first);
  renderer.info.update(total, gl.TRIANGLES, 1);
}

export function drawBlocks(mesh, { boxes, counts, errors, parapet = 0, outward = 0 }) {
  const { geometry, material } = mesh;
  const { start: first, count: all } = geometry.drawRange;
  let start = 0;
  const starts = counts.map(level => level.map(count => (start += Math.max(0, count)) - count));
  const blocks = { box: new Float32Array(boxes.flat()), starts, counts, errors, parapet, outward };
  // any other material already leaves one side out.
  if (material.side !== DoubleSide) blocks.outward = 0;
  const near = list(boxes.length), far = list(boxes.length);
  function choose(camera, scale) {
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    visibleRanges(blocks, clip.elements, scale, near, far);
    geometry.setDrawRange(near.length && near.starts[0], near.length && near.counts[0]);
  }
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const target = renderer.getRenderTarget();
    const height = target ? target.viewport.w : renderer.domElement.height;
    choose(camera, camera.projectionMatrix.elements[5] * height / 2);
  };
  // the sun only reaches a few streets around the player. keep them exact.
  mesh.onBeforeShadow = (renderer, object, camera, sun) => choose(sun, Infinity);
  // three.js draws the first range itself. the rest follow with the same program,
  // buffers and uniforms still bound, so they cost next to nothing.
  mesh.onAfterRender = mesh.onAfterShadow = renderer => {
    drawRanges(renderer, geometry, near, 1);
    if (far.length) {
      const { CULL_FACE } = renderer.getContext();
      renderer.state.enable(CULL_FACE);
      drawRanges(renderer, geometry, far, 0);
      renderer.state.disable(CULL_FACE);
    }
    geometry.setDrawRange(first, all);
  };
}
