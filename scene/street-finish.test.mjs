import { expect, test } from "bun:test";
import { ShaderLib } from "three";
import * as T from "../deck/three.js";
import { applyMaterials } from "../deck/surfaces.js";
import { createWeather } from "../deck/weather.js";

function compile(material) {
  const shader = { ...ShaderLib.standard, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test("one shader draws the road and one the pavement, and both keep their coat of snow", () => {
  const scene = new T.Scene();
  const maps = { ground: new T.DataTexture(), grass: new T.DataTexture(), streetWear: new T.DataTexture() };
  const meshes = ["asphalt", "path", "white", "yellow"].map(
    (name) => new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ name })),
  );
  scene.add(...meshes);
  const previous = globalThis.document;
  const ctx = { fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }) };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  let weather;
  try {
    applyMaterials(scene, maps, () => {});
    const [road, path, white, yellow] = meshes.map((mesh) => mesh.material);
    weather = createWeather(scene, { domElement: { clientWidth: 390 } }, { roads: [] });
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
      expect(shader.uniforms.streetWear.value).toBe(maps.streetWear);
      expect(shader.fragmentShader).toContain("#include <emissivemap_fragment>");
      expect(shader.fragmentShader).not.toMatch(/#include <(map|roughnessmap|metalnessmap|lights_\w+_maps)_fragment>/);
      // three.js allows sixteen pictures for one material. light, shadows and lamps need five.
      expect(new Set(shader.fragmentShader.match(/uniform highp \w*sampler\w+ \w+|uniform sampler2D [\w, ]+/g).join(",").match(/\b(street|track)\w+/g)).size).toBeLessThan(11);
    }
  } finally {
    weather?.dispose();
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});

test("shop displays move behind fixed frames while the original sign atlas stays in place", () => {
  const scene = new T.Scene();
  const shop = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ name: "shopfront" }));
  scene.add(shop);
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
    applyMaterials(scene, {}, (materials) => {
      materials.shopfront = { map: display, emissiveMap: display, emissive: 0xffffff };
    });
    const { material } = shop;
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
