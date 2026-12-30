// use the same 560 m cells and coordinate convention as the regional road index.
const cell = 560;
const key = (x, z) => 4096 * x + z;
const houses = (chunk) => (chunk ? chunk.blocks.length + (chunk.homes?.length ?? 0) : 0);

// a town, or a gap in its survey. the open country between towns has no lamps.
export function inTown(roads, x, z) {
  const i = Math.floor(x / cell),
    j = Math.floor(z / cell);
  let count = 0;
  for (let n = 0; n < 9 && count < 8; n++) count += houses(roads.chunks.get(key(i + (n % 3) - 1, j + ((n / 3) | 0) - 1)));
  return count >= 8;
}

function streetPlan([name, width, , , p]) {
  let seed = 0;
  for (const c of name || "") seed = (31 * seed + c.charCodeAt(0)) | 0;
  const lengths = new Float32Array(p.length / 2);
  for (let i = 2; i < p.length; i += 2)
    lengths[i / 2] = lengths[i / 2 - 1] + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  const length = lengths.at(-1);
  const pitch = width >= 12 ? 38 : width >= 7 ? 34 : 42;
  const spacing = length / Math.max(1, Math.round(length / pitch));
  return { lengths, spacing, amber: width < 8 && (seed >>> 0) % 5 < 3, side: seed & 1 ? 1 : -1 };
}

// reject poles in intersections and inside buildings. these small bins are
// built only for nearby cells, then dropped as soon as the driver leaves.
export function obstructions(roads, data, chunk, margin = 0) {
  const bins = new Map();
  const bin = (n) => Math.floor(n / 32);
  function add(x0, z0, x1, z1, test) {
    for (let i = bin(x0); i <= bin(x1); i++)
      for (let j = bin(z0); j <= bin(z1); j++) {
        const id = key(i, j);
        if (!bins.has(id)) bins.set(id, []);
        bins.get(id).push(test);
      }
  }
  const startX = chunk.i * cell - 32,
    startZ = chunk.j * cell - 32;
  const distant = (x0, z0, x1, z1) =>
    x1 < startX || z1 < startZ || x0 > startX + cell + 64 || z0 > startZ + cell + 64;
  for (let i = chunk.i - 1; i <= chunk.i + 1; i++)
    for (let j = chunk.j - 1; j <= chunk.j + 1; j++) {
      const near = roads.chunks.get(key(i, j));
      if (!near) continue;
      for (const [x, z, w, d, , a] of near.blocks) {
        const rad = (w + d) * 0.5 + 1 + margin;
        if (distant(x - rad, z - rad, x + rad, z + rad)) continue;
        const c = Math.cos(a),
          s = Math.sin(a);
        add(
          x - rad,
          z - rad,
          x + rad,
          z + rad,
          (u, v) =>
            Math.abs((u - x) * c + (v - z) * s) < w * 0.5 + 0.35 + margin &&
            Math.abs((u - x) * s - (v - z) * c) < d * 0.5 + 0.35 + margin,
        );
      }
      for (let n = 0; n < near.refs.length; n += 2) {
        const r = near.refs[n],
          k = near.refs[n + 1],
          [, width, layer, , p] = data.roads.at(r);
        if (layer < 0) continue;
        const x = p[k],
          z = p[k + 1],
          u = p[k + 2],
          v = p[k + 3],
          pad = width * 0.5 + 0.25 + margin + (roads.shoulder?.(r, z, true) || 0),
          reach = pad + (roads.pavement?.(r, k)?.reach || 0);
        const x0 = Math.min(x, u) - reach,
          z0 = Math.min(z, v) - reach,
          x1 = Math.max(x, u) + reach,
          z1 = Math.max(z, v) + reach;
        if (distant(x0, z0, x1, z1)) continue;
        const dx = u - x,
          dz = v - z,
          square = dx * dx + dz * dz;
        add(x0, z0, x1, z1, (a, b, road, level) => {
          // a lamp reaches through the next deck above it, but clears traffic below.
          if (r === road || (level != null && level > layer)) return false;
          const t = Math.min(1, Math.max(0, ((a - x) * dx + (b - z) * dz) / square));
          const length = Math.sqrt(square), right = (b - z) * dx > (a - x) * dz;
          const edge = reach > pad ? pad + roads.widening(r, k, right, t * length, length) : pad;
          return (x + dx * t - a) ** 2 + (z + dz * t - b) ** 2 < edge * edge;
        });
      }
    }
  return (x, z, r, layer) => bins.get(key(bin(x), bin(z)))?.some((test) => test(x, z, r, layer));
}

export function lampLayout(data, roads, height) {
  const plans = new WeakMap();
  return (chunk, emit) => {
    const { refs } = chunk;
    const result = [];
    const buildings = houses(chunk);
    const builtUp = buildings >= 8 || refs.length >= 150;
    if (!builtUp && !inTown(roads, (chunk.i + 0.5) * cell, (chunk.j + 0.5) * cell)) return result;
    let blocked;
    for (let n = 0; n < refs.length; n += 2) {
      const r = refs[n],
        k = refs[n + 1],
        road = data.roads.at(r);
      const [, width, layer, one, p] = road;
      // a divided avenue can be surveyed as two narrow one-way carriageways.
      if (
        layer < 0 ||
        width < (one ? 3.6 : 5) ||
        (!emit && (roads.highways?.replaces?.(r, k) || roads.neighborhoods?.replaces(r, k)))
      )
        continue;
      // skip rural lanes and service tracks. arterial roads stay lit through
      // gaps in the survey, but a mountain pass does not get city lighting.
      if (!builtUp && width < 9 && !layer) continue;
      const x = p[k],
        z = p[k + 1],
        dx = p[k + 2] - x,
        dz = p[k + 3] - z;
      if (Math.floor((x + 0.5 * dx) / cell) !== chunk.i || Math.floor((z + 0.5 * dz) / cell) !== chunk.j)
        continue;
      if (!plans.has(p)) plans.set(p, streetPlan(road));
      const { spacing, lengths, side, amber } = plans.get(p);
      if (spacing < 13) continue;
      const a = lengths[k / 2],
        end = lengths[k / 2 + 1],
        length = end - a;
      for (let j = Math.ceil(a / spacing - 0.5); (j + 0.5) * spacing < end; j++) {
        const t = ((j + 0.5) * spacing - a) / length;
        const u = x + dx * t,
          v = z + dz * t;
        if (roads.gap(u, v) < 6) continue;
        // at altitude one point stands in for the entire fixture. follow
        // the same road spacing, without building per-intersection geometry.
        if (emit) {
          const main = width >= 8;
          const warm = main ? r % 3 === 0 : amber;
          const ground = height(u, v);
          emit(u, ground + roads.rise(r, k, t, u, v) + 9, v, (main ? 2 : 0) + (warm ? 0 : 1), ground);
          // in less detailed towns the road survey extends beyond the building
          // footprints. suggest shopfronts and homes along developed streets.
          if (builtUp && !layer && buildings < 60 && width < 12) {
            const seed = Math.imul(r + 1, 19349663) ^ Math.imul(j + 1, 73856093);
            const count = (seed >>> 10) % 4;
            for (let i = 0; i < count; i++) {
              const n = Math.imul(seed + i, 0x9e3779b1);
              const curb = (n & 1 ? 1 : -1) * (width * 0.5 + 6 + (n >>> 28));
              const along = ((n >>> 8) & 31) - 16;
              const sx = u + (dx * along - dz * curb) / length;
              const sz = v + (dz * along + dx * curb) / length;
              const floor = height(sx, sz);
              emit(sx, floor + 4 + ((n >>> 18) & 7), sz, n & 4 ? 4 : 5, floor);
            }
          }
          continue;
        }
        blocked ??= obstructions(roads, data, chunk);
        // keep a consistent curb on one-way roads. on wide two-way streets
        // stagger opposite sides rather than placing two identical rows.
        let sign = one ? 1 : width >= 8 && j % 2 ? -side : side;
        for (let attempt = 0; attempt < 2; attempt++, sign *= -1) {
          const nx = sign * (-dz / length),
            nz = sign * (dx / length);
          // where cars are fast, a lamp stands well behind the shoulder.
          const shoulder = roads.shoulder?.(r, v, sign > 0) || 0;
          // the lamps of a bridge between banks of earth stand on its parapet, and those of a deck in a city on its kerb.
          // neither has a verge beyond it.
          const parapet = layer > 0 && road[6];
          const verge = parapet ? 0.23 : shoulder && !road[5] ? 1.99 : 0.39;
          const offset = width * 0.5 + shoulder + verge + (roads.widening?.(r, k, sign > 0, t * length, length) || 0);
          const px = u + nx * offset,
            pz = v + nz * offset;
          if (blocked(px, pz, r, layer) || roads.neighborhoods?.reserved?.(px, pz)) continue;
          const y = roads.surface(r, k, t, px, pz) + (parapet ? 0.96 : 0.12);
          const size = width < 7 ? 0.85 : width < 12 ? 1 : 1.18;
          result.push({ x: px, y, z: pz, nx, nz, size, amber });
          break;
        }
      }
    }
    return result;
  };
}

export function flightSurvey(data, roads, height, register, chunks = roads.chunks.values()) {
  const layout = lampLayout(data, roads, height);
  for (const chunk of chunks) {
    register((chunk.i + 0.5) * cell, (chunk.j + 0.5) * cell, (emit) => {
      layout(chunk, emit);
      for (const [x, z, w, d, h, a] of chunk.blocks) {
        const hash = Math.imul(Math.round(x * 10), 2654435761) ^ Math.round(z * 10);
        if (h < 14 && (hash & 3) !== 0) continue;
        // retain one lit facade as the detailed building leaves the skyline.
        const offset = (hash & 4 ? 1 : -1) * (w * 0.5 + 0.25);
        const ground = height(x, z);
        emit(
          x + offset * Math.cos(a),
          ground + 0.68 * h,
          z + offset * Math.sin(a),
          h > 36 && hash % 3 ? 5 : 4,
          ground,
        );
      }
      // hillside row houses share side walls. use their street-facing windows
      // and the terrain under the front door, as in the detailed house mesh.
      for (const [x, z, , depth, h, a] of chunk.homes ?? []) {
        const front = depth * 0.5 + 0.25;
        const u = x - Math.sin(a) * front;
        const v = z + Math.cos(a) * front;
        const ground = height(u, v);
        emit(u, ground + h * 0.68, v, 4, ground);
      }
    });
  }
}
