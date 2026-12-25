// get shaders ready before anything is drawn with them.
//
// a new shader takes two steps. the browser translates it in the background, many of them side by
// side. the first draw then has the graphics card build it for the format of its target, about
// 40 ms for each, one after the other. nothing else can be drawn meanwhile, and the page stands
// still as soon as it asks the card a question.
//
// so everything is drawn once into a single pixel as soon as its shader is translated, and the
// page asks all its questions before that. while the loading screen shows, the card builds beside
// the files that still arrive. in the running game the last picture stays while the card builds
// what is new in the scene, and the page goes on.
import * as T from "./three.js";
import { bandsOf } from "./picture-memory.js";
import { plain as format } from "./picture.js";
import { share } from "./shader-families.js";

// objects with other kinds of numbers for each corner need another shader from one material.
const kindOf = ({ geometry, isInstancedMesh, instanceColor, isSkinnedMesh, castShadow }) =>
  [isInstancedMesh, !!instanceColor, isSkinnedMesh, castShadow, ...Object.keys(geometry.attributes).sort()].join();

const nothing = () => {};
const point = new T.Sphere();
// a copy that the renderer takes for the original. the two share one list of listeners, so the
// renderer frees its memory with the original. the original must not become the prototype of the
// copy: every access to it would take longer from then on.
function copy(original, changes) {
  original.addEventListener("dispose", nothing);
  return Object.assign(Object.create(Object.getPrototypeOf(original), Object.getOwnPropertyDescriptors(original)), changes);
}
// the card builds nothing for a draw of nothing, so an empty mesh borrows a triangle.
function corners({ index, attributes }) {
  if ((index ?? attributes.position)?.count) return {};
  const borrow = (numbers) =>
    Object.assign(numbers.clone(), { array: new numbers.array.constructor(3 * numbers.itemSize), count: 3 });
  return { index: null, attributes: Object.fromEntries(Object.entries(attributes).map(([name, numbers]) => [name, borrow(numbers)])) };
}
// one triangle of an object, wherever that is and whether it shows or not.
function standIn(object) {
  const drawRange = { start: 0, count: Array.isArray(object.material) ? Infinity : 3 };
  return copy(object, {
    geometry: copy(object.geometry, { drawRange, instanceCount: 1, ...corners(object.geometry) }),
    visible: true, frustumCulled: false, children: [], count: 1, boundingSphere: point,
    onBeforeRender: nothing, onAfterRender: nothing, onBeforeShadow: plainShade, onAfterShadow: nothing,
  });
}
// a crowd without room for anybody is never drawn, and the card would refuse one of it.
const drawable = ({ material, isInstancedMesh, instanceMatrix }) => material && (!isInstancedMesh || instanceMatrix.count > 0);
// everything below these that can be drawn.
function parts(roots) {
  const list = [];
  for (const root of roots) root.traverse((node) => drawable(node) && list.push(node));
  return list;
}

// three.js draws the shade of an object with materials of its own. it would make their shaders in
// the middle of a draw, and stand still until they are there. these are like them, so that it
// finds the shaders.
const solid = new Map(), holed = new WeakMap();
const back = { [T.FrontSide]: T.BackSide, [T.BackSide]: T.FrontSide, [T.DoubleSide]: T.DoubleSide };
function shadeOf({ customDepthMaterial }, material) {
  const { map, alphaMap, alphaTest, shadowSide } = material, side = shadowSide ?? back[material.side];
  if (customDepthMaterial) return Object.assign(customDepthMaterial, { side });
  const known = alphaTest && (map || alphaMap) ? [holed, material, { side, map, alphaMap, alphaTest }] : [solid, side, { side }];
  const [list, key, changes] = known;
  if (!list.has(key)) list.set(key, new T.MeshDepthMaterial(changes));
  return list.get(key);
}

// it hands the picture of every surface to its one material for solid shade, and the shader would
// change with the object that comes first. solid shade needs no picture.
const nobody = { get: () => null, set: nothing };
function plainShade(renderer, { customDepthMaterial }, camera, light, geometry, material) {
  if (customDepthMaterial || material.alphaTest || Object.hasOwn(material, "plainShade")) return;
  Object.defineProperties(material, { map: nobody, alphaMap: nobody, plainShade: { value: true } });
}

// bytes of pictures that travel to the card at once. it has room for sixteen million on the way.
const room = 8e6;

// changed asks for the first picture.
export function createWarmup(renderer, scene, signal, changed) {
  const pixel = new T.WebGLRenderTarget(1, 1, format), eye = new T.PerspectiveCamera();
  const known = new WeakMap(), built = new WeakSet(), gl = renderer.getContext();
  // what waits, and what the card builds now with the mark behind it.
  let jobs = [], batch = [], mark, timer;
  // work of the page itself, for the time in which the card is busy.
  const asides = [];
  // what the scene still needs. open says that it was drawn before, asked that somebody wants to.
  const missing = new Set();
  // resting says that a dialog covers the city, so nobody sees a slow picture.
  let open = false, asked = false, resting = false, news = [];
  const note = ({ child }) => news.push(child);
  scene.addEventListener("childadded", note);
  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    jobs = batch = [];
    asides.length = 0;
    pixel.dispose();
    for (const dot of dots.values()) dot.dispose();
    scene.removeEventListener("childadded", note);
  }, { once: true });

  function newJob(job) {
    job.ready = new Promise((done) => {
      job.done = () => done(job.built = true);
    });
    return job;
  }
  // the jobs that bring the shaders of an object. the version of a material counts up when
  // something changes its shader.
  function jobsOf(object) {
    const kind = kindOf(object), materials = [object.material].flat();
    let job;
    return materials.map((material) => {
      if (known.get(material)?.version !== material.version) known.set(material, { version: material.version, kinds: new Map() });
      const { kinds } = known.get(material);
      if (!kinds.has(kind)) {
        const shades = object.castShadow ? materials.map((surface) => shadeOf(object, surface)) : [];
        kinds.set(kind, (job ??= newJob({ object, shades, materials: [...materials, ...shades] })));
      }
      return kinds.get(kind);
    });
  }
  // the pictures of a surface travel to the card before its shader, as jobs of their own. the code of a
  // surface may bring more of them. the last band of a large drawing waits for the others.
  const travels = new WeakMap();
  function picturesOf(material) {
    const list = [], brought = Object.values(renderer.properties.get(material).uniforms ?? {}).flatMap(({ value }) => value);
    const unseen = (map) => map?.isTexture && renderer.properties.get(map).__version === undefined;
    for (const map of new Set([...Object.values(material), ...brought.filter(unseen)])) {
      if (!map?.isTexture || !map.version || !map.image?.width) continue;
      if (travels.get(map)?.version !== map.version) {
        const { width, height, depth = 1 } = map.image, materials = [];
        const bands = bandsOf(renderer, map) ?? [{ bytes: width * height * depth * 4, run: () => renderer.initTexture(map) }];
        const jobs = bands.map((band) => newJob({ ...band, materials }));
        jobs.at(-1).pictures = jobs.slice(0, -1);
        travels.set(map, { version: map.version, jobs });
      }
      list.push(...travels.get(map).jobs);
    }
    return list;
  }
  const programs = (materials) =>
    materials.flatMap((material) => [...(renderer.properties.get(material).programs?.values() ?? [])]);
  // three.js itself changes a surface that shows both sides through itself, for each of the two.
  function accept(materials) {
    for (const material of materials) if (known.has(material)) known.get(material).version = material.version;
  }

  // what the sun sees of the city stays as it is. the shade of a stand-in goes to a map of one point.
  const dots = new Map();
  function dotOf(map) {
    if (!dots.has(map)) {
      const dot = map.clone();
      dot.setSize(1, 1);
      // a surface that reads the map before anything is drawn into it would give its depth the old size.
      renderer.initRenderTarget(dot);
      dots.set(map, dot);
    }
    return dots.get(map);
  }

  // the shaders of the scene depend on its lights, so they are there every time.
  function draw(objects) {
    const lights = [], { children, onBeforeRender } = scene, { shadowMap } = renderer;
    const target = renderer.getRenderTarget(), { needsUpdate } = shadowMap;
    scene.traverseVisible((node) => node.isLight && lights.push(node));
    const shades = lights.filter(({ shadow }) => shadow?.map).map(({ shadow }) => [shadow, shadow.map]);
    try {
      for (const [shadow, map] of shades) shadow.map = dotOf(map);
      scene.children = [...lights, ...objects];
      scene.onBeforeRender = nothing;
      // shade has small shaders of its own.
      shadowMap.needsUpdate = objects.some(({ castShadow }) => castShadow);
      renderer.setRenderTarget(pixel);
      renderer.render(scene, eye);
    } finally {
      for (const [shadow, map] of shades) shadow.map = map;
      scene.children = children;
      scene.onBeforeRender = onBeforeRender;
      renderer.setRenderTarget(target);
      shadowMap.needsUpdate = needsUpdate || shadowMap.needsUpdate;
    }
  }

  // give the card a few shaders that are translated, once it is done with what it got before. it
  // gets one at a time while the game draws, and more while the first picture waits for them. the
  // same holds for pictures.
  function work() {
    timer = undefined;
    let building = false;
    if (mark && gl.getSyncParameter(mark, gl.SYNC_STATUS) === gl.SIGNALED) {
      gl.deleteSync(mark);
      for (const job of batch) {
        job.done();
        missing.delete(job);
      }
      batch = [];
      mark = undefined;
    }
    if (!mark) {
      const fresh = new Set(), hurry = asked || resting || !open, most = hurry ? 6 : 1, space = hurry ? room : room / 8;
      let bytes = 0;
      for (const job of jobs) {
        if (job.pictures?.some((picture) => !picture.built && !batch.includes(picture))) continue;
        if (job.bytes) {
          if (bytes && bytes + job.bytes > space) continue;
          bytes += job.bytes;
        } else {
          const list = programs(job.materials);
          if (fresh.size >= most || !list.every((program) => program.isReady())) continue;
          for (const program of list) if (!built.has(program)) fresh.add(program);
        }
        batch.push(job);
      }
      if (batch.length) {
        jobs = jobs.filter((job) => !batch.includes(job));
        const materials = new Set(batch.flatMap((job) => job.materials));
        for (const program of fresh) {
          // the answer brings everything else that the page has to know about the shader.
          if (!gl.getProgramParameter(program.program, gl.LINK_STATUS))
            console.error("a shader is broken: " + program.name + " " + gl.getProgramInfoLog(program.program));
          program.getUniforms();
          program.getAttributes();
          built.add(program);
        }
        // pictures need room to travel in, and the card gives it back only between two shaders.
        for (const { bytes, run } of batch) if (bytes) run();
        const objects = batch.filter(({ object }) => object).map(({ object }) => standIn(object));
        if (objects.length) draw(objects);
        for (const { bytes, run } of batch) if (!bytes) run?.();
        accept(materials);
        setMark();
        building = fresh.size > 0;
      }
    }
    if (building || (!mark && !jobs.length)) asides.shift()?.();
    if (mark || jobs.length || asides.length) timer = setTimeout(work, 4);
    if (asked && !waits()) {
      asked = false;
      changed();
    }
  }
  // the first picture waits for everything, also for what somebody prepares for later.
  const waits = () => missing.size > 0 || (!open && (jobs.length > 0 || !!mark));
  // the card reaches this once it is done with everything before.
  function setMark() {
    if (mark) gl.deleteSync(mark);
    mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
  }
  function queue(list) {
    if (signal.aborted) return;
    jobs.push(...list);
    setMark();
    timer ??= setTimeout(work);
  }

  function queued(work) {
    const job = newJob(work);
    queue([job]);
    return job.ready;
  }

  // announce these objects, and get the jobs that they wait for. surfaces that are announced
  // together can share a shader.
  function announce(objects) {
    share([...new Set(objects.flatMap(({ material }) => material))]);
    const needed = [...new Set(objects.flatMap(jobsOf))], list = needed.filter((job) => !job.queued);
    for (const job of list) job.queued = true;
    if (list.length) {
      // the renderer would also compile what is hidden below them. it reads the lights from the
      // scene, and must not count them a second time.
      const compile = (shown) =>
        renderer.compile({ traverse: (visit) => shown.forEach((object) => visit(object)), traverseVisible: nothing }, eye, scene);
      compile(list.map(({ object }) => object));
      // shade knows no haze.
      const { fog } = scene, shades = list.flatMap(({ object, shades }) => shades.map((material) => copy(object, { material })));
      scene.fog = null;
      if (shades.length) compile(shades);
      scene.fog = fog;
      accept(list.flatMap(({ materials }) => materials));
      for (const job of list) job.pictures = job.materials.flatMap(picturesOf);
      const pictures = [...new Set(list.flatMap((job) => job.pictures))].filter((picture) => !picture.queued);
      for (const picture of pictures) picture.queued = true;
      queue([...pictures, ...list]);
    }
    return needed.filter((job) => !job.built);
  }
  // everything from the same moment is announced together.
  let arrivals = [];
  function greet() {
    const list = arrivals;
    arrivals = [];
    if (signal.aborted || !list.length) return;
    announce(list.flatMap(({ objects }) => objects));
    for (const { objects, done } of list) Promise.all(objects.flatMap(jobsOf).map(({ ready }) => ready)).then(done);
  }
  return {
    // prepare these objects. it resolves once a draw with them costs no more than any other.
    add: (objects) => new Promise((done) => {
      if (!arrivals.length) queueMicrotask(greet);
      arrivals.push({ objects: objects.filter(drawable), done });
    }),
    // the same for a pass with a scene of its own: the meshes in it, and what draws them once.
    pass(meshes, run) {
      for (const mesh of meshes) renderer.compile(mesh, eye);
      queue([newJob({ run, materials: meshes.map(({ material }) => material) })]);
    },
    // send a picture to the card between the shaders. the page would stand still if it sent more
    // than the card has room for while that is busy. it resolves once the picture is there.
    send: (bytes, run) => queued({ run, bytes, materials: [] }),
    // resolves once the card is through with everything that it got until now.
    through: () => queued({ run: nothing, materials: [] }),
    // something that stops the page for a while. nobody loses time if the card is busy meanwhile.
    aside(run) {
      asides.push(run);
      timer ??= setTimeout(work);
    },
    // a dialog covers the city or it is gone. behind one the card may work at full speed.
    rest(covered) {
      resting = covered;
      timer ??= setTimeout(work);
    },
    // true when the scene can be drawn without a pause. what is new in it is prepared now, and
    // changed asks for the picture once that is done.
    ready() {
      greet();
      if (!open || news.length) for (const job of announce(parts(open ? news : [scene]))) missing.add(job);
      news = [];
      asked = waits();
      open ||= !asked;
      return !asked;
    },
  };
}
