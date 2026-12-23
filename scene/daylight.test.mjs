import { expect, test } from "bun:test";
import { ShaderLib } from "three";
import * as T from "../deck/three.js";
import { light, shareLight } from "../deck/air.js";
import { createDaylight } from "../deck/daylight.js";
import { mirrorSky } from "../deck/glass.js";
import { parkland, suburbs, survey, yards } from "../deck/ground.js";

const district = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();

// a city of one material that casts shade, one of glass and one of moving people. its files
// come and go like those of deck/scenery.js.
function city() {
  const root = new T.Group(), geometry = new T.BufferGeometry(), watchers = [], here = new Set();
  const shell = new T.Mesh(geometry, new T.MeshStandardMaterial({ name: "facade" }));
  const glass = new T.Mesh(geometry, new T.MeshStandardMaterial({ name: "skylight", transparent: true }));
  const crowd = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 3);
  root.add(shell, glass, crowd);
  for (const mesh of [shell, glass]) mesh.name = mesh.material.name;
  const ids = new Map([["facade", 0], ["skylight", 1]]);
  // a file has a house and a pane in the middle of its cell. first says where their corners lie.
  const file = (kind, x, z, first) => {
    const box = [x * 512 + 200, 0, z * 512 + 200, x * 512 + 240, 90, z * 512 + 240];
    const part = (id) => ({
      id, outward: 0, blocks: 1, box, total: Int32Array.of(30), first: Int32Array.of(0, 1),
      ranges: Int32Array.of(first + id * 300, 30),
    });
    return { kind, x, z, box, parts: [part(0), part(1)] };
  };
  const tell = (file, now) => {
    here[now ? "add" : "delete"](file);
    for (const heard of watchers) heard(file, now);
  };
  return {
    root, shell, crowd, file, come: (file) => tell(file, true), go: (file) => tell(file, false),
    geometry, ids, has: (name) => ids.has(name), dress: (add) => [shell, glass].forEach(add),
    watch(heard) {
      watchers.push(heard);
      for (const file of here) heard(file, true);
    },
  };
}

// records every pass, without a graphics context. a pass knows which corners it drew.
function recorder(extensions = ["EXT_color_buffer_float"]) {
  const passes = [];
  let target = null;
  return {
    passes,
    isWebGLRenderer: true,
    extensions: { has: (name) => extensions.includes(name) },
    getRenderTarget: () => target,
    setRenderTarget: (next) => (target = next),
    render(scene, camera) {
      const [{ geometry, material, onBeforeRender }] = scene.children;
      onBeforeRender(this, scene, camera);
      const { start, count } = geometry.drawRange, source = material.uniforms.source?.value;
      passes.push({ target, source, area: target.viewport.toArray().join(), drawn: source ? null : count && start });
    },
  };
}
const compile = (material, extra) => {
  const shader = { ...ShaderLib.standard, uniforms: {}, ...extra };
  material.onBeforeCompile(shader);
  return shader;
};

test("the city is drawn from above cell by cell, once, and a turning sun only sweeps the result", () => {
  const streets = city(), renderer = recorder();
  streets.come(streets.file("base", 0, 0, 900));
  const field = createDaylight(renderer, streets, () => {});
  // the plan of a cell, or a pass over the whole map.
  const work = () => {
    const all = renderer.passes.splice(0), plans = all.filter(({ source }) => !source);
    // no pass may read the target it draws into.
    for (const { target, source } of all) expect(target.texture).not.toBe(source);
    expect(renderer.getRenderTarget()).toBeNull();
    return { plans, houses: plans.map(({ drawn }) => drawn).filter((first) => first), sweeps: all.length - plans.length };
  };
  const sun = (height) => {
    field.turn(new T.Vector3(1, height, 0.4));
    field.settle();
    return work();
  };
  field.follow({ x: 100, z: 100 });
  const first = sun(2.4);
  // every cell of the window has its own place in the map. the glass casts nothing.
  expect(new Set(first.plans.map(({ area }) => area)).size).toBe(100);
  expect(first.plans).toHaveLength(100);
  expect(first.houses).toEqual([900]);
  // a low sun throws longer shadows, so they need more passes to land.
  const noon = sun(2.4), evening = sun(0.1);
  expect([noon.plans, evening.plans]).toEqual([[], []]);
  expect(evening.sweeps).toBeGreaterThan(noon.sweeps);
  expect(evening.sweeps).toBeLessThanOrEqual(11);

  // a new cell, and the small things in it.
  streets.come(streets.file("detail", 1, 0, 3000));
  field.settle();
  expect(work().plans).toHaveLength(0);
  const next = streets.file("base", 1, 0, 1800);
  streets.come(next);
  field.settle();
  expect(work().houses).toEqual([1800]);
  // a step over an edge only draws the row that comes into the window.
  field.follow({ x: 100 + 512, z: 100 });
  field.settle();
  const row = work();
  expect([row.plans.length, row.houses.length]).toEqual([10, 0]);
  expect(light.reachOrigin.value.toArray()).toEqual([-4 * 512, -5 * 512]);
  field.follow({ x: 100 + 700, z: 100 });
  field.settle();
  expect(work().plans).toHaveLength(0);
  // a cell that leaves the memory takes its shade with it.
  streets.go(next);
  field.settle();
  const gone = work();
  expect([gone.plans.length, gone.houses.length]).toEqual([1, 0]);
});

test("while the game runs, a frame draws only a few passes of the new light", () => {
  let changes = 0;
  const streets = city(), renderer = recorder();
  for (let i = 0; i < 9; i++) streets.come(streets.file("base", i % 3, Math.floor(i / 3), 900 + i * 600));
  const field = createDaylight(renderer, streets, () => changes++);
  const { x, z } = { x: 700, z: 700 };
  field.follow({ x, z });
  field.turn(new T.Vector3(1, 0.4, 0.2));
  let frames = 0;
  for (let last = -1; renderer.passes.length !== last; frames++) {
    last = renderer.passes.length;
    field.update({ x, z }, 0, 1, 1);
    expect(renderer.passes.length - last).toBeLessThanOrEqual(4);
  }
  // it asks for another frame until the last pass is done, and not after that.
  expect(changes).toBe(frames - 1);
});

test("sun reach and open sky join every lit surface once, after its own changes", () => {
  const streets = city(), { root, shell, crowd } = streets;
  shell.material.onBeforeCompile = (shader) => (shader.fragmentShader = "// own change\n" + shader.fragmentShader);
  const field = createDaylight(recorder(), streets, () => {});
  field.attach(root);
  field.attach(root);
  const { fragmentShader, uniforms } = compile(shell.material);
  expect(fragmentShader).toContain("// own change");
  for (const [part, count] of [
    ["directLight.color *= sunlit;", 1],
    ["directionalLightShadow.shadowIntensity > 0.", 1],
    ["1. - roofed", 2],
    ["#define CITY_DAYLIGHT", 1],
    ["#include <light>", 1],
    ["hazeColour(normalize(", 1],
    ["nonPerturbedNormal*mat3(viewMatrix)", 1],
  ]) {
    expect([part, fragmentShader.split(part).length - 1]).toEqual([part, count]);
  }
  expect(fragmentShader).not.toContain("#include <fog_fragment>");
  expect(shell.material.customProgramCacheKey()).toEndWith("-daylight");
  field.update(new T.Vector3(3, 0, 9), 0.5, 0.2, 0.4);
  expect(uniforms.daylightCentre.value.toArray()).toEqual([3, 9]);
  expect([uniforms.daylightShare.value, uniforms.reachStrength.value, uniforms.skyShade.value]).toEqual([0.5, 0.2, 0.4]);
  expect(uniforms.reachMap).toBe(light.reachMap);
  // a leaf or a wheel has no open side to look out from.
  expect(compile(crowd.material, { instancing: true }).fragmentShader).not.toContain("nonPerturbedNormal*mat3");
});

test("a device that cannot draw float textures keeps the plain lighting", () => {
  const streets = city(), { root, shell } = streets;
  const renderer = recorder([]);
  const field = createDaylight(renderer, streets, () => {});
  const { onBeforeCompile } = shell.material;
  field.attach(root);
  field.follow({ x: 0, z: 0 });
  field.turn(new T.Vector3(0, 1, 0));
  field.settle();
  field.update(new T.Vector3(), 1, 1, 1);
  expect(renderer.passes).toHaveLength(0);
  expect(shell.material.onBeforeCompile).toBe(onBeforeCompile);
});

test("every shader reads the one light under the same names", () => {
  const { light: chunk } = T.ShaderChunk;
  const declared = [...chunk.matchAll(/uniform \w+ ([^;]+);/g)].flatMap(([, names]) => names.split(", "));
  expect(declared.sort()).toEqual(Object.keys(light).sort());
  // two hooks of one material may both ask for it.
  expect(chunk.trim()).toStartWith("#ifndef LIGHT\n#define LIGHT");
  expect(chunk.trim()).toEndWith("#endif");
});

test("matte surfaces of a custom shader get the light that three.js gives the built-in ones", () => {
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x808080, 0.002);
  scene.environmentIntensity = 0;
  const lamp = new T.DirectionalLight(0xff0000, Math.PI), fill = new T.HemisphereLight(0x00ff00, 0x0000ff, Math.PI / 2);
  shareLight(scene, lamp, fill);
  expect(light.sunlight.value.toArray()).toEqual([1, 0, 0]);
  expect(light.skyAbove.value.toArray()).toEqual([0, 0.5, 0]);
  expect(light.skyBelow.value.toArray()).toEqual([0, 0, 0.5]);
  expect(light.airColour.value.equals(scene.fog.color)).toBe(true);
  expect(light.airDensity.value).toBe(0.002);
  // a street panorama lights what looks up at the sky far more than what looks down.
  scene.environmentIntensity = 0.5;
  shareLight(scene, lamp, fill);
  expect(light.skyAbove.value.r).toBeGreaterThan(5 * light.skyBelow.value.r);
});

test("glass reflects the same sky that the dome draws", () => {
  const written = new Set();
  for (const name of ["facade", "slate", "sand", "balcony", "royalBank", "tdCentre"]) {
    const shader = { ...ShaderLib.standard, uniforms: {} };
    mirrorSky(shader, name);
    expect(shader.uniforms.skyPicture).toBe(light.skyPicture);
    for (const part of ["float glazing =", "#include <light>", "indirectSpecular += image"]) {
      expect(shader.fragmentShader.split(part)).toHaveLength(2);
    }
    expect(shader.fragmentShader).not.toMatch(/undefined|NaN/);
    expect([shader.uniforms.paneGrid, shader.uniforms.paneEdge, shader.uniforms.paneTint].map((u) => u.value.length))
      .toEqual([2, 4, 3]);
    written.add(shader.fragmentShader);
  }
  // every kind of glass runs one shader. each one more is another wait while loading.
  expect(written.size).toBe(1);
});

test("the ground survey covers the mapped district in five metre squares", async () => {
  const [north, east, south, west] = district.bounds;
  expect(survey).toEqual({ x: north - 180, z: east - 180, width: south - north + 360, height: west - east + 360 });
  // a lossy webp keeps its size in the first frame header.
  const bytes = await Bun.file(new URL("../deck/ground.webp", import.meta.url)).bytes();
  const header = new DataView(bytes.buffer, bytes.byteOffset);
  expect(Buffer.from(bytes.subarray(8, 16)).toString()).toBe("WEBPVP8 ");
  expect([header.getUint16(26, true) & 0x3fff, header.getUint16(28, true) & 0x3fff]).toEqual([
    Math.floor(survey.width / 5), Math.floor(survey.height / 5),
  ]);

  const cover = new T.DataTexture();
  for (const [paint, mark] of [[yards, "float gravel"], [parkland, "crown,above"], [suburbs, "vec3 land"]]) {
    const shader = { ...ShaderLib.standard, uniforms: {} };
    paint(shader, cover);
    expect(shader.fragmentShader.split(mark)).toHaveLength(2);
    if (paint !== suburbs) expect(shader.uniforms.cover.value).toBe(cover);
  }
});
