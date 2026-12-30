// stage independent games with one current source for driving and flight.
import { copyFile, mkdir, realpath, writeFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { stageGame } from "./game.mjs";

const [city, phase] = process.argv.slice(2);
if (!["beirut", "dubai", "sf", "calgary"].includes(city)) throw Error("Expected beirut, dubai, sf or calgary");
const repo = resolve(import.meta.dir, "../..");
process.chdir(repo);
const base = resolve(process.env.DRIVE_BUILDS || "/Volumes/Exact/cache/build");
await mkdir(base, { recursive: true });
const root = join(await realpath(base), city + "-drive");
for (const dir of ["", "deck", "logic", "logic/src", "scene", "scene/geography", "scene/modules"]) {
  const path = join(root, dir);
  await mkdir(path, { recursive: true });
  if ((await realpath(path)) !== path) throw Error("City folders must be independent: " + path);
}
const source = (file) => join(repo, "scene", city, file);
const put = (file, data) => writeFile(join(root, file), data);
const copy = (from, to) => copyFile(from, join(root, to));
const read = (path) => readFile(join(repo, path), "utf8");
function replace(text, find, value) {
  if (find instanceof RegExp ? !find.test(text) : !text.includes(find))
    throw Error("Unexpected engine template: " + find);
  return text.replace(find, value);
}

if (phase === "geometry") {
  const district = replace(
    await read("scene/district.py"),
    /midtown = os\.environ[\s\S]*?def parts\(/,
    `from geography import layout
midtown = True
ROOT = SOURCE.parent
data = json.loads((SOURCE / "survey.json").read_text())
features = {}
area = box(*data["bounds"])
core = box(-1250, -3200, 1100, 1600)
extent = area.buffer(95, join_style="mitre")
landmarks = set()
tables, town = SOURCE / "geography", "${city}"
checkout = Path(${JSON.stringify(repo)})


def parts(`,
  );
  await put(
    "scene/district.py",
    replace(
      district,
      "parts(area.intersection(lake).difference(tunnels))",
      "layout.water_faces(area.intersection(lake).difference(tunnels))",
    ),
  );
  const build = (await read("scene/build.py")).replaceAll("from nyc", "from geography");
  await put(
    "scene/build.py",
    replace(
      build,
      "signs.update(dict.fromkeys(name for name, *_ in city.roads))",
      "signs.update(dict.fromkeys(city.layout.main_streets(city.roads)))",
    ),
  );
  await put(
    "scene/geography/street.py",
    replace(await read("scene/nyc/layout.py"), 'not name.endswith("Street")', "not name or width < 6"),
  );
  await put("scene/geography/setbacks.py", await read("scene/nyc/setbacks.py"));
  for (const file of ["architecture.py", "area.py", "compact.py", "footways.py", "modules/kit.py", "shops.py", "barriers.py", "land.py", "overhead.py", "park_set.py", "parking.py", "street_set.py", "styles.py", "styles.toml"])
    await put("scene/" + file, await read("scene/" + file));
  for (const file of ["styles.toml", "facts.json", "street.json"]) await copy(source(file), "scene/geography/" + file);
  await copy(source("deck/facades.json"), "scene/geography/facades.json");
  await copy(source(city + ".json"), "scene/survey.json");
  await copy(join(import.meta.dir, "layout.py"), "scene/geography/layout.py");
  // a large landmark has a file of its own, and some cities have a list of their trees.
  for (const file of ["landmarks.py", "raouche.py", "trees.json"])
    if (await Bun.file(source(file)).exists()) await copy(source(file), "scene/geography/" + file);
}

if (phase === "app") await stageGame(repo, root, city);
