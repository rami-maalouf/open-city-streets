// all editions copy the shared deck scripts and styles. each region supplies its own location.
import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { greetingFiles } from "../../deck/greetings.js";
import { characters, trafficFiles, vehicleFiles } from "../../deck/vehicle-options.js";
import { radioFiles, radioFolder } from "../music/library.mjs";

export const fleet = [...trafficFiles, vehicleFiles.gt];
export const characterAssets = characters.flatMap(({ id }) => [`characters/${id}.glb`, `characters/${id}.webp`]);
// the room around the pilot of an airliner, see deck/airliner-cockpit.js.
export const flightDeck = ["cockpit.glb", "cockpit-light.webp"];
export const torontoSurvey = ["gta/region.bin", "gta/terrain.bin", "gta/land.webp", "gta/chart.webp", "gta/base.webp", "gta/overview.webp", "gta/parks.bin"];
const root = resolve(import.meta.dir, "../..");
// the code of the deck or of another folder, also the part that lies in a folder of its own.
export const code = async (folder = "deck") => (await readdir(join(root, folder), { recursive: true })).filter((name) => /\.(js|css)$/.test(name));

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
  // a build carries the songs of its own city and no others.
  const songs = radioFiles(city || "toronto").sort();
  const packed = await readdir(join(site, "deck/radio")).catch(() => []);
  if (packed.sort().join() !== songs.join()) throw Error("refresh " + (city || "toronto") + " build, stale radio songs");
  for (const name of songs) {
    const [source, output] = [radioFolder(city || "toronto"), join(site, "deck/radio")].map((folder) => Bun.file(join(folder, name)));
    if (!Buffer.from(await source.bytes()).equals(await output.bytes()))
      throw Error("refresh " + (city || "toronto") + " build, stale deck/radio/" + name);
  }
  const shared = [...(await code()), ...characterAssets, ...flightDeck, ...fleet, ...fleet.map((name) => "mobile/" + name)];
  const regional = city ? await code("scene/editions/world") : [];
  const cityOwn = new Set(city ? ["location.js", "courses.js", "signs.js"] : []);
  if (!city) shared.push(...torontoSurvey, ...greetingFiles);
  const worldOwn = new Set(regional);
  for (const name of new Set([...shared, ...regional, ...cityOwn])) {
    if (city && name.startsWith("gta/")) continue;
    const folder = cityOwn.has(name)
      ? join(root, "scene", city)
      : worldOwn.has(name)
        ? join(root, "scene/editions/world")
        : deck;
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
