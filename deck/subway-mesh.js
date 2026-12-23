// the platform and train use a small number of static batches. tints include
// the soft falloff from ceiling lights and the occlusion at surface joins.
import * as T from "./three.js";
import { glows } from "./air.js";
import { canvasMap, randomStream } from "./surfaces.js";

export function material(draw, w = 1024, h = 256, extras = {}) {
  const map = draw ? canvasMap(w, h, draw) : null;
  return new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
    map,
    ...extras,
  });
}
export function label(ctx, text, x, y, size, color, width, weight = 600) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y, width);
}
export function grain(ctx, w, h, count, color = "#fff", opacity = 0.17) {
  const r = randomStream(844);
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    ctx.globalAlpha = opacity * r();
    ctx.fillRect(r() * w, r() * h, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;
}
export function linear(ctx, x, y, colors) {
  const g = ctx.createLinearGradient(0, 0, x, y);
  colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
  return g;
}

// a vector reconstruction of the familiar winged platform sign.
export function crest(c, w, h) {
  c.save();
  c.scale(w / 300, h / 128);
  c.beginPath();
  for (const [x, y] of [
    [12, 68],
    [87, 68],
    [82, 53],
    [105, 53],
    [89, 10],
    [211, 10],
    [195, 53],
    [218, 53],
    [213, 68],
    [288, 68],
    [266, 97],
    [195, 97],
    [170, 119],
    [130, 119],
    [105, 97],
    [34, 97],
  ])
    c.lineTo(x, y);
  c.closePath();
  c.strokeStyle = "#551927";
  c.lineWidth = 7;
  c.stroke();
  c.fillStyle = "#cd1630";
  c.fill();
  c.strokeStyle = "white";
  c.lineWidth = 4;
  c.stroke();
  c.beginPath();
  c.moveTo(105, 53);
  c.lineTo(130, 119);
  c.moveTo(195, 53);
  c.lineTo(170, 119);
  c.stroke();
  label(c, "TTC", 150, 56, 50, "white", 82, 800);
  c.restore();
}

export function batch(root, plain) {
  const groups = new Map();
  const tint = new T.Color();
  function quad(a, b, c, d, color = 0xffffff, mat = plain, u = 1, v = 1, low = 1, high = 1) {
    let g = groups.get(mat);
    if (!g) {
      g = { p: [], c: [], i: [], uv: [] };
      groups.set(mat, g);
    }
    const n = g.p.length / 3;
    g.p.push(...a, ...b, ...c, ...d);
    g.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
    tint.set(color);
    const { r, g: green, b: blue } = tint;
    for (const k of [low, low, high, high]) g.c.push(r * k, green * k, blue * k);
    if (Array.isArray(u)) {
      const [s, t, du, dv] = u;
      g.uv.push(s, t + dv, s + du, t + dv, s + du, t, s, t);
    } else g.uv.push(0, v, u, v, u, 0, 0, 0);
  }
  function face(x, y, z, w, h, color, mat, axis = "z", u = 1, v = 1, low = 1, high = 1) {
    const a = w / 2,
      b = h / 2;
    if (axis === "y")
      quad(
        [x - a, y, z + b],
        [x + a, y, z + b],
        [x + a, y, z - b],
        [x - a, y, z - b],
        color,
        mat,
        u,
        v,
        low,
        high,
      );
    else if (axis === "x" || axis === "-x") {
      const t = axis === "x" ? -a : a;
      quad(
        [x, y - b, z - t],
        [x, y - b, z + t],
        [x, y + b, z + t],
        [x, y + b, z - t],
        color,
        mat,
        u,
        v,
        low,
        high,
      );
    } else
      quad(
        [x - a, y - b, z],
        [x + a, y - b, z],
        [x + a, y + b, z],
        [x - a, y + b, z],
        color,
        mat,
        u,
        v,
        low,
        high,
      );
  }
  function box(x, y, z, w, h, d, color = 0xffffff, mat = plain) {
    const u = w / 2,
      v = h / 2,
      t = d / 2;
    face(x, y, z + t, w, h, color, mat, "z", 1, 1, 0.72, 0.95);
    face(x, y, z - t, w, h, color, mat, "z", 1, 1, 0.54, 0.92);
    face(x + u, y, z, d, h, color, mat, "x", 1, 1, 0.5, 0.81);
    face(x - u, y, z, d, h, color, mat, "-x", 1, 1, 0.72, 1);
    face(x, y + v, z, w, d, color, mat, "y");
    face(x, y - v, z, w, d, color, mat, "y", 1, 1, 0.38, 0.5);
  }
  // cylinders along any axis, for handrails, lights and conduit.
  function tube(from, to, r, color, segments = 8) {
    const start = new T.Vector3(...from),
      end = new T.Vector3(...to);
    const dir = end.clone().sub(start).normalize();
    const side = new T.Vector3(0, 1, 0);
    if (Math.abs(dir.y) > 0.9) side.set(1, 0, 0);
    side.cross(dir).normalize();
    const top = dir.clone().cross(side);
    function point(p, i) {
      const a = (i * 2 * Math.PI) / segments;
      return p
        .clone()
        .addScaledVector(side, r * Math.cos(a))
        .addScaledVector(top, r * Math.sin(a))
        .toArray();
    }
    for (let i = 0; i < segments; i++) {
      const shade = 0.46 + 0.53 * Math.cos((i / segments - 0.15) * Math.PI) ** 4;
      quad(
        point(start, i),
        point(start, i + 1),
        point(end, i + 1),
        point(end, i),
        color,
        plain,
        1,
        1,
        shade,
        shade,
      );
    }
  }
  function finish() {
    for (const [mat, g] of groups) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.Float32BufferAttribute(g.p, 3));
      geometry.setAttribute("color", new T.Float32BufferAttribute(g.c, 3));
      geometry.setAttribute("uv", new T.Float32BufferAttribute(g.uv, 2));
      geometry.setIndex(g.i);
      root.add(new T.Mesh(geometry, mat));
    }
    groups.clear();
  }
  return { quad, face, box, tube, finish };
}
export function lightPool(color = "#fff", strength = 0.55, bright = true) {
  const pool = material(
    (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    },
    128,
    128,
    {
      transparent: true,
      opacity: strength,
      depthWrite: false,
      ...(bright ? { blending: T.AdditiveBlending } : {}),
    },
  );
  return bright ? glows(pool) : pool;
}
export function disposeGroup(group) {
  const materials = new Set(),
    geometries = new Set();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    materials.add(mesh.material);
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) {
    m.map?.dispose();
    m.dispose();
  }
  group.removeFromParent();
}
