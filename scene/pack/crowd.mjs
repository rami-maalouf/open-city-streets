// the survey measures crossings at a point. blend nearby sites and taper to
// neutral between them, with less influence for older counts.
export function crowdActivity(sites) {
  const radius = 200;
  const cells = new Map();
  for (const [x, z, rate, year] of sites) {
    const importance = Math.max(-0.45, Math.min(0.65, Math.log2((rate + 55) / 450) * 0.22));
    const confidence = Math.min(1, Math.max(0.25, (year - 2008) / 12));
    const cellX = Math.floor(x / radius),
      cellZ = Math.floor(z / radius);
    for (let i = cellX - 1; i <= cellX + 1; i++)
      for (let j = cellZ - 1; j <= cellZ + 1; j++) {
        const key = i * 1024 + j;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push({ x, z, delta: importance * confidence });
      }
  }
  return (x, z) => {
    const cell = cells.get(Math.floor(x / radius) * 1024 + Math.floor(z / radius));
    if (!cell) return 1;
    let total = 0,
      weights = 0;
    for (const site of cell) {
      const d2 = ((x - site.x) ** 2 + (z - site.z) ** 2) / (radius * radius);
      if (d2 >= 1) continue;
      const weight = (1 - d2) ** 3 / (1 + 12 * d2);
      total += weight * site.delta;
      weights += weight;
    }
    return 1 + total / Math.max(1, weights);
  };
}
