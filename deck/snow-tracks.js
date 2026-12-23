// each lane leaves two broad tracks. match the lane count in the street markings.
import { line as pointsOf } from "./life-file.js";
import * as T from "./three.js";

export function wheelPaths({ points, width, one }) {
  const lanes = one ? Math.max(1, Math.round(width / 3.6)) : width > 13 ? 4 : 2;
  const paths = [];
  for (let lane = 0; lane < lanes; lane++) {
    const centre = width * ((lane + 0.5) / lanes - 0.5);
    for (const tyre of [-0.79, 0.79]) {
      const path = [];
      for (let i = 0; i < points.length; i++) {
        const [x, z] = points[i];
        const a = points[Math.max(i - 1, 0)],
          b = points[Math.min(i + 1, points.length - 1)];
        const dx = b[0] - a[0],
          dz = b[1] - a[1];
        const scale = (centre + tyre) / (Math.hypot(dx, dz) || 1);
        path.push([x - dz * scale, z + dx * scale]);
      }
      paths.push(path);
    }
  }
  return paths;
}

// only the nearby patch of snow needs wheel detail. recenter on a pixel-aligned
// grid so a stationary set of grooves will not swim beneath a moving car.
const span = 128;
function laneIndex(life) {
  const radius = span / 2 + 16;
  let left, top, version;
  const segments = [];
  return (x, z) => {
    const u = Math.floor(x / 64) * 64, v = Math.floor(z / 64) * 64;
    if (left === u && top === v && version === life.version) return segments;
    left = u;
    top = v;
    version = life.version;
    segments.length = 0;
    // the tyres beside a centre line may reach into this tile from the next cell.
    const wide = radius + 32;
    for (const { streets } of life.over(u - wide, v - wide, u + 64 + wide, v + 64 + wide)) {
      for (let i = 0; i < (streets?.count ?? 0); i++) {
        const width = streets.width[i], pad = width / 2 + 0.79 + radius;
        const [x0, z0, x1, z1] = streets.box.subarray(i * 4, i * 4 + 4);
        if (x1 + pad < u || x0 - pad >= u + 64 || z1 + pad < v || z0 - pad >= v + 64) continue;
        for (const points of wheelPaths({ points: pointsOf(streets, i), width, one: streets.one[i] })) {
          for (let k = 1; k < points.length; k++) {
            const [a, c] = points[k - 1], [d, e] = points[k];
            if (Math.max(a, d) + radius >= u && Math.min(a, d) - radius < u + 64 &&
                Math.max(c, e) + radius >= v && Math.min(c, e) - radius < v + 64)
              segments.push([a, c, d, e]);
          }
        }
      }
    }
    return segments;
  };
}

export function snowTracks(life, size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { alpha: false });
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.generateMipmaps = false;
  map.minFilter = map.magFilter;
  const origin = new T.Vector2();
  const lanes = laneIndex(life);
  let last,
    drawn,
    dirty = false,
    blank = true,
    elapsed = 0;
  const prints = [];
  const zoom = size / span;
  function line(width, color) {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  function redraw(x, z) {
    origin.set(Math.round(x / 16) * 16 - span / 2, Math.round(z / 16) * 16 - span / 2);
    ctx.setTransform(zoom, 0, 0, zoom, -origin.x * zoom, -origin.y * zoom);
    ctx.fillStyle = "black";
    ctx.fillRect(origin.x, origin.y, span, span);
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const [a, b, c, d] of lanes(x, z)) {
      ctx.moveTo(a, b);
      ctx.lineTo(c, d);
    }
    line(1.52, "#290000");
    line(1.04, "#570000");
    line(0.73, "#930000");
    line(0.45, "#bd0000");
    ctx.beginPath();
    for (const side of [-0.8, 0.8]) {
      for (const { u, v, dx, dz, start } of prints) {
        const a = u + dx * side,
          b = v + dz * side;
        if (start) ctx.moveTo(a, b);
        else ctx.lineTo(a, b);
      }
    }
    // use a brighter mask for fresh tracks, even where they cross old ones.
    ctx.globalCompositeOperation = "lighten";
    line(0.55, "#00ab00");
    line(0.33, "#00ff00");
    ctx.globalCompositeOperation = "source-over";
    map.needsUpdate = true;
    drawn = life.version;
    elapsed = 0;
    dirty = blank = false;
  }
  function update(camera, pose, dt) {
    elapsed += dt;
    const { x, z } = camera.position;

    if (pose && !pose.walking && !pose.spectating) {
      const dx = Math.cos(pose.carHeading),
        dz = Math.sin(pose.carHeading);
      const u = pose.carX - 1.38 * dz,
        v = pose.carZ + 1.38 * dx;
      const distance = last ? Math.hypot(u - last.u, v - last.v) : Infinity;
      if (distance > 0.31) {
        last = { u, v, dx, dz, start: distance > 5 };
        prints.push(last);
        if (prints.length > 320) prints.shift();
        dirty = true;
      }
    } else last = null;
    if (
      blank ||
      Math.abs(x - origin.x - span / 2) > 13 ||
      Math.abs(z - origin.y - span / 2) > 13 ||
      // the street may arrive after the snow.
      ((dirty || drawn !== life.version) && elapsed > 0.095)
    )
      redraw(x, z);
  }
  return {
    map,
    origin,
    span,
    update,
    reset() {
      prints.length = 0;
      last = null;
      blank = true;
    },
  };
}
