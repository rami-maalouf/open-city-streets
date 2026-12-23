// choose where the raccoons of toronto look for food: in parks, along walks and at popular stops.
import { openGround, spatialGrid } from "../../deck/spatial.js";
import { randomStream } from "../../deck/surfaces.js";
import { homes } from "../../deck/wildlife.js";
import { openLife } from "./life.mjs";

// daytime residents at the tower plaza and popular stops. each bearing follows
// the local pavement so an animal can forage without walking into the road.
const residents = [
  [-188, -381, 1.2], // cn tower
  [-42.76, -1179.05, -0.99], // ferry terminal
  [-566.24, -954, 0.28], // union
  [-1696.66, -876.31, 1.87], // yonge and dundas
  [-1567.3, 859.3, -1.29], // kensington
  [-2202.43, 433.21, 1.81], // university of toronto
  [-2502.7, 34.8, 0.3], // queen's park
  [-1128.87, -2602.05, 0.32], // distillery
  [-3024.1, 174.26, 1.87], // rom
  [-898.88, -1651.41, 1.7], // st. lawrence
];

// intersect a row with the park outline, keeping separate spans for concave parks.
function parkRows(outline, add) {
  const zs = outline.map((p) => p[1]);
  const low = Math.min(...zs), high = Math.max(...zs);
  const rows = Math.ceil((high - low) / 55);
  for (let i = 0; i < rows; i++) {
    const z = low + ((i + 0.5) / rows) * (high - low);
    const cuts = [];
    let [a, b] = outline.at(-1);
    for (const [x, y] of outline) {
      if ((b > z) !== (y > z)) cuts.push(a + ((z - b) * (x - a)) / (y - b));
      a = x;
      b = y;
    }
    cuts.sort((u, v) => u - v);
    for (let j = 1; j < cuts.length; j += 2) {
      const width = cuts[j] - cuts[j - 1];
      if (width < 5) continue;
      const n = Math.ceil(width / 62);
      for (let k = 0; k < n; k++) add(cuts[j - 1] + ((k + 0.5) / n) * width, z);
    }
  }
}

export function habitat(district, footways) {
  const clear = openGround(openLife({ district }), district.bounds), sites = [], grid = spatialGrid(64);
  const random = randomStream(6219);
  function add(x, z, angle, kind) {
    [x, z] = [x, z].map((n) => Math.round(n * 100) / 100);
    if (!clear(x, z)) return;
    for (const other of grid.overlap(x - 38, z - 38, x + 38, z + 38))
      if (Math.hypot(other.x - x, other.z - z) < 38) return;
    const site = { x, z, angle, home: homes.indexOf(kind) };
    grid.add(x, z, x, z, site);
    sites.push(site);
  }
  // the right curb at the bremner start, just beyond the parking sign.
  add(21.05, -280.5, 0.499, "start");
  for (const [x, z, yaw] of residents) add(x, z, yaw, "landmark");
  for (const park of district.parks) parkRows(park, (x, z) => add(x, z, random() * 2 * Math.PI, "park"));
  for (const walk of footways.walks) {
    let next = 7 + random() * 60;
    for (let i = 1; i < walk.length; i++) {
      const [x, z] = walk[i - 1], [u, v] = walk[i];
      const length = Math.hypot(u - x, v - z);
      while (next < length) {
        add(x + ((u - x) * next) / length, z + ((v - z) * next) / length, Math.atan2(u - x, v - z), "walk");
        next += 70 + random() * 40;
      }
      next -= length;
    }
  }
  return sites;
}
