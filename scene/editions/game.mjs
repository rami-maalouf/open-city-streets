// the build folder owns its assets, exact id, caches and saves. city data is
// selected explicitly so no other region's rasters or routes enter the package.
import { copyFile, cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { characterAssets, fleet, flightDeck } from "./runtime.mjs";
import { geography } from "./region.mjs";

export async function stageGame(repo, root, city) {
  const source = (file) => join(repo, "scene", city, file);
  const put = (file, data) => writeFile(join(root, file), data);
  const copy = (from, to) => copyFile(from, join(root, to));
  await mkdir(join(root, "logic/tests"), { recursive: true });
  await copy(join(import.meta.dir, "tests.rs"), "logic/tests/journey.rs");
  const { start, heading } = await import(source("courses.js"));
  const [key, title] = {
    beirut: ["beirut-drive", "Beirut Drive"],
    dubai: ["dubai-drive", "Dubai Drive"],
    nyc: ["midtown-drive", "Midtown Drive"],
    sf: ["sf-drive", "San Francisco Drive"],
    calgary: ["calgary-drive", "Calgary Drive"],
  }[city];
  const place = { key, title, start, heading };
  assert.ok(root.endsWith("/" + place.key));
  assert.ok(place.start.length === 2 && [...place.start, place.heading].every(Number.isFinite));
  const { version, host } = await Bun.file(join(repo, "app.json")).json();
  const name = place.title;
  const app = { id: "com.exact." + place.key, name };
  host.web.head.push({ link: { rel: "stylesheet", href: "./deck/atlas.css" } });
  await put("app.json", JSON.stringify({ name, app, version, host }, null, 2));
  await put(
    "app.test.contract",
    `test "drive opens in ${city}"
  expect tree has "world"
  expect tree has "restart"
  expect tree has "interact"
  expect tree has "speed"
  expect tree has "plane"
`,
  );
  await mkdir(join(root, "scene/pack"), { recursive: true });
  for (const file of ["exact.mjs", "scene/collisions.mjs", "scene/pack/ground.mjs", "scene/pack/roofs.mjs"])
    await copy(join(repo, file), file);
  const contract = (await readFile(join(repo, "app.contract"), "utf8"))
    .replace("Fly Porter from Billy Bishop", "Select turboprop")
    .replace("Fly Air Canada from Pearson", "Select jet")
    .replace('text "YTZ"', 'text "Prop"')
    .replace('text "YYZ"', 'text "Jet"');
  await put("app.contract", contract);
  for (const name of await readdir(join(repo, "logic/src"))) {
    if (!name.endsWith(".rs") || ["location.rs", "airports.rs", "district.rs"].includes(name))
      continue;
    await copy(join(repo, "logic/src", name), "logic/src/" + name);
  }
  for (const name of await readdir(join(repo, "deck"))) {
    if (!/\.(js|css|txt)$/.test(name) || name === "location.js") continue;
    await copy(join(repo, "deck", name), "deck/" + name);
  }
  await cp(join(repo, "deck/materials"), join(root, "deck/materials"), { recursive: true });
  await cp(join(repo, "deck/mobile"), join(root, "deck/mobile"), { recursive: true });
  // each city ships its own songs only. start clean, so no song of an older dial or city stays.
  await rm(join(root, "deck/radio"), { recursive: true, force: true });
  await cp(source("radio"), join(root, "deck/radio"), { recursive: true });
  await cp(join(repo, "deck/ambience"), join(root, "deck/ambience"), { recursive: true });
  await cp(join(repo, "deck/people"), join(root, "deck/people"), { recursive: true });
  // incremental city builds must drop assets that have left the roster.
  const packs = join(root, "deck/characters");
  await mkdir(packs, { recursive: true });
  for (const name of await readdir(packs)) {
    if (/\.(glb|webp)$/.test(name) && !characterAssets.includes("characters/" + name)) await rm(join(packs, name));
  }
  for (const name of [...fleet, ...characterAssets, ...flightDeck]) await copy(join(repo, "deck", name), "deck/" + name);
  // incremental builds keep their deck. retire both copies before exact inventories it.
  for (const name of ["vector-gt.glb", "realistic-modern-car.glb", "red-crossover-suv.glb", "bremner.glb", "dents.js", "rockies.js", "rockies.bin", "prairie.js", "foothills.webp", "world.json.gz"]) {
    for (const folder of ["deck", "deck/mobile"]) await rm(join(root, folder, name), { force: true });
  }
  for (const name of await readdir(join(import.meta.dir, "world")))
    if (/\.(js|css)$/.test(name)) await copy(join(import.meta.dir, "world", name), "deck/" + name);
  // the tiles of the land and the scans that lie on them. start clean, so nothing of an older cut stays.
  for (const [from, name] of [[source("land"), "land"], [join(import.meta.dir, "world/earth"), "earth"]]) {
    await rm(join(root, "deck", name), { recursive: true, force: true });
    if (await Bun.file(join(from, name === "land" ? "far.bin" : "rock.webp")).exists())
      await cp(from, join(root, "deck", name), { recursive: true });
  }
  for (const name of ["location.js", "courses.js", "signs.js"]) await copy(source(name), "deck/" + name);
  // a city may supply a raised road simulation. the renderer and rust read
  // the same sampled cross sections so the tyres stay on the visible deck.
  if (await Bun.file(source("bridge-tests.rs")).exists())
    await copy(source("bridge-tests.rs"), "logic/src/bridge-tests.rs");
  if (await Bun.file(source("gardiner.rs")).exists())
    await copy(source("gardiner.rs"), "logic/src/gardiner.rs");
  const extras = await readdir(source("deck")).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const name of extras) {
    if (/\.(js|bin|json|webp)$/.test(name)) await copy(source("deck/" + name), "deck/" + name);
    if (name.endsWith(".bin")) await copy(source("deck/" + name), "logic/src/" + name);
  }
  await copy(join(import.meta.dir, "../lebanon/terrain.js"), "deck/terrain.js");
  const credits = [
    join(import.meta.dir, "activity/README.md"),
    join(import.meta.dir, "land-sources.md"),
    source(city === "nyc" ? "README.md" : "README-sources.md"),
    source(city === "nyc" ? "region/README.md" : "region/README-sources.md"),
  ];
  if (city === "calgary") credits.push(source("region/terrain-sources.md"), source("landmark-sources.md"));
  if (city === "beirut") {
    credits.push(join(import.meta.dir, "../lebanon/README-sources.md"));
    // remove obsolete flight artwork and the old two-scene mode from the build cache.
    for (const name of [
      "beirut-color.webp",
      "beirut-houses.bin",
      "cedar.js",
      "chart.js",
      "chart.css",
      "cruise.js",
      "flight.js",
      "flight.css",
      "lebanon-border.json",
      "lebanon-color.webp",
      "lebanon-height.bin",
      "terrain-sources.txt",
    ])
      await rm(join(root, "deck", name), { force: true });
  }
  await put(
    "deck/map-sources.txt",
    (await Promise.all(credits.map((file) => readFile(file, "utf8")))).join("\n\n"),
  );
  await geography(city, root, source, place);
}
