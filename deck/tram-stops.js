// the poles and flags at the stops of the streetcars are one mesh. their wires hang in deck/wires.js.
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";

export function tramStops(lines) {
  const bars = [],
    uv = [],
    signs = [],
    markers = new Set();
  function strip(a, b, c, d) {
    for (const v of [a, b, c, c, d, a]) bars.push(...v);
  }
  function pole(x, z, h, r) {
    strip([x - r, 0, z], [x + r, 0, z], [x + r, h, z], [x - r, h, z]);
    strip([x, 0, z - r], [x, 0, z + r], [x, h, z + r], [x, h, z - r]);
  }
  function flag(x, z, dx, dz) {
    const a = [x + dz * 0.21, 2.03, z - dx * 0.21],
      b = [x - dz * 0.21, 2.03, z + dx * 0.21];
    const c = [b[0], 2.97, b[2]],
      d = [a[0], 2.97, a[2]];
    for (const [dir, vertices] of [
      [-1, [a, b, c, c, d, a]],
      [1, [b, a, d, d, c, b]],
    ]) {
      for (const [u, y, v] of vertices) signs.push(u + dir * dx * 0.018, y, v + dir * dz * 0.018);
      uv.push(0, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 0);
    }
  }
  for (const line of lines) {
    for (const [at, , side] of line.stops) {
      // mark the rear of a narrow boarding island so the pole clears the front door.
      const { x, z, dx, dz } = line.sample(at + (side < 3 ? -14.6 : 15.9)),
        u = x - dz * side,
        v = z + dx * side;
      const key = Math.round(u / 4) + "," + Math.round(v / 4);
      if (markers.has(key)) continue;
      markers.add(key);
      pole(u, v, 2.04, 0.038);
      flag(u, v, dx, dz);
    }
  }
  const paint = canvasMap(128, 288, (ctx) => {
    ctx.fillStyle = "#f6f5e7";
    ctx.fillRect(0, 0, 128, 288);
    ctx.fillStyle = "#c81329";
    ctx.fillRect(0, 0, 128, 155);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.font = "bold 37px Arial";
    ctx.fillText("TTC", 64, 49);
    ctx.fillRect(23, 67, 82, 58);
    ctx.fillStyle = "#c81329";
    ctx.fillRect(31, 75, 66, 24);
    ctx.fillRect(42, 113, 42, 4);
    ctx.fillStyle = "#14212d";
    ctx.font = "bold 31px Arial";
    ctx.fillText("STOP", 64, 203);
    ctx.fillStyle = "#c81329";
    ctx.fillRect(12, 227, 104, 8);
    ctx.fillRect(12, 246, 76, 5);
  });
  paint.flipY = true;
  // the poles take their colour from their corners, and one white place of the picture.
  const iron = new T.Color(0x343943), count = bars.length / 3, colours = new Float32Array(bars.length + signs.length).fill(1);
  for (let i = 0; i < count; i++) iron.toArray(colours, i * 3);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute([...bars, ...signs], 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute([...Array(count).fill([60 / 128, 1 - 106 / 288]).flat(), ...uv], 2));
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ map: paint, vertexColors: true, side: T.DoubleSide }));
  // deck/past.js takes it away with the other things of today.
  mesh.name = "TTC stops";
  return mesh;
}
