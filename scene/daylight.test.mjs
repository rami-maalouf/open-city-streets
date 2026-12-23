import { expect, test } from "bun:test";
import { ShaderLib } from "three";
import * as T from "../deck/three.js";
import { light } from "../deck/air.js";
import { createDaylight } from "../deck/daylight.js";
import { createSky } from "../deck/sky.js";
import { mirrorSky } from "../deck/glass.js";
import { place } from "../deck/location.js";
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
const compile = (material, extra) => {
  const shader = { ...ShaderLib.standard, uniforms: {}, ...extra };
  material.onBeforeCompile(shader);
  return shader;
};

test("the city is drawn from above once and a turning sun only sweeps the result", () => {
  const { root } = city();
  const renderer = recorder();
  const field = createDaylight(renderer, root, district);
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

test("sun reach and open sky are in every lit surface, and the city adds only one set of coordinates", () => {
  const { root, shell } = city();
  shell.material.map = new T.DataTexture();
  shell.material.normalMap = new T.DataTexture();
  shell.material.onBeforeCompile = (shader) => (shader.fragmentShader = "// own change\n" + shader.fragmentShader);
  const field = createDaylight(recorder(), root, district);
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
  const { root, shell } = city();
  const renderer = recorder([]);
  const field = createDaylight(renderer, root, district);
  const { onBeforeCompile } = shell.material;
  field.attach(root);
  field.turn(new T.Vector3(0, 1, 0));
  field.update(new T.Vector3(), 1, 1, 1);
  expect(renderer.passes).toHaveLength(0);
  expect(shell.material.onBeforeCompile).toBe(onBeforeCompile);
});

test("every shader reads the one light under the same names", () => {
  const { light: chunk } = T.ShaderChunk;
  const declared = [...chunk.matchAll(/uniform (?:highp )?\w+ ([^;]+);/g)].flatMap(([, names]) => names.split(", "));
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
  const between = yards(cover);
  expect(between.code.split("float gravel")).toHaveLength(2);
  expect(between.uniforms.groundCover.value).toBe(cover);
  for (const [paint, mark] of [[parkland, "crown,above"], [suburbs, "vec3 land"]]) {
    const shader = { ...ShaderLib.standard, uniforms: {} };
    paint(shader, cover);
    expect(shader.fragmentShader.split(mark)).toHaveLength(2);
    if (paint === parkland) expect(shader.uniforms.groundCover.value).toBe(cover);
  }
});
