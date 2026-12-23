import { drawBlocks, showDetail, sortBlocks } from "./blocks.js";

// the core keeps complete streets and building shells even when a detail download fails.
const directory = new URL("scenery/", import.meta.url);

async function file(name, signal) {
  const response = await fetch(new URL(name, directory), { signal });
  if (!response.ok) throw Error("scenery " + name + " returned " + response.status);
  return response;
}

async function model(loader, name, signal) {
  const response = await file(name, signal);
  const decoded = name.endsWith(".gz")
    ? new Response(response.body.pipeThrough(new DecompressionStream("gzip")))
    : response;
  const bytes = await decoded.arrayBuffer();
  signal.throwIfAborted();
  return (await loader.parseAsync(bytes, directory.href)).scene;
}

export async function loadScenery(loader, hosted, signal) {
  if (!hosted) return loader.loadAsync(new URL("bremner.glb", import.meta.url).href);
  const index = await (await file("index.json", signal)).json();
  if (index.version !== 1 || !(index.cellSize > 0) || !Array.isArray(index.tiles)) {
    throw Error("invalid scenery index");
  }
  const scene = await model(loader, index.core, signal);
  scene.traverse(({ geometry }) => geometry && showDetail(geometry));
  return { scene, index, loader };
}

function distance(tile, size, x, z) {
  const dx = Math.max(0, tile.x * size - x, x - (tile.x + 1) * size);
  const dz = Math.max(0, tile.z * size - z, z - (tile.z + 1) * size);
  return Math.hypot(dx, dz);
}

// use the nearest edge, including west and north of the origin. give resident
// detail a margin so circling a block doesn't repeatedly fetch the same file.
export function streamTiles(index, { mobile, load, attach, release, report, signal }) {
  const resident = new Map();
  const pending = new Map();
  const failed = new Map();
  const limit = mobile ? 2 : 3;
  const budget = (mobile ? 16 : 36) * 1024 * 1024;
  const radius = mobile ? 420 : 710;
  let wanted = new Set();
  let last, retry, bytes = 0;

  function pump() {
    if (signal.aborted) return;
    clearTimeout(retry);
    let next = Infinity;
    for (const tile of wanted) {
      if (pending.size >= limit) break;
      if (resident.has(tile) || pending.has(tile)) continue;
      const wait = failed.get(tile)?.until - performance.now();
      if (wait > 0) {
        next = Math.min(next, wait);
        continue;
      }
      const controller = new AbortController();
      pending.set(tile, controller);
      fetchTile(tile, controller);
    }
    if (Number.isFinite(next)) retry = setTimeout(pump, next + 1);
    report(resident.size, pending.size, bytes, failed.size);
  }

  async function fetchTile(tile, controller) {
    let detail;
    try {
      detail = await load(tile, controller.signal);
      if (controller.signal.aborted || !wanted.has(tile)) return;
      attach(detail);
      resident.set(tile, detail);
      bytes += tile.bytes;
      detail = null;
      failed.delete(tile);
    } catch (error) {
      if (!controller.signal.aborted) {
        const delay = Math.min(30000, 1500 * 2 ** (failed.get(tile)?.attempts || 0));
        failed.set(tile, { attempts: (failed.get(tile)?.attempts || 0) + 1, until: performance.now() + delay });
        console.warn("scenery will retry", tile.file, error);
      }
    } finally {
      if (detail) release(detail);
      pending.delete(tile);
      pump();
    }
  }

  signal.addEventListener("abort", () => {
    clearTimeout(retry);
    for (const controller of pending.values()) controller.abort();
    for (const detail of resident.values()) release(detail);
    resident.clear();
  }, { once: true });

  return function update({ x, z, y = 0 }) {
    if (signal.aborted || (last && Math.hypot(last.x - x, last.z - z, last.y - y) < 30)) return;
    last = { x, z, y };
    const nearby = [];
    if (y < 900) {
      for (const tile of index.tiles) {
        const d = distance(tile, index.cellSize, x, z);
        const warm = resident.has(tile) || pending.has(tile);
        if (d <= radius + (warm ? 180 : 0)) nearby.push({ tile, priority: d - (warm && d > 180 ? 120 : 0) });
      }
    }
    nearby.sort((a, b) => a.priority - b.priority);
    wanted = new Set();
    let total = 0;
    for (const { tile } of nearby) {
      if (wanted.size && total + tile.bytes > budget) continue;
      total += tile.bytes;
      wanted.add(tile);
    }
    for (const tile of failed.keys()) if (!wanted.has(tile)) failed.delete(tile);
    for (const [tile, controller] of pending) if (!wanted.has(tile)) controller.abort();
    for (const [tile, detail] of resident) {
      if (wanted.has(tile)) continue;
      release(detail);
      resident.delete(tile);
      bytes -= tile.bytes;
    }
    pump();
  };
}

export function streamScenery(asset, mobile, view, signal, refresh) {
  if (!asset.index) return;
  // reuse the core's live materials, including changes to snow, light and windows.
  const surfaces = new Map();
  asset.scene.traverse(mesh => {
    if (mesh.isMesh) surfaces.set(mesh.material.name, mesh);
  });
  return streamTiles(asset.index, {
    signal, mobile,
    load: (tile, signal) => model(asset.loader, tile.file, signal),
    attach(detail) {
      detail.traverse(mesh => {
        if (!mesh.isMesh) return;
        const source = surfaces.get(mesh.material.name);
        if (!source) throw Error("missing scenery surface " + mesh.material.name);
        mesh.material.dispose();
        mesh.material = source.material;
        mesh.castShadow = source.castShadow;
        mesh.receiveShadow = source.receiveShadow;
        mesh.renderOrder = source.renderOrder;
      });
      asset.scene.add(detail);
      refresh();
    },
    release(detail) {
      detail.removeFromParent();
      detail.traverse(mesh => {
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        if (mesh.material !== surfaces.get(mesh.material.name)?.material) mesh.material.dispose();
      });
      if (!signal.aborted) refresh();
    },
    report(count, pending, bytes, errors) {
      Object.assign(view.dataset, {
        sceneryTiles: count, sceneryPending: pending, sceneryBytes: bytes, sceneryErrors: errors,
      });
    },
  });
}

// the static city export groups faces by material. let the main camera and the
// sun skip the blocks they cannot see. the hosted build arrives already sorted.
export function partitionScenery(root) {
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isInstancedMesh) return;
    const g = mesh.geometry;
    const ready = g.userData.blocks;
    // blended surfaces depend on their order, so draw those in one piece.
    if (mesh.material.transparent) return;
    if (ready) return drawBlocks(mesh, ready);
    // leave authored ranges and smaller streaming tiles intact.
    if (!(g.index?.count >= 66000) || g.drawRange.count !== Infinity || g.groups.length) return;
    const { index, ...blocks } = sortBlocks(g.attributes.position.array, g.index.array);
    if (blocks.boxes.length < 2) return;
    // the height lookup keeps reading the original order.
    g.setIndex(g.index.clone().copyArray(index));
    drawBlocks(mesh, blocks);
  });
}
