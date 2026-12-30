import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { greetingFiles } from "../deck/greetings.js";
import { characterAssets, checkRuntime, code, fleet, flightDeck, torontoSurvey } from "../scene/editions/runtime.mjs";
import { radioFiles, radioFolder } from "../scene/music/library.mjs";
import { engine } from "./preload.mjs";
import { stageWorlds } from "./stage-worlds.mjs";
import { regions } from "./worlds.js";

const runtime = await code(), worldRuntime = await code("scene/editions/world");
runtime.push(...characterAssets, ...flightDeck, ...fleet, ...fleet.map(name => "mobile/" + name));
// each city brings these modules itself, and more in a folder, see scene/editions/game.mjs.
const own = ["location.js", "courses.js", "signs.js"];
// each test writes five whole games. a busy disk needs more than the usual five seconds for that.
setDefaultTimeout(60000);
let folder;
const source = build => join(folder, build, "target/web-dist");
const fixture = (build, name, value) => Bun.write(join(source(build), name), value);
const stage = () => stageWorlds(folder, { DRIVE_BUILDS: folder, MIDTOWN_OUTPUT: join(folder, "midtown-drive") });

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "world-stage-"));
  for (const { id, build } of Object.values(regions)) {
    const app = { id: "com.exact." + build };
    await mkdir(join(source(build), "deck"), { recursive: true });
    await fixture(build, "exact.json", JSON.stringify({ app }));
    await fixture(build, "manifest.json", JSON.stringify({ ...app, start_url: "/" }));
    await fixture(build, "index.html", '<base href="/"><script type="module" src="./deck/city.js"></script><script src="./glue.js"></script>');
    for (const name of ["glue.js", "app.wasm", "app.plan", "app.plan.map.json", ".private", "deck/undeclared.txt"]) {
      await fixture(build, name, build);
    }
    for (const name of engine) await fixture(build, name, "");
    const assets = [];
    // the folder of each real file. a later line replaces the file of an earlier one, as in the build.
    const from = new Map([
      ...runtime.map(name => [name, "deck"]),
      ...worldRuntime.map(name => [name, "scene/editions/world"]),
      ...own.map(name => [name, "scene/" + id]),
      ...(await code(`scene/${id}/deck`)).map(name => [name, `scene/${id}/deck`]),
    ]);
    for (const name of new Set([...from.keys(), "city/index.json", "region.bin", "world.bin", "world.webp", "map-sources.txt"])) {
      const value = from.has(name) ? Bun.file(join(import.meta.dir, "..", from.get(name), name)) : build;
      const bytes = await fixture(build, "deck/" + name, value);
      assets.push({ name: "deck/" + name, bytes });
    }
    for (const name of radioFiles(id)) {
      const bytes = await fixture(build, "deck/radio/" + name, Bun.file(join(radioFolder(id), name)));
      assets.push({ name: "deck/radio/" + name, bytes });
    }
    await fixture(build, "assets.json", JSON.stringify({ assets }));
  }
});

afterEach(() => rm(folder, { recursive: true, force: true }));

test("each installed app and runtime is scoped to its signed-in world", async () => {
  await stage();
  for (const [slug, { build }] of Object.entries(regions)) {
    const file = name => Bun.file(join(folder, "worlds", slug, name));
    const base = "/worlds/" + slug + "/";
    const page = await file("index.html").text();
    expect(page).toContain('<base href="' + base + '">');
    expect(page).toContain('<link rel="modulepreload" href="./deck/three.js">');
    expect(await file("manifest.json").json()).toEqual({ id: "com.exact." + build, scope: base, start_url: base });
    expect(await file("deck/world.bin").text()).toBe(build);
    expect(await file("app.wasm").text()).toBe(build);
    for (const name of ["app.plan.map.json", ".private", "deck/undeclared.txt"]) {
      expect(await file(name).exists()).toBe(false);
    }
    for (const name of [...characterAssets, ...flightDeck]) expect(await file("deck/" + name).exists()).toBe(true);
    expect(await Bun.file(join(source(build), "index.html")).text()).toContain('<base href="/">');
  }
});

test("refuse a different city's build before publishing", async () => {
  await fixture("midtown-drive", "exact.json", JSON.stringify({ app: { id: "com.exact.sf-drive" } }));
  await expect(stage()).rejects.toThrow("expected midtown-drive");
});

test("refuse a stale loopback-only service configuration", async () => {
  await fixture("midtown-drive", "deck/hosted.js", "export const hosted = false;");
  await expect(stage()).rejects.toThrow("stale deck/hosted.js");
});

for (const name of ["routes.js", "snow-tracks.js", "spatial.js"]) {
  test("reject outdated " + name + " even when the file size matches", async () => {
    const bytes = await Bun.file(join(import.meta.dir, "../deck", name)).bytes();
    bytes[0] ^= 1;
    await fixture("midtown-drive", "deck/" + name, bytes);
    await expect(stage()).rejects.toThrow("stale deck/" + name);
  });
}

test("toronto also checks the shared scripts against the current source", async () => {
  const build = "midtown-drive";
  await fixture(build, "deck/location.js", Bun.file(join(import.meta.dir, "../deck/location.js")));
  await rm(join(source(build), "deck/radio"), { recursive: true });
  for (const name of radioFiles("toronto"))
    await fixture(build, "deck/radio/" + name, Bun.file(join(radioFolder("toronto"), name)));
  for (const name of [...torontoSurvey, ...greetingFiles])
    await fixture(build, "deck/" + name, Bun.file(join(import.meta.dir, "../deck", name)));
  await checkRuntime(source(build));
  const clip = "deck/" + greetingFiles[0];
  await fixture(build, clip, "old");
  await expect(checkRuntime(source(build))).rejects.toThrow("stale " + clip);
  await fixture(build, clip, Bun.file(join(import.meta.dir, "..", clip)));
  await fixture(build, "deck/gta/region.bin", "old");
  await expect(checkRuntime(source(build))).rejects.toThrow("stale deck/gta/region.bin");
  await fixture(build, "deck/gta/region.bin", Bun.file(join(import.meta.dir, "../deck/gta/region.bin")));
  await fixture(build, "deck/routes.js", "old");
  await expect(checkRuntime(source(build))).rejects.toThrow("stale deck/routes.js");
});

test("an old compact model cannot ship with a new wheel rig", async () => {
  const { build, id } = Object.values(regions)[0];
  const file = "deck/mobile/" + fleet[0];
  await fixture(build, file, "previous model");
  await expect(checkRuntime(source(build), id)).rejects.toThrow("stale " + file);
});

test("a retired character cannot stay in an incremental city build", async () => {
  const { build, id } = Object.values(regions)[0];
  await fixture(build, "deck/characters/retired.glb", "old");
  await expect(checkRuntime(source(build), id)).rejects.toThrow("retired character asset");
});

test("a build ships its own city's songs and no others", async () => {
  const [{ build, id }, other] = Object.values(regions);
  const [song] = radioFiles(id);
  await fixture(build, "deck/radio/" + song, "another recording");
  await expect(checkRuntime(source(build), id)).rejects.toThrow("stale deck/radio/" + song);
  await rm(join(source(build), "deck/radio", song));
  await expect(checkRuntime(source(build), id)).rejects.toThrow("stale radio songs");
  await fixture(other.build, "deck/radio/" + song, "from the next city");
  await expect(checkRuntime(source(other.build), other.id)).rejects.toThrow("stale radio songs");
});
