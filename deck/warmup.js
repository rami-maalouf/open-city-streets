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
// one triangle of an object, wherever that is and whether it shows or not.
function standIn(object) {
  const drawRange = { start: 0, count: Array.isArray(object.material) ? Infinity : 3 };
  return copy(object, {
    geometry: copy(object.geometry, { drawRange, instanceCount: 1 }),
    visible: true, frustumCulled: false, children: [], count: 1, boundingSphere: point,
    onBeforeRender: nothing, onAfterRender: nothing, onBeforeShadow: nothing, onAfterShadow: nothing,
  });
}
// everything below these that can be drawn.
function parts(roots) {
  const list = [];
  for (const root of roots) root.traverse((node) => node.material && list.push(node));
  return list;
}

// bytes of pictures that travel to the card at once. it has room for sixteen million on the way.
const room = 8e6;

// changed asks for the first picture.
export function createWarmup(renderer, scene, signal, changed) {
  const pixel = new T.WebGLRenderTarget(1, 1, format), eye = new T.PerspectiveCamera();
  const known = new WeakMap(), built = new WeakSet(), gl = renderer.getContext();
  // what waits, and what the card builds now with the mark behind it.
  let jobs = [], batch = [], mark, timer;
  // what the scene still needs. open says that it was drawn before, asked that somebody wants to.
  const missing = new Set();
  let open = false, asked = false, news = [];
  const note = ({ child }) => news.push(child);
  scene.addEventListener("childadded", note);
  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    jobs = batch = [];
    pixel.dispose();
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
      if (!kinds.has(kind)) kinds.set(kind, (job ??= newJob({ object, materials })));
      return kinds.get(kind);
    });
  }
  const programs = (materials) =>
    materials.flatMap((material) => [...(renderer.properties.get(material).programs?.values() ?? [])]);
  // three.js itself changes a surface that shows both sides through itself, for each of the two.
  function accept(materials) {
    for (const material of materials) if (known.has(material)) known.get(material).version = material.version;
  }

  // the shaders of the scene depend on its lights, so they are there every time.
  function draw(objects) {
    const lights = [], { children, onBeforeRender } = scene, { shadowMap } = renderer;
    const target = renderer.getRenderTarget(), { needsUpdate } = shadowMap;
    scene.traverseVisible((node) => node.isLight && lights.push(node));
    try {
      scene.children = [...lights, ...objects];
      scene.onBeforeRender = nothing;
      // shade has small shaders of its own.
      shadowMap.needsUpdate = objects.some(({ castShadow }) => castShadow);
      renderer.setRenderTarget(pixel);
      renderer.render(scene, eye);
    } finally {
      scene.children = children;
      scene.onBeforeRender = onBeforeRender;
      renderer.setRenderTarget(target);
      shadowMap.needsUpdate = needsUpdate || shadowMap.needsUpdate;
    }
  }

  // give the card a few shaders that are translated, once it is done with what it got before. it
  // gets one at a time while the game draws, and more while a picture waits for them.
  function work() {
    timer = undefined;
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
      const fresh = new Set(), most = asked || !open ? 6 : 1;
      let bytes = 0;
      for (const job of jobs) {
        if (job.bytes) {
          if (bytes && bytes + job.bytes > room) continue;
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
        // pictures need room to travel in, and the card gives it back only between two shaders.
        const materials = new Set(batch.flatMap((job) => job.materials));
        for (const material of materials)
          for (const value of Object.values(material)) if (value?.isTexture) renderer.initTexture(value);
        for (const program of fresh) {
          // the answer brings everything else that the page has to know about the shader.
          if (!gl.getProgramParameter(program.program, gl.LINK_STATUS))
            console.error("a shader is broken: " + program.name + " " + gl.getProgramInfoLog(program.program));
          program.getUniforms();
          program.getAttributes();
          built.add(program);
        }
        const objects = batch.filter(({ object }) => object).map(({ object }) => standIn(object));
        if (objects.length) draw(objects);
        for (const { run } of batch) run?.();
        accept(materials);
        setMark();
      }
    }
    if (mark || jobs.length) timer = setTimeout(work, 4);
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

  // announce these objects, and get the jobs that they wait for. surfaces that are announced
  // together can share a shader.
  function announce(objects) {
    share([...new Set(objects.flatMap(({ material }) => material))]);
    const needed = [...new Set(objects.flatMap(jobsOf))], list = needed.filter((job) => !job.queued);
    for (const job of list) job.queued = true;
    if (list.length) {
      // the renderer would also compile what is hidden below them. it reads the lights from the
      // scene, and must not count them a second time.
      renderer.compile({ traverse: (visit) => list.forEach(({ object }) => visit(object)), traverseVisible: nothing }, eye, scene);
      accept(list.flatMap(({ materials }) => materials));
      queue(list);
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
      arrivals.push({ objects, done });
    }),
    // the same for a pass with a scene of its own: the meshes in it, and what draws them once.
    pass(meshes, run) {
      for (const mesh of meshes) renderer.compile(mesh, eye);
      queue([newJob({ run, materials: meshes.map(({ material }) => material) })]);
    },
    // send a picture to the card between the shaders. the page would stand still if it sent more
    // than the card has room for while that is busy. it resolves once the picture is there.
    send(bytes, run) {
      const job = newJob({ run, bytes, materials: [] });
      queue([job]);
      return job.ready;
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
