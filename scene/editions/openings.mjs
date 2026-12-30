// where the ground around a city is open. its pavement and its parks go on for some metres beyond the streets of the district,
// and the roads of the region begin there. above one that goes down to a tunnel the page opens the land while somebody plays.
// scene/pack/openings.mjs opens the ground of the city at the same places, so this asks the page for them.

// the ground of a city ends before it is so many metres wide.
const beside = 200;

// load brings a module of the page, roads are those of the whole region, core is the border of the city, and level is the land.
export async function groundOpenings(load, { roads, core, level }) {
  const [{ roadIndex }, { lifted }] = await Promise.all(["roads.js", "decks.js"].map(load)), [north, east, south, west] = core;
  const over = (a, b, from, to) => Math.min(a, b) < to + beside && Math.max(a, b) > from - beside;
  const near = [...roads].filter(([, , , , p]) => {
    for (let k = 0; k < p.length - 2; k += 2) if (over(p[k], p[k + 2], north, south) && over(p[k + 1], p[k + 3], east, west)) return true;
    return false;
  });
  const { decks } = roadIndex({ roads: near, core, buildings: [], airports: [] }, level), found = [];
  near.forEach((road, r) => {
    const [, , , , p] = road;
    for (let k = 0; k < p.length - 2; k += 2) {
      if (!lifted(road, k)) continue;
      const [x, z] = [p[k], p[k + 1]], length = Math.hypot(p[k + 2] - x, p[k + 3] - z), u = (p[k + 2] - x) / length, v = (p[k + 3] - z) / length;
      const along = (a, b) => (a - x) * u + (b - z) * v;
      // it draws the piece in steps, but not below the streets of the city. at the end it says where the ground has to be open.
      let first = Infinity, last = -Infinity;
      const drawing = decks.lay(r, k, (...corners) => {
        for (const [a, , b] of corners.slice(0, 4)) [first, last] = [Math.min(first, along(a, b)), Math.max(last, along(a, b))];
      });
      let step = drawing.next();
      while (!step.done) step = drawing.next();
      for (const [a, b, c, d, half] of step.value) {
        const from = Math.max(first, along(a, b)), to = Math.min(last, along(c, d));
        if (to - from > 0.01) found.push([x + from * u, z + from * v, x + to * u, z + to * v, half]);
      }
    }
  });
  return found;
}
