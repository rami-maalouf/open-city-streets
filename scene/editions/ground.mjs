// the ground of a region as the page and the simulation have it: heights at the corners of cells, and two triangles in each.
// see groundHeight() in scene/lebanon/terrain.js.
export function groundOf(grid, heights, patches = []) {
  const base = surface(grid, heights);
  if (!patches.length) return base;
  const towns = patches.map((patch) => {
    const [n, e, s, w] = patch.bounds;
    const contains = (x, z) => x >= n && x <= s && z >= e && z <= w;
    return { ...surface(patch, patch.samples), contains, bounds: patch.bounds };
  });
  return {
    height(x, z) {
      return (towns.find((town) => town.contains(x, z)) ?? base).height(x, z);
    },
    // a bridge across a town must also follow the edges of its finer triangles.
    edges(x, z, u, v) {
      const cuts = base.edges(x, z, u, v);
      for (const town of towns) {
        const [n, e, s, w] = town.bounds;
        if (Math.max(x, u) < n || Math.min(x, u) > s || Math.max(z, v) < e || Math.min(z, v) > w) continue;
        for (const t of town.edges(x, z, u, v))
          if (town.contains(x + t * (u - x), z + t * (v - z))) cuts.push(t);
      }
      return [...new Set(cuts)].sort((a, b) => a - b);
    },
  };
}

function surface({ bounds: [north, east, south, west], cells: [rows, cols], metre }, heights) {
  const place = (x, z) => [((x - north) / (south - north)) * rows, ((west - z) / (west - east)) * cols];
  const within = (n, count) => Math.max(0, Math.min(count, n));
  return {
    height(x, z) {
      const [p, q] = place(x, z), i = within(p, rows), j = within(q, cols), row = Math.min(rows - 1, Math.floor(i)), col = Math.min(cols - 1, Math.floor(j));
      const a = i - row, b = j - col, corner = (r, c) => metre * heights[(row + r) * (cols + 1) + col + c];
      return a + b <= 1 ? (1 - a - b) * corner(0, 0) + a * corner(1, 0) + b * corner(0, 1) : (a + b - 1) * corner(1, 1) + (1 - a) * corner(0, 1) + (1 - b) * corner(1, 0);
    },
    // where a straight line passes over the edges of the triangles, as parts of its length. between two of them it has one slope.
    edges(x, z, u, v) {
      const [i, j] = place(x, z), [k, l] = place(u, v), found = [];
      for (const [from, to] of [[i, k], [j, l], [i + j, k + l]])
        for (let n = Math.ceil(Math.min(from, to)); n < Math.max(from, to); n++) found.push((n - from) / (to - from));
      return found.filter((t) => t > 0 && t < 1).sort((a, b) => a - b);
    },
  };
}
