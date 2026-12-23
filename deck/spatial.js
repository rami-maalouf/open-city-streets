// index static footprints once. the grid is local to this district in metres.
export function spatialGrid(size) {
  const cells = new Map(),
    none = [];
  const key = (x, z) => x * 65536 + z;
  const cell = (value) => Math.floor(value / size);
  return {
    add(x0, z0, x1, z1, item) {
      for (let x = cell(x0); x <= cell(x1); x++)
        for (let z = cell(z0); z <= cell(z1); z++) {
          const id = key(x, z);
          let items = cells.get(id);
          if (!items) cells.set(id, (items = []));
          items.push(item);
        }
    },
    at(x, z) {
      return cells.get(key(cell(x), cell(z))) ?? none;
    },
    // duplicate candidates on a cell boundary are safe for minimum-distance queries.
    *overlap(x0, z0, x1, z1) {
      for (let x = cell(x0); x <= cell(x1); x++)
        for (let z = cell(z0); z <= cell(z1); z++) {
          const items = cells.get(key(x, z));
          if (items) yield* items;
        }
    },
  };
}

// share the same building edges and obstacle discs between camera, foot traffic
// and debris. a parking fleet supplies live discs in place of its baked positions.
const streetCache = new WeakMap();
function streetIndex(district, parking) {
  const key = parking ?? district;
  if (streetCache.has(key)) return streetCache.get(key);
  const { fixed, moving } = parking
    ? parking.cameraObstacles(district.obstacles)
    : { fixed: district.obstacles ?? [], moving: [] };
  const walls = spatialGrid(32),
    obstacles = spatialGrid(32);
  for (const item of fixed) {
    const [x, z, r] = item;
    obstacles.add(x - r, z - r, x + r, z + r, item);
  }
  for (const polygon of district.buildings ?? []) {
    let [ax, az] = polygon.at(-1);
    for (const [bx, bz] of polygon) {
      const length = Math.hypot(bx - ax, bz - az);
      if (length > 0.001) {
        const wall = {
          ax,
          az,
          length,
          tx: (bx - ax) / length,
          tz: (bz - az) / length,
          minX: Math.min(ax, bx),
          minZ: Math.min(az, bz),
          maxX: Math.max(ax, bx),
          maxZ: Math.max(az, bz),
        };
        walls.add(wall.minX, wall.minZ, wall.maxX, wall.maxZ, wall);
      }
      ax = bx;
      az = bz;
    }
  }
  const index = { walls, obstacles, moving };
  streetCache.set(key, index);
  return index;
}

// sweep a disc along a unit direction. on contact, return the safe distance
// and optionally the outward normal at the first face or rounded corner.
export function streetClearance(district, { parking, staticOnly, radius = 0.34 } = {}) {
  const { walls, obstacles, moving } = streetIndex(district, parking);
  return function clearance(x, z, dx, dz, reach, normal) {
    const endX = x + dx * reach,
      endZ = z + dz * reach;
    const minX = Math.min(x, endX) - radius,
      maxX = Math.max(x, endX) + radius;
    const minZ = Math.min(z, endZ) - radius,
      maxZ = Math.max(z, endZ) + radius;
    function circle(u, v, r) {
      const along = u * dx + v * dz;
      if (along <= 0 || along > reach + r) return;
      const cross = u * dz - v * dx;
      const chord = r * r - cross * cross;
      if (chord <= 0) return;
      const distance = Math.max(0, along - Math.sqrt(chord));
      if (distance >= reach) return;
      reach = distance;
      if (normal) {
        const a = dx * reach - u,
          b = dz * reach - v;
        const length = Math.hypot(a, b);
        normal.x = a / length;
        normal.z = b / length;
      }
    }
    for (const w of walls.overlap(minX, minZ, maxX, maxZ)) {
      if (w.minX > maxX || w.minZ > maxZ || w.maxX < minX || w.maxZ < minZ) continue;
      const u = w.ax - x,
        v = w.az - z;
      circle(u, v, radius);
      const offset = u * w.tz - v * w.tx;
      const rate = dx * w.tz - dz * w.tx;
      if (offset * rate <= 0) continue;
      const side = Math.sign(offset);
      const distance = Math.max(0, (offset - side * radius) / rate);
      if (distance >= reach) continue;
      const along = (dx * distance - u) * w.tx + (dz * distance - v) * w.tz;
      if (along < 0 || along > w.length) continue;
      reach = distance;
      if (normal) {
        normal.x = -side * w.tz;
        normal.z = side * w.tx;
      }
    }
    for (const [cx, cz, r] of obstacles.overlap(minX, minZ, maxX, maxZ))
      circle(cx - x, cz - z, r + radius);
    if (!staticOnly) for (const [cx, cz, r] of moving) circle(cx - x, cz - z, r + radius);
    return reach;
  };
}

// how high the pavement lies. the cells around the player answer, see deck/pavement.js. a height
// that somebody keeps is good for one version.
export function surfaceHeight(scene) {
  let city;
  const pavement = () => (city ??= scene.getObjectByName("city"))?.userData.pavement;
  const height = (x, z, top) => pavement()?.height(x, z, top) ?? 0;
  return Object.defineProperty(height, "version", { get: () => pavement()?.version ?? 0 });
}
