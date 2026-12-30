import { expect, test } from "bun:test";
import { existsSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { characterAssets, fleet, flightDeck } from "./runtime.mjs";

// the files of a city lie over those of world/, and these over deck/, see game.mjs. a file that
// hides another one has to offer all that the page asks it for.
const scene = join(import.meta.dir, ".."), deck = join(scene, "../deck");
function find(city, name) {
  const places = [
    name === "terrain.js" && join(scene, "lebanon"),
    join(scene, city, "deck"),
    ["location.js", "courses.js", "signs.js"].includes(name) && join(scene, city),
    join(import.meta.dir, "world"),
    deck,
  ];
  return places.filter(Boolean).map((place) => join(place, name)).find(existsSync);
}
const workers = readdirSync(deck).filter((name) => name.endsWith("-worker.js"));
const cities = ["nyc", "beirut", "dubai", "sf", "calgary"];

for (const city of cities)
  test(`the page of ${city} finds everything that it imports`, async () => {
    const layers = {
      name: "layers",
      setup: (build) => build.onResolve({ filter: /^\.\// }, ({ path }) => ({ path: find(city, basename(path)) })),
    };
    // the server of the rooms gives online.js, see hosting/.
    const { logs } = await Bun.build({
      entrypoints: ["city.js", ...workers].map((name) => find(city, name)),
      plugins: [layers], external: ["/online.js"], throw: false,
    });
    expect(logs.filter(({ level }) => level === "error").map(String)).toEqual([]);
  }, 30_000); // a busy machine needs more than the usual five seconds.

// the second of two keys with the same name wins without a word, and the plates of the cars once read as a colour.
test("the profile of a city says each thing once", async () => {
  for (const path of [join(deck, "location.js"), ...["nyc", "beirut", "dubai", "sf", "calgary"].map((city) => join(scene, city, "location.js"))]) {
    const [profile] = (await Bun.file(path).text()).split("export const place = {")[1].split("\n};"),
      keys = [...profile.matchAll(/^  (\w+)[:,(]/gm)].map(([, key]) => key);
    expect(keys).toContain("plate");
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
  }
});

// a city takes the models and pictures of the deck by name, see game.mjs. one that nobody named is missing only in the
// packed game, because the local servers lay the whole deck over a build.
test("every city gets the models and pictures that a script of the deck asks for", async () => {
  // only the page of toronto asks for the last four.
  const known = new Set([...fleet, ...characterAssets, ...flightDeck, "airports.json", "region.json", "toronto-lamps.bin", "pace.json"]);
  const names = readdirSync(deck), files = new Set(names.filter((name) => !/\.(js|css|txt)$/.test(name))), missing = [];
  for (const script of names.filter((name) => name.endsWith(".js"))) {
    const text = await Bun.file(join(deck, script)).text();
    for (const [, name] of text.matchAll(/["'`/]([\w-]+\.\w+)["'`?]/g))
      if (files.has(name) && !known.has(name) && !cities.every((city) => existsSync(join(scene, city, "deck", name)))) missing.push(script + ": " + name);
  }
  expect(missing).toEqual([]);
});

// three.js comes as one file with only the parts that scene/vendor.js names. a part that is not
// there is undefined, and the page of a single city would stop at it.
test("three.js has every part that a file of the page asks for", async () => {
  const parts = await import("../../deck/three.js"), missing = [];
  for (const root of [deck, scene])
    for await (const file of new Bun.Glob("**/*.js").scan(root)) {
      if (/node_modules|three\.js$|vendor\.js$/.test(file)) continue;
      const text = await Bun.file(join(root, file)).text();
      if (!/import \* as T from "[./]*three\.js"/.test(text)) continue;
      for (const [, name] of text.matchAll(/\bT\.([A-Za-z]\w*)/g)) if (!(name in parts)) missing.push(file + ": " + name);
    }
  expect([...new Set(missing)]).toEqual([]);
});

test("retired dents.js is gone from deck and retired in incremental city builds", async () => {
  expect(existsSync(join(deck, "dents.js"))).toBe(false);
  const staging = await Bun.file(join(import.meta.dir, "game.mjs")).text();
  expect(staging).toContain('"dents.js"');
});
