import { expect, test } from "bun:test";
import { Group } from "../deck/three.js";
import { characterFiles } from "../deck/character-files.js";
import { characterLibrary } from "../deck/character-packs.js";
import { characters } from "../deck/vehicle-options.js";

const file = (name) => Bun.file(new URL("../deck/characters/" + name, import.meta.url));
const install = { install: true };

// cache behaviour is independent of the active roster.
const payload = "fixture bytes";
const sample = {
  size: payload.length,
  version: new Bun.CryptoHasher("sha256").update(payload).digest("hex").slice(0, 16),
};

function fixture() {
  const files = new Map();
  const downloads = [];
  const store = {
    async match(key) { return files.get(key)?.clone(); },
    async put(key, response) { files.set(key, response.clone()); },
    async delete(key) { return files.delete(key); },
  };
  const library = (options) => characterLibrary({
    catalog: { sample },
    parse: async () => new Group(),
    open: async () => store,
    download: async (url) => {
      downloads.push(url);
      return new Response(payload);
    },
    ...options,
  });
  return { files, downloads, store, library };
}

test("the roster fits the download budgets and each model has a working wheel rig", async () => {
  const downloads = [];
  const packs = characterLibrary({
    open: async () => undefined,
    download: async (url) => {
      downloads.push(url);
      return new Response(Bun.file(url.pathname));
    },
  });
  expect(characters.map(car => car.id).sort()).toEqual(Object.keys(characterFiles).sort());
  for (const { id } of characters) {
    const { size, version } = characterFiles[id];
    expect(file(id + ".glb").size).toBe(size);
    expect(size).toBeLessThan(5_000_000);
    expect(file(id + ".webp").size).toBeGreaterThan(0);
    expect(file(id + ".webp").size).toBeLessThan(24_000);
    expect(await packs.status(id)).toBe("available");
    expect(await packs.load(id)).toBeUndefined();
    expect(downloads.length).toBe(0);
    const [scene, same] = await Promise.all([packs.load(id, install), packs.load(id, install)]);
    expect(same).toBe(scene);
    expect(downloads.length).toBe(1);
    expect(downloads.pop().searchParams.get("v")).toBe(version);
    expect(await packs.status(id)).toBe("session");
    const { model, axles, radius, track } = scene.getObjectByName("Chassis").userData;
    expect(model).toBe(id);
    for (const [axis, index] of [["Rear", 0], ["Front", 1]]) {
      const left = scene.getObjectByName(axis + "L").position;
      const right = scene.getObjectByName(axis + "R").position;
      expect(left.x).toBeGreaterThan(0);
      expect(Math.abs(left.x - track[index])).toBeLessThan(0.05);
      expect(right.x).toBeLessThan(0);
      for (const hub of [left, right]) expect(hub.y).toBeCloseTo(radius, 3);
      expect(Math.abs((left.z + right.z) / 2 - axles[index])).toBeLessThan(0.2);
    }
    expect(scene.getObjectByName("Paint").geometry.attributes.position.count).toBeGreaterThan(0);
    for (const name of ["Eyes", "Driver", "Brakelight", "Headlight"]) {
      const part = scene.getObjectByName(name);
      if (part?.geometry) expect(part.geometry.attributes.position.count).toBeGreaterThan(0);
    }
  }
});

test("a new city can use a saved pack offline and uninstall releases its model", async () => {
  const { downloads, library, files } = fixture();
  const first = library();
  expect(await first.load("sample")).toBeUndefined();
  expect(downloads).toHaveLength(0);
  const [a, b] = await Promise.all([first.load("sample", install), first.load("sample", install)]);
  expect(a).toBe(b);
  expect(downloads).toHaveLength(1);
  const other = library();
  expect(await other.status("sample")).toBe("installed");
  const scene = await other.load("sample");
  expect(scene).toBe(other.model("sample"));
  let released = false;
  scene.addEventListener("uninstall", () => { released = true; });
  await other.remove("sample");
  expect(released).toBeTrue();
  expect(files.size).toBe(0);
  expect(await other.load("sample")).toBeUndefined();
  expect(await other.status("sample")).toBe("available");
  expect(downloads.length).toBe(1);
  await other.load("sample", install);
  expect(downloads.length).toBe(2);
});

test("a peer or restore cannot fetch a missing, stale or corrupted pack", async () => {
  const { downloads, library, files } = fixture();
  await library().load("sample", install);
  const [key] = files.keys();
  const packs = library();
  files.set(key, new Response("old", { headers: { "x-version": "old" } }));
  expect(await packs.status("sample")).toBe("available");
  expect(await packs.load("sample")).toBeUndefined();
  const { size, version } = sample;
  files.set(key, new Response(new Uint8Array(size), { headers: { "x-version": version } }));
  expect(await packs.load("sample")).toBeUndefined();
  expect(files.size).toBe(0);
  await expect(packs.load("constructor", install)).rejects.toThrow("unknown character");
  expect(downloads.length).toBe(1);
  await packs.load("sample", install);
  expect(await packs.status("sample")).toBe("installed");
});

test("cancellation, a truncated response and a full disk leave no partial install", async () => {
  const { store, files, library } = fixture();
  const controller = new AbortController();
  const packs = library({
    download: async () => {
      controller.abort();
      return new Response(payload);
    },
  });
  await expect(packs.load("sample", { ...install, signal: controller.signal })).rejects.toThrow();
  expect(await packs.status("sample")).toBe("available");
  const broken = library({ download: async () => new Response("short") });
  await expect(broken.load("sample", install)).rejects.toThrow("incomplete character");
  expect(files.size).toBe(0);
  store.put = async () => { throw new Error("quota"); };
  const limited = library();
  const model = await limited.load("sample", install);
  expect(await limited.status("sample")).toBe("session");
  expect(await limited.load("sample")).toBe(model);
  expect(await library().status("sample")).toBe("available");
  expect(files.size).toBe(0);
});
