import * as T from "../three.js";
import { shortName } from "../route.js";
import { mobile } from "../mobile.js";

// one sheet of street names and one mesh for a town centre. a driver
// approaching from either direction should be able to read both blades.
export function streetSigns(group, box, height, { id, posts }) {
  if (!posts?.length) return;
  const names = new Set(posts.flatMap(([, , first, , second]) => [first, second]));
  const canvas = document.createElement("canvas");
  const cell = mobile ? 256 : 512, row = cell / 5;
  const columns = Math.min(4, Math.ceil(names.size / 12));
  canvas.width = columns * cell;
  canvas.height = Math.ceil(names.size / columns) * Math.ceil(row);
  const c = canvas.getContext("2d");
  const blue = "#125080", green = "#085745";
  const ink = /Hamilton|Kitchener|Waterloo|Cambridge|Guelph|Oakville|Burlington/.test(id) ? green : blue;
  c.fillStyle = ink;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = c.strokeStyle = "#f6fcff";
  c.lineWidth = cell / 128;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "bold " + row * 0.62 + "px system-ui";
  const entries = new Map();
  for (const name of names) {
    const text = shortName(name).replace(/ Road\b/, " Rd").replace(/ North$/, " N").replace(/ South$/, " S");
    const i = entries.size;
    const x = (i % columns) * cell, y = Math.floor(i / columns) * Math.ceil(row);
    c.strokeRect(x + 0.018 * cell, y + 0.09 * row, 0.964 * cell, 0.82 * row);
    c.fillText(text, x + cell / 2, y + row * 0.48, cell * 0.89);
    entries.set(name, { x, y, width: Math.min(3.25, Math.max(1.75, text.length * 0.185 + 0.5)) });
  }
  const vertices = [], uv = [], indices = [];
  function blade(x, y, z, name, angle) {
    const { x: left, y: top, width } = entries.get(name);
    box(x, y, z, width, 0.49, 0.046, 0x56616b, -angle);
    for (const side of [-1, 1]) {
      const dx = side * Math.cos(angle), dz = side * Math.sin(angle);
      const at = vertices.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        const a = (u - 0.5) * width;
        vertices.push(x + dx * a - dz * 0.034, y + 0.49 * v, z + dz * a + dx * 0.034);
        uv.push((left + cell * u) / canvas.width, 1 - (top + row * (1 - v)) / canvas.height);
      }
      indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }
  }
  for (const [x, z, first, a, second, b] of posts) {
    const y = height(x, z);
    box(x, y - 0.45, z, 0.1, 4.28, 0.1, 0x838e92);
    box(x, y - 0.22, z, 0.21, 0.58, 0.21, 0x535d65);
    blade(x, y + 2.78, z, first, a);
    blade(x, y + 3.32, z, second, b);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  group.add(new T.Mesh(geometry, new T.MeshBasicMaterial({ map })));
}
