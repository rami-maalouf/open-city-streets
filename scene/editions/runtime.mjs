// all editions copy the shared deck scripts and styles. each region supplies its own location.
import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { characters, trafficFiles, vehicleFiles } from "../../deck/vehicle-options.js";

export const fleet = [...trafficFiles, vehicleFiles.gt];
export const characterAssets = characters.flatMap(({ id }) => [`characters/${id}.glb`, `characters/${id}.webp`]);
const root = resolve(import.meta.dir, "../..");

export async function checkRuntime(site, city) {
  const deck = join(root, "deck");
  const installed = await readdir(join(site, "deck/characters")).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const name of installed) {
    if (/\.(glb|webp)$/.test(name) && !characterAssets.includes("characters/" + name))
      throw Error("refresh " + (city || "toronto") + " build, retired character asset " + name);
  }
  const code = (await readdir(deck)).filter((name) => /\.(js|css)$/.test(name));
  for (const name of [...code, ...characterAssets, ...fleet, ...fleet.map((name) => "mobile/" + name)]) {
    const folder = city && name === "location.js" ? join(root, "scene", city) : deck;
    const output = Bun.file(join(site, "deck", name));
    const source = Bun.file(join(folder, name));
    if (!(await output.exists()) || source.size !== output.size || !Buffer.from(await source.bytes()).equals(await output.bytes())) {
      throw Error("refresh " + (city || "toronto") + " build, stale deck/" + name);
    }
  }
}

if (import.meta.main) {
  try {
    await checkRuntime(process.argv[2], process.argv[3]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
