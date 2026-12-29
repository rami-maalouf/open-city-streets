import { expect, test } from "bun:test";
import { ShaderLib } from "three";
import { createLife } from "../deck/life.js";
import * as T from "../deck/three.js";
import { citySurfaces } from "../deck/surfaces.js";
import { kinds, regionStreets, streets, underShoe } from "../deck/street-finish.js";
import { mirrorLook, roadLook } from "../deck/street-look.js";
import { byCell, roadRows } from "../deck/street-map.js";
import { cities } from "../deck/street-surface.js";
import { createWeather } from "../deck/weather.js";

function compile(material) {
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test("two-way streets have one yellow centreline in Toronto and a pair in New York, including in mirrors", () => {
  for (const look of [roadLook, mirrorLook]) {
    expect(look(cities["toronto-drive"])).toMatch(/if \(both\) \w+ = stripe\(street\.aside, /);
    expect(look(cities["midtown-drive"])).toMatch(/if \(both\) \w+ = stripe\(abs\(street\.aside\) - \.11, /);
  }
});

test("one shader draws the road and one the pavement, and both keep their coat of snow", () => {
  const scene = new T.Scene();
  const maps = { ground: new T.DataTexture(), grass: new T.DataTexture() };
  const previous = globalThis.document;
  const ctx = { fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }) };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  let weather;
  try {
    const surfaces = citySurfaces(maps, () => {});
    const meshes = ["asphalt", "path", "white", "yellow"].map((name) => new T.Mesh(new T.PlaneGeometry(), surfaces(name)));
    const [road, path, white, yellow] = meshes.map((mesh) => mesh.material);
    weather = createWeather(scene, { domElement: { clientWidth: 390 } }, { life: createLife(), dress: (add) => meshes.forEach(add) });
    // the lines of a parking lot still are a mesh, and share their program.
    expect(white.customProgramCacheKey()).toBe(yellow.customProgramCacheKey());
    expect(compile(white).fragmentShader).toContain("#define PAINT_SNOW");
    const [asphalt, pavement] = [road, path].map(compile);
    expect(asphalt.fragmentShader).toContain("look = roadAt(spot, ");
    expect(asphalt.fragmentShader).toContain("#define WHEEL_SNOW");
    expect(pavement.fragmentShader).toContain("look = walkAt(spot);");
    expect(pavement.fragmentShader).toContain("#define PATH_SNOW");
    for (const shader of [asphalt, pavement]) {
      // both read the same tables, and nothing is left of what they replace.
      expect(shader.uniforms.streetIndex.value).toBe(asphalt.uniforms.streetIndex.value);
      expect(shader.uniforms.streetScans).toBe(asphalt.uniforms.streetScans);
      expect(shader.fragmentShader).toContain("#include <emissivemap_fragment>");
      expect(shader.fragmentShader).not.toMatch(/#include <(map|roughnessmap|metalnessmap|lights_\w+_maps)_fragment>/);
      // a material may read sixteen pictures, and the light, the rain and the shadows need theirs.
      const pictures = shader.fragmentShader.match(/uniform \w+ \w*sampler\w+ (street|track)(Index|Rows|Scans)/g);
      expect(new Set(pictures).size).toBeLessThan(6);
    }
  } finally {
    weather?.dispose();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("shop displays move behind fixed frames while the original sign atlas stays in place", () => {
  const display = new T.DataTexture();
  const previous = globalThis.document;
  const ctx = {
    fillRect() {},
    save() {},
    restore() {},
    clip() {},
    beginPath() {},
    rect() {},
    translate() {},
    createLinearGradient: () => ({ addColorStop() {} }),
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  try {
    const material = citySurfaces({}, (materials) => {
      materials.shopfront = { map: display, emissiveMap: display, emissive: 0xffffff };
    })("shopfront");
    expect(material.map).toBe(display);
    expect(material.emissiveMap).not.toBe(display);
    expect(material.emissiveMap.image.width).toBe(768);
    expect(material.emissiveMap.image.height).toBe(960);
    const { fragmentShader } = compile(material);
    expect(fragmentShader).toContain("front + glass * ray");
    expect(fragmentShader).toContain("textureGrad(emissiveMap, trim");
    expect(fragmentShader).toContain("totalEmissiveRadiance *= mix(display");
    expect(fragmentShader).not.toContain("#include <map_fragment>");
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("a shoe finds stone on the road, metal on a grate and grass beside the paving", () => {
  const cells = byCell(roadRows([{ points: [[20, 60], [480, 60]], width: 14 }], kinds()));
  const life = createLife(), laying = streets({ has: () => true, roads: (i, j) => cells.get(i + "," + j) ?? [], tracks: () => [] }, life);
  // another test may have left its streets in the table.
  regionStreets(null);
  while (laying(250, 60));
  // the paving ends sixteen metres from the middle of the road.
  const shoe = underShoe((x, z) => (Math.abs(z - 60) < 16 ? 0.14 : 0));
  const walk = (z) => new Set(Array.from({ length: 4000 }, (_, i) => shoe({ x: 50 + i / 10, z })));
  expect(walk(60)).toEqual(new Set(["stone"]));
  // the drains lie in the gutter.
  expect(walk(53.3)).toEqual(new Set(["stone", "metal"]));
  expect(walk(72)).toEqual(new Set(["stone"]));
  expect(walk(90)).toEqual(new Set(["grass"]));
  // the trees come later than their street, with soil around them.
  life.add({ x: 0, z: 0, trees: { count: 1, x: [200], z: [72] } });
  life.work();
  expect(walk(72)).toEqual(new Set(["stone", "grass"]));
  expect([200, 201.7].map((x) => shoe({ x, z: 72 }))).toEqual(["grass", "stone"]);
});
