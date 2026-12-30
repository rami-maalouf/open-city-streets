import { expect, setDefaultTimeout, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fingerprint } from "./fingerprint.mjs";

// a busy machine is not an error.
setDefaultTimeout(60000);

test("the html, imports, and css refer to the exact bytes staged under each hash", async () => {
  const build = join(import.meta.dir, ".build");
  await mkdir(build, { recursive: true });
  const dir = await mkdtemp(join(build, "fingerprint-"));
  const file = path => Bun.file(join(dir, path));
  try {
    await mkdir(join(dir, "media"));
    const page = '<link href="/styles.css"><script src="/app.js"></script><img src="/media/planet.webp">';
    const script = 'import "./cities.js"; import("./globe.js");';
    await Bun.write(file("index.html"), page);
    await Bun.write(file("styles.css"), "body{background:url(/media/planet.webp)}");
    await Bun.write(file("app.js"), script);
    await Bun.write(file("globe.js"), "export function mount(){}");
    await Bun.write(file("cities.js"), "export function setupCities(){}");
    await Bun.write(file("media/planet.webp"), "poster");
    await fingerprint(dir);
    const html = await file("index.html").text();
    const [styles, app, image] = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), m => m[1]);
    const [cities, globe] = Array.from((await file(app).text()).matchAll(/"([^"]+)"/g), m => m[1]);
    expect(await file(styles).text()).toContain("url(" + image + ")");
    expect(await file("app.js").text()).toBe(script);
    for (const path of [styles, app, image, cities, globe]) {
      const hash = createHash("sha256").update(await file(path).bytes()).digest("hex").slice(0, 24);
      expect(path).toContain("." + hash + ".");
      if ([cities, globe, image].includes(path)) {
        expect(await file(path).bytes()).toEqual(await file(path.replace("." + hash, "")).bytes());
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
