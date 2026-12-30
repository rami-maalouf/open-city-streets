import { carGap } from "./life-file.js";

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

const inside = (plan, x, z) => {
  let odd = false;
  for (let i = plan.from, j = plan.to - 1; i < plan.to; j = i++) {
    const a = plan.x[j], b = plan.z[j], u = plan.x[i], v = plan.z[i];
    if (b > z !== v > z && x < a + ((u - a) * (z - b)) / (v - b)) odd = !odd;
  }
  return odd;
};

// sweep a disc along a unit direction. on contact, return the safe distance and optionally
// the outward normal at the first face or rounded corner. life has the walls and the round
// things of the street, see deck/life.js. parked cars move, so their discs come from the fleet.
export function streetClearance(life, { parking, staticOnly, wallsOnly, radius = 0.34 } = {}) {
  const moving = staticOnly ? [] : parking?.circles ?? [];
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
    // the start of the wall, its direction and its length.
    life.near("walls", minX, minZ, maxX, maxZ, ({ data }, row) => {
      const i = row * 5, u = data[i] - x, v = data[i + 1] - z;
      const tx = data[i + 2], tz = data[i + 3], length = data[i + 4];
      const s = u + x + tx * length, t = v + z + tz * length;
      if (Math.min(data[i], s) > maxX || Math.max(data[i], s) < minX) return;
      if (Math.min(data[i + 1], t) > maxZ || Math.max(data[i + 1], t) < minZ) return;
      circle(u, v, radius);
      const offset = u * tz - v * tx;
      const rate = dx * tz - dz * tx;
      if (offset * rate <= 0) return;
      const side = Math.sign(offset);
      const distance = Math.max(0, (offset - side * radius) / rate);
      if (distance >= reach) return;
      const along = (dx * distance - u) * tx + (dz * distance - v) * tz;
      if (along < 0 || along > length) return;
      reach = distance;
      if (normal) {
        normal.x = -side * tz;
        normal.z = side * tx;
      }
    });
    if (wallsOnly) return reach;
    life.near("obstacles", minX, minZ, maxX, maxZ, (table, i) =>
      circle(table.x[i] - x, table.z[i] - z, table.r[i] + radius));
    for (const [cx, cz, r] of moving) circle(cx - x, cz - z, r + radius);
    return reach;
  };
}

// true where a car could stand: inside the map, outside every house and lake, and beside
// everything on the street. animals and arrivals from the map ask for it.
export function openGround(life, bounds, parking) {
  const [north, east, south, west] = bounds, gap = carGap;
  return function clear(x, z) {
    if (x < north + gap || z < east + gap || x > south - gap || z > west - gap) return false;
    let free = true;
    const round = (u, v, r) => (free &&= (x - u) ** 2 + (z - v) ** 2 > (r + gap) ** 2);
    for (const name of ["buildings", "water"]) life.near(name, x, z, x, z, (table, i) => {
      const { box, start } = table, k = i * 4;
      if (!free || x < box[k] - gap || z < box[k + 1] - gap || x > box[k + 2] + gap || z > box[k + 3] + gap) return;
      const { x: px, z: pz } = table, from = start[i], to = start[i + 1];
      for (let i = from, j = to - 1; free && i < to; j = i++) {
        const dx = px[i] - px[j], dz = pz[i] - pz[j];
        const t = Math.max(0, Math.min(1, ((x - px[j]) * dx + (z - pz[j]) * dz) / (dx * dx + dz * dz || 1)));
        round(px[j] + t * dx, pz[j] + t * dz, 0);
      }
      free &&= !inside({ x: px, z: pz, from, to }, x, z);
    });
    const reach = 2 * gap;
    if (free) life.near("obstacles", x - reach, z - reach, x + reach, z + reach, (table, i) => round(table.x[i], table.z[i], table.r[i]));
    if (free) life.near("props", x - reach, z - reach, x + reach, z + reach, (table, i) => round(table.x[i], table.z[i], 0.2));
    if (free) for (const [u, v, r] of parking?.circles ?? []) round(u, v, r);
    return free;
  };
}

// the walls and round things of a place that is not part of the city, like a room.
export function plan({ buildings = [], obstacles = [] }) {
  const data = buildings.flatMap((outline) => outline.flatMap(([x, z], i) => {
    const [u, v] = outline.at(i - 1), length = Math.hypot(x - u, z - v);
    return length > 0.001 ? [u, v, (x - u) / length, (z - v) / length, length] : [];
  }));
  const [x, z, r] = [0, 1, 2].map((k) => obstacles.map((row) => row[k]));
  const tables = { walls: [{ data }, data.length / 5], obstacles: [{ x, z, r }, r.length] };
  return {
    near(name, x0, z0, x1, z1, visit) {
      const [table, count] = tables[name] ?? [null, 0];
      for (let i = 0; i < count; i++) visit(table, i);
    },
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
