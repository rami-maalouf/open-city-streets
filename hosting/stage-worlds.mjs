import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { checkRuntime } from "../scene/editions/runtime.mjs";
import { namePreloads } from "./preload.mjs";
import { regions } from "./worlds.js";

const root = dirname(import.meta.dir);
const defaultRoot = existsSync("/Volumes/Exact/env.sh") ? "/Volumes/Exact" : join(root, "target");
const runtime = new Set(["app.plan", "app.version.json", "exact.json", "assets.json"]);
const required = ["app.wasm", "glue.js", "app.plan", "deck/city/index.json", "deck/world.json.gz",
  "deck/world.bin", "deck/world.webp", "deck/map-sources.txt"];

// the same app ids and city keys used by the local launchers keep each game's saves separate.
function distribution({ build, id }, env) {
  const builds = join(env.EXACT_ROOT || defaultRoot, "cache/build");
  const project = id === "nyc" ? env.MIDTOWN_OUTPUT || join(builds, build)
    : join(env.DRIVE_BUILDS || builds, build);
  return join(project, "target/web-dist");
}

async function stageRegion(source, target, slug, { id, build }) {
  const file = name => Bun.file(join(source, name));
  const exact = await file("exact.json").json();
  const manifest = await file("manifest.json").json();
  if (exact.app.id !== "com.exact." + build || manifest.id !== exact.app.id) {
    throw Error("wrong world in " + source + ", expected " + build);
  }
  await checkRuntime(source, id);

  // exact wasm builds target the origin root. mount just the page and install
  // manifest here, leaving all files with exact integrity hashes byte-for-byte intact.
  const base = "/worlds/" + slug + "/";
  const html = await file("index.html").text();
  const marker = '<base href="/">';
  if (html.split(marker).length !== 2) throw Error("unexpected launch base for " + build);
  await mkdir(target);
  const page = html.replace(marker, '<base href="' + base + '">');
  await writeFile(join(target, "index.html"), await namePreloads(page, (name) => file(name).text()));
  await writeFile(join(target, "manifest.json"), JSON.stringify({ ...manifest, start_url: base, scope: base }));

  // publish the runtime and the app's declared deck only. leave build receipts,
  // local secrets, source maps and unrelated files outside the asset binding.
  const { assets } = await file("assets.json").json();
  const declared = new Map(assets.map(asset => [asset.name, asset.bytes]));
  async function copy(folder) {
    for (const entry of await readdir(join(source, folder), { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const name = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (!folder && name !== "deck" && name !== "stages") continue;
        await mkdir(join(target, name));
        await copy(name);
      } else {
        if (!entry.isFile()) throw Error("unexpected link or special file in " + build + ": " + name);
        if (name.startsWith("deck/")) {
          if (!declared.has(name)) continue;
          if (declared.get(name) !== file(name).size) throw Error("wrong asset size in " + build + ": " + name);
          declared.delete(name);
        } else if (!runtime.has(name) && !/\.(js|wasm)$/.test(name)) continue;
        await copyFile(join(source, name), join(target, name));
      }
    }
  }
  await copy("");
  if (declared.size) throw Error("missing assets in " + build + ": " + [...declared.keys()].join(", "));
  for (const name of required) {
    if (!Bun.file(join(target, name)).size) throw Error("incomplete " + build + ", missing " + name);
  }
}

// run before packMedia so large meshes and seekable audio use the same private
// streaming path and content-addressed chunks as the toronto edition.
export async function stageWorlds(assetsDirectory, env = process.env) {
  const worlds = join(assetsDirectory, "worlds");
  await mkdir(worlds);
  for (const [slug, region] of Object.entries(regions)) {
    await stageRegion(distribution(region, env), join(worlds, slug), slug, region);
  }
}
