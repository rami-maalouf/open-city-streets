// give each city block of a mesh coarser copies for when it is far away.
//
// two thirds of the triangles in a view over the city are smaller than a pixel.
// a phone still transforms every one of them. every copy here reuses the original
// vertices, so it only adds indices, and it records how far its surface may stray.
// deck/blocks.js draws a copy once that distance is less than a pixel.
import { MeshoptSimplifier } from "meshoptimizer";
import { sortBlocks } from "../../deck/blocks.js";
import { buildingOf } from "./cells.mjs";
import { parapet, walls } from "./sides.mjs";

await MeshoptSimplifier.ready;

// metres. at the size of a phone these start about 0.3, 0.8 and 2 km away.
const errors = [0.6, 1.5, 4];
// streets, roofs and ordinary buildings make up nearly all of a distant view. a
// landmark is known by its thin parts, so it always keeps them.
const ground = new Set(["asphalt", "concrete", "earth", "grass", "gutter", "path", "scrub", "track", "verge"]);
const roofs = new Set(["rooftop", "stone"]);
// a kerb, a lawn and the road lie within centimetres of each other. keep them
// apart by treating every height below one metre as twenty times taller.
const layered = y => y < 1 ? y * 20 : y + 19;
// turning a wall by a right angle counts as this many metres. it would change
// colour in the sun, which shows from much further away than a missing step.
const turn = 40;

// how many metres of a surface one unit of its texture covers.
function tile({ positions: p, uv, indices }) {
  let metres = 0, units = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.subarray(i, i + 3);
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      const span = Math.hypot(uv[to * 2] - uv[from * 2], uv[to * 2 + 1] - uv[from * 2 + 1]);
      if (!(span > 0)) continue;
      metres += Math.hypot(...[0, 1, 2].map(k => p[to * 3 + k] - p[from * 3 + k]));
      units += span;
    }
  }
  return units && metres / units;
}

// one block on its own, with what its corners look like next to where they are.
function detach({ positions, normals, uv, houses }, faces) {
  const vertices = [...new Set(faces)], local = new Map(vertices.map((v, i) => [v, i]));
  const shape = new Float32Array(vertices.length * 3), look = new Float32Array(vertices.length * 6);
  vertices.forEach((v, i) => {
    shape.set([positions[v * 3], layered(positions[v * 3 + 1]), positions[v * 3 + 2]], i * 3);
    look.set([0, 1, 2].map(k => normals[v * 4 + k] / 32767), i * 6);
    look.set(uv.subarray(v * 2, v * 2 + 2), i * 6 + 3);
    if (houses) look[i * 6 + 5] = buildingOf(houses[v]);
  });
  return { vertices, shape, look, faces: faces.map(v => local.get(v)) };
}

export function addLevels(mesh, name) {
  // walls that may show either side go into blocks of their own.
  const { outward = 0 } = mesh, all = Uint32Array.from(mesh.indices);
  const [sure, rest] = [all.slice(0, outward), all.slice(outward)].map(part => sortBlocks(mesh.positions, part));
  const index = Uint32Array.from([...sure.index, ...rest.index]);
  const blocks = {
    boxes: [...sure.boxes, ...rest.boxes], counts: [[...sure.counts[0], ...rest.counts[0]]], errors: [0],
    ...(outward && { parapet, outward: sure.boxes.length }),
  };
  // whole metres around each block are close enough to decide what is in view.
  blocks.boxes = blocks.boxes.map(box => box.map((n, k) => k < 3 ? Math.floor(n) : Math.ceil(n)));
  if (!ground.has(name) && !walls.has(name) && !roofs.has(name) && !mesh.houses) return { ...mesh, indices: index, blocks };
  // a wall meets the next one at a hard edge. let both give way together there.
  const flags = ["ErrorAbsolute", "Prune", ...(walls.has(name) || name === "wall" ? ["Permissive"] : [])];
  const metres = tile(mesh);
  // two buildings never melt into one.
  const weights = [turn, turn, turn, metres, metres, turn].map(w => w / Math.SQRT2);
  const levels = [[index], ...errors.map(() => [])];
  let start = 0;
  for (const n of blocks.counts[0]) {
    const { vertices, shape, look, faces } = detach(mesh, index.subarray(start, start += n));
    // the library measures attributes against the size of the block.
    const size = MeshoptSimplifier.getScale(shape, 3);
    let last = n;
    errors.forEach((error, i) => {
      const [fewer] = MeshoptSimplifier.simplifyWithAttributes(faces, shape, 3, look, 6,
        weights.map(w => w / size), null, 0, error, flags);
      // a level that saves little is not worth its own copy.
      const worth = fewer.length < last * 0.85;
      if (worth) last = fewer.length;
      levels[i + 1].push(worth ? fewer.map(v => vertices[v]) : null);
    });
  }
  for (const level of levels.slice(1)) blocks.counts.push(level.map(part => part?.length ?? -1));
  blocks.errors.push(...errors);
  const parts = levels.flat().filter(Boolean);
  const indices = new Uint32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let next = 0;
  for (const part of parts) {
    indices.set(part, next);
    next += part.length;
  }
  return { ...mesh, indices, blocks };
}
