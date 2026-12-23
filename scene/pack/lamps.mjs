// where the street lamps of a city shine, for deck/lamps.js.
import { cellOf, cellKey } from "../../deck/cells.js";
import { kinds } from "../../deck/lamps.js";

// metres from the ground to the bulb of a street lamp, and from its pole. see deck/props.js.
const height = 9.56, arm = 3.36;

// some blocks have cooler lamps than their neighbours.
function cool(x, z) {
  const block = Math.floor((x + z * 0.13) / 285) * 337 + Math.floor((z - x * 0.25) / 255);
  return (Math.imul(block, 0x9e3779b1) >>> 0) < 0x50000000;
}

// the lamps of the streets. each knows the number of its pole.
export function lampLocations(props) {
  const lamps = [];
  props.forEach(({ kind, x, z, angle = 0, side }, id) => {
    if (kind !== "lamp") return;
    const reach = side === -1 ? arm : -arm, u = x + reach * Math.cos(angle), v = z - reach * Math.sin(angle);
    lamps.push({ x: u, y: height, z: v, kind: cool(u, v) ? kinds.led : kinds.warm, id });
  });
  return lamps;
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
export function cityLamps({ props = [] } = {}, viaducts = []) {
  const cells = new Map();
  for (const lamp of [...lampLocations(props), ...deckLamps(viaducts)]) {
    const key = cellKey(cellOf(lamp.x), cellOf(lamp.z));
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(lamp);
  }
  return cells;
}
