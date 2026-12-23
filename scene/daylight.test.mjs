import { expect, test } from "bun:test";
import { ShaderLib } from "three";
import * as T from "../deck/three.js";
import { createDaylight } from "../deck/daylight.js";
import { mirrorSky } from "../deck/glass.js";
import { parkland, suburbs, survey, yards } from "../deck/ground.js";

const district = await Bun.file(new URL("../deck/district.json", import.meta.url)).json();

function city() {
  const root = new T.Group();
  const shell = new T.Mesh(new T.BoxGeometry(40, 90, 40), new T.MeshStandardMaterial({ name: "facade" }));
  const glass = new T.Mesh(new T.PlaneGeometry(), new T.MeshStandardMaterial({ transparent: true }));
  const crowd = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 3);
  root.add(shell, glass, crowd);
  return { root, shell, crowd };
}

// records every pass, without a graphics context.
function recorder(extensions = ["EXT_color_buffer_float"]) {
  const passes = [];
  let target = null;
  return {
    passes,
    isWebGLRenderer: true,
    extensions: { has: (name) => extensions.includes(name) },
    getRenderTarget: () => target,
    setRenderTarget: (next) => (target = next),
    render: (scene) => passes.push({ target, meshes: scene.children.length }),
  };
}
const air = () => ({ hazeSun: { value: new T.Vector3() }, hazeGlow: { value: new T.Color() } });
const compile = (material, extra) => {
  const shader = { ...ShaderLib.standard, uniforms: {}, ...extra };
  material.onBeforeCompile(shader);
  return shader;
};

test("the city is drawn from above once and a turning sun only sweeps the result", () => {
  const { root } = city();
  const renderer = recorder();
  const field = createDaylight(renderer, root, district, air());
  // only the solid shell casts. glass and moving crowds stay out of the map.
  expect(renderer.passes[0].meshes).toBe(1);
  expect(renderer.passes.slice(1).every((pass) => pass.meshes === 1 && pass.target)).toBe(true);
  expect(renderer.getRenderTarget()).toBeNull();

  const sweep = (height) => {
    renderer.passes.length = 0;
    field.turn(new T.Vector3(1, height, 0.4));
    return renderer.passes.length;
  };
  const noon = sweep(2.4), evening = sweep(0.1);
  // a low sun throws longer shadows, so they need more doublings to land.
  expect(evening).toBeGreaterThan(noon);
  expect(evening).toBeLessThanOrEqual(11);
  // no pass may read the target it draws into.
  for (let i = 1; i < renderer.passes.length; i++) {
    expect(renderer.passes[i].target).not.toBe(renderer.passes[i - 1].target);
  }
});

test("sun reach and open sky join every lit surface once, after its own changes", () => {
  const { root, shell, crowd } = city();
  shell.material.onBeforeCompile = (shader) => (shader.fragmentShader = "// own change\n" + shader.fragmentShader);
  const field = createDaylight(recorder(), root, district, air());
  field.attach(root);
  field.attach(root);
  const { fragmentShader, uniforms } = compile(shell.material);
  expect(fragmentShader).toContain("// own change");
  for (const [part, count] of [
    ["directLight.color *= sunReach;", 1],
    ["directionalLightShadow.shadowIntensity > 0.", 1],
    ["1. - enclosed * skyShade", 2],
    ["#define CITY_DAYLIGHT", 1],
    ["hazeColour(normalize(", 1],
    ["nonPerturbedNormal*mat3(viewMatrix)", 1],
  ]) {
    expect([part, fragmentShader.split(part).length - 1]).toEqual([part, count]);
  }
  expect(fragmentShader).not.toContain("#include <fog_fragment>");
  expect(shell.material.customProgramCacheKey()).toEndWith("-daylight");
  field.update(new T.Vector3(3, 0, 9), 0.5, 0.2, 0.4);
  expect(uniforms.daylightCentre.value.toArray()).toEqual([3, 9]);
  expect([uniforms.daylightShare.value, uniforms.daylightStrength.value, uniforms.skyShade.value]).toEqual([0.5, 0.2, 0.4]);
  // a leaf or a wheel has no open side to look out from.
  expect(compile(crowd.material, { instancing: true }).fragmentShader).not.toContain("nonPerturbedNormal*mat3");
});

test("a device that cannot draw float textures keeps the plain lighting", () => {
  const { root, shell } = city();
  const renderer = recorder([]);
  const field = createDaylight(renderer, root, district, air());
  const { onBeforeCompile } = shell.material;
  field.attach(root);
  field.turn(new T.Vector3(0, 1, 0));
  field.update(new T.Vector3(), 1, 1, 1);
  expect(renderer.passes).toHaveLength(0);
  expect(shell.material.onBeforeCompile).toBe(onBeforeCompile);
});

test("glass reflects the same sky that the dome draws", () => {
  const sky = { clouds: { value: null }, daylight: { value: 1 } };
  const written = new Set();
  for (const name of ["facade", "slate", "sand", "balcony", "royalBank", "tdCentre"]) {
    const shader = { ...ShaderLib.standard, uniforms: {} };
    mirrorSky(shader, name, sky);
    expect(shader.uniforms.clouds).toBe(sky.clouds);
    for (const part of ["float glazing =", "vec3 skyAlong(vec3 ray)", "indirectSpecular += image"]) {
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
