import * as T from "./three.js";
import { roadway } from "./street-finish.js";
import { createGrowth } from "./pace.js";
import { numberOf } from "./street-map.js";
import { canvasMap } from "./surfaces.js";
import { sunlight } from "./time.js";
import { lightingPlan, nextFixture, poleClearance } from "./motorway-fixtures.js";
import { motorwayLighting } from "./motorway-lighting.js";

const stride = 10;
const tile = 320;
const cell = (x) => Math.floor(x / tile);
const key = (a, b) => a * 1024 + b;
const clamp = (x) => Math.max(0, Math.min(1, x));
const destinations = [
  ["Abu Dhabi", "أبو ظبي"],
  ["Dubai", "دبي"],
  ["Dubai Marina", "مرسى دبي"],
  ["Hessa St", "شارع حصة"],
  ["Umm Suqeim St", "شارع أم سقيم"],
  ["Jebel Ali", "جبل علي"],
  ["Al Meydan St", "شارع الميدان"],
  ["Jumeirah", "جميرا"],
];

function gantries() {
  return canvasMap(1536, 1024, (ctx) => {
    destinations.forEach(([name, arabic], index) => {
      ctx.save();
      ctx.translate((index % 2) * 768, (index >> 1) * 256);
      const backdrop = ctx.createLinearGradient(0, 0, 0, 256);
      for (const [t, blue, green] of [
        [0, "#073264", "#004e47"],
        [0.45, "#0855a8", "#008568"],
        [1, "#09366b", "#004d43"],
      ]) {
        backdrop.addColorStop(t, index < 2 ? blue : green);
      }
      ctx.fillStyle = backdrop;
      ctx.fillRect(0, 0, 768, 256);
      ctx.fillStyle = ctx.strokeStyle = "#fcfbeb";
      ctx.lineWidth = 5;
      ctx.strokeRect(9, 9, 750, 238);
      // three shallow washes from the sign luminaires under each panel.
      for (const x of [128, 384, 640]) {
        const pool = ctx.createRadialGradient(x, 233, 14, x, 193, 190);
        pool.addColorStop(0, "#dbfaff3a");
        pool.addColorStop(1, "#c9eaff00");
        ctx.fillStyle = pool;
        ctx.fillRect(8, 8, 752, 240);
      }
      ctx.fillStyle = "#fcfbeb";
      ctx.textAlign = "center";
      ctx.font = "bold 66px Arial";
      ctx.fillText(arabic, 457, 89, 533);
      ctx.font = "bold 61px Arial";
      ctx.fillText(name, 457, 158, 533);
      if (index < 2) {
        ctx.fillRect(46, 40, 106, 112);
        ctx.fillStyle = "#115093";
        ctx.font = "bold 33px Arial";
        ctx.fillText("E", 99, 79);
        ctx.font = "bold 67px Arial";
        ctx.fillText("11", 99, 140);
      } else {
        ctx.font = "bold 36px Arial";
        ctx.fillText("مخرج", 100, 88);
        ctx.fillText("EXIT", 100, 136);
      }
      ctx.lineWidth = 12;
      for (const x of index < 2 ? [113, 384, 655] : [647]) {
        ctx.save();
        ctx.translate(x, 205);
        if (index > 1) ctx.rotate(-2.36);
        ctx.beginPath();
        ctx.moveTo(0, -26);
        ctx.lineTo(0, 22);
        ctx.moveTo(-23, 0);
        ctx.lineTo(0, 22);
        ctx.lineTo(23, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    });
  });
}

// field order matches region/motorways.py and the physics module. every group
// of subdivisions has equal length along one edge of the regional road graph.
function* network(buffer) {
  const header = new Uint32Array(buffer, 0, 8);
  if (header[0] !== 0x31425844) throw new Error("Unknown Dubai road profile");
  const rows = new Float32Array(buffer, 32, header[1] * stride);
  const edges = new Map(),
    chunks = new Map(),
    lights = new Map();
  const phase = new Float64Array(header[1]);
  let distance = 0;
  for (let i = 0; i < rows.length; i += stride) {
    if (i % (stride * 1000) === 0) yield;
    const r = rows[i + 8],
      k = rows[i + 9];
    if (!edges.has(r)) {
      edges.set(r, []);
      distance = 0;
    }
    const way = edges.get(r);
    if (way[k] == null) way[k] = i;
    way[k + 1] = i + stride;
    phase[i / stride] = distance;
    distance += Math.hypot(rows[i + 2] - rows[i], rows[i + 3] - rows[i + 1]);
    if (rows[i + stride + 8] !== r) lights.set(r, lightingPlan(distance, rows[i + 6] / 2, rows[i + 7] & 16));
    const a = cell(rows[i]),
      b = cell(rows[i + 1]),
      id = key(a, b);
    if (!chunks.has(id)) chunks.set(id, { a, b, segments: [] });
    chunks.get(id).segments.push(i);
  }
  function rise(r, k, t) {
    const way = edges.get(r);
    if (!way || way[k] == null) return;
    const s = (clamp(t) * (way[k + 1] - way[k])) / stride;
    const i = Math.min(way[k + 1] - stride, way[k] + Math.floor(s) * stride);
    return rows[i + 4] + (s - (i - way[k]) / stride) * (rows[i + 5] - rows[i + 4]);
  }
  return { chunks, rows, phase, rise, lights, clear: poleClearance(buffer), replaces: (r) => edges.has(r) };
}

// a tile grows piece by piece, so that it never holds up a frame.
function* meshTile(chunk, profile, height, materials, data, roads) {
  const { rows: list, phase } = profile;
  const group = new T.Group();
  const surfaces = materials.map(() => ({ points: [], uv: [], colors: [], indices: [], lamps: [] }));
  const color = new T.Color();
  function quad(batch, a, b, c, d, tint, uv) {
    const { points, colors, indices, uv: tex, lamps } = surfaces[batch];
    const i = points.length / 3;
    for (const p of [a, b, c, d]) {
      points.push(p[0], p[1], p[2]);
      if (batch >= 2) continue;
      // bare boxes are the supports and unpainted metalwork. the road and its
      // barriers carry their own coordinates and diffuse response from point().
      lamps.push(p[3] ?? 0.5, p[4] ?? 0, p[5] ?? 5, p[6] ?? 0.105);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    if (tint != null) {
      color.setHex(tint);
      for (let j = 0; j < 4; j++) colors.push(color.r, color.g, color.b);
    }
    if (uv) tex.push(...uv);
  }
  function glow(p, radius, tint) {
    quad(3, p, p, p, p, tint, [-radius, -1, radius, -1, radius, 1, -radius, 1]);
  }
  const concrete = 0xc6beb0,
    shade = 0x837f77,
    steel = 0x89969c;
  function box(a, b, y, w, d, h, dx, dz, color, batch = 1) {
    const p = (s, t, u) => [a + dx * t - dz * s, y + u, b + dz * t + dx * s];
    const base = [p(-w, -d, 0), p(w, -d, 0), p(w, d, 0), p(-w, d, 0)];
    const top = [p(-w, -d, h), p(w, -d, h), p(w, d, h), p(-w, d, h)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(batch, base[i], base[j], top[j], top[i], color);
    }
    quad(batch, ...top, color);
    quad(batch, ...base, color);
  }

  for (const i of chunk.segments) {
    yield;
    const x = list[i],
      z = list[i + 1],
      u = list[i + 2],
      v = list[i + 3];
    const len = Math.hypot(u - x, v - z),
      dx = (u - x) / len,
      dz = (v - z) / len;
    const y = list[i + 4],
      end = list[i + 5],
      w = list[i + 6] / 2;
    const flags = list[i + 7],
      lanes = flags & 15,
      link = flags & 16,
      e11 = flags >> 5 === 1 && !link;
    const { spacing, paired, mast } = profile.lights.get(list[i + 8]);
    const s = phase[i / stride],
      at = (step, offset = 0) => Math.floor((s + len + offset) / step) > Math.floor((s + offset) / step);
    // mitred edges keep guardrails continuous around tight ramps.
    function join(j) {
      if (j < 0 || j >= list.length || list[j + 8] !== list[i + 8]) return [-dz, dx];
      const a = list[j + 2] - list[j],
        b = list[j + 3] - list[j + 1],
        l = Math.hypot(a, b);
      const scale = Math.max(1.5, 1 + (dx * a + dz * b) / l);
      return [(-dz - b / l) / scale, (dx + a / l) / scale];
    }
    const left = join(i - stride),
      right = join(i + stride);
    function point(t, side, h, albedo = 1) {
      const a = x + (u - x) * t + (left[0] + (right[0] - left[0]) * t) * side;
      const b = z + (v - z) * t + (left[1] + (right[1] - left[1]) * t) * side;
      return [
        a,
        height(a, b) + 0.12 + y + (end - y) * t + h,
        b,
        (s + t * len) / spacing,
        side,
        e11 ? w : -w,
        albedo,
      ];
    }
    function strip(a, b, h, tint, top = h) {
      const albedo = h < 0 ? 0.064 : 0.22;
      quad(1, point(0, a, h, albedo), point(0, b, top, albedo), point(1, b, top, albedo), point(1, a, h, albedo), tint);
    }
    // ramp centrelines commonly begin inside a through carriageway. let the
    // through lanes carry their own markings until the ramps diverge.
    const merges = link && merging(roads, data, x, z, y, dx, dz, w), under = merges ? -0.03 : 0;
    const ext = Math.min(0.16 / len, 0.12), number = numberOf([data.roads.at(list[i + 8])[4]]);
    quad(
      0,
      point(-ext, -w, under), point(-ext, w, under), point(1 + ext, w, under), point(1 + ext, -w, under),
      null,
      [-ext, -ext, 1 + ext, 1 + ext].flatMap((t) => [s + t * len, merges ? -lanes : lanes, number]),
    );
    if (merges) continue;
    const road = w - (link ? 0.56 : 0.86);
    const elevated = (y + end) / 2 > 1.2;
    for (const side of [-1, 1]) {
      const a = road * side,
        b = w * side;
      const barrier = elevated || (e11 && side < 0);
      if (barrier) {
        strip(b - side * 0.18, b, 0, concrete, 0.87);
        strip(b, b + side * 0.23, 0.87, 0xebe2d1);
        strip(b + side * 0.23, b + side * 0.23, 0.87, concrete, elevated ? -0.91 : -0.1);
        if (elevated) strip(b + side * 0.23, b * 0.61, -0.91, shade, -1.42);
      }
      const pitch = link ? 7.5 : 12;
      for (let m = nextFixture(s, pitch); m < len; m += pitch) {
        glow(
          point(m / len, barrier ? b - side * 0.13 : a, barrier ? 0.61 : 0.06),
          barrier ? 0.123 : 0.085,
          side < 0 ? 0xffb025 : 0xffeee0,
        );
      }
    }
    if (elevated) strip(-w * 0.61, w * 0.61, -1.42, shade);
    const floor = height(x, z);
    const block = (q, h, width, depth, top, color, material) =>
      box(x - dz * q, z + dx * q, floor + h, width / 2, depth / 2, top, dx, dz, color, material);
    if (y > 4 && at(38) && !overRoad(roads, data, x, z, y)) {
      block(0, -0.3, 2.1, 1.65, y - 1.64, concrete);
      block(0, y - 2.08, w * 1.1, 2.28, 0.86, shade);
    }
    // the two rows on wide roads are staggered, so the centre lanes stay visible.
    for (const side of paired ? [-1, 1] : [1]) {
      const fraction = paired ? 0.5 + side * 0.25 : 0.5;
      const m = nextFixture(s, spacing, fraction);
      if (spacing < 14 || m < 0 || m >= len) continue;
      const t = m / len;
      const [a, ground, b] = point(t, side * (w + 0.08), 0);
      if (!profile.clear(a, b, y + t * (end - y), mast, list[i + 8])) continue;
      const arm = paired ? 3.55 : Math.min(w, 2.35);
      const head = (distance, h) => [a + dz * side * distance, ground + h, b - dx * side * distance];
      box(a, b, ground, 0.105, 0.105, mast - 0.48, dx, dz, steel);
      if (!elevated && !(e11 && side < 0)) box(a, b, ground, 0.16, 0.16, 0.56, dx, dz, concrete);
      for (const k of [-0.071, 0.071]) {
        const edge = (d, h) => {
          const p = head(d, h);
          p[0] += dx * k;
          p[2] += dz * k;
          return p;
        };
        quad(
          1,
          edge(0, mast - 0.67),
          edge(0, mast - 0.48),
          edge(arm, mast + 0.12),
          edge(arm, mast - 0.02),
          steel,
        );
      }
      const [hx, hy, hz] = head(arm, mast);
      box(hx, hz, hy - 0.085, 0.61, 0.22, 0.19, dx, dz, steel);
      const lens = (d, t) => [hx + dz * d + dx * t, hy - 0.09, hz - dx * d + dz * t];
      quad(1, lens(-0.51, -0.17), lens(0.51, -0.17), lens(0.51, 0.17), lens(-0.51, 0.17), 0xfff7d9);
      glow([hx, hy - 0.12, hz], 4.1, e11 ? 0xffb770 : 0xffdcad);
    }
    if (!e11 || lanes < 5 || !at(720, 610)) continue;
    // paired arabic / english through and exit panels, facing approaching traffic.
    const exit = x < 4700 ? 6 : x < 9700 ? 4 : x < 12300 ? 3 : x < 17900 ? 2 : 5;
    for (const q of [-w, w]) block(q, y, 0.32, 0.54, 8.15, steel);
    for (const h of [5.84, 7.96]) block(0, y + h, 2 * w + 0.58, 0.44, 0.33, steel);
    for (const [panel, a, b] of [
      [dx > 0 ? 0 : 1, -w + 0.55, 2],
      [exit, 2.18, w - 0.55],
    ]) {
      const l = (panel % 2) / 2,
        top = (panel >> 1) / 4;
      block((a + b) / 2, y + 5.4, b - a, 0.24, 3.02, 0x636b6c);
      function face(side, h, reach = 0.28) {
        return [x - dz * side - dx * reach, floor + y + h, z + dx * side - dz * reach];
      }
      for (let j = 0; j < 3; j++) {
        const q = a + ((b - a) * (j + 0.5)) / 3;
        const [sx, sy, sz] = face(q, 5.35, 0.97);
        box(sx, sz, sy, 0.44, 0.1, 0.13, dx, dz, steel);
        const [bx, by, bz] = face(q, 5.35, 0.53);
        box(bx, bz, by, 0.048, 0.47, 0.08, dx, dz, steel);
        glow([sx, sy + 0.145, sz], 0.73, 0xd2dcb7);
      }
      quad(2, face(a, 8.42), face(b, 8.42), face(b, 5.4), face(a, 5.4), null, [
        l,
        top,
        l + 0.5,
        top,
        l + 0.5,
        top + 0.25,
        l,
        top + 0.25,
      ]);
    }
  }
  for (const [i, { points, indices, colors, uv, lamps }] of surfaces.entries()) {
    if (!points.length) continue;
    const geometry = new T.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    if (colors.length) geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    if (uv.length) geometry.setAttribute(i ? "uv" : "carriageway", new T.Float32BufferAttribute(uv, i ? 2 : 3));
    if (lamps.length) geometry.setAttribute("lamp", new T.Float32BufferAttribute(lamps, 4));
    if (i < 2) geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, materials[i]);
    mesh.receiveShadow = true;
    mesh.castShadow = i === 0 || i === 1;
    group.add(mesh);
  }
  return group;
}

function merging(roads, data, x, z, y, dx, dz, half) {
  const refs = roads.chunks.get(Math.floor(x / 560) * 4096 + Math.floor(z / 560))?.refs || [];
  for (let i = 0; i < refs.length; i += 2) {
    const r = refs[i],
      k = refs[i + 1],
      [, width, , , p] = data.roads.at(r);
    if (width <= 2 * half) continue;
    const a = p[k + 2] - p[k],
      b = p[k + 3] - p[k + 1];
    const length = Math.hypot(a, b);
    if ((a * dx + b * dz) / length < 0.76) continue;
    const t = clamp(((x - p[k]) * a + (z - p[k + 1]) * b) / (length * length));
    if (
      Math.hypot(x - p[k] - a * t, z - p[k + 1] - b * t) < width / 2 + half - 0.8 &&
      Math.abs(roads.rise(r, k, t) - y) < 0.65
    )
      return true;
  }
  return false;
}

// keep bridge piers off the carriageways below them.
function overRoad(roads, data, x, z, rise) {
  const refs = roads.chunks.get(Math.floor(x / 560) * 4096 + Math.floor(z / 560))?.refs || [];
  for (let i = 0; i < refs.length; i += 2) {
    const r = refs[i],
      k = refs[i + 1],
      [, width, , , p] = data.roads.at(r);
    const dx = p[k + 2] - p[k],
      dz = p[k + 3] - p[k + 1];
    const t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz));
    if (
      (x - p[k] - t * dx) ** 2 + (z - p[k + 1] - t * dz) ** 2 < (width / 2 + 2) ** 2 &&
      roads.rise(r, k, t) < rise - 2
    )
      return true;
  }
  return false;
}

export async function motorways({ scene, data, height, roads, signal, pace }) {
  const response = await fetch(new URL("./motorways.bin", import.meta.url), { signal });
  if (!response.ok) throw new Error("Dubai motorway data missing");
  const profile = await pace.walk(network(await response.arrayBuffer()));
  const signs = gantries();
  const materials = [
    new T.MeshStandardMaterial({ side: T.DoubleSide }),
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.78 }),
    new T.MeshBasicMaterial({ map: signs, side: T.DoubleSide, toneMapped: false }),
  ];
  const lighting = motorwayLighting(materials[0], materials[1]);
  materials.push(lighting.lamps);
  // select the actual flyover at a stacked intersection. a general search for
  // the longest flat launch would otherwise prefer the street underneath it.
  const launches = [
    ["E11 · Marina interchange", 14055, 13807, 12101],
    ["E11 · Hessa Street", 9842, 9435, 12110],
    ["D67 · Three-level flyover", 3742, 4144, 30831],
    ["Hessa · Loop ramp", 10413, 9604, 4409],
    ["D67 · Skyline descent", 4083.6, 4409.7, 37863],
  ].map(([name, x, z, r]) => {
    const [, width, , , p] = data.roads.at(r);
    let best = Infinity,
      point;
    for (let k = 0; k + 3 < p.length; k += 2) {
      const dx = p[k + 2] - p[k],
        dz = p[k + 3] - p[k + 1];
      const t = clamp(((x - p[k]) * dx + (z - p[k + 1]) * dz) / (dx * dx + dz * dz));
      const a = p[k] + t * dx,
        b = p[k + 1] + t * dz;
      const d = Math.hypot(a - x, b - z);
      if (d >= best) continue;
      best = d;
      point = { x: a, z: b, heading: Math.atan2(dx, -dz) };
    }
    if (best > 10) throw new Error("Dubai launch no longer matches " + name);
    data.places.push([name, point.x, point.z]);
    return { ...point, offset: Math.round((width - 1.8) / 3.5) % 2 ? 0 : 1.75 };
  });
  function arrival(p) {
    const launch = launches.find((a) => Math.hypot(a.x - p.x, a.z - p.z) < 0.3);
    if (!launch) return;
    const { x, z, heading, offset } = launch;
    return { x: x + Math.cos(heading) * offset, z: z + Math.sin(heading) * offset, heading };
  }
  function position(pose, hit) {
    if (!profile.replaces(hit.r) || pose.walking || pose.replay) return false;
    // an unselected overpass is above the moving car. the simulation publishes
    // a separate carriageway pose once the tyres actually climb a ramp.
    if (hit.rise < 0.35 || Math.abs(pose.speed) < 0.3) return false;
    pose.roadY = height(pose.x, pose.z) + 0.12;
    const dx = Math.sin(pose.heading) * 2,
      dz = -Math.cos(pose.heading) * 2;
    pose.roadPitch = Math.atan2(height(pose.x + dx, pose.z + dz) - height(pose.x - dx, pose.z - dz), 4);
    return true;
  }
  const loaded = new Map(), tend = createGrowth();
  let busy = false;
  function drop(id, tile) {
    tile.removeFromParent();
    for (const mesh of tile.children) mesh.geometry.dispose();
    loaded.delete(id);
  }
  function update(p, flight, weather, hour) {
    const i = cell(p.x),
      j = cell(p.z);
    const range = flight && flight.y > 900 ? -1 : flight ? 2 : 3;
    lighting.update(p, flight, sunlight(hour).lights);
    for (const [id, tile] of loaded) {
      const { a, b } = profile.chunks.get(id);
      if (range < 0 || Math.max(Math.abs(a - i), Math.abs(b - j)) > range + 1) drop(id, tile);
    }
    // the nearest first. the tile below the player stands at once.
    const deadline = performance.now() + 3;
    busy = true;
    for (let n = 0; n <= range; n++) {
      for (let a = i - n; a <= i + n; a++)
        for (let b = j - n; b <= j + n; b++) {
          const id = key(a, b),
            chunk = profile.chunks.get(id);
          if (!chunk || loaded.has(id)) continue;
          const end = n || scene.early ? deadline : Infinity;
          const tile = tend(id, () => meshTile(chunk, profile, height, materials, data, roads), end);
          if (!tile) return;
          loaded.set(id, tile);
          scene.add(tile);
          if (performance.now() > end) return;
        }
    }
    busy = false;
  }
  function dispose() {
    for (const [id, tile] of loaded) drop(id, tile);
    for (const m of materials) m.dispose();
    signs.dispose();
  }
  return { update, busy: () => busy, dispose, arrival, position, rise: profile.rise, replaces: profile.replaces };
}
