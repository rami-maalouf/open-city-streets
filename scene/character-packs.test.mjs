import { expect, test } from "bun:test";
import { characterFiles } from "../deck/character-files.js";
import { characterLibrary } from "../deck/character-packs.js";
import { characters } from "../deck/vehicle-options.js";

const file = (name) => Bun.file(new URL("../deck/characters/" + name, import.meta.url));
const install = { install: true };

function fixture() {
  const files = new Map();
  const downloads = [];
  const store = {
    async match(key) { return files.get(key)?.clone(); },
    async put(key, response) { files.set(key, response.clone()); },
    async delete(key) { return files.delete(key); },
  };
  const library = (options) => characterLibrary({
    open: async () => store,
    download: async (url) => {
      downloads.push(url);
      return new Response(Bun.file(url.pathname));
    },
    ...options,
  });
  return { files, downloads, store, library };
}

test("the roster fits the download budgets and each model has a working wheel rig", async () => {
  const { downloads, library } = fixture();
  const packs = library();
  expect(characters.map(car => car.id).sort()).toEqual(Object.keys(characterFiles).sort());
  for (const { id } of characters) {
    const { size, version } = characterFiles[id];
    expect(file(id + ".glb").size).toBe(size);
    expect(size).toBeLessThan(400_000);
    expect(file(id + ".webp").size).toBeGreaterThan(0);
    expect(file(id + ".webp").size).toBeLessThan(16_000);
    expect(await packs.status(id)).toBe("available");
    expect(await packs.load(id)).toBeUndefined();
    expect(downloads.length).toBe(0);
    const [scene, same] = await Promise.all([packs.load(id, install), packs.load(id, install)]);
    expect(same).toBe(scene);
    expect(downloads.length).toBe(1);
    expect(downloads.pop().searchParams.get("v")).toBe(version);
    expect(await packs.status(id)).toBe("installed");
    const { model, axles, radius, track } = scene.getObjectByName("Chassis").userData;
    expect(model).toBe(id);
    for (const [axis, index] of [["Rear", 0], ["Front", 1]]) {
      for (const side of ["L", "R"]) {
        const hub = scene.getObjectByName(axis + side).position;
        expect(hub.x).toBeCloseTo(track[index] * (side === "L" ? 1 : -1), 3);
        expect(hub.y).toBeCloseTo(radius, 3);
        expect(hub.z).toBeCloseTo(axles[index], 3);
      }
    }
    for (const name of ["Eyes", "Brakelight", "Headlight", "Paint"]) {
      expect(scene.getObjectByName(name).geometry.attributes.position.count).toBeGreaterThan(0);
    }
  }
});

test("a new city can use a saved pack offline and uninstall releases its model", async () => {
  const { downloads, library, files } = fixture();
  await library().load("pip", install);
  const other = library();
  expect(await other.status("pip")).toBe("installed");
  const scene = await other.load("pip");
  expect(scene).toBe(other.model("pip"));
  let released = false;
  scene.addEventListener("uninstall", () => { released = true; });
  await other.remove("pip");
  expect(released).toBeTrue();
  expect(files.size).toBe(0);
  expect(await other.load("pip")).toBeUndefined();
  expect(await other.status("pip")).toBe("available");
  expect(downloads.length).toBe(1);
  await other.load("pip", install);
  expect(downloads.length).toBe(2);
});

test("a peer or restore cannot fetch a missing, stale or corrupted pack", async () => {
  const { downloads, library, files } = fixture();
  await library().load("fern", install);
  const [key] = files.keys();
  const packs = library();
  files.set(key, new Response("old", { headers: { "x-version": "old" } }));
  expect(await packs.status("fern")).toBe("available");
  expect(await packs.load("fern")).toBeUndefined();
  const { size, version } = characterFiles.fern;
  files.set(key, new Response(new Uint8Array(size), { headers: { "x-version": version } }));
  expect(await packs.load("fern")).toBeUndefined();
  expect(files.size).toBe(0);
  await expect(packs.load("constructor", install)).rejects.toThrow("unknown character");
  expect(downloads.length).toBe(1);
  await packs.load("fern", install);
  expect(await packs.status("fern")).toBe("installed");
});

test("cancellation, a truncated response and a full disk leave no partial install", async () => {
  const { store, files, library } = fixture();
  const controller = new AbortController();
  const packs = library({
    download: async () => {
      controller.abort();
      return new Response(file("tide.glb"));
    },
  });
  await expect(packs.load("tide", { ...install, signal: controller.signal })).rejects.toThrow();
  expect(await packs.status("tide")).toBe("available");
  const broken = library({ download: async () => new Response("short") });
  await expect(broken.load("tide", install)).rejects.toThrow("incomplete character");
  expect(files.size).toBe(0);
  store.put = async () => { throw new Error("quota"); };
  const limited = library();
  const model = await limited.load("tide", install);
  expect(await limited.status("tide")).toBe("session");
  expect(await limited.load("tide")).toBe(model);
  expect(await library().status("tide")).toBe("available");
  expect(files.size).toBe(0);
});
