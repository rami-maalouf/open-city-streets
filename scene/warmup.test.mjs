import { expect, test } from "bun:test";
import { darkens, glows } from "../deck/air.js";
import * as T from "../deck/three.js";
import { addLayer, runLike } from "../deck/layers.js";
import { share } from "../deck/shader-families.js";
import { createWarmup } from "../deck/warmup.js";

// a graphics card that notes what it gets. it is busy until busy is false, and a shader is
// translated once translated is true.
function card() {
  const seen = { compiled: [], drawn: [], pictures: [], targets: [], busy: false, translated: true };
  const programs = new Map();
  const gl = {
    SIGNALED: 1,
    fenceSync: () => ({}),
    getSyncParameter: () => (seen.busy ? 0 : 1),
    getProgramParameter: () => true,
    deleteSync() {},
    flush() {},
  };
  const renderer = {
    shadowMap: {},
    getContext: () => gl,
    getRenderTarget: () => null,
    setRenderTarget() {},
    initTexture: (picture) => seen.pictures.push(picture),
    initRenderTarget: ({ width, height }) => seen.targets.push([width, height]),
    properties: { get: (material) => ({ programs: programs.get(material) }) },
    compile(shown, eye, scene = shown) {
      const lights = [];
      for (const root of new Set([scene, shown])) root.traverseVisible((node) => node.isLight && lights.push(node));
      shown.traverse((object) => {
        const { material } = object, own = programs.get(material) ?? programs.set(material, new Map()).get(material);
        own.set(material.version, { isReady: () => seen.translated, getUniforms() {}, getAttributes() {} });
        seen.compiled.push(object.name);
        // three.js draws such a surface in two steps, and each changes the material.
        if (material.transparent) material.needsUpdate = true;
      });
      seen.lights = lights.length;
    },
    render(scene) {
      const list = scene.children.filter((node) => node.material);
      seen.drawn.push(list.map(({ name }) => name));
      seen.last = list;
    },
  };
  return { seen, renderer };
}

const box = (name, more) => Object.assign(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial(more)), { name });

function stand(...objects) {
  const scene = new T.Scene(), closing = new AbortController(), { seen, renderer } = card();
  scene.add(...objects, new T.DirectionalLight());
  let asked = Promise.withResolvers();
  const warmup = createWarmup(renderer, scene, closing.signal, () => asked.resolve());
  // wait until the warm-up asks for a picture.
  const picture = async () => {
    await asked.promise;
    asked = Promise.withResolvers();
  };
  return { scene, seen, warmup, renderer, picture, closing };
}

test("the shade of the city stays while the card builds the shader of another shade", async () => {
  const { scene, seen, warmup, renderer, picture } = stand(box("tower")), sun = scene.children.at(-1), map = new T.WebGLRenderTarget(8, 8);
  sun.shadow.map = map;
  const used = [];
  // three.js draws the shade once and puts the wish back.
  renderer.render = () => {
    used.push(sun.shadow.map);
    renderer.shadowMap.needsUpdate = false;
  };
  warmup.ready();
  await picture();
  await warmup.add([Object.assign(box("house"), { castShadow: true })]);
  expect(used.length).toBeGreaterThan(0);
  for (const other of used) expect([other === map, other.width]).toEqual([false, 1]);
  // the card made it before a surface could read it, once and in its small size.
  expect(seen.targets).toEqual([[1, 1]]);
  expect(sun.shadow.map).toBe(map);
  expect(renderer.shadowMap.needsUpdate).toBeFalsy();
});

test("the first picture waits until the card has every shader, also of what is hidden", async () => {
  const garage = box("garage");
  garage.visible = false;
  const { seen, warmup, picture } = stand(box("tower"), garage, box("glass", { transparent: true, side: T.DoubleSide }));
  seen.translated = false;
  expect(warmup.ready()).toBe(false);
  expect(seen.compiled).toEqual(["tower", "garage", "glass"]);
  // a light counted twice would compile shaders that no frame ever uses.
  expect(seen.lights).toBe(1);
  await Bun.sleep(20);
  expect(seen.drawn).toEqual([]);
  expect(warmup.ready()).toBe(false);
  seen.translated = true;
  await picture();
  expect(seen.drawn).toEqual([["tower", "garage", "glass"]]);
  expect(warmup.ready()).toBe(true);
  expect(warmup.ready()).toBe(true);
  expect(seen.compiled).toHaveLength(3);
});

test("the card gets the next shaders once it is done with the last ones", async () => {
  const { seen, warmup, picture } = stand(...Array.from({ length: 8 }, (_, i) => box("house " + i)));
  warmup.ready();
  while (!seen.drawn.length) await Bun.sleep(1);
  seen.busy = true;
  await Bun.sleep(30);
  expect(seen.drawn.map((list) => list.length)).toEqual([6]);
  seen.busy = false;
  await picture();
  expect(seen.drawn.map((list) => list.length)).toEqual([6, 2]);
});

test("the card also builds the shader of a mesh that is still empty", async () => {
  const road = box("road"), numbers = (list) => new T.Float32BufferAttribute(list, 3);
  road.geometry = new T.BufferGeometry().setAttribute("position", numbers([])).setAttribute("color", numbers([]));
  const { seen, warmup, picture } = stand(road);
  warmup.ready();
  await picture();
  const { attributes } = seen.last.find(({ name }) => name === "road").geometry;
  expect(Object.values(attributes).map(({ count, array }) => [count, array.length])).toEqual([[3, 9], [3, 9]]);
  expect(road.geometry.attributes.position.count).toBe(0);
});

test("pictures travel between the shaders, and never more than the card has room for", async () => {
  const { seen, warmup } = stand(...Array.from({ length: 8 }, (_, i) => box("house " + i))), sent = [];
  warmup.ready();
  const done = Promise.all(["first", "second", "third"].map((name) => warmup.send(3.9e6, () => sent.push(name))));
  while (!seen.drawn.length) await Bun.sleep(1);
  seen.busy = true;
  await Bun.sleep(30);
  expect(seen.drawn.map((list) => list.length)).toEqual([6]);
  expect(sent).toEqual(["first", "second"]);
  seen.busy = false;
  await done;
  expect(sent).toEqual(["first", "second", "third"]);
});

test("the pictures of a surface go ahead of its shader", async () => {
  const sign = (name) => {
    const map = new T.CanvasTexture({ width: 1024, height: 1024 });
    return Object.assign(box(name, { map }), { map });
  };
  const signs = [sign("first"), sign("second"), sign("third")], { seen, warmup, picture } = stand(...signs, box("house"));
  const large = () => seen.pictures.filter((map) => signs.some((sign) => sign.map === map)).length;
  warmup.ready();
  while (!seen.drawn.length) await Bun.sleep(1);
  seen.busy = true;
  await Bun.sleep(30);
  // the card has room for one of them at a time, and the house does not wait for it.
  expect([large(), seen.drawn.flat().includes("house"), seen.drawn.flat().length]).toEqual([1, true, 2]);
  seen.busy = false;
  await picture();
  expect([large(), seen.drawn.flat().length]).toEqual([3, 4]);
});

test("behind a dialog the card gets as much as before the first picture", async () => {
  const { seen, warmup, picture } = stand(box("tower"));
  warmup.ready();
  await picture();
  expect(warmup.ready()).toBe(true);
  const houses = (name) => ["red", "blue", "green"].map((color, i) => box(name + i, { color, roughness: i / 4 })), before = seen.drawn.length;
  await warmup.add(houses("one"));
  const slow = seen.drawn.length - before;
  warmup.rest(true);
  await warmup.add(houses("two"));
  const quick = seen.drawn.length - before - slow;
  warmup.rest(false);
  await warmup.add(houses("three"));
  expect([slow, quick, seen.drawn.length - before - slow - quick]).toEqual([3, 1, 3]);
});

test("through waits until the card has done what it got before", async () => {
  const { seen, warmup, picture } = stand(box("tower"));
  warmup.ready();
  await picture();
  seen.busy = true;
  let through = false;
  const done = warmup.through().then(() => (through = true));
  await Bun.sleep(30);
  expect(through).toBe(false);
  seen.busy = false;
  await done;
});

test("the page does its own work while the card is busy", async () => {
  const { seen, warmup, picture } = stand(box("house")), drawn = [];
  seen.translated = false;
  warmup.ready();
  warmup.aside(() => drawn.push(seen.drawn.length));
  await Bun.sleep(30);
  expect(drawn).toEqual([]);
  seen.translated = true;
  await picture();
  expect(drawn).toEqual([1]);
  // it does not wait for shaders that nobody needs.
  await new Promise((done) => warmup.aside(done));
});

test("a drawing for the shader takes one triangle and leaves the object alone", async () => {
  const crowd = Object.assign(new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 500), { name: "crowd" });
  let calls = 0;
  crowd.onBeforeRender = () => calls++;
  crowd.visible = false;
  const nobody = Object.assign(new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 0), { name: "nobody" });
  const { seen, warmup, picture } = stand(crowd, nobody);
  warmup.ready();
  await picture();
  await warmup.add([nobody]);
  expect(seen.drawn.flat()).toEqual(["crowd"]);
  const [drawn] = seen.last;
  drawn.onBeforeRender();
  expect([drawn.visible, drawn.count, drawn.geometry.drawRange.count, calls]).toEqual([true, 1, 3, 0]);
  expect([crowd.visible, crowd.count, crowd.geometry.drawRange.count]).toEqual([false, 500, Infinity]);
  // an object that is the prototype of another one is slow to read from then on.
  expect(Object.getPrototypeOf(drawn)).toBe(T.InstancedMesh.prototype);
  expect([drawn.id, drawn.geometry.id, drawn.modelViewMatrix]).toEqual([crowd.id, crowd.geometry.id, crowd.modelViewMatrix]);
  // the renderer listens to the drawing, and has to hear about the end of the object.
  const ends = [];
  drawn.addEventListener("dispose", () => ends.push("crowd"));
  drawn.geometry.addEventListener("dispose", () => ends.push("geometry"));
  crowd.dispose();
  crowd.geometry.dispose();
  expect(ends).toEqual(["crowd", "geometry"]);
});

test("something new in the scene holds the picture, and what is prepared for later does not", async () => {
  const { scene, seen, warmup, picture } = stand(box("tower"));
  warmup.ready();
  await picture();
  expect(warmup.ready()).toBe(true);

  seen.busy = true;
  let later = false;
  warmup.add([box("next street")]).then(() => (later = true));
  expect(warmup.ready()).toBe(true);
  const plane = box("plane");
  scene.add(plane);
  expect(warmup.ready()).toBe(false);
  seen.busy = false;
  await picture();
  expect(warmup.ready()).toBe(true);
  expect(seen.compiled).toEqual(["tower", "next street", "plane"]);
  await Bun.sleep(10);
  expect(later).toBe(true);

  // the same material again needs nothing, another one does, also deep inside of something.
  scene.add(Object.assign(plane.clone(), { name: "second plane" }));
  expect(warmup.ready()).toBe(true);
  scene.add(new T.Group().add(new T.Group().add(box("pilot"))));
  expect(warmup.ready()).toBe(false);
});

test("a material that changed is prepared again, and only once", async () => {
  const { seen, warmup } = stand(), wall = box("wall");
  await warmup.add([wall, wall]);
  await warmup.add([wall]);
  expect(seen.compiled).toEqual(["wall"]);
  wall.material.needsUpdate = true;
  await warmup.add([wall]);
  expect(seen.compiled).toEqual(["wall", "wall"]);
});

test("a pass with a scene of its own is drawn once before the first picture", async () => {
  const { seen, warmup, picture } = stand(box("tower")), sky = box("sky");
  let draws = 0;
  seen.busy = true;
  warmup.pass([sky], () => draws++);
  expect(warmup.ready()).toBe(false);
  seen.busy = false;
  await picture();
  expect(draws).toBe(1);
  expect(warmup.ready()).toBe(true);
});

test("a view that closes while it compiles is never drawn", async () => {
  const { seen, warmup, closing } = stand(box("tower"));
  seen.translated = false;
  warmup.ready();
  closing.abort();
  seen.translated = true;
  await Bun.sleep(30);
  expect(seen.drawn).toEqual([]);
});

test("materials with the same code share a shader, and only then get a white picture", () => {
  const picture = new T.Texture();
  const make = (more, code) => Object.assign(new T.MeshStandardMaterial(more), code && { customProgramCacheKey: () => code });
  const slots = ({ map, emissiveMap }) => [map, emissiveMap].map((own) => (own === picture ? "own" : own ? "white" : "none")).join();
  const [bare, painted, glowing] = [{}, { map: picture }, { emissiveMap: picture }].map((more) => make(more));
  const [road, pipe] = [make({ map: picture }, "road"), make({}, "pipe")];
  share([bare, painted, glowing, road, pipe]);
  expect([bare, painted, glowing].map(slots)).toEqual(["white,white", "own,white", "white,own"]);
  // a picture that helps nobody would only cost time in every frame.
  expect([road, pipe].map(slots)).toEqual(["own,none", "none,none"]);
  const later = make();
  share([later]);
  expect(slots(later)).toBe("white,white");
  for (const { side, defines } of [bare, road]) expect([side, "DOUBLE_SIDED" in defines]).toEqual([T.FrontSide, true]);
});

test("opaque surfaces, glass, prints and glows run one shader, and a number says how each one ends", () => {
  const basic = (more) => new T.MeshBasicMaterial(more), clear = { transparent: true };
  const list = [basic(), basic(clear), darkens(basic(clear)), glows(basic(clear))];
  share(list);
  const shaders = list.map((material) => {
    const fragmentShader = ["map", "opaque", "fog"].map((name) => `#include <${name}_fragment>`).join("\n");
    const shader = { uniforms: {}, vertexShader: "#include <color_vertex>", fragmentShader };
    material.onBeforeCompile(shader);
    return shader;
  });
  expect(new Set(list.map((material) => material.customProgramCacheKey() + JSON.stringify(material.defines))).size).toBe(1);
  expect(new Set(shaders.map(({ fragmentShader }) => fragmentShader)).size).toBe(1);
  expect(shaders[0].fragmentShader).not.toMatch(/ifdef (OPAQUE|DARKENS|GLOWS)/);
  expect(shaders.map(({ uniforms }) => uniforms.way.value)).toEqual([1, 0, 2, 3]);
  // a surface can become glass later.
  list[0].transparent = true;
  expect(shaders[0].uniforms.way.value).toBe(0);
});

test("the light of the lamps, snow and rain come to a surface without windows and without a relief too", () => {
  const stone = new T.MeshStandardMaterial(), { meshphysical_vert: vertexShader, meshphysical_frag: fragmentShader } = T.ShaderChunk;
  share([stone]);
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  stone.onBeforeCompile(shader);
  for (const [trait, chunk, more] of [
    ["y", "emissivemap_fragment", "poolsAt(localPoint.xz)"],
    ["z", "normal_fragment_maps", "if (snow>.5 || rain>0.)"],
  ]) {
    const [, own, after] = shader.fragmentShader.match(RegExp(`if \\(traits\\.${trait} > 0\\.\\) \\{([^{}]*)\\}([^]*)`));
    expect(own.trim()).toBe(`#include <${chunk}>`);
    expect(after).toContain(more);
  }
});

// the first take-off gives the light of the sky to all surfaces that do not have it yet, also to a sign that came later.
test("a copy that comes later runs the shader of the first one and takes no layer a second time", () => {
  const first = new T.MeshStandardMaterial(), text = { vertexShader: T.ShaderChunk.meshphysical_vert, fragmentShader: T.ShaderChunk.meshphysical_frag };
  const layer = (shader) => (shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "// once"));
  const built = (material) => {
    const shader = { uniforms: {}, ...text };
    material.onBeforeCompile(shader);
    return [material.customProgramCacheKey(), shader.vertexShader, shader.fragmentShader];
  };
  addLayer(first, "uv", {}, layer);
  const early = runLike(first.clone(), first), once = built(first);
  addLayer(early, "uv", {}, () => expect.unreachable());
  expect(built(early)).toEqual(once);
  share([first]);
  const late = runLike(first.clone(), first);
  addLayer(late, "uv", {}, () => expect.unreachable())();
  expect(built(late)).toEqual(built(first));
  expect(built(late)[0]).toBe("plain");
});

// three.js writes these settings into the text of a shader, and the card knows a shader by its text.
test("the settings of a shared surface stand in the text of its shader once, and always at the same place", () => {
  const settings = (material) => {
    const { transparent, vertexColors, side } = material, { meshphysical_vert: vertexShader, meshphysical_frag: fragmentShader } = T.ShaderChunk;
    const shader = { opaque: !transparent, vertexColors, doubleSided: side === T.DoubleSide, flipSided: side === T.BackSide };
    material.onBeforeCompile(Object.assign(shader, { uniforms: {}, vertexShader, fragmentShader }));
    return [["opaque", "vertexColors", "doubleSided", "flipSided"].filter((name) => shader[name]), Object.keys(material.defines).sort()];
  };
  const plain = [{}, { transparent: true }, { vertexColors: true }, { side: T.DoubleSide }].map((more) => new T.MeshStandardMaterial(more));
  // these two have code of their own.
  const code = () => {}, own = [{}, { side: T.DoubleSide }, { side: T.BackSide }].map((more) =>
    Object.assign(new T.MeshStandardMaterial(more), { onBeforeCompile: code, customProgramCacheKey: () => "own" }));
  share([...plain, ...own]);
  for (const material of plain) expect(settings(material)).toEqual([[], ["DOUBLE_SIDED", "STANDARD", "USE_COLOR"]]);
  const [front, both, back] = own.map(settings);
  expect(both).toEqual(front);
  expect(front).toEqual([["opaque"], ["DOUBLE_SIDED", "STANDARD"]]);
  expect(back).toEqual([["opaque", "flipSided"], ["STANDARD"]]);
});
