// the shadows that hills throw over the land. they are longer than any tile, so the worker
// finds them on a picture of the heights: it walks once away from the sun and carries the
// upper edge of the shadow with it.
export const shadeSize = 1024,
  // a square of this many tiles of this level around the eye. a second picture holds the whole land.
  shadeTiles = 8,
  shadeLevel = 2;
// how many metres above the ground the edge of a shadow still fits into a byte.
const range = 64;

// `heights` is a square, row by row from the north-west, `pitch` the metres between two rows and
// two columns, and `sun` the way to the sun: south, up and west. `enter` gives the edge of the
// shadow that comes in from outside. the answer is that edge at every sample, in metres.
export function shadowEdge(heights, size, pitch, [south, up, west], enter = () => -1e4) {
  const down = south / pitch[0],
    across = -west / pitch[1],
    rows = Math.abs(down) >= Math.abs(across);
  // one step moves by one line towards the sun, and a little to the side.
  const main = rows ? down : across,
    slide = (rows ? across : down) / Math.abs(main),
    sink = up / Math.abs(main);
  const line = rows ? size : 1,
    next = rows ? 1 : size;
  const edge = new Float32Array(size * size);
  let last = new Float32Array(size),
    now = new Float32Array(size);
  for (let n = 0; n < size; n++) {
    const a = main > 0 ? size - 1 - n : n;
    for (let b = 0; b < size; b++) {
      const k = a * line + b * next,
        from = b + slide,
        c = Math.floor(from);
      const high = n && c >= 0 && c + 1 < size ? last[c] + (last[c + 1] - last[c]) * (from - c) - sink : rows ? enter(a, b) : enter(b, a);
      edge[k] = high;
      now[b] = Math.max(high, heights[k]);
    }
    [last, now] = [now, last];
  }
  return edge;
}

// half a byte is the ground itself, more lies in the shadow.
export function shadeBytes(edge, heights) {
  return Uint8Array.from(edge, (high, k) => Math.max(0, Math.min(255, 128 + ((high - heights[k]) * 128) / range)));
}

export const hillShade = `
  uniform highp sampler2DArray hills;
  // the corner of each picture, and one over its length.
  uniform vec4 hillsNear, hillsAll;
  // the share of the sun that comes over the hills.
  float overHills(vec3 world) {
    vec3 at = vec3(vec2(world.x - hillsNear.x, hillsNear.y - world.z) * hillsNear.zw, 0.);
    if (at.xy != clamp(at.xy, .01, .99)) at = vec3(vec2(world.x - hillsAll.x, hillsAll.y - world.z) * hillsAll.zw, 1.);
    return 1. - smoothstep(.46, .58, textureLod(hills, at.yxz, 0.).r);
  }`;
