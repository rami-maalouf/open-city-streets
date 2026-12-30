// a coarse raster knows no cutting and no embankment. where its corners are 180 m apart, a highway along a gorge climbs its
// walls, at a slope that no car can take. so the land comes to the main roads: it moves as little as it can, until none of them
// is steeper than its limit. the page and the simulation read the same corners, so both see the same land.
import { groundOf } from "./ground.mjs";

// the widest roads are the gentlest ones: the width of a road from which on a limit counts, and the limit.
export const limits = [[10, 0.1], [8.6, 0.12]];
// a step of a metre between two corners is half of this, so nobody needs a closer answer.
const close = 0.01, rounds = 4000;

// free says which corners may move, by their number. it changes the heights, and gives back how many corners have moved.
export function evenGround(grid, heights, roads, { free, outside }) {
  const { bounds: [north, east, south, west], cells: [rows, cols], metre } = grid, wide = cols + 1, { edges } = groundOf(grid, heights);
  const down = (south - north) / rows, across = (west - east) / cols, rules = new Map();
  for (const [, width, , , p] of roads) {
    const limit = limits.find(([from]) => width >= from)?.[1];
    if (!limit) continue;
    for (let k = 0; k < p.length - 2; k += 2) {
      const [x, z, u, v] = [p[k], p[k + 1], p[k + 2], p[k + 3]], long = Math.hypot(u - x, v - z), cuts = long ? [0, ...edges(x, z, u, v), 1] : [];
      for (let i = 1; i < cuts.length; i++) {
        const t = (cuts[i] + cuts[i - 1]) / 2, a = (x + t * (u - x) - north) / down, b = (west - z - t * (v - z)) / across, r = Math.floor(a), c = Math.floor(b);
        if ((cuts[i] - cuts[i - 1]) * long < 1 || Math.min(r, c) < 0 || r >= rows || c >= cols || outside(x + t * (u - x), z + t * (v - z)) < 0) continue;
        // in one triangle the slope along a road is a sum of its three corners. roads in nearly the same direction are one rule.
        const n = r * wide + c, first = a - r + b - c <= 1, s = (metre * (u - x)) / long / down, e = (metre * (z - v)) / long / across;
        const id = [n, first, Math.round(40 * Math.atan2(e, s))].join();
        if (rules.get(id)?.limit <= limit) continue;
        const corners = first ? [n, n + wide, n + 1] : [n + wide + 1, n + 1, n + wide], shares = first ? [-s - e, s, e] : [s + e, -s, -e];
        const moves = shares.map((share, q) => (free(corners[q]) ? share : 0)), square = moves.reduce((sum, m) => sum + m * m, 0);
        if (square) rules.set(id, { corners, shares, moves, square, limit, push: 0 });
      }
    }
  }
  // each rule pushes its corners as far as it must, and takes back what it has pushed too much. so the land that comes out is
  // the one nearest to the first one (the method of hildreth and dykstra).
  const now = Float64Array.from(heights);
  for (let round = 0, most = 1; most > close / 10 && round < rounds; round++) {
    most = 0;
    for (const rule of rules.values()) {
      const { corners: [a, b, c], shares, moves, square, limit } = rule;
      const slope = shares[0] * now[a] + shares[1] * now[b] + shares[2] * now[c] - rule.push * square;
      const push = (Math.max(-limit, Math.min(limit, slope)) - slope) / square, more = push - rule.push;
      if (!more) continue;
      now[a] += more * moves[0];
      now[b] += more * moves[1];
      now[c] += more * moves[2];
      rule.push = push;
      most = Math.max(most, Math.abs(more * square));
    }
  }
  let moved = 0;
  now.forEach((h, n) => {
    // land stays land.
    const height = heights[n] > 0 ? Math.max(1, Math.round(h)) : heights[n];
    if (height !== heights[n]) moved++;
    heights[n] = height;
  });
  return moved;
}
