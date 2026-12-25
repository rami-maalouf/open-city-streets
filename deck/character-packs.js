import { carLoader } from "./vector.js";
import { characterFiles } from "./character-files.js";

// one local copy per character across every city hosted on this origin.
// the cache key is stable so an upgrade replaces the old bytes.
function key(id) {
  return new URL("/.ocs/characters/" + id + ".glb", import.meta.url).href;
}

async function openCache() {
  try {
    return await globalThis.caches?.open("ocs-characters-v1");
  } catch {
    // storage can be unavailable in private windows or over http on a lan.
  }
}

async function decode(bytes) {
  const { scene } = await carLoader().parseAsync(bytes, "");
  for (const name of ["Chassis", "Paint", "RearL", "RearR", "FrontL", "FrontR"]) {
    if (!scene.getObjectByName(name)) throw Error("missing character part " + name);
  }
  return scene;
}

function identify(scene, id) {
  const chassis = scene.getObjectByName("Chassis");
  if (chassis) chassis.userData.model = id;
}

export function characterLibrary({ catalog = characterFiles, open = openCache, parse = decode, download = globalThis.fetch } = {}) {
  const models = new Map();
  const jobs = new Map();
  // serialize only the same pack. a local click can race a peer or a restore.
  function run(id, action) {
    if (!Object.hasOwn(catalog, id)) return Promise.reject(Error("unknown character"));
    const task = (jobs.get(id) ?? Promise.resolve()).then(action, action);
    jobs.set(id, task);
    return task.finally(() => {
      if (jobs.get(id) === task) jobs.delete(id);
    });
  }
  let cache;
  const storage = () => (cache ??= open());

  async function saved(id) {
    const store = await storage();
    const copy = await store?.match(key(id)).catch(() => null);
    if (copy?.headers.get("x-version") === catalog[id].version) return copy;
  }

  async function status(id) {
    if (models.has(id)) return models.get(id).status;
    return (await saved(id)) ? "installed" : "available";
  }

  async function unpack(id, bytes) {
    const { size, version } = catalog[id];
    if (size !== bytes.byteLength) throw Error("incomplete character");
    if (globalThis.crypto?.subtle) {
      const sum = await crypto.subtle.digest("SHA-256", bytes);
      const actual = [...new Uint8Array(sum, 0, 8)].map(n => n.toString(16).padStart(2, "0")).join("");
      if (actual !== version) throw Error("outdated character");
    }
    return parse(bytes);
  }

  // a saved selection or nearby driver may use local files, never start a download.
  async function load(id, { install = false, signal } = {}) {
    signal?.throwIfAborted();
    if (models.has(id)) return models.get(id).scene;
    const store = await storage();
    const copy = await saved(id);
    signal?.throwIfAborted();
    if (copy) {
      let scene;
      try {
        scene = await unpack(id, await copy.arrayBuffer());
      } catch {
        await store.delete(key(id)).catch(() => {});
      }
      signal?.throwIfAborted();
      if (scene) {
        identify(scene, id);
        models.set(id, { scene, status: "installed" });
        return scene;
      }
    }
    if (!install) return;
    const { version } = catalog[id];
    const url = new URL(`characters/${id}.glb?v=${version}`, import.meta.url);
    const response = await download(url, { signal, cache: "no-store" });
    if (!response.ok) throw Error("character download failed");
    const bytes = await response.arrayBuffer();
    signal?.throwIfAborted();
    const scene = await unpack(id, bytes);
    identify(scene, id);
    signal?.throwIfAborted();
    let status = "session";
    if (store) {
      try {
        await store.put(key(id), new Response(bytes, { headers: { "x-version": version } }));
        status = "installed";
      } catch {
        // a valid download is playable even if the storage quota is exhausted.
      }
    }
    models.set(id, { scene, status });
    return scene;
  }

  async function remove(id) {
    const store = await storage();
    await store?.delete(key(id));
    const scene = models.get(id)?.scene;
    models.delete(id);
    scene?.dispatchEvent({ type: "uninstall" });
    scene?.traverse((part) => {
      part.geometry?.dispose();
      part.material?.dispose();
    });
  }

  return {
    load: (id, options) => run(id, () => load(id, options)),
    remove: id => run(id, () => remove(id)),
    status,
    model: id => models.get(id)?.scene,
  };
}

export const packs = characterLibrary();
