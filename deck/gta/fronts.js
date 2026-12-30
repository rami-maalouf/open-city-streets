// use the city's window bays, shopfronts and night lighting on the actual
// building outlines. one mesh holds the walls of a whole neighbourhood.
import * as T from "../three.js";
import { wallMaterial } from "../facades.js";
import { wallRow } from "../far-houses.js";
import { addLayer } from "../layers.js";
import { addLamps, noLamps } from "../time.js";
import { hallWalls } from "./halls.js";

function styleFor(kind, finish, tall, shops) {
  if (tall >= 36) return kind === "office" ? "office" : "condo";
  if (shops && tall < 14) return "main";
  if (kind === "industrial" || kind === "warehouse") return "shed";
  if (finish === "brick" && tall < 20) return "walkup";
  if (kind === "apartments" || kind === "residential") return "slab";
  return "office";
}

export function streetFronts(maps, palette, height, university) {
  const points = [], bays = [], codes = [], triangles = [];
  const { far, styles } = maps.facades.list;
  function add(building) {
    const { x, z, kind, finish, base, floor, roof, contours } = building;
    if (university && hallWalls(building)) return true;
    // retain glass halls, stone arches, open parking decks and raised bridges.
    if (base || kind === "parking" || finish === "limestone" || finish === "glass" ||
        finish === "ivory" || (university && kind === "university" && finish === "brick"))
      return false;
    const tall = roof - floor;
    const shops = !university && (kind === "commercial" || kind === "retail" || kind === "mixed_use");
    const style = far[palette[styleFor(kind, finish, tall, shops)]];
    const pitch = styles[style.style].bay;
    const row = wallRow(style, shops, x, z, tall);
    for (const [i, ring] of contours.entries()) {
      // the shader puts doors on the outward face. courtyard walls face in.
      const forward = T.ShapeUtils.isClockWise(ring) === (i === 0);
      for (let j = 0; j < ring.length; j++) {
        const next = ring[(j + 1) % ring.length];
        const a = forward ? ring[j] : next, b = forward ? next : ring[j];
        const span = a.distanceTo(b);
        if (span < 0.01) continue;
        const count = Math.max(1, Math.round(span / pitch));
        const first = points.length / 3;
        const foot = Math.min(floor, height(a.x, a.y), height(b.x, b.y)) - 2;
        function vertex(p, level, column) {
          points.push(p.x, level, p.y);
          bays.push(column, level - floor, span < 1.55 ? 0 : count, span / count);
          codes.push(...row);
        }
        vertex(a, foot, 0);
        vertex(b, foot, count);
        vertex(b, roof, count);
        vertex(a, roof, 0);
        triangles.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    }
    return true;
  }
  function finish(group) {
    if (!points.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    geometry.setAttribute("faceBay", new T.Float32BufferAttribute(bays, 4));
    geometry.setAttribute("row", new T.BufferAttribute(new Uint32Array(codes), 4));
    geometry.setIndex(triangles);
    geometry.computeVertexNormals();
    const material = new T.MeshStandardMaterial({ ...wallMaterial(maps, "outline") });
    addLayer(material, "lamps", noLamps, addLamps);
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
  }
  return { add, finish };
}
