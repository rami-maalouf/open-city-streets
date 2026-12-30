import { footprint } from "./ground.js";
import { cell, key } from "./shared.js";

// draw just the blocks visible in the cached street tile. use the same
// corners as the driving simulation, including at the edges of town.
function buildings(ctx, roads, n, e, s, w) {
  ctx.beginPath();
  for (let i = cell(n) - 1; i <= cell(s) + 1; i++)
    for (let j = cell(e) - 1; j <= cell(w) + 1; j++) {
      const chunk = roads.chunks.get(key(i, j));
      if (!chunk) continue;
      for (const [x, z, width, depth, , angle] of chunk.blocks) {
        const pad = (width + depth) * 0.5;
        if (x < n - pad || x > s + pad || z < e - pad || z > w + pad) continue;
        const corners = footprint(x, z, width, depth, angle);
        ctx.moveTo(-corners[0][1], corners[0][0]);
        for (let k = 1; k < 4; k++) ctx.lineTo(-corners[k][1], corners[k][0]);
        ctx.closePath();
      }
    }
  ctx.fillStyle = "#2f4355";
  ctx.fill();
}

// the park and river file is split into 4 km squares. only trace outlines
// in view, with the water drawn first because we paint behind the streets.
const size = 4096;
function trace(tile, i, j) {
  const labels = [];
  const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
  for (const line of tile) {
    const [type, name] = line, path = paths[type];
    let x = i * size, z = j * size, top = Infinity, bottom = -Infinity, left = -Infinity, right = Infinity;
    for (let k = 2; k < line.length; k += 2) {
      x += 2 * line[k];
      z += 2 * line[k + 1];
      if (k === 2) path.moveTo(-z, x);
      else path.lineTo(-z, x);
      if (name) {
        top = Math.min(top, x);
        bottom = Math.max(bottom, x);
        left = Math.max(left, z);
        right = Math.min(right, z);
      }
    }
    if (type !== 3) path.closePath();
    if (name) labels.push({
      name, x: (top + bottom) / 2, z: (left + right) / 2,
      angle: 0, length: left - right, priority: 1050, ink: type === 2 ? "#a9d3de" : "#afd7ba",
    });
  }
  return { paths, labels };
}

function landscape(ctx, tiles, cache, n, e, s, w, labels) {
  const water = "#174968";
  const visible = [];
  for (let i = Math.floor(n / size); i <= Math.floor(s / size); i++)
    for (let j = Math.floor(e / size); j <= Math.floor(w / size); j++) {
      const tile = tiles[i + "," + j];
      if (!tile) continue;
      if (!cache.has(tile)) {
        if (cache.size >= 256) cache.delete(cache.keys().next().value);
        cache.set(tile, trace(tile, i, j));
      }
      const entry = cache.get(tile);
      visible.push(entry.paths);
      labels.push(...entry.labels);
    }
  ctx.strokeStyle = water;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.lineWidth = 11;
  for (const paths of visible) ctx.stroke(paths[3]);
  ctx.fillStyle = water;
  for (const paths of visible) ctx.fill(paths[2]);
  ctx.fillStyle = "#244b43";
  for (const paths of visible) ctx.fill(paths[1]);
  ctx.fillStyle = "#203f3d";
  for (const paths of visible) ctx.fill(paths[0]);
}

export function cartography({ coast, bounds }, roads) {
  const lake = new Path2D();
  for (const ring of coast) {
    lake.moveTo(-ring[1], ring[0]);
    for (let i = 2; i < ring.length; i += 2) lake.lineTo(-ring[i + 1], ring[i]);
    lake.closePath();
  }
  const cache = new Map();
  let parks;
  function draw(ctx, n, w, scale, labels) {
    const s = n + ctx.canvas.height / scale, e = w - ctx.canvas.width / scale;
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    ctx.setTransform(scale, 0, 0, scale, w * scale, -n * scale);
    const [north, east, south, west] = bounds;
    ctx.beginPath();
    ctx.rect(-west, north, west - east, south - north);
    ctx.clip();
    if (scale >= 0.11) buildings(ctx, roads, n, e, s, w);
    ctx.fillStyle = "#174968";
    ctx.fill(lake, "evenodd");
    if (parks && scale >= 0.027) {
      landscape(ctx, parks, cache, n, e, s, w, labels);
      ctx.fillStyle = "#142334";
      ctx.fillRect(-west, north, west - east, south - north);
    }
    ctx.restore();
  }
  return { draw, install(tiles) { parks = tiles; } };
}
