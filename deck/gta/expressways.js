import * as T from "../three.js";
import { kinds } from "../lamps.js";
import { through } from "./through.js";

// the regional layer covers the same lanes at wider zoom levels. draw them
// over the streets in the higher resolution city tiles and in the minimap.
const spans = [];
for (const { points } of through) {
  for (let i = 0; i < points.length - 1; i += 64) {
    const path = points.slice(i, i + 65);
    const xs = path.map(([x]) => x), zs = path.map(([, z]) => z);
    spans.push({ path, north: Math.min(...xs), south: Math.max(...xs), east: Math.min(...zs), west: Math.max(...zs) });
  }
}

export function drawExpressways(c, { X, Y, scale, w, h }) {
  const width = Math.max(3.2, 10.7 * scale), pad = width + 2.2;
  c.beginPath();
  let visible = false;
  for (const { path, north, south, east, west } of spans) {
    if (X(west) > w + pad || X(east) < -pad || Y(north) > h + pad || Y(south) < -pad) continue;
    visible = true;
    c.moveTo(X(path[0][1]), Y(path[0][0]));
    for (let i = 1; i < path.length; i++) c.lineTo(X(path[i][1]), Y(path[i][0]));
  }
  if (!visible) return;
  c.save();
  // continue the regional paint across the join without capping it in ink.
  c.lineJoin = "round";
  c.lineCap = "butt";
  c.lineWidth = width + 2.2;
  c.strokeStyle = "#112336";
  c.stroke();
  c.lineCap = "round";
  c.lineWidth = width;
  c.strokeStyle = "#e3b673";
  c.stroke();
  c.restore();
}

// sections face along the road. positive offsets are to the driver's right.
function sections(points) {
  let along = 0;
  return points.map(([x, z, y, left, right], i) => {
    const [a, b] = points[Math.max(0, i - 1)];
    const [u, v] = points[Math.min(i + 1, points.length - 1)];
    const length = Math.hypot(u - a, v - b);
    const dx = (u - a) / length, dz = (v - b) / length;
    along += Math.hypot(x - a, z - b);
    const at = (side, h, ahead = 0) => [x - dz * side + dx * ahead, y + h, z + dx * side + dz * ahead];
    return { at, dx, dz, left, right, y, along };
  });
}

// carry the regional lane dividers into the two through lanes. measure
// the dashes in metres so that a bend does not change their spacing.
function dividers(batch, a, b, ends, length) {
  const nearStart = a.along < length / 2;
  const count = ends[nearStart ? 0 : 1];
  const width = (s) => Math.min(3.5, (s.left * 2 - 0.45) / count);
  const offset = (s, lane) => {
    const f = Math.min(1, Math.min(s.along, length - s.along) / 165);
    const q = f * f * (3 - 2 * f);
    const edge = lane - Math.floor(count / 2);
    const target = edge * ((edge < 0 ? s.left : s.right) - 0.58);
    return (1 - q) * (lane - count / 2) * width(s) + q * target;
  };
  const at = (lane, side, d) => {
    const u = a.at(offset(a, lane) + side, 0.02);
    const v = b.at(offset(b, lane) + side, 0.02);
    const t = (d - a.along) / (b.along - a.along);
    return u.map((n, i) => n + t * (v[i] - n));
  };
  for (let d = Math.floor(a.along / 11) * 11; d < b.along; d += 11) {
    const start = Math.max(d, a.along), end = Math.min(d + 3.6, b.along);
    if (start >= end) continue;
    for (let j = 1; j < count; j++) {
      if (j !== Math.floor(count / 2) && Math.min(start, length - end) > 143) continue;
      batch.quad(at(j, -0.075, start), at(j, 0.075, start), at(j, 0.075, end), at(j, -0.075, end));
    }
  }
}

function batch() {
  const vertices = [], colours = [], uv = [], faces = [];
  const tint = new T.Color();
  function quad(a, b, c, d, colour = 0xffffff) {
    const base = vertices.length / 3;
    vertices.push(...a, ...b, ...c, ...d);
    tint.setHex(colour);
    for (let n = 0; n < 4; n++) colours.push(tint.r, tint.g, tint.b);
    const u = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 4;
    const v = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / 4;
    uv.push(0, 0, u, 0, u, v, 0, v);
    faces.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function post({ at }, offset, bottom, top, width, depth, colour) {
    const left = offset - width / 2, right = offset + width / 2;
    const corners = [[left, -depth / 2], [right, -depth / 2], [right, depth / 2], [left, depth / 2]];
    const row = (h) => corners.map(([side, ahead]) => at(side, h, ahead));
    const low = row(bottom), high = row(top);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(low[i], low[j], high[j], high[i], colour);
    }
    quad(...high, colour);
  }
  function finish(scene, material, shadow = false) {
    if (!vertices.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, material);
    mesh.name = "street-expressway";
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return { quad, post, finish };
}

function board(label) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#005e45";
  ctx.fillRect(0, 0, 1024, 320);
  ctx.fillStyle = ctx.strokeStyle = "#fafff4";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(12, 12, 1000, 296, 22);
  ctx.stroke();
  ctx.textAlign = "center";
  const text = {
    "Gardiner E": ["Gardiner  EAST", "Don Valley Pkwy"],
    "Gardiner W": ["Gardiner  WEST", "QEW  /  Mississauga"],
    "DVP N": ["Don Valley Pkwy  NORTH", "Highway 401"],
    "DVP S": ["Don Valley Pkwy  SOUTH", "Gardiner Expy"],
  }[label];
  ctx.font = "bold 61px system-ui";
  ctx.fillText(text[0], 512, 88, 930);
  ctx.font = "600 86px system-ui";
  ctx.fillText(text[1], 512, 194, 940);
  for (const x of [210, 814]) {
    ctx.beginPath();
    ctx.moveTo(x, 214);
    ctx.lineTo(x, 282);
    ctx.moveTo(x - 30, 252);
    ctx.lineTo(x, 282);
    ctx.lineTo(x + 30, 252);
    ctx.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map });
}

export function buildExpressways(scene, maps, paint, lamps) {
  // the names and the offset tell the weather that somebody ploughs this road like an airfield, see isAirfield in
  // deck/weather.js. so it gets wet and white, and it needs no shader of its own.
  const road = (name, colour, units) => new T.MeshStandardMaterial({
    name, color: colour, side: T.DoubleSide, onBeforeCompile: paint[name], polygonOffset: true, polygonOffsetUnits: units,
  });
  const surface = road("asphalt", 0x686769, 0), white = road("white", 0xf4f2ea, -1), yellow = road("yellow", 0xffcf54, -1);
  const walls = new T.MeshStandardMaterial({ name: "concrete", vertexColors: true, side: T.DoubleSide, map: maps.concrete, roughness: 0.83 });
  const panel = new T.PlaneGeometry(8, 2.5);
  for (const { label, points, ends, piers } of through) {
    const line = sections(points);
    const length = line.at(-1).along;
    const stripe = (section, side) => {
      const { along, left, right } = section;
      const shoulder = side < 0 ? left : right;
      const edge = ends[along < length / 2 ? 0 : 1] * 1.75;
      const t = Math.min(1, Math.min(along, length - along) / 145);
      return side * Math.min(shoulder - 0.38, edge + t * t * (3 - 2 * t) * (shoulder - 0.58 - edge));
    };
    const columns = new Map(piers.map(([i, offset, base]) => [i, { offset, base }]));
    const sign = board(label);
    let lamp = 42, nextSign = 198;
    // cull short stretches separately, including the shadow pass.
    for (let start = 0; start < line.length - 1; start += 64) {
      const lane = batch(), lines = batch(), border = batch(), solid = batch();
      const bulbs = [];
      const end = Math.min(start + 64, line.length - 1);
      for (let i = start; i < end; i++) {
        const a = line[i], b = line[i + 1];
        lane.quad(a.at(-a.left, 0), a.at(a.right, 0), b.at(b.right, 0), b.at(-b.left, 0));
        dividers(lines, a, b, ends, length);
        for (const s of [-1, 1]) {
          const l = s < 0 ? -a.left : a.right, r = s < 0 ? -b.left : b.right;
          const u = stripe(a, s), v = stripe(b, s);
          (s < 0 ? border : lines).quad(a.at(u - 0.08, 0.014), a.at(u + 0.08, 0.014),
            b.at(v + 0.08, 0.014), b.at(v - 0.08, 0.014));
          solid.quad(a.at(l - s * 0.22, 0), b.at(r - s * 0.22, 0), b.at(r, 0.98), a.at(l, 0.98), 0xe0ddd3);
          solid.quad(a.at(l, 0.98), b.at(r, 0.98), b.at(r + s * 0.27, 0.98), a.at(l + s * 0.27, 0.98), 0xf5f2eb);
          const base = (h) => h < 2.5 ? -h - 0.1 : -0.85;
          solid.quad(a.at(l + s * 0.27, 0.98), b.at(r + s * 0.27, 0.98),
            b.at(r + s * 0.27, base(b.y)), a.at(l + s * 0.27, base(a.y)), 0xc1beb9);
          if (i === 0 || i === line.length - 2) {
            const { at } = i === 0 ? a : b, edge = i === 0 ? l : r;
            solid.quad(at(edge - s * 0.22, 0), at(edge, 0.98), at(edge + s * 0.27, 0.98),
              at(edge + s * 0.27, 0), 0xe0ddd3);
          }
        }
        if (a.y > 0.5 || b.y > 0.5)
          solid.quad(a.at(-a.left - 0.27, -0.85), b.at(-b.left - 0.27, -0.85),
            b.at(b.right + 0.27, -0.85), a.at(a.right + 0.27, -0.85), 0x968e87);
        const span = a.right + a.left, middle = (a.right - a.left) / 2;
        if (columns.has(i)) {
          const { offset, base } = columns.get(i);
          solid.post(a, offset, base - a.y - 0.12, -1.32, 1.55, 1.85, 0xc4c3be);
          solid.post(a, middle + offset / 2, -1.58, -0.84, span + Math.abs(offset), 2.3, 0xbab7af);
        }
        if (a.along >= nextSign) {
          for (const side of [-a.left, a.right]) solid.post(a, side, 0, 6.8, 0.19, 0.23, 0xaebbc5);
          solid.post(a, middle, 6.4, 6.8, span, 0.3, 0xaebbc5);
          const mesh = new T.Mesh(panel, sign);
          mesh.position.set(...a.at(0, 6.6, -0.21));
          mesh.rotation.y = Math.atan2(-a.dx, -a.dz);
          scene.add(mesh);
          nextSign += 1540;
          lamp = a.along + 26;
        } else if (a.along >= lamp) {
          const w = a.right;
          solid.post(a, w, 0, 8.1, 0.15, 0.15, 0x9aa7b5);
          solid.post(a, w - 1.45, 8, 8.12, 3, 0.14, 0x9aa7b5);
          solid.post(a, w - 3.1, 7.87, 8.12, 1.1, 0.47, 0xf4eee0);
          bulbs.push(...a.at(w - 3.1, 7.82), kinds.deck, -1);
          lamp += 55;
        }
      }
      lane.finish(scene, surface);
      lines.finish(scene, white);
      border.finish(scene, yellow);
      solid.finish(scene, walls, true);
      if (bulbs.length) lamps.addFixed(new Float32Array(bulbs));
    }
  }
}
