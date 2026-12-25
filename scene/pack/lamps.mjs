// where the street lamps of a city shine, for deck/lamps.js.
import { cellOf, cellKey } from "../../deck/cells.js";
import { kinds } from "../../deck/lamps.js";
import { polesOf } from "../../deck/poles.js";

// some blocks have cooler lamps than their neighbours.
function cool(x, z) {
  const block = Math.floor((x + z * 0.13) / 285) * 337 + Math.floor((z - x * 0.25) / 255);
  return (Math.imul(block, 0x9e3779b1) >>> 0) < 0x50000000;
}

// the lamps of the streets. each knows the number of its pole.
export function lampLocations(props, city = "toronto-drive") {
  return props.flatMap((prop, id) => prop.kind === "lamp" ? polesOf(city).bulbs(prop).map(({ warm, ...at }) =>
    ({ ...at, kind: !warm && cool(at.x, at.z) ? kinds.led : kinds.warm, id })) : []);
}

// match the pole spacing and outreach used by scene/gardiner.py. nobody drives into these.
export function deckLamps(viaducts) {
  const lamps = [];
  for (const path of viaducts) {
    for (let i = 8; i < path.length - 5; i += 8) {
      const [x, z, y, width] = path[i];
      const [a, b] = path[i - 1], [u, v] = path[i + 1];
      const scale = (width - 3) / Math.hypot(u - a, v - b);
      lamps.push({ x: x - (v - b) * scale, y: y + 8.26, z: z + (u - a) * scale, kind: kinds.deck, id: -1 });
    }
  }
  return lamps;
}

// all of them by the cell that they stand in.
export function cityLamps({ props = [] } = {}, viaducts = [], city) {
  const cells = new Map();
  for (const lamp of [...lampLocations(props, city), ...deckLamps(viaducts)]) {
    const key = cellKey(cellOf(lamp.x), cellOf(lamp.z));
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(lamp);
  }
  return cells;
}
