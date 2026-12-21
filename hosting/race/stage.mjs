import { cp, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

export const game = resolve(process.env.EXACT_RACING || join(import.meta.dir, "../../../exact-racing"));
export const build = join(import.meta.dir, ".build");

export async function stage() {
  const source = join(game, "target/web-dist");
  const html = await Bun.file(join(source, "index.html")).text();
  const hashes = Array.from(html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g), ([, body]) =>
    "'sha256-" + new Bun.CryptoHasher("sha256").update(body).digest("base64") + "'");
  await mkdir(build, { recursive: true });
  const staging = await mkdtemp(join(build, "staging-"));
  const skip = new Set(["app.plan.map.json", "bake.json"]);
  await cp(source, staging, { recursive: true, filter: path =>
    !basename(path).startsWith(".") && !skip.has(basename(path)) });
  for (const file of ["app.wasm", "deck/racing.js", "deck/archive.js"]) {
    if (!await Bun.file(join(staging, file)).exists()) throw Error("Rebuild Exact Racing first. Missing " + file);
  }
  const assets = join(build, "assets");
  await rm(assets, { recursive: true, force: true });
  await rename(staging, assets);
  await Bun.write(join(build, "hashes.json"), JSON.stringify(hashes));
  console.log("Staged Exact Racing from", source);
}

if (import.meta.main) await stage();
