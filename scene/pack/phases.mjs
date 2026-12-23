// when each traffic light turns green.
//
// opposite approaches of a crossing share a phase. crossings further down a street run their
// own staggered cycles of 48 seconds, see trafficLights in deck/traffic-flow.js.
import { spatialGrid } from "../../deck/spatial.js";

const cycle = 48;
const square = (a, b) => a * a + b * b;
// the streets of downtown toronto are turned a little against the compass.
const axis = (dx, dz) => (Math.abs(dx - 0.3 * dz) > Math.abs(dz + 0.3 * dx) ? 0 : cycle / 2);

// the places where streets with different names meet, with the start of their cycle.
function crossings(roads) {
  const places = new Map(), phases = new Map(), grid = spatialGrid(30);
  for (const { name, points } of roads) for (const [x, z] of points) {
    const key = x + "," + z;
    if (!places.has(key)) places.set(key, { x, z, names: new Set() });
    places.get(key).names.add(name);
  }
  for (const place of places.values()) {
    const { x, z, names } = place;
    if (names.size < 2) continue;
    // the two halves of a divided street have separate points but share one controller.
    const key = [...names].sort().join("|"), close = phases.get(key);
    place.delay = close && square(close.x - x, close.z - z) < 38 ** 2 ? close.delay
      : (((Math.round(x / 38) * 7 + Math.round(z / 38) * 11) % cycle) + cycle) % cycle;
    phases.set(key, place);
    grid.add(x - 26, z - 26, x + 26, z + 26, place);
  }
  return grid;
}

// match every light to the crossing ahead of it.
export function signalDelays(roads, heads) {
  const grid = crossings(roads);
  return heads.map(({ x, z, dx, dz }) => {
    let best = Infinity, delay = 0;
    for (const place of grid.at(x, z)) {
      const u = place.x - x, v = place.z - z, forward = u * dx + v * dz, across = u * dz - v * dx;
      if (forward < 4 || forward > 19 || Math.abs(across) > 11) continue;
      const distance = square(forward - 10, across);
      if (distance >= best) continue;
      best = distance;
      delay = place.delay;
    }
    return delay + axis(dx, dz);
  });
}
