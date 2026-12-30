// the body of a parked car for the distance. it has the corners of the whole one, and a fifth of its triangles.
// usage: bun scene/far-cars.mjs     it writes deck/far-cars.js. run it again after a change of the models.
import { MeshoptSimplifier } from "meshoptimizer";
import { trafficFiles } from "../deck/vehicle-options.js";
import { carLoader } from "../deck/vector.js";

const triangles = 600;

export async function farBody(name) {
  await MeshoptSimplifier.ready;
  const { scene } = await carLoader().parseAsync(await Bun.file(new URL("../deck/" + name, import.meta.url)).arrayBuffer(), "");
  const { index, attributes: { position, normal, uv, color } } = scene.getObjectByName("Mesh").geometry;
  const shape = [], look = [];
  for (let i = 0; i < position.count; i++) {
    shape.push(position.getX(i), position.getY(i), position.getZ(i));
    // what is paint, what is glass and how the panels turn must last.
    look.push(uv.getX(i), color.getX(i), color.getY(i), color.getZ(i), normal.getX(i), normal.getY(i));
  }
  const [faces] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(index.array), Float32Array.from(shape), 3, Float32Array.from(look), 6, [0.3, 0.3, 0.3, 0.3, 0.1, 0.1], null, triangles * 3, 1, ["Prune", "Permissive"],
  );
  return Uint16Array.from(faces);
}

if (import.meta.main) {
  const lists = await Promise.all(trafficFiles.map(farBody));
  const text = lists.map((list) => `  "${Buffer.from(list.buffer).toString("base64")}",\n`).join("");
  await Bun.write(new URL("../deck/far-cars.js", import.meta.url), `// written by scene/far-cars.mjs: the corners of the triangles of each parked car in the distance.\nexport const farBodies = [\n${text}];\n`);
  console.log(lists.map((list) => list.length / 3 + " triangles").join(", "));
}
