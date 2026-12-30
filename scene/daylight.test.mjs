import { expect, test } from "bun:test";
import { ShaderLib } from "three";
import * as T from "../deck/three.js";
import { light } from "../deck/air.js";
import { createDaylight } from "../deck/daylight.js";
import { createSky } from "../deck/sky.js";
import { mirrorSky } from "../deck/glass.js";
import { place } from "../deck/location.js";
import { cellOf, cellSize, coverSide } from "../deck/cells.js";
import { parkland, suburbs, yards } from "../deck/ground.js";
import { leavesOf } from "../deck/ground-cover.js";
import { nowhere } from "../deck/held-cells.js";
import { readCover } from "./pack/cover.mjs";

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
      // the passes of the sky are plain meshes.
      const { geometry, material, onBeforeRender } = scene.children[0] ?? scene;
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

test("sun reach and open sky are in every lit surface, and the city adds only one set of coordinates", () => {
  const streets = city(), { root, shell } = streets;
  shell.material.map = new T.DataTexture();
  shell.material.normalMap = new T.DataTexture();
  shell.material.onBeforeCompile = (shader) => (shader.fragmentShader = "// own change\n" + shader.fragmentShader);
  const field = createDaylight(recorder(), streets, () => {});
  field.attach(root);
  const once = compile(shell.material).fragmentShader;
  field.attach(root);
  expect(compile(shell.material).fragmentShader).toBe(once);
  expect(once).toContain("// own change");
  expect(shell.material.customProgramCacheKey()).toEndWith("-uv");
  // the light itself lies in the chunks of three.js, so nothing has to walk over the city.
  const { lights_fragment_begin: direct, lights_fragment_maps: mirrors, fog_fragment: air } = T.ShaderChunk;
  for (const [chunk, part, count] of [
    [direct, "directLight.color *= sunlit;", 1],
    [mirrors, "float hidden = enclosed( openPoint );", 1],
    [mirrors, "iblIrradiance += PI * ambient(", 1],
    [air, "melt(between, place);", 1],
  ]) {
    expect([part, chunk.split(part).length - 1]).toEqual([part, count]);
  }
  field.update(new T.Vector3(3, 0, 9), 0.5, 0.2, 0.4);
  expect(light.reachCentre.value.toArray()).toEqual([3, 9]);
  expect([light.reachBeyond.value, light.reachStrength.value, light.skyShade.value]).toEqual([0.5, 0.2, 0.4]);
  // a material that three.js makes later has the same map without a hook of its own.
  expect(T.UniformsUtils.clone({}).reachMap).toBe(light.reachMap);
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
  const declared = [...chunk.matchAll(/uniform (?:highp )?\w+ ([^;]+);/g)].flatMap(([, names]) => names.replace(/\[\d+\]/g, "").split(", "));
  expect(declared.sort()).toEqual(Object.keys(light).sort());
  // two hooks of one material may both ask for it.
  expect(chunk.trim()).toStartWith("#ifndef LIGHT\n#define LIGHT");
  expect(chunk.trim()).toEndWith("#endif");
});

// the light that sky.js works out for a sun so many degrees high.
let usual;
function shining(degrees, { overcast = 0, wetness = 0, snowfall = 0 } = {}, sky = (usual ??= createSky(recorder()))) {
  const angle = (degrees * Math.PI) / 180;
  light.sun.value.set(Math.cos(angle), Math.sin(angle), 0);
  Object.assign(light.overcast, { value: overcast });
  Object.assign(light.wetness, { value: wetness });
  Object.assign(light.snowfall, { value: snowfall });
  sky.update();
  const read = (name) => light[name].value.toArray();
  return { sun: read("sunlight"), above: read("skyAbove"), below: read("skyBelow"), street: read("streetLight"), side: read("skySide"), tilt: read("skyTilt") };
}
const bright = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("the sun is warm and the shade is blue and readable at every hour of the day", () => {
  for (const degrees of [70, 45, 25, 12]) {
    const { sun, above, street } = shining(degrees);
    // a white wall in the sun is about one, so every material can rely on the scale.
    expect(bright(sun) + bright(above)).toBeWithin(0.8, 3.2);
    expect(sun[0]).toBeGreaterThan(sun[2]);
    expect(above[2]).toBeGreaterThan(above[0]);
    // open shade sends back a real part of the light, and the foot of a canyon is not black.
    expect(bright(above) / bright(sun)).toBeGreaterThan(0.1);
    expect(bright(street) / bright(sun)).toBeGreaterThan(0.04);
  }
  const noon = shining(45).sun, evening = shining(4).sun;
  expect(evening[0] / evening[2]).toBeGreaterThan(1.6 * (noon[0] / noon[2]));
});

test("the light changes without a step from noon to midnight and in every weather", () => {
  for (const weather of [{}, { overcast: 0.86 }, { overcast: 0.98, wetness: 1 }, { overcast: 0.98, snowfall: 1 }]) {
    let last;
    for (let degrees = 60; degrees >= -30; degrees -= 0.5) {
      const now = shining(degrees, weather);
      for (const [name, value] of Object.entries(now)) {
        expect(value.every(Number.isFinite)).toBeTrue();
        // only the tilt towards the sun may point the other way.
        if (name !== "tilt" && name !== "side") expect(Math.min(...value)).toBeGreaterThanOrEqual(0);
        // the sun itself sets within a few degrees. the light of the sky follows slowly.
        if (last) for (let i = 0; i < 3; i++) expect(Math.abs(value[i] - last[name][i])).toBeLessThan(name === "sun" ? 1 : 0.3);
      }
      // the night is dark, but a street in it has light from above.
      expect(bright(now.above)).toBeGreaterThan(0.05);
      last = now;
    }
  }
  shining(45);
});

test("the haze of a place and its weather reach the air", () => {
  const { haze } = place;
  try {
    place.haze = 3e-4;
    shining(45, {}, createSky(recorder()));
    const dusty = light.airThick.value;
    place.haze = 2e-5;
    const sky = createSky(recorder());
    shining(45, {}, sky);
    const clear = light.airThick.value;
    shining(45, { overcast: 0.98, wetness: 1 }, sky);
    const rain = light.airThick.value;
    expect(dusty).toBeGreaterThan(5 * clear);
    expect(rain).toBeGreaterThan(dusty);
  } finally {
    if (haze === undefined) delete place.haze;
    else place.haze = haze;
    shining(45);
  }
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

test("every cell knows the trees and the gravel on its ground", async () => {
  const cover = await readCover(new URL("cover.webp", import.meta.url).pathname, district.bounds);
  const at = (x, z) => cover(cellOf(x), cellOf(z))[Math.floor((z / cellSize - cellOf(z)) * coverSide) * coverSide + Math.floor((x / cellSize - cellOf(x)) * coverSide)];
  // the railway to the west, and the park beside it.
  expect([at(-50, 500) >> 7, at(-300, 500) >> 7]).toEqual([1, 0]);
  // more trees grow in rosedale than between the towers of king and bay.
  const mean = (x, z) => leavesOf(cover(cellOf(x), cellOf(z)));
  expect(mean(-4000, -900)).toBeGreaterThan(2 * mean(-700, -900));

  const uniforms = { ...nowhere, groundCover: { value: new T.DataTexture() }, coverCentre: { value: [0, 0] } };
  expect(yards(uniforms).code.split("float gravel")).toHaveLength(2);
  const between = (shader, cover) => yards(cover).prepare(shader);
  for (const [paint, mark, part] of [[parkland, "crown,above", uniforms], [suburbs, "vec3 land", nowhere], [between, "", uniforms]]) {
    const shader = { ...ShaderLib.standard, uniforms: {} };
    paint(shader, part);
    if (mark) expect(shader.fragmentShader.split(mark)).toHaveLength(2);
    // the corners bring the mean of their cell, because the pixels have no texture unit left.
    if (part === uniforms) {
      expect(shader.vertexShader.split("coverMean = cellLeaves(position.xz)")).toHaveLength(2);
      expect(shader.fragmentShader).not.toContain("heldCells");
    }
    // the picture moves while the game runs, so a shader must hold the very same uniforms.
    for (const name in part) expect([name, shader.uniforms[name] === part[name]]).toEqual([name, true]);
  }
});
