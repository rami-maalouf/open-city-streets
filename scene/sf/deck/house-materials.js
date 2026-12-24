// the houses on the hills have a shape of their own. their faces wear parts of the same baked
// bays as the walls of the surveyed streets, see deck/facades.js.
import { wallMaterial } from "./facades.js";
import * as T from "./three.js";

export const houseMaterial = (maps) =>
  new T.MeshStandardMaterial({ name: "hill-houses", side: T.DoubleSide, roughness: 0.83, ...wallMaterial(maps, "shaped") });

// build one mesh per city block out of faces with four corners. a slot is a cell of a sheet of four by
// four pictures, and for the walls of a house the part of a bay that covers the face. the lower and the
// upper edge of a face can be darker than its colour, where the sky does not reach.
export function surfaces(walls = false) {
  const each = walls ? 4 : 2, tints = new Map();
  let room = 256, count = 0, places = new Float32Array(room * 12), turns = new Int8Array(room * 16),
    colors = new Uint8Array(room * 16), spots = new Uint16Array(room * 4 * each);
  const grown = (list) => {
    const next = new list.constructor(list.length * 2);
    next.set(list);
    return next;
  };
  function face(a, b, c, d, color, slot = 0, low = 1, high = 1) {
    if (count === room) {
      room *= 2;
      [places, turns, colors, spots] = [places, turns, colors, spots].map(grown);
    }
    if (!tints.has(color)) tints.set(color, new T.Color(color).toArray().map((v) => v * 255));
    const tint = tints.get(color), p = count * 12, q = count * 16;
    places.set(a, p), places.set(b, p + 3), places.set(c, p + 6), places.set(d, p + 9);
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [vx, vy, vz] = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, size = 127 / (Math.hypot(nx, ny, nz) || 1);
    for (let i = 0; i < 4; i++) {
      const shade = i < 2 ? low : high, k = q + i * 4;
      turns[k] = nx * size, turns[k + 1] = ny * size, turns[k + 2] = nz * size;
      colors[k] = tint[0] * shade, colors[k + 1] = tint[1] * shade, colors[k + 2] = tint[2] * shade, colors[k + 3] = 255;
    }
    if (walls) {
      // metres along and up in steps of 1/64. the slot and the width, a die and the height in steps of 1/32.
      const w = Math.min(63.9, Math.hypot(ux, uy, uz)), h = Math.min(63.9, Math.hypot(vx, vy, vz));
      const die = Math.abs(Math.round(a[0] * 37 + a[1] * 91 + a[2] * 53)) % 32;
      const which = [slot * 2048 + Math.round(w * 32), die * 2048 + Math.round(h * 32)];
      spots.set([0, 0, ...which, w * 64, 0, ...which, w * 64, h * 64, ...which, 0, h * 64, ...which], q);
    } else {
      const u = ((slot % 4) * 0.25 + 0.003) * 65535, v = (0.753 - Math.floor(slot / 4) * 0.25) * 65535, e = 0.244 * 65535;
      spots.set([u, v, u + e, v, u + e, v + e, u, v + e], count * 8);
    }
    count++;
  }
  function finish(material) {
    if (!count) return null;
    const geometry = new T.BufferGeometry(), corners = count * 4;
    geometry.setAttribute("position", new T.BufferAttribute(places.slice(0, corners * 3), 3));
    geometry.setAttribute("normal", new T.BufferAttribute(turns.slice(0, corners * 4), 4, true));
    geometry.setAttribute("color", new T.BufferAttribute(colors.slice(0, corners * 4), 4, true));
    geometry.setAttribute(walls ? "pane" : "uv", new T.BufferAttribute(spots.slice(0, corners * each), each, !walls));
    const order = new (corners > 65535 ? Uint32Array : Uint16Array)(count * 6);
    for (let i = 0; i < count; i++) order.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    geometry.setIndex(new T.BufferAttribute(order, 1));
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    return mesh;
  }
  return { face, finish };
}
