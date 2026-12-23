// find the lamps of the traffic lights in a city that has them in its model.
//
// the exporter builds each lit lens from six or eight tapered quads. the game draws its own
// lamps, which change colour, at the centres of those and facing the same way.
export function signalHeads(p) {
  const heads = [], count = p.length / 3;
  const apart = (a, b) => Math.max(...[0, 1, 2].map(k => Math.abs(p[a * 3 + k] - p[b * 3 + k])));
  for (let first = 0; first < count;) {
    let n = 0, x = 0, y = 0, z = 0, dx = 0, dz = 0;
    for (let i = first; i + 3 < count && n < 8; i += 4) {
      x += p[i * 3];
      y += p[i * 3 + 1];
      z += p[i * 3 + 2];
      dx += p[i * 3] - p[(i + 2) * 3];
      dz += p[i * 3 + 2] - p[(i + 2) * 3 + 2];
      n++;
      if (n >= 6 && apart(i + 1, first) < 0.001) break;
    }
    const length = Math.hypot(dx, dz);
    if ((n !== 6 && n !== 8) || length < 0.02) return [];
    const [place, facing] = [[x / n, y / n, z / n], [dx / length, dz / length]];
    const [a, b, c] = place.map(metres => +metres.toFixed(3)), [u, v] = facing.map(part => +part.toFixed(4));
    heads.push({ x: a, y: b, z: c, dx: u, dz: v });
    first += n * 4;
  }
  return heads;
}
