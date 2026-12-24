import * as T from "./three.js";

const tau = 2 * Math.PI;

// loft a regular grid with independent paint coordinates for every curved panel.
export function skin(rows, cols, point, reverse = false) {
  const positions = [],
    texels = [],
    indices = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) {
      const [x, y, z, u, v] = point(i / rows, j / cols);
      positions.push(x, y, z);
      texels.push(u, v);
      if (i === rows || j === cols) continue;
      const a = i * (cols + 1) + j,
        b = a + cols + 1;
      if (reverse) indices.push(a, a + 1, b, b, a + 1, b + 1);
      else indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("uv", new T.Float32BufferAttribute(texels, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}

// stations run nose to tail, with independent upper and lower radii and optional belly fairing.
export function hull(stations, segments = 40, floor = -Infinity) {
  return skin(stations.length - 1, segments, (s, t) => {
    const [z, r, mid, top, bottom, flare = 0] = stations[Math.round(s * (stations.length - 1))];
    const h = Math.cos(t * tau);
    return [
      r * Math.sin(t * tau) * (1 + flare * Math.min(h, 0) ** 2),
      Math.max(floor, mid + h * (h > 0 ? top - mid : mid - bottom)),
      z,
      (z - stations[0][0]) / (stations.at(-1)[0] - stations[0][0]),
      t,
    ];
  });
}
