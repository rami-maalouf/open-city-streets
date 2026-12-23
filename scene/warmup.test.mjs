import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { shaderWarmup } from "../deck/warmup.js";

function stand() {
  const scene = new T.Scene();
  const mesh = (name) => Object.assign(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()), { name });
  const hidden = mesh("garage");
  hidden.visible = false;
  const cabin = mesh("cabin");
  cabin.visible = false;
  scene.add(mesh("tower"), hidden, cabin, new T.DirectionalLight());
  const calls = [];
  const programs = [{ isReady: () => true }, { isReady: () => programs.done }];
  const renderer = {
    info: { programs },
    compile(shown, camera, target) {
      const call = { meshes: [], lights: 0, target };
      // three.js reads the lights of the target and of the subset, then the materials.
      for (const root of [target, shown]) root.traverseVisible((node) => (call.lights += node.isLight ? 1 : 0));
      shown.traverse((node) => node.isMesh && call.meshes.push(node.name));
      calls.push(call);
    },
  };
  return { scene, cabin, renderer, programs, calls };
}

test("the first view waits for all of its shaders and compiles them once", async () => {
  const { scene, cabin, renderer, programs, calls } = stand();
  const warmup = shaderWarmup(renderer, new AbortController().signal);
  const drawn = Promise.withResolvers();
  expect(warmup.ready(scene, null, drawn.resolve, () => [cabin])).toBe(false);
  expect(warmup.ready(scene, null, drawn.resolve, () => [cabin])).toBe(false);
  // a light counted twice would compile shaders that no frame ever uses.
  expect(calls).toEqual([{ meshes: ["tower", "cabin"], lights: 1, target: scene }]);
  programs.done = true;
  await drawn.promise;
  expect(warmup.ready(scene, null, drawn.resolve, () => [cabin])).toBe(true);
  expect(calls).toHaveLength(1);
});

test("a view that closes while it compiles is never drawn", async () => {
  const { scene, cabin, renderer, programs } = stand();
  const closing = new AbortController();
  const warmup = shaderWarmup(renderer, closing.signal);
  let drawn = 0;
  warmup.ready(scene, null, () => drawn++, () => [cabin]);
  closing.abort();
  programs.done = true;
  await Bun.sleep(40);
  expect(drawn).toBe(0);
});
