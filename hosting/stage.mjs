import { copyFile, mkdir, readdir, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { packMedia } from "./pack-media.mjs";
import { namePreloads } from "./preload.mjs";
import { checkRuntime } from "../scene/editions/runtime.mjs";
import { packShared } from "./shared-pack.mjs";
import { stageTrailer } from "./trailer.mjs";
import { stageWorlds } from "./stage-worlds.mjs";

const root = dirname(import.meta.dir);
const build = join(import.meta.dir, ".build");
const assets = join(build, "staging");
const published = join(build, "assets");
const game = join(root, "target/web-dist");
const skip = new Set(["app.plan.map.json", "bake.json"]);
const files = new Set();

async function stage(source, name) {
  if (files.has(name)) throw Error("duplicate web asset " + name);
  files.add(name);
  const target = join(assets, name);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
}

async function tree(source, prefix = "") {
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || skip.has(entry.name)) continue;
    const from = join(source, entry.name);
    const name = prefix + entry.name;
    if (entry.isDirectory()) await tree(from, name + "/");
    else if (entry.isFile()) await stage(from, source === game && name === "index.html" ? "play/index.html" : name);
    else throw Error("unexpected link or special file " + name);
  }
}

// refuse stale local-only builds before replacing the disposable staging directory.
await checkRuntime(game);
for (const name of [
  "city/index.json", "ambience/day.mp3", "ambience/night.mp3", "ambience/sidewalk.mp3",
  ...(await readdir(join(root, "deck/radio"))).filter(name => name.endsWith(".mp3")).map(name => "radio/" + name),
]) {
  const source = Bun.file(join(root, "deck", name));
  const output = Bun.file(join(game, "deck", name));
  if (!(await output.exists()) || !Buffer.from(await source.arrayBuffer()).equals(await output.bytes())) {
    throw Error("rebuild Toronto first to include " + name);
  }
}
await rm(assets, { recursive: true, force: true });
await tree(join(root, "launch/public"));
await stageTrailer(assets, Bun.argv.includes("--release"));
await stage(join(import.meta.dir, "ocs/public/media/calgary.webp"), "media/calgary.webp");
// only the files copied from the launch site may bypass registration.
const landing = [...files].map(name => "/" + name);
await tree(game);
const page = Bun.file(join(assets, "play/index.html"));
await Bun.write(page, await namePreloads(await page.text(), (name) => Bun.file(join(game, name)).text()));
for (const file of ["online.js", "online.css", "voice.js", "world-ready.js"]) {
  await stage(join(import.meta.dir, file), file);
}
for (const file of ["index.html", "controller.css", "controller.js", "link.js"]) {
  await stage(join(root, "controller", file), "controller/" + file);
}
for (const name of ["index.html", "play/index.html", "deck/city/index.json", "app.wasm"]) {
  if (!files.has(name)) throw Error("incomplete build, missing " + name);
}
await stageWorlds(assets);
const shared = await packShared(assets);
const media = await packMedia(assets);
// a bucket release is valid only after uploading this build's exact manifest.
for (const mode of ["local", "remote"]) {
  await rm(join(import.meta.dir, ".wrangler-r2-" + mode + ".jsonc"), { force: true });
}
await rm(published, { recursive: true, force: true });
await rename(assets, published);
await Bun.write(join(build, "media.json"), JSON.stringify(media));
await Bun.write(join(build, "shared.json"), JSON.stringify(shared));
await Bun.write(join(build, "landing.json"), JSON.stringify(landing));
console.log("staged", Object.keys(media).length, "media streams and", Object.keys(shared.objects).length, "shared assets");
