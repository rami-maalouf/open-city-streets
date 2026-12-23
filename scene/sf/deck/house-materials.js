// the houses on the hills have a shape of their own. their faces wear parts of the same baked
// bays as the walls of the surveyed streets, see deck/facades.js.
import { wallMaterial } from "./facades.js";
import * as T from "./three.js";

export const houseMaterial = (maps) =>
  new T.MeshStandardMaterial({ name: "hill-houses", side: T.DoubleSide, roughness: 0.83, ...wallMaterial(maps, "shaped") });

// build one indexed mesh per city block. the four corners of a surface share
// indices but neighboring faces have sharp normals. a slot is a cell of a sheet of four by four
// pictures, and for the walls of a house the part of a bay that covers the face.
export function surfaces(walls = false) {
  const vertices = [],
    uv = [],
    colors = [],
    indices = [];
  const tints = new Map();
  function face(a, b, c, d, color, slot = 0) {
    const i = vertices.length / 3;
    if (!tints.has(color)) tints.set(color, new T.Color(color).toArray());
    const tint = tints.get(color);
    vertices.push(...a, ...b, ...c, ...d);
    colors.push(...tint, ...tint, ...tint, ...tint);
    if (walls) {
      const w = Math.min(63.9, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])),
        h = Math.min(63.9, Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]));
      const which = [slot * 64 + w, (Math.abs(Math.round(a[0] * 37 + a[1] * 91 + a[2] * 53)) % 256) * 64 + h];
      uv.push(0, 0, ...which, w, 0, ...which, w, h, ...which, 0, h, ...which);
    } else {
      const u = (slot % 4) * 0.25 + 0.003,
        v = 0.753 - Math.floor(slot / 4) * 0.25;
      uv.push(u, v, u + 0.244, v, u + 0.244, v + 0.244, u, v + 0.244);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function finish(material) {
    if (!indices.length) return null;
    const geometry = new T.BufferGeometry();
    for (const [name, items, count] of [
      ["position", vertices, 3],
      walls ? ["pane", uv, 4] : ["uv", uv, 2],
      ["color", colors, 3],
    ])
      geometry.setAttribute(name, new T.Float32BufferAttribute(items, count));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }
  return { face, finish };
}
