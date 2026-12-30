import * as T from "./three.js";

// all of this comes in short steps, see pace.js.

// the brick courses run across the hill, keeping their scale around each bend.
function* pavers(random) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.fillStyle = "#75574b";
  c.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 32; row++) {
    yield;
    for (let col = 0; col < 16; col++) {
      const x = 32 * col - (row % 2) * 16,
        y = 16 * row;
      const hue = 6 + 8 * random(),
        value = 30 + 10 * random();
      for (const left of [x, x + 512]) {
        if (left >= 512) continue;
        c.fillStyle = "#432a24";
        c.fillRect(left, y + 1, 31.5, 15.1);
        c.fillStyle = `hsl(${hue} 35% ${value}%)`;
        c.fillRect(left + 0.7, y + 0.7, 30.6, 14.3);
        c.fillStyle = "#f3ae8052";
        c.fillRect(left + 1, y + 0.7, 30, 0.9);
      }
    }
  }
  const pixels = c.getImageData(0, 0, 512, 512);
  for (let p = 0; p < pixels.data.length; p += 4) {
    if (p % 65536 === 0) yield;
    const noise = (random() - 0.5) * 27;
    for (let i = p; i < p + 3; i++) pixels.data[i] += noise;
  }
  c.putImageData(pixels, 0, 0);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

// small clusters of four-petalled florets sit above broad, veined leaves.
function* hydrangeas(random) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext("2d");
  const tau = Math.PI * 2;
  function oval(x, y, w, h, angle, color) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, tau);
    c.fill();
  }
  for (const [tile, hue] of [null, null, 340, 324, 236, 43, 350, 277].entries()) {
    c.setTransform(1, 0, 0, 1, (tile % 4) * 256 + 128, (tile >> 2) * 256 + 128);
    oval(0, 0, 104, 104, 0, "#1b3515");
    for (let i = 0; i < 900; i++) {
      if (i % 50 === 0) yield;
      const a = random() * tau,
        r = 108 * Math.sqrt(1 - i / 900);
      const x = Math.cos(a) * r,
        y = Math.sin(a) * r,
        turn = a + random() * 2 - 1;
      const green = (tile ? 78 : 68) + random() * 41;
      const value = 13 + i * 0.011 + random() * 19;
      oval(x, y + 2, 10, 5, turn, "#10230ed0");
      oval(x, y, 9, 4.5, turn, `hsl(${green} 44% ${value}%)`);
      oval(x, y, 8, 0.68, turn, "#aec96288");
    }
    if (hue === null) continue;
    for (let i = 0; i < 16; i++) {
      yield;
      const angle = i * 2.4,
        r = Math.sqrt(15 - i) * 23;
      const x = r * Math.cos(angle),
        y = r * Math.sin(angle);
      const size = 11 + random() * 12,
        h = hue + 22 * random() - 11;
      const light = hue === 43 ? 70 : 38 + 20 * random();
      oval(x, y + 6, size, size, 0, "#1c2716c0");
      oval(x, y, size * 0.92, size * 0.92, 0, `hsl(${h} 60% ${light - 16}%)`);
      for (let j = 0; j < 32; j++) {
        const d = Math.sqrt(1 - j / 32);
        const u = x + d * size * Math.sin(j * 2.4),
          v = y + d * size * Math.cos(j * 2.4);
        for (let k = 0; k < 4; k++) {
          const a = j + (k * Math.PI) / 2;
          const l = light + 21 * (1 - d) + 21 * random();
          oval(u + 2.2 * Math.cos(a), v + 2.2 * Math.sin(a), 2.7, 2.4, a, `hsl(${h} 74% ${l}%)`);
        }
        oval(u, v, 1.25, 1.25, 0, "#fde7a2");
      }
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// bake the whole block into three draws, with no frame callbacks or shared assets.
function batch(group, name, map, alphaTest = 0) {
  const positions = [],
    colors = [],
    uvs = [],
    indices = [];
  const shade = new T.Color();
  return {
    point(x, y, z, color, brightness, u = 0, v = 0) {
      const id = positions.length / 3;
      positions.push(x, y, z);
      shade
        .setHex(color)
        .multiplyScalar(brightness)
        .toArray(colors, id * 3);
      uvs.push(u, v);
      return id;
    },
    triangle(a, b, c) {
      indices.push(a, b, c);
    },
    quad(a, b, c, d) {
      indices.push(a, b, c, a, c, d);
    },
    finish() {
      const geo = new T.BufferGeometry();
      geo.setIndex(indices);
      geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      if (map) geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
      geo.computeVertexNormals();
      const material = new T.MeshStandardMaterial({
        vertexColors: true,
        map,
        alphaTest,
        roughness: 0.91,
        side: T.DoubleSide,
      });
      const mesh = new T.Mesh(geo, material);
      mesh.name = name;
      mesh.receiveShadow = true;
      group.add(mesh);
    },
  };
}

export function* lombard({ road, height }) {
  const group = new T.Group();
  group.name = "Lombard Street";
  if (!road) return group;
  const [, width, , , p] = road;
  let seed = 1922;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const brick = batch(group, "Red brick", yield* pavers(random));
  const beds = batch(group, "Garden walls", null);
  const plants = batch(group, "Hydrangeas", yield* hydrangeas(random), 0.36);

  // soften the survey vertices into turns without moving either cross street.
  const pins = [];
  for (let i = 0; i < p.length; i += 2) pins.push(new T.Vector3(p[i], 0, p[i + 1]));
  const origin = pins[0],
    axis = pins.at(-1).clone().sub(origin);
  const length = axis.length();
  axis.normalize();
  const center = [origin];
  for (let j = 1; j < pins.length - 1; j++) {
    const start = center.at(-1),
      corner = pins[j];
    const end = j === pins.length - 2 ? pins.at(-1) : corner.clone().lerp(pins[j + 1], 0.5);
    const steps = Math.ceil((start.distanceTo(corner) + corner.distanceTo(end)) / 0.68);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      center.push(start.clone().lerp(corner, t).lerp(corner.clone().lerp(end, t), t));
    }
  }
  const along = (x, z) => (x - origin.x) * axis.x + (z - origin.z) * axis.z;
  const across = (x, z) => (z - origin.z) * axis.x - (x - origin.x) * axis.z;
  function open(x, z) {
    const s = along(x, z);
    if (s < 5.5 || s > length - 5.5) return true;
    // keep the entrance from montclair terrace clear of plants and kerbs.
    const t = Math.max(0, (7.6 * (x + 910.3) + 6.7 * (z - 1932.5)) / 102.65);
    if (t > 1.08) return false;
    return Math.hypot(x + 910.3 - t * 7.6, z - 1932.5 - t * 6.7) < 5.3;
  }
  // blend the last ten metres of montclair into the brickwork. the start
  // matches the normal of the previous asphalt segment, including its shoulders.
  function terrace(t, q, y, tone) {
    const x = -910.3 + 7.6 * t - q * (0.199 + 0.462 * t);
    const z = 1932.5 + 6.7 * t + q * (0.98 - 0.23 * t);
    return beds.point(x, height(x, z) + y, z, tone, 1);
  }
  for (let i = 0; i < 13; i++) {
    const t = i / 12,
      u = (i + 1) / 12;
    const strip = (a, b, y, tone) => {
      beds.quad(
        terrace(t, a, y, tone),
        terrace(u, a, y, tone),
        terrace(u, b, y, tone),
        terrace(t, b, y, tone),
      );
    };
    for (let q = -3; q < 3; q++) strip(q * 1.55, (q + 1) * 1.55, 0.091, 0x494d51);
    if (i < 10) for (const sign of [-1, 1]) strip(sign * 4.65, sign * 5.33, 0.098, 0x999790);
    if (i < 5) strip(-0.07, 0.07, 0.14, 0xf7c951);
  }
  // average the heading over the length of a car in each direction so the
  // inner kerbs do not fold back on themselves at the tightest turns.
  const rowAt = (point, i) => {
    // end the brickwork at the cross-street shoulders. extending it into
    // hyde or leavenworth overlaps the asphalt at the same elevation.
    const station = along(point.x, point.z);
    if (station < 4.55 || station > length - 4.55) return null;
    const tangent = center[Math.min(i + 9, center.length - 1)]
      .clone()
      .sub(center[Math.max(0, i - 9)])
      .normalize();
    const offset = (q) => [point.x - tangent.z * q, point.z + tangent.x * q];
    const half = width / 2;
    let first;
    for (let j = -4; j <= 4; j++) {
      const [x, z] = offset((j * half) / 4);
      const tone = [1.06, 0.86, 0.94, 1.02, 0.52][Math.abs(j)];
      const id = brick.point(
        x,
        height(x, z) + 0.12,
        z,
        0xffffff,
        tone * (0.93 + 0.07 * Math.sin(along(x, z) * 1.2)),
        across(x, z) / 3.65,
        along(x, z) / 3.65,
      );
      if (j === -4) first = id;
    }
    return {
      first,
      edges: [-1, 1].map((side) => {
        const [x, z] = offset(side * half);
        if (open(x, z)) return null;
        const [u, v] = offset(side * (half + 0.24));
        const a = height(x, z),
          b = height(u, v);
        const top = 0.3 + Math.max(0, (a - b) * 2);
        const tone = i % 5 === 0 ? 0.87 : 1;
        const base = beds.point(x, a + 0.1, z, 0x77624c, 0.72);
        beds.point(x, a + top, z, 0x857867, tone);
        beds.point(x, a + top, z, 0xd1bf9e, tone);
        beds.point(u, b + top, v, 0xdac8aa, tone);
        beds.point(u, b + top, v, 0xa99874, tone);
        beds.point(u, b - 0.24, v, 0x6c5b44, 1);
        return base;
      }),
    };
  }, rows = [];
  for (const [i, point] of center.entries()) {
    if (i % 20 === 0) yield;
    rows.push(rowAt(point, i));
  }
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1],
      b = rows[i];
    if (!a || !b) continue;
    for (let j = 0; j < 8; j++) brick.quad(a.first + j, b.first + j, b.first + j + 1, a.first + j + 1);
    a.edges.forEach((start, j) => {
      const next = b.edges[j];
      if (start === null || next === null) return;
      for (let n = 0; n < 6; n += 2) beds.quad(start + n, next + n, next + n + 1, start + n + 1);
    });
  }

  // ground the planting on a continuous bed just beneath the paving.
  function soil(s, q, depth = 0) {
    const x = origin.x + axis.x * s - axis.z * q,
      z = origin.z + axis.z * s + axis.x * q;
    return beds.point(x, height(x, z) - depth, z, 0x393828, 1);
  }
  let prior;
  yield;
  for (let i = 0; i <= 90; i++) {
    const t = 5.45 + ((length - 10.9) * i) / 90;
    const row = soil(t, -10.2, 0.36);
    for (let q = -10; q <= 10; q += 2) soil(t, q);
    soil(t, 10.2, 0.36);
    if (i) for (let j = 0; j < 12; j++) beds.quad(prior + j, row + j, row + j + 1, prior + j + 1);
    prior = row;
  }

  // a low clipped hedge follows each kerb. taller drifts of pink, ivory and
  // blue hydrangeas fill the inside of each switchback.
  function plant(x, z, r, h, tile) {
    const base = height(x, z),
      angle = random() * Math.PI * 2;
    const u = ((tile % 4) + 0.5) / 4,
      v = 1 - ((tile >> 2) + 0.5) / 2;
    const count = 7;
    const apex = plants.point(x, base + h * 0.98, z, 0xffffff, 0.79, u, v);
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.PI * 2 * i) / count;
      const dx = Math.cos(a),
        dz = Math.sin(a);
      const shoulder = r * (0.54 + random() * 0.17);
      plants.point(
        x + dx * shoulder,
        base + h * (0.63 + random() * 0.23),
        z + dz * shoulder,
        0xffffff,
        0.79,
        u + dx * 0.0615,
        v + dz * 0.123,
      );
      const x0 = x + dx * r,
        z0 = z + dz * r;
      plants.point(x0, height(x0, z0) - 0.36, z0, 0xffffff, 0.29, u + dx * 0.123, v + dz * 0.246);
    }
    for (let i = 0; i < count; i++) {
      const a = apex + 1 + i * 2,
        b = apex + 1 + ((i + 1) % count) * 2;
      plants.triangle(apex, b, a);
      plants.quad(a, b, b + 1, a + 1);
    }
  }
  for (let s = 5.8; s < length - 5.4; s += 0.97) {
    yield;
    for (let q = -10; q < 10; q += 1.01) {
      const t = s + random() * 0.43,
        d = q + random() * 0.53;
      const x = origin.x + axis.x * t - axis.z * d,
        z = origin.z + axis.z * t + axis.x * d;
      if (open(x, z)) continue;
      let nearest = Infinity;
      for (const a of center) nearest = Math.min(nearest, (a.x - x) ** 2 + (a.z - z) ** 2);
      const clearance = Math.sqrt(nearest) - width / 2;
      if (clearance < 0.56) continue;
      const border = clearance < 1.25;
      const color = [2, 5, 3, 4, 5, 6, 2, 7][
        Math.floor((t + 0.56 * d + 1.5 * Math.sin(t * 0.46 + d * 0.35) + 8) / 9) % 8
      ];
      const tile = border || random() < 0.26 ? (random() < 0.5 ? 0 : 1) : color;
      const size = Math.min(clearance, 1 + random() * 0.39);
      plant(x, z, size, border ? 0.66 + random() * 0.18 : 0.85 + random() * 0.49, tile);
    }
  }
  for (const part of [brick, beds, plants]) yield part.finish();
  return group;
}
