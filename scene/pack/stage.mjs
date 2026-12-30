import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// the regional build places shared modules and the selected city in one deck, and a file of the city wins. this brings
// only the modules that a test loads, and those that they import. the whole deck of five cities is a thousand files,
// and that took more than thirty seconds on a busy drive. use gets a function that imports a module of this deck.
const scene = join(import.meta.dir, "..");
export async function onDeck(city, names, use) {
  const dir = await mkdtemp(join(tmpdir(), "city-deck-")), known = new Set();
  const places = [join(scene, city, "deck"), join(scene, city), join(scene, "editions/world"), join(scene, "../deck")];
  async function bring(name) {
    if (known.has(name)) return;
    known.add(name);
    const found = await Promise.all(places.map((place) => Bun.file(join(place, name)).exists()));
    if (!found.includes(true)) throw Error(`${city} has no module ${name}`);
    const text = await Bun.file(join(places[found.indexOf(true)], name)).text();
    await Bun.write(join(dir, name), text);
    await Promise.all([...text.matchAll(/(?:from|import)\s*\(?\s*"\.\/([\w-]+\.js)"/g)].map(([, next]) => bring(next)));
  }
  try {
    await Promise.all(names.map(bring));
    return await use((name) => import(join(dir, name)));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
