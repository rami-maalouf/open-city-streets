import { spatialGrid } from "./spatial.js";

// inner edge of the islands in both resolutions of the regional land mask.
// leave the shallow channels outside the course and a straight face at centre island.
export const islands = [
  [1370, -400], [1610, -560], [1610, -800], [1790, -960], [1850, -1100],
  [1900, -1140], [1900, -1240],
  [1870, -1320], [1860, -1500], [1770, -1680], [1770, -2000], [1720, -2150],
  [1680, -2240], [1430, -2360], [1160, -2560], [930, -2700], [745, -2800], [730, -2980],
];
const west = [400, -400], east = [150, -2980];
export const limits = [
  [...west, ...islands[0]],
  [...east, ...islands.at(-1)],
];

// three parts of the quay as the street survey has it, see scene/harbour.test.mjs.
export const quay = [
  [
    [295.36, -960.65], [137.52, -961.57], [202.62, -993.93], [260.15, -1020.5], [241.73, -1055.96],
    [193.9, -1033.09], [155.86, -1110.61], [159.6, -1111.32], [164.22, -1120.58], [159.15, -1125.11],
    [144.41, -1118.43], [137.9, -1132.37], [189.21, -1157.28],
  ],
  [
    [40.24, -1447.51], [19.48, -1486.13], [-102.2, -1723.81], [-178.38, -1870.83], [-319.17, -1804.63],
    [-352.02, -1870.43], [-270.6, -1910.31], [-212.13, -1937.61], [-236.81, -1983.68], [-300.25, -2108.89],
    [-321.53, -2148.69], [-360.3, -2225.3], [-511.55, -2519.71], [-634.26, -2460.93], [-664.12, -2514.29],
    [-547.65, -2585.04],
  ],
  [[-163.42, -2812.15], [-140.27, -2826.56], [-111.8, -2842.77]],
];
const mainland = [
  west,
  // round marina four and the tips of the finger piers.
  [371, -400], [349, -572], [341, -632], [386, -704], [386, -715], [362, -890], [362, -903],
  ...quay[0],
  // outside the two tied-up ferries and the jack layton slips.
  [119, -1301], [102, -1342], [82, -1386],
  ...quay[1],
  // close the narrow inlet at the eastern end of the harbour.
  [-450, -2665], [-350, -2687],
  ...quay[2],
  east,
];

export function createHarbour() {
  const outline = [...islands, ...mainland.toReversed()];
  const edges = [];
  const grid = spatialGrid(64);
  const pad = 6; // widest hull probe in metres
  let [x, z] = outline.at(-1);
  for (const [u, v] of outline) {
    edges.push([x, z, u, v]);
    const length = Math.hypot(u - x, v - z);
    grid.add(
      Math.min(x, u) - pad, Math.min(z, v) - pad,
      Math.max(x, u) + pad, Math.max(z, v) + pad,
      { x, z, length, tx: (u - x) / length, tz: (v - z) / length },
    );
    x = u;
    z = v;
  }

  // each step moves less than the smallest probe radius. the centre stays
  // on the water side, so the closest point also gives the direction out.
  function contact(x, z, radius) {
    let hit = null;
    let nearest = radius * radius;
    for (const wall of grid.at(x, z)) {
      const dx = x - wall.x, dz = z - wall.z;
      const along = Math.max(0, Math.min(wall.length, dx * wall.tx + dz * wall.tz));
      const a = dx - along * wall.tx, b = dz - along * wall.tz;
      const squared = a * a + b * b;
      if (squared >= nearest) continue;
      nearest = squared;
      const d = Math.sqrt(squared);
      hit = {
        nx: d ? a / d : wall.tz,
        nz: d ? b / d : -wall.tx,
        depth: radius - d,
      };
    }
    return hit;
  }
  return { edges, contact };
}
