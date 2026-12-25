import { expect, test } from "bun:test";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { namePreloads } from "./preload.mjs";

const script = '<script type="module" src="./deck/city.js"></script>';
const root = join(import.meta.dir, "..");

test("the page names every module of the start, and none that comes later", async () => {
  const files = {
    "deck/city.js": 'import { a } from "./a.js";\nimport "./parts/b.js";\nconst later = () => import("./later.js");',
    "deck/a.js": 'export { b as a } from "./parts/b.js";',
    "deck/parts/b.js": 'import { hosted } from "../hosted.js";\nexport const b = hosted;',
    "deck/hosted.js": "export const hosted = true;",
  };
  // the engine brings a file of its own with an import.
  files["gpu-glue.js"] = 'import "./timer-waits.js";';
  files["timer-waits.js"] = "";
  const html = await namePreloads(`<base href="/">${script}`, (name) => files[name] ?? "");
  const names = [...html.matchAll(/modulepreload" href="\.\/([^"]+)"/g)].map(([, name]) => name);
  expect(names).toEqual(expect.arrayContaining(Object.keys(files)));
  expect(new Set(names).size).toBe(names.length);
  expect(html).not.toContain("later.js");
  // the list has to come before the script that needs it.
  expect(html.indexOf("modulepreload")).toBeLessThan(html.indexOf(script));
});

test("every name of the real start is a file", async () => {
  const html = await namePreloads(script, (name) => (name.startsWith("deck/") ? Bun.file(join(root, name)).text() : ""));
  const names = [...html.matchAll(/href="\.\/deck\/([^"]+)"/g)].map(([, name]) => name);
  const deck = new Set(await readdir(join(root, "deck"), { recursive: true }));
  expect(names.length).toBeGreaterThan(100);
  expect(names.filter((name) => !deck.has(name))).toEqual([]);
});

test("a page without the city is a mistake", async () => {
  await expect(namePreloads("<p>", () => "")).rejects.toThrow("deck/city.js");
});
