// one small block for the simulation, from the same survey the renderer uses.
// a road crossing a chunk appears in several lists. count each segment once.
import { cellSize } from "../cells.js";
import { extraWidth, reachOf, taperCuts } from "../street-map.js";
import { block, cell, key } from "./shared.js";

function outline(line) {
  const points = [];
  for (let i = 0; i < line.length; i += 2) points.push([line[i], line[i + 1]]);
  return points;
}

const cm = (value) => Math.round(value * 100) / 100;

// the simulation accepts constant-width segments. add a strip whose outside
// follows the kerb and whose inside always overlaps the original road.
function widen(roads, [a, b, c, d, half], extra) {
  const length = Math.hypot(c - a, d - b), u = (c - a) / length, v = (d - b) / length;
  for (const side of [-1, 1]) {
    const code = extra[+(side > 0)];
    if (!code) continue;
    const radius = reachOf(code) / 2;
    let last;
    for (const s of taperCuts(code, length)) {
      const q = side * (half + extraWidth(code, s, length) - radius);
      const x = cm(a + u * s - v * q), z = cm(b + v * s + u * q);
      if (last && (x !== last[0] || z !== last[1])) roads.push([...last, x, z, radius]);
      last = [x, z];
    }
  }
}

export function footprint(x, z, w, d, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return [
    [-w, -d],
    [w, -d],
    [w, d],
    [-w, d],
  ].map(([a, b]) => [cm(x + (a * c - b * s) / 2), cm(z + (a * s + b * c) / 2)]);
}

export function groundPlan(data, index) {
  // the detailed buildings keep their own footprints and open courtyards.
  const walls = new Map();
  function wall(ring) {
    const face = outline(ring);
    const xs = face.map(([x]) => x),
      zs = face.map(([, z]) => z);
    const low = (v) => Math.floor((Math.min(...v) - 5) / cellSize);
    const high = (v) => Math.floor((Math.max(...v) + 5) / cellSize);
    for (let i = low(xs); i <= high(xs); i++)
      for (let j = low(zs); j <= high(zs); j++) {
        const id = key(i, j);
        if (!walls.has(id)) walls.set(id, []);
        walls.get(id).push(face);
      }
  }
  for (const campus of data.campuses) campus.walls.forEach(wall);
  for (const centre of data.centres ?? []) {
    // only courtyards need separate triangulated collision faces.
    centre.walls.forEach(wall);
    for (const [, , , , , volumes] of centre.buildings)
      for (const [, rings] of volumes) if (rings.length === 1) wall(rings[0]);
  }
  return (i, j) => {
    const x = i * cellSize,
      z = j * cellSize,
      u = x + cellSize,
      v = z + cellSize;
    const faces = [...(walls.get(key(i, j)) ?? []), ...(data.water[i + "," + j] ?? []).map(outline)];
    const roads = [],
      seen = new Set();
    const overlaps = (a, b, c, d, r) => !(a > u + r || b > v + r || c < x - r || d < z - r);
    // a building can straddle a cell edge. its centre is at most 283 m away.
    for (let a = cell(x) - 1; a <= cell(u) + 1; a++)
      for (let b = cell(z) - 1; b <= cell(v) + 1; b++) {
        const chunk = index.chunks.get(key(a, b));
        if (!chunk) continue;
        for (const [sx, sz, w, d, , angle] of chunk.blocks)
          if (overlaps(sx, sz, sx, sz, 5 + Math.hypot(w, d) / 2)) faces.push(footprint(sx, sz, w, d, angle));
        const { refs } = chunk;
        for (let t = 0; t < refs.length; t += 2) {
          const r = refs[t],
            k = refs[t + 1],
            id = r * 65536 + k;
          if (seen.has(id)) continue;
          seen.add(id);
          const [, width, , , p] = data.roads.at(r);
          const [ax, az, bx, bz] = [p[k], p[k + 1], p[k + 2], p[k + 3]];
          const half = width / 2, joint = index.pavement(r, k);
          if (overlaps(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), half + 5 + (joint?.reach ?? 0))) {
            const piece = [ax, az, bx, bz, half];
            roads.push(piece);
            if (joint?.reach) widen(roads, piece, joint.extra);
          }
        }
      }
    return { faces, parks: [], obstacles: [], props: [], parking: [], roads };
  };
}

export function cells(data, index, height) {
  const plan = groundPlan(data, index);
  return (i, j) => {
    const x = i * cellSize,
      z = j * cellSize;
    const streets = block(i, j, plan(i, j));
    // the eastern edge first. the last sample is the next cell's first.
    const bytes = new Uint8Array(streets.length + 50);
    bytes.set(streets);
    const view = new DataView(bytes.buffer, streets.length);
    for (let a = 0; a <= 4; a++)
      for (let b = 0; b <= 4; b++)
        view.setInt16((a * 5 + b) * 2, Math.round(10 * height(x + a * data.step, z + b * data.step)), true);
    if (bytes.toBase64) return bytes.toBase64();
    let text = "";
    for (let k = 0; k < bytes.length; k += 8192) text += String.fromCharCode(...bytes.subarray(k, k + 8192));
    return btoa(text);
  };
}
