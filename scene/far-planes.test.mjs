import { afterAll, expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import * as T from "../deck/three.js";

const { createFarPlanes } = await import("../deck/far-planes.js");
const { columns, light, rows } = await import("../deck/air.js");
const { lensGlow } = await import("../deck/lenses.js");
// all tests share one process. so the page, the network and the sky of this file go away again.
const kept = { fetch: globalThis.fetch, document: globalThis.document, table: light.skyTable.value };
afterAll(() => {
  globalThis.fetch = kept.fetch;
  if (kept.document) globalThis.document = kept.document;
  else delete globalThis.document;
  light.skyTable.value = kept.table;
});
light.skyTable.value = new T.DataTexture(new Uint16Array(columns * rows * 4).fill(T.DataUtils.toHalfFloat(0.5)), columns, rows, undefined, T.HalfFloatType);

// a street at noon with one report, and what the game would draw of it.
async function street(planes) {
  const events = new AbortController(), scene = new T.Scene(), camera = new T.PerspectiveCamera(86, 16 / 9, 0.15, 1900), words = [], asked = [], prepared = [];
  camera.position.set(20, 2, -260);
  camera.updateMatrixWorld();
  globalThis.document ??= { hidden: false };
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const at = Date.now();
    return Response.json({ at, refreshAt: at + 45000, planes: planes.map((plane) => ({ time: at, ...plane })) });
  };
  const look = await createFarPlanes({ scene, camera, signal: events.signal, notify: (text) => words.push(text), prepare: async (list) => prepared.push(...list) });
  return { events, scene, camera, words, asked, prepared, look };
}
const row = { jet: true, vx: 0, vy: 0, vz: 0 };
const planes = [
  { ...row, id: "ACA1", x: 5000, y: 2400, z: -4000 },
  { ...row, id: "POE2", jet: false, x: 700, y: 240, z: -500 },
];

test("before the switch nothing is asked for, and four aircraft are ready before the first one flies", async () => {
  const { scene, asked, words, prepared, look } = await street(planes), hangar = prepared.filter((mesh) => !mesh.isInstancedMesh);
  expect(hangar).toHaveLength(4);
  expect(new Set(prepared.map(({ material }) => material)).size).toBe(8);
  expect(scene.children).toHaveLength(0);
  expect(look(true, 1, 0.016, false)).toBe(false);
  expect(asked).toHaveLength(0);
  expect(words).toEqual(["Simulated"]);
  look(true, 1, 0.016, true);
  await Bun.sleep(5);
  expect(look(true, 1, 0.016, true)).toBe(true);
  expect(asked).toHaveLength(1);
  expect(scene.children).toHaveLength(2);
  expect(scene.children.every((plane) => hangar.includes(plane))).toBe(true);
  expect(words.at(-1)).toMatch(/^2 flights · last seen \d\d:\d\d$/);
  // in a flight, on a boat and with the switch off they are gone.
  expect(look(false, 1, 0.016, true)).toBe(false);
  expect(scene.children).toHaveLength(0);
});

// a new shader stops every picture for about 50 ms, see warmup.js.
test("they are of the same two kinds as surfaces that the street draws from its start", async () => {
  const { prepared } = await street(planes), lamp = lensGlow();
  const layout = (mesh) => Object.entries(mesh.geometry.attributes).map(([name, { array, itemSize }]) => name + array.constructor.name + itemSize).sort();
  for (const mesh of prepared) {
    const { material } = mesh;
    expect(layout(mesh)).toEqual(layout({ geometry: new T.PlaneGeometry() }));
    if (mesh.isInstancedMesh) {
      // the lamps of a car have room for four. the card builds the shader once more for a buffer with room for one.
      expect([mesh.count, mesh.instanceMatrix.count, mesh.instanceColor?.count]).toEqual([1, 4, 4]);
      expect([material.vertexShader, material.fragmentShader, material.blending, material.transparent]).toEqual([lamp.vertexShader, lamp.fragmentShader, lamp.blending, lamp.transparent]);
    } else {
      expect([material.type, material.transparent, material.vertexColors, mesh.castShadow]).toEqual(["MeshStandardMaterial", false, false, false]);
      expect(Object.hasOwn(material, "onBeforeCompile")).toBe(false);
    }
  }
});

test("a far aircraft stands inside the view of the street, at its own place in the picture and as large as it is", async () => {
  const { scene, camera, look } = await street(planes), looks = new T.PerspectiveCamera(86, 16 / 9, 0.15, 60000);
  look(true, 1, 0.016, true);
  await Bun.sleep(5);
  look(true, 1, 0.016, true);
  scene.updateMatrixWorld();
  for (const plane of scene.children) {
    looks.position.copy(camera.position);
    looks.lookAt(plane.position);
    looks.updateMatrixWorld();
    const real = new T.Matrix4().compose(plane.position, plane.quaternion, new T.Vector3(1, 1, 1)), { min, max } = new T.Box3().setFromBufferAttribute(plane.geometry.attributes.position);
    for (const corner of [min, max]) {
      const drawn = corner.clone().applyMatrix4(plane.matrixWorld), there = corner.clone().applyMatrix4(real);
      // from 1178 metres on the street melts into the sky.
      expect(drawn.distanceTo(camera.position)).toBeLessThan(1178 + 1);
      const [a, b] = [drawn.project(looks), there.project(looks)];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-4);
    }
  }
  const [near, far] = scene.children.toSorted((a, b) => b.matrix.getMaxScaleOnAxis() - a.matrix.getMaxScaleOnAxis());
  expect(far.matrix.getMaxScaleOnAxis()).toBeLessThan(0.5);
  expect(near.matrix.getMaxScaleOnAxis()).toBeCloseTo(1, 5);
  // a tower behind the drawn place still hides the far one, and the far one is paler.
  expect(near.material.polygonOffsetUnits).toBe(0);
  expect(far.material.color.r).toBeLessThan(near.material.color.r);
});

test("clouds hide what flies above them", async () => {
  const { scene, look } = await street(planes), { overcast } = light;
  look(true, 1, 0.016, true);
  await Bun.sleep(5);
  look(true, 1, 0.016, true);
  const high = scene.children.find(({ position }) => position.y > 1750), low = scene.children.find((plane) => plane !== high);
  // after the sky and before the clouds of a fair day, see time.js and clouds.js.
  expect([high.visible, high.renderOrder > 10000, high.material.depthWrite, high.children[0].renderOrder < -1000]).toEqual([true, true, false, true]);
  overcast.value = 0.86;
  look(true, 1, 0.016, true);
  expect([high.visible, low.visible]).toEqual([false, true]);
  overcast.value = 0;
});

test("the street loads none of the models for a flight", async () => {
  // both checks use the same files. read each once, without serial disk waits.
  const deck = new URL("../deck/", import.meta.url);
  const files = (await readdir(deck)).filter(name => name.endsWith(".js"));
  const sources = new Map(await Promise.all(files.map(async name => [name, await readFile(new URL(name, deck), "utf8")])));
  const seen = new Set(), visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const [, next] of sources.get(name).matchAll(/(?:from|import) "\.\/([\w-]+\.js)"/g)) visit(next);
  };
  visit("far-planes.js");
  expect([...seen].filter((name) => /^(aircraft|airframe|airliner-(?!shapes))/.test(name))).toEqual([]);
  // and the page itself knows the module only by an import that runs later.
  for (const [name, source] of sources) {
    if (name !== "far-planes.js") expect(source).not.toMatch(/from "\.\/far-planes\.js"/);
  }
});
