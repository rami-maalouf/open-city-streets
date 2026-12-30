import * as T from "./three.js";
import { sunlight } from "./time.js";
import { houseMaterial, surfaces } from "./house-materials.js";
import { streetDetails, streetSigns } from "./hill-streets.js";
import { house } from "./houses.js";
import { lombard } from "./lombard.js";
import { parks } from "./east-bay-parks.js";
import { eastBayBuilding, eastBayLandmarks, shopSigns } from "./east-bay.js";
import { cableTracks } from "./cable-lines.js";

const size = 120;
const cell = (x) => Math.floor(x / size);
const key = (i, j) => i * 4096 + j;

export async function neighborhoods({ scene, data, height, maps, schedule, trees, pace }) {
  const links = data.hills.links.concat(data.eastBay.links);
  const material = houseMaterial(maps),
    boards = streetSigns(),
    shops = shopSigns(),
    landmarks = eastBayLandmarks(scene, height, material, trees),
    residential = new Set(),
    paved = new Set(),
    tiles = new Map(),
    custom = new Set();
  const winding = data.roads.findIndex(
    ([name, , , , p]) =>
      name === "Lombard Street" && p[0] === -887.5 && p[1] === 1993.3 && p.at(-1) === 1848.5,
  );
  const switchbacks = await pace.walk(lombard({ road: data.roads.at(winding), height }));
  scene.add(switchbacks);
  function tile(x, z) {
    const i = cell(x),
      j = cell(z),
      id = key(i, j);
    if (!tiles.has(id))
      tiles.set(id, {
        x: (i + 0.5) * size,
        z: (j + 0.5) * size,
        houses: [],
        lots: [],
        streets: [],
        trees: [],
        near: null,
        far: null,
        parts: null,
        growing: null,
      });
    return tiles.get(id);
  }
  await pace.rest();
  for (const h of data.hills.homes) tile(h[0], h[1]).houses.push(h);
  await pace.rest();
  for (const lot of data.eastBay.lots) {
    // six-value envelopes belong to the hand-built landmarks.
    if (lot[6]) tile(lot[0], lot[1]).lots.push(lot);
  }
  for (const [x, z] of data.eastBay.trees) tile(x, z).trees.push([x, z]);
  await pace.rest();
  const landscape = parks(data.eastBay, tile, size, height);
  await pace.rest();
  const degree = new Map();
  for (const [r, k] of links) {
    residential.add(r * 65536 + k);
    const path = data.roads.at(r)[4];
    for (const q of [k, k + 2]) {
      const id = path[q] + "," + path[q + 1];
      degree.set(id, (degree.get(id) ?? 0) + 1);
    }
  }
  await pace.rest();
  const corner = (x, z) => degree.get(x + "," + z) > 2;
  for (const [r, k] of links) {
    const [name, width, , , p] = data.roads.at(r);
    const a = p[k],
      b = p[k + 1],
      c = p[k + 2],
      d = p[k + 3];
    if (r === winding || (name === "Montclair Terrace" && a === -910.3 && b === 1932.5)) {
      custom.add(r * 65536 + k);
      continue;
    }
    if (Math.hypot(a - c, b - d) < 2 || width < 4) continue;
    paved.add(r * 65536 + k);
    tile((a + c) / 2, (b + d) / 2).streets.push([a, b, c, d, width / 2, corner(a, b), corner(c, d), name]);
  }
  await pace.rest();
  const tracks = cableTracks(data.roads);
  // how much of the left and of the right wall of a house stands free, and whether a street passes there.
  function beside([x, z, width, depth, , angle]) {
    const c = Math.cos(angle),
      s = Math.sin(angle),
      around = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => tiles.get(key(cell(x) + i, cell(z) + j)) ?? { houses: [], streets: [] }));
    const covers = (px, pz) => (o) => {
      const dx = px - o[0],
        dz = pz - o[1],
        n = Math.cos(o[5]),
        m = Math.sin(o[5]);
      return Math.abs(dx * n + dz * m) < o[2] / 2 && Math.abs(dz * n - dx * m) < o[3] / 2;
    };
    return [-1, 1].map((k) => {
      const at = (out, q) => [x + c * k * (width / 2 + out) - s * q, z + s * k * (width / 2 + out) + c * q];
      let free = 0;
      while (free < depth && !around.some((t) => t.houses.some(covers(...at(1.2, depth / 2 - free - 1))))) free += 2;
      const [px, pz] = at(0, 0);
      const street = around.some((t) =>
        t.streets.some(([a, b, e, d, r]) => {
          const dx = e - a,
            dz = d - b,
            long = Math.hypot(dx, dz),
            t = Math.max(0, Math.min(1, ((px - a) * dx + (pz - b) * dz) / long ** 2));
          return Math.hypot(px - a - dx * t, pz - b - dz * t) < r + 12 && Math.abs(dz * c - dx * s) > long * 0.8;
        }),
      );
      return { free: Math.min(free, depth), street };
    });
  }
  const skip = () => {};
  // a block grows house by house, so that it never holds up a frame.
  function* grow(block, kind) {
    const mesh = surfaces(true),
      names = surfaces(),
      grove = [],
      signs = surfaces(),
      high = kind === "near";
    if (kind === "parts") {
      for (const [i, h] of block.houses.entries()) {
        house(skip, mesh.face, height, h, true, block.open[i]);
        yield;
      }
      const carpentry = mesh.finish(material);
      scene.add(carpentry);
      return carpentry;
    }
    if (high) block.open ??= block.houses.map(beside);
    for (const lot of block.lots) {
      eastBayBuilding(mesh, signs, height, lot, high);
      yield;
    }
    if (high)
      for (const [x, z] of block.trees)
        grove.push([x, height(x, z), z, "", 8 + Math.abs(Math.sin(x * z)) * 6]);
    for (const [i, h] of block.houses.entries()) {
      house(mesh.face, skip, height, h, high, block.open?.[i]);
      yield;
    }
    if (high)
      for (const street of block.streets) {
        streetDetails(mesh.face, names.face, (...tree) => grove.push(tree), height, street);
        yield;
      }
    const model = new T.Group();
    if (high && block.park) {
      model.userData.ground = landscape.patch(block);
      model.add(model.userData.ground);
    }
    const shopfronts = signs.finish(shops);
    if (shopfronts) model.add(shopfronts);
    const buildings = mesh.finish(material),
      corners = names.finish(boards);
    if (buildings) model.add(buildings);
    if (corners) model.add(corners);
    scene.add(model);
    trees.plant(model, grove);
    return model;
  }
  function remove(mesh) {
    if (!mesh) return;
    mesh.removeFromParent();
    trees.clear(mesh);
    const ground = mesh.userData.ground;
    if (ground) {
      ground.material.map.dispose();
      ground.material.dispose();
    }
    mesh.traverse((part) => part.geometry?.dispose());
  }
  let busy = false;
  function stream(p, flight) {
    const pending = [];
    busy = false;
    for (const block of tiles.values()) {
      const distance = Math.hypot(p.x - block.x, p.z - block.z);
      const high = !flight && distance < (block.near ? 335 : 272);
      const close = high && distance < (block.parts ? 180 : 150);
      const visible = distance < (flight ? 4400 : 1410);
      if (!visible) {
        if (block.far) block.far.visible = false;
      } else if (high ? !block.near : !block.far && (block.houses.length || block.lots.length)) {
        pending.push([block, high ? "near" : "far", distance]);
      } else if (close && !block.parts && block.houses.length) pending.push([block, "parts", distance]);
      if (distance > (flight ? 4900 : 2000) && block.far) {
        remove(block.far);
        block.far = null;
      }
      if (!high && distance > 410 && block.near) {
        remove(block.near);
        block.near = null;
      }
      if (block.parts) block.parts.visible = close;
      if (distance > 260 && block.parts) {
        remove(block.parts);
        block.parts = null;
      }
      if (block.near) block.near.visible = high;
      if (block.far) block.far.visible = visible && (!block.near || !high);
    }
    if (!pending.length) return;
    pending.sort((a, b) => a[2] - b[2]);
    const deadline = performance.now() + 3.5;
    for (const [block, kind] of pending) {
      if (block.growing?.kind !== kind) block.growing = { kind, steps: grow(block, kind) };
      let step;
      do step = block.growing.steps.next();
      while (!step.done && performance.now() < deadline);
      if (step.done) {
        block[kind] = step.value;
        block.growing = null;
        if (kind === "near" && block.far) block.far.visible = false;
      }
      if (performance.now() > deadline) {
        busy = true;
        schedule();
        break;
      }
    }
  }
  return {
    drawMap: landscape.drawMap,
    tracks,
    busy: () => busy,
    paves: (r, k) => paved.has(r * 65536 + k),
    groundOf: (r) => (r === winding ? "brick" : undefined),
    trafficSpeed: (r) => (r === winding ? 2.55 : undefined),
    replaces: (r, k) => custom.has(r * 65536 + k),
    residential: (r, k) => residential.has(r * 65536 + k),
    // the footprints that may reach into a square: the place, the two sides, the height and the angle of each.
    houses(x0, z0, x1, z1, tell) {
      for (let i = cell(x0 - 40); i <= cell(x1 + 40); i++)
        for (let j = cell(z0 - 40); j <= cell(z1 + 40); j++) {
          const block = tiles.get(key(i, j));
          for (const [x, z, width, depth, high, angle] of block ? block.houses.concat(block.lots) : []) tell(x, z, width, depth, high, angle);
        }
    },
    update(p, flight, hour) {
      const { day } = sunlight(hour);
      switchbacks.visible = Math.hypot(p.x + 900, p.z - 1920) < (flight ? 3900 : 650);
      landscape.update(scene, p, flight);
      landmarks.update(p, flight, day);
      stream(p, flight);
    },
    dispose() {
      for (const block of tiles.values()) {
        remove(block.near);
        remove(block.far);
        remove(block.parts);
      }
      landscape.dispose();
      landmarks.dispose();
      shops.map.dispose();
      shops.dispose();
      boards.map.dispose();
      boards.dispose();
      material.dispose();
      switchbacks.removeFromParent();
      switchbacks.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.geometry.dispose();
        obj.material.map?.dispose();
        obj.material.dispose();
      });
    },
  };
}
