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

test("asphalt and paint share a continuous scan across meshes with distinct wear under weather", () => {
  const scene = new T.Scene();
  const maps = {
    road: new T.DataTexture(),
    roadNormal: new T.DataTexture(),
    paving: new T.DataTexture(),
    pavingNormal: new T.DataTexture(),
  };
  const meshes = ["asphalt", "white", "yellow", "path"].map(
    (name) => new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ name })),
  );
  scene.add(...meshes);
  const previous = globalThis.document;
  const ctx = { fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }) };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  let weather;
  try {
    applyMaterials(scene, maps, () => {});
    const [road, white, yellow, path] = meshes.map((mesh) => mesh.material);
    expect(road.customProgramCacheKey()).not.toBe(white.customProgramCacheKey());
    expect(white.customProgramCacheKey()).toBe(yellow.customProgramCacheKey());
    weather = createWeather(scene, { domElement: { clientWidth: 390 } }, { roads: [] });
    const asphalt = compile(road);
    expect(asphalt.vertexShader).toContain("modelMatrix * vec4(position");
    expect(asphalt.fragmentShader).toContain("#define WHEEL_SNOW");
    expect(asphalt.fragmentShader).toContain("roughnessFactor +=");
    for (const material of [road, white, yellow]) {
      const shader = compile(material);
      expect(material.map).toBe(maps.road);
      expect(material.normalMap).toBe(maps.roadNormal);
      expect(shader.vertexShader).toBe(asphalt.vertexShader);
      expect(shader.fragmentShader).toContain("texture2D(map, vNormalMapUv)");
      expect(shader.fragmentShader).toContain("#include <emissivemap_fragment>");
      expect(shader.fragmentShader.includes("#define PAINT_SNOW")).toBe(material !== road);
    }
    const sidewalk = compile(path);
    expect(sidewalk.fragmentShader).toContain("#define PATH_SNOW");
    expect(sidewalk.fragmentShader).toContain("streetNoise(vMapUv");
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
