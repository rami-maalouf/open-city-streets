import { createHash } from "node:crypto";
import { mkdir, readdir, rename, unlink } from "node:fs/promises";
import { extname, join } from "node:path";
import { sharedTypes } from "./pack-media.mjs";
import { worldPages } from "./worlds.js";

const decks = ["/deck", ...Array.from(worldPages.keys(), page => page + "deck")];

// run only on disposable staging files, before packing media.
export async function packShared(root) {
  const groups = new Map();
  const aliases = {};
  const objects = {};

  async function collect(folder, prefix, deck) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const url = prefix + "/" + encodeURIComponent(entry.name);
      if (!deck && !decks.some(base => base === url || base.startsWith(url + "/"))) continue;
      if (entry.name.startsWith(".")) continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        await collect(path, url, decks.includes(url) ? url : deck);
        continue;
      }
      if (!entry.isFile() || !deck) throw Error("expected an ordinary deck file at " + path);
      const ext = extname(entry.name).toLowerCase();
      const file = Bun.file(path);
      let type = sharedTypes[ext];
      if (url === deck + "/three.js") {
        // redirecting a module with relative imports would change their base url.
        const source = await file.text();
        if (source.includes("import.meta") || new Bun.Transpiler({ loader: "js" }).scanImports(source).length) continue;
        type = "text/javascript";
      }
      if (!type) continue;
      if (!file.size) throw Error("empty shared asset " + url);
      const hash = createHash("sha256");
      for await (const bytes of file.stream()) hash.update(bytes);
      const digest = hash.digest("hex");
      const key = "/_shared/" + digest + ext;
      if (!groups.has(key)) groups.set(key, { files: [], type, size: file.size, etag: '"' + digest + '"' });
      groups.get(key).files.push({ path, url, deck });
    }
  }

  await collect(root, "");
  await mkdir(join(root, "_shared"));
  for (const [key, { files, ...metadata }] of groups) {
    if (!files.some(file => file.deck !== files[0].deck)) continue;
    objects[key] = metadata;
    await rename(files[0].path, join(root, key));
    for (const file of files) {
      aliases[file.url] = key;
      if (file !== files[0]) await unlink(file.path);
    }
  }
  return { aliases, objects };
}
