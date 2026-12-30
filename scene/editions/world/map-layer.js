import { isFreeway, unnamed } from "./street-name.js";

// the road index uses 560 m cells. keep a margin for segments sampled on
// either side of a cell boundary, then draw each intersecting way just once.
function visibleRoads(index, top, right, bottom, left) {
  const ids = new Set();
  for (let i = Math.floor(top / 560) - 1; i <= Math.floor(bottom / 560) + 1; i++)
    for (let j = Math.floor(right / 560) - 1; j <= Math.floor(left / 560) + 1; j++) {
      const refs = index.chunks.get(i * 4096 + j)?.refs;
      if (refs) for (let n = 0; n < refs.length; n += 2) ids.add(refs[n]);
    }
  return Array.from(ids);
}

// carry a name over short, nearly straight survey segments. split at a
// bend of about nine degrees, or when the run can hold a whole name.
function* straightRuns(line, limit) {
  let start = 0;
  for (let k = 2; k < line.length; k += 2) {
    if (limit && k + 2 < line.length) {
      const x = line[k] - line[start], z = line[k + 1] - line[start + 1];
      const u = line[k + 2] - line[k], v = line[k + 3] - line[k + 1];
      if (x * x + z * z < limit * limit && Math.abs(x * v - z * u) <= 0.16 * (x * u + z * v)) continue;
    }
    yield [start, k];
    start = k;
  }
}

function streetNames(ctx, labels, { w, h, X, Y, scale, pins = [], district }) {
  // reserve the actual destination labels before placing streets and buildings.
  const occupied = pins.map(({ start, end, y }) => ({
      u: (start + end) / 2,
      v: y,
      dx: (end - start) / 2,
      dy: 10,
    })),
    used = new Set(pins.map((p) => p.label?.split(" · ").pop()));
  const limit = used.size + 32;
  if (district) {
    // the downtown tile is painted next. never leave half a name at its edge.
    const [n, e, s, west] = district;
    occupied.push({
      u: (X(west) + X(e)) / 2, v: (Y(n) + Y(s)) / 2,
      dx: (west - e) * scale / 2, dy: (s - n) * scale / 2,
    });
  }
  ctx.font = "500 11px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#edf4f8";
  ctx.strokeStyle = "#101e2dee";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  for (const { name, z, x, angle, length, ink = "#edf4f8" } of labels) {
    if (used.has(name)) continue;
    const u = X(z),
      v = Y(x);
    if (u < 4 || v < 16 || u > w - 4 || v > h - 37) continue;
    const half = ctx.measureText(name).width / 2;
    if (length * scale < half * 1.35) continue;
    const dx = Math.abs(Math.cos(angle)) * half + 14,
      dy = Math.abs(Math.sin(angle)) * half + 12;
    if (u < dx || u > w - dx || v < dy || v > h - dy - 28) continue;
    if (u + dx > w - (h < 275 ? 166 : 64) && v - dy < (h < 275 ? 63 : 192)) continue;
    if (u - dx < 32 && v - dy < 38) continue;
    if (occupied.some((b) => Math.abs(b.u - u) < b.dx + dx && Math.abs(b.v - v) < b.dy + dy)) continue;
    used.add(name);
    occupied.push({ u, v, dx, dy });
    ctx.save();
    ctx.translate(u, v);
    ctx.rotate(angle);
    ctx.fillStyle = ink;
    ctx.strokeText(name, 0, 0);
    ctx.fillText(name, 0, 0);
    ctx.restore();
    if (used.size >= limit) break;
  }
}

// pictures(from, to) gives the pictures from space that are here, each with its bounds, and asks for those
// between the two lines.
export function createMapLayer(data, roads, pictures, { underlay, raised } = {}) {
  // the roads of the city, and then the main roads of the country beyond it.
  function* everywhere() {
    let r = 0;
    for (const road of data.roads) {
      if (r++ === data.own) break;
      yield road;
    }
    yield* data.lines ?? [];
  }
  const [north, east, south, west] = data.bounds;
  const extent = Math.max(west - east, south - north);
  const country = extent > 150000;
  const arterial = data.arterialWidth ?? (country ? 8 : 11);
  let overview, detail;

  // cache the regional overview once. for closer views, batch by road width
  // into a single overscanned tile, replacing it only after a pan or zoom.
  function render(x, z, width, height, scale, whole) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const pen = canvas.getContext("2d");
    const paths = new Map(), expressways = new Map(),
      labels = [];
    if (!whole) {
      roads.neighborhoods?.drawMap?.(pen, x, z, width, height, scale, labels);
      underlay?.(pen, x, z, scale, labels);
    }
    const minor = scale < 0.11 ? (country ? 6.4 : 7) : 0;
    // toronto's local streets are 8.2 m downtown and 9.3 m beyond. fade
    // both in together so the boundary never appears as a blank rectangle.
    const threshold = scale < 0.043 ? 10 : scale < 0.11 ? 7 : 0;
    const minWidth = whole ? arterial : data.arterialWidth ? threshold : minor;
    // the overview shows the main roads of the whole region, also where the country is not here yet.
    const shown = whole ? everywhere() : visibleRoads(roads, x, z - width, x + height, z).map((r) => data.roads.at(r));
    if (raised && !whole) shown.push(...raised);
    for (const road of shown) {
      const size = road[1];
      // a highway belongs on the overview, however narrow each of its two roads is.
      const highway = (data.arterialWidth || (whole && road[3])) && isFreeway(road[0]);
      if (size < minWidth && !highway) continue;
      const name = road[0],
        layer = road[2],
        line = road[4];
      const ink = highway && !whole && scale < 0.2 ? Math.max(size, 3.6 / scale) : size;
      const key = whole ? (data.arterialWidth && highway ? 2 : 1) : layer < 0 ? 0 : Math.round(ink);
      const group = !whole && highway && layer >= 0 ? expressways : paths;
      if (!group.has(key)) group.set(key, new Path2D());
      const path = group.get(key);
      path.moveTo((z - line[1]) * scale, (line[0] - x) * scale);
      for (let k = 2; k < line.length; k += 2)
        path.lineTo((z - line[k + 1]) * scale, (line[k] - x) * scale);
      const named = !whole && name && !unnamed.test(name)
        && (scale >= 0.27 || (data.arterialWidth && !highway && size >= arterial && scale >= 0.09));
      if (named) {
        for (const [a, b] of straightRuns(line, data.arterialWidth ? 118 / scale : 0)) {
          const dx = line[a + 1] - line[b + 1], dy = line[b] - line[a];
          const length = Math.hypot(dx, dy), span = length * scale;
          if (span <= 26) continue;
          const angle = dx < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
          const count = Math.ceil(span / 320);
          for (let j = 0; j < count; j++) {
            const t = (j + 0.5) / count;
            const sx = line[a] + t * dy, sz = line[a + 1] - t * dx;
            if (sx < x || sx > x + height || sz > z || sz < z - width) continue;
            labels.push({ name, x: sx, z: sz, angle, length, priority: size * Math.min(170, span) });
          }
        }
      }
    }
    pen.lineJoin = pen.lineCap = "round";
    const widths = [...paths.keys()].sort((a, b) => a - b);
    if (!whole && scale >= 0.16) {
      pen.strokeStyle = "#102338";
      for (const size of widths) {
        if (!size) continue;
        pen.lineWidth = Math.max(1.4, size * scale) + 2.2;
        pen.stroke(paths.get(size));
      }
    }
    for (const size of widths) {
      if (whole && data.arterialWidth) {
        pen.lineWidth = size === 2 ? 3.3 : 1.35;
        pen.strokeStyle = size === 2 ? "#ffcf83ef" : "#cedeec88";
        pen.stroke(paths.get(size));
        continue;
      }
      pen.lineWidth = whole ? (country ? 3.8 : 2.5) : Math.max(1.1, (size || 5) * scale);
      pen.strokeStyle = whole ? "#ffe2a6a6" : !size ? "#98abba88" : size >= arterial ? "#d1b586" : "#879cae";
      if (!whole && data.arterialWidth && size) {
        // the streets around the downtown survey keep its slate palette.
        // ease in residential streets well after the main roads appear.
        pen.strokeStyle = size >= 10 ? "#9baebf" : "#8396a6";
        if (size < 10) pen.globalAlpha = Math.min(1, 0.25 + (scale - 0.04) * 8);
      }
      pen.setLineDash(size ? [] : [6, 5]);
      pen.stroke(paths.get(size));
      pen.globalAlpha = 1;
    }
    // casing separates a freeway from the crossing streets and ramps.
    pen.setLineDash([]);
    for (const edge of [true, false]) {
      pen.strokeStyle = edge ? "#112336" : "#e3b673";
      for (const [size, path] of expressways) {
        pen.lineWidth = Math.max(3.2, size * scale) + (edge ? 2.2 : 0);
        pen.stroke(path);
      }
    }
    labels.sort((a, b) => b.priority - a.priority);
    return { canvas, x, z, width, height, scale, labels };
  }

  function drawBase(ctx, view) {
    const { w, h, scale, X, Y } = view;
    if (!(scale > 0 && w > 0 && h > 0)) return;
    ctx.save();
    ctx.fillStyle = "#0d2230";
    ctx.fillRect(0, 0, w, h);
    const below = pictures((X(0) - w) / scale, X(0) / scale);
    for (const { image, bounds: [top, right, bottom, left] } of below)
      ctx.drawImage(image, X(left), Y(top), (left - right) * scale, (bottom - top) * scale);
    if (below.length && !underlay) {
      ctx.fillStyle = "rgba(6,21,36," + Math.min(0.75, 0.43 + scale * 1.3) + ")";
      ctx.fillRect(0, 0, w, h);
    }
    let tile;
    if (scale < (data.arterialWidth ? 0.014 : country ? 0.02 : 0.04)) {
      overview ??= render(north, west, west - east, south - north, Math.min(0.0376, (country ? 1850 : 3700) / extent), true);
      tile = overview;
    } else {
      const ratio = Math.min(1.6, 2200 / Math.max(w, h));
      const desired = scale * ratio;
      if (
        !detail ||
        detail.scale < desired * 0.8 ||
        detail.scale > desired * 1.35 ||
        X(detail.z) > 0 ||
        Y(detail.x) > 0 ||
        X(detail.z - detail.width) < w ||
        Y(detail.x + detail.height) < h
      ) {
        const x = (-Y(0) - h * 0.2) / scale,
          z = (X(0) + w * 0.2) / scale;
        detail = render(x, z, (w * 1.4) / scale, (h * 1.4) / scale, desired, false);
      }
      tile = detail;
    }
    ctx.drawImage(
      tile.canvas,
      X(tile.z),
      Y(tile.x),
      (tile.canvas.width * scale) / tile.scale,
      (tile.canvas.height * scale) / tile.scale,
    );
    if (!view.mini && scale >= (data.arterialWidth ? 0.062 : 0.22)) streetNames(ctx, tile.labels, view);
    ctx.restore();
  }
  // more roads have arrived.
  drawBase.renew = () => (detail = undefined);
  return drawBase;
}
