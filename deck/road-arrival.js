// find a clear lane for a car near a place on the map.
import { line } from "./life-file.js";
import { openGround, spatialGrid } from "./spatial.js";

const range = 100;
// physics.rs uses three circles of radius 0.98 m at 1.26 m intervals. openGround keeps 1.2 m,
// which covers the gaps between them and coordinate rounding.
const radius = 1.2;
const axle = 1.26;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const square = (x, z) => x * x + z * z;

// the part of the map that an answer depends on, as north, east, south and west.
export const arrivalBox = ({ x, z }) => [x - 130, z - 130, x + 130, z + 130];

function segment([x, z], [u, v]) {
  const length = Math.hypot(u - x, v - z);
  if (length < 0.04) return;
  return { x, z, dx: (u - x) / length, dz: (v - z) / length, length };
}

function along(e, x, z) {
  return clamp((x - e.x) * e.dx + (z - e.z) * e.dz, 0, e.length);
}

function distance2(e, x, z) {
  const s = along(e, x, z);
  return square(x - e.x - s * e.dx, z - e.z - s * e.dz);
}

// the expressways have separate collision surfaces. only select a deck
// on a direct hit, then keep both axles inside its ends.
function highwayArrival(lanes, x, z, labels) {
  let best;
  for (const [index, lane] of lanes.entries()) {
    for (let i = 1; i < lane.length; i++) {
      const a = lane[i - 1],
        b = lane[i],
        e = segment(a, b);
      if (!e) continue;
      const projection = along(e, x, z);
      const halfWidth = a[3] + ((b[3] - a[3]) * projection) / e.length;
      if (distance2(e, x, z) > halfWidth ** 2) continue;
      const s = clamp(projection, i === 1 ? 3.1 : 0, e.length - (i === lane.length - 1 ? 3.1 : 0));
      const u = e.x + s * e.dx,
        v = e.z + s * e.dz;
      const distance = Math.hypot(u - x, v - z);
      if (!best || distance < best.distance)
        best = {
          x: u,
          z: v,
          heading: Math.atan2(e.dx, -e.dz),
          distance,
          name: labels?.[index] ?? (index ? "Gardiner W" : "Gardiner E"),
          highway: index + 1,
        };
    }
  }
  return best;
}

// life needs the streets around the place, see arrivalBox. lanes are those of a motorway on
// pillars. there is no answer where no car fits.
export function roadArrival({ x, z }, life, bounds, lanes = [], labels) {
  const [north, east, south, west] = bounds;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (x < north - range || x > south + range || z < east - range || z > west + range) return null;
  const elevated = highwayArrival(lanes, x, z, labels);
  if (elevated) return elevated;
  const cells = life.over(...arrivalBox({ x, z })), circles = [];
  // the cars at the kerb stand where the map has them until somebody moves them.
  for (const { parking } of cells) for (let i = 0; i < (parking?.count ?? 0); i++) for (const t of [-1.27, 0, 1.27]) {
    circles.push([parking.x[i] - Math.sin(parking.angle[i]) * t, parking.z[i] - Math.cos(parking.angle[i]) * t, 0.99]);
  }
  const clear = openGround(life, bounds, { circles });
  const streets = spatialGrid(32), edges = [];
  for (const { streets: table, names } of cells) for (let i = 0; i < (table?.count ?? 0); i++) {
    const width = table.width[i], one = Boolean(table.one[i]), k = i * 4, { box } = table;
    if (!(width >= 2 * radius)) continue;
    if (box[k] > x + 130 || box[k + 1] > z + 130 || box[k + 2] < x - 130 || box[k + 3] < z - 130) continue;
    const road = { width, one, name: names[table.name[i]] }, points = line(table, i);
    const lanes = one ? Math.max(1, Math.floor(width / 3.2)) : width > 13 ? 4 : 2;
    for (let n = 1; n < points.length; n++) {
      const e = segment(points[n - 1], points[n]);
      if (!e) continue;
      const [u, v] = points[n], pad = width / 2 + 3, edge = { ...e, road, lanes };
      edges.push(edge);
      streets.add(Math.min(e.x, u) - pad, Math.min(e.z, v) - pad, Math.max(e.x, u) + pad, Math.max(e.z, v) + pad, edge);
    }
  }
  function paved(x, z) {
    return streets.at(x, z).some((e) => distance2(e, x, z) <= (e.road.width / 2 - 1) ** 2);
  }
  function crossing(edge, x, z) {
    return streets
      .at(x, z)
      .some(
        (e) =>
          e.road !== edge.road &&
          Math.abs(edge.dx * e.dx + edge.dz * e.dz) < 0.85 &&
          distance2(e, x, z) < (e.road.width / 2 + 3) ** 2,
      );
  }
  let best = null,
    score = Infinity;
  for (const edge of edges) {
    const { road, dx, dz, length, lanes } = edge;
    const { width, one, name } = road;
    const center = along(edge, x, z);
    if (distance2(edge, x, z) > range ** 2) continue;
    for (let lane = 0; lane < lanes; lane++) {
      // positive offsets point right, looking in digitized road order.
      const side = clamp(((lane + 0.5) / lanes - 0.5) * width, radius - width / 2, width / 2 - radius);
      const sign = !one && side < 0 ? -1 : 1;
      const fx = dx * sign,
        fz = dz * sign;
      const a = edge.x - side * dz,
        b = edge.z + side * dx;
      // try the exact projection first, then work outward in both directions
      // around parked cars and intersections. later samples only get farther.
      for (let step = 0; step <= range; step += 2) {
        if (step > score || (step > center && step > length - center)) break;
        for (const offset of step ? [-step, step] : [0]) {
          const s = center + offset;
          if (s < 0 || s > length) continue;
          const u = a + s * dx,
            v = b + s * dz;
          const distance = Math.hypot(u - x, v - z);
          if (distance > range || distance >= score) continue;
          if (!paved(u + fx * 4, v + fz * 4)) continue;
          // require room for the body and the first 2.5 m of travel. prefer
          // extra room to accelerate and a position outside the junction.
          let free = -1;
          while (free <= 8 && clear(u + fx * axle * free, v + fz * axle * free)) free++;
          if (free < 4) continue;
          const cost = distance + (9 - free) * 2 + (crossing(edge, u, v) ? 16 : 0);
          if (cost >= score) continue;
          score = cost;
          best = { x: u, z: v, heading: Math.atan2(fx, -fz), name: name || "Local road", distance };
        }
      }
    }
  }
  return best;
}
