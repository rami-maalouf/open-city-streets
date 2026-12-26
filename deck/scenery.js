// the streets, buildings and landmarks around the player.
//
// the city comes in cells, see scene/pack/scenery.mjs. a base file holds what shows from far
// away, a detail file the fine work of the same cell. they share one block of memory and one
// mesh per material, so neither the time to start, nor the memory, nor the number of draws
// grows with the city. a life file has the tables of everything that stands, grows or moves
// there, see deck/life.js.
import * as T from "./three.js";
import { createArena, pageBytes, pagesFor } from "./arena.js";
import { cityView, drawRanges, firstRange, rangeList, sidesOf, sight } from "./blocks.js";
import { cityFiles, isPlate } from "./cell-file.js";
import { cellDistance, cellKey, cellSize, farTile } from "./cells.js";
import { farCity } from "./far-city.js";
import { groundCover, leavesOf } from "./ground-cover.js";
import { heldCells } from "./held-cells.js";
import { lampField } from "./lamps.js";
import { createLife } from "./life.js";
import { cityPavement } from "./pavement.js";
import { cityRooflines } from "./rooflines.js";
import { createStream } from "./stream.js";
import { pictureDensity } from "./map-streets.js";
import { createSurvey } from "./survey.js";
import { castsShadow } from "./surfaces.js";
import { cityWays } from "./ways.js";

// metres. the far side of the view, and where the fine work gets smaller than a pixel. what
// has arrived stays for a little longer, so circling a block does not load it twice.
const sightline = 1900, margin = 150;
const fine = { phone: 420, desktop: 710 };
// metres from which a plane sees the houses of the city as boxes, see deck/far-city.js.
const horizon = 11500;
// metres around the player with trees, lamps, traffic and people. a plane high above has none.
const lively = 600, ceiling = 300;
// bytes of graphics memory at most. a small city takes less. one with far houses, see
// deck/far-city.js, never takes more, however large it gets.
export const budget = { phone: 64e6, desktop: 84e6 }, limit = { phone: 64e6, desktop: 73e6 };
// bytes that go to the graphics card in one frame.
const share = { phone: 256 * 1024, desktop: 1024 * 1024 };
// and while a picture waits for them. the page stands still when more than twice this is on the way.
const burst = 8e6;
// metres the player moves before the list of files is worked out again, and metres that only
// a jump to another place covers between two frames.
const stride = 24, leap = 200;
// milliseconds of a frame that the life of a new street may take.
const patch = 1.5;
// cells that the open map keeps at once.
const looked = { phone: 32, desktop: 72 };
// milliseconds a jump waits at most for its streets.
const patience = 2500;
// files on the way at once while a picture waits. more would only share a slow line, and all of
// them would come at the end.
const lanes = 10;
// metres in which the picture needs what lies beside the player too, and the walls whose shadow may
// fall into the view. metres from the player back to the camera, and half of the widest view.
const beside = 60, shade = 250, behind = 12, view = 0.95;
const matters = ({ kind }, away) => kind === "life" || away < (kind === "base" ? shade : beside);
// a picture that waits needs everything as near as this, in metres. it waits these milliseconds
// longer for the houses at the end of the street, which on a slow line may come after it.
const near = 400, longer = 400;
const nothing = new T.Sphere(new T.Vector3(), -1);
const clip = new T.Matrix4(), corner = new T.Vector3();

// one list for walls that show both sides and for those that show one.
function sheet() {
  const near = rangeList();
  return { near, far: near };
}

export async function loadScenery(signal) {
  const directory = new URL("city/", import.meta.url);
  const response = await fetch(new URL("index.json", directory), { signal });
  if (!response.ok) throw Error("the scenery index returned " + response.status);
  const index = await response.json();
  if (index.version !== 2 || !Array.isArray(index.cells)) throw Error("invalid scenery index");
  return { index, directory };
}

// metres a file lies outside its reach, see deck/stream.js. on the ground the haze ends the
// view. from the air or the water the whole skyline shows, so the memory goes to what is near
// or tall. the fine work of the next street counts more than low houses in another district.
export function reach({ x, y = 0, z, open }, size) {
  const detail = fine[size];
  return (file, held) => {
    const away = cellDistance(file.x, file.z, x, z), warm = held ? margin : 0;
    if (file.kind === "life") return Math.max(away, y - ceiling) - lively - warm;
    // they stand in for everything else, so they come first.
    if (file.kind === "far") return open ? cellDistance(file.x, file.z, x, z, farTile) - horizon - warm - 2e5 : 1;
    if (file.kind === "base") return (open ? away * 40 / (40 + file.top) - 1e5 : away - sightline) - warm;
    const near = Math.hypot(away, y) - detail - warm;
    return open && near <= 0 ? near + detail + 1500 - 1e5 : near;
  };
}

// the same for a picture that waits: first the files that it shows, then everything else around it.
export function pictureFirst({ x, z, heading }, rate) {
  const sin = Math.sin(heading), cos = Math.cos(heading), size = cellSize;
  // the two sides of the view, from the camera behind the player, and nothing at its back.
  const sides = [1, -1].map((side) => [sin * Math.sin(view) + side * cos * Math.cos(view), side * sin * Math.cos(view) - cos * Math.sin(view)]);
  sides.push([sin, -cos]);
  const from = [x - sin * behind, z + cos * behind];
  const shows = (file) => sides.every(([a, b]) =>
    a * ((file.x + (a > 0)) * size - from[0]) + b * ((file.z + (b > 0)) * size - from[1]) > 0);
  return (file, held) => {
    const far = rate(file, held), away = cellDistance(file.x, file.z, x, z);
    return far <= 0 && (matters(file, away) || shows(file)) ? away - 1e5 : far;
  };
}

function unpacker(directory, city, signal) {
  const worker = new Worker(new URL("./stream-worker.js", import.meta.url), { type: "module" });
  worker.postMessage(city);
  const jobs = new Map();
  let last = 0;
  worker.onmessage = ({ data }) => {
    const job = jobs.get(data.id);
    jobs.delete(data.id);
    if (data.error) job?.reject(Error(data.error));
    else job?.resolve(data);
  };
  worker.onerror = (event) => {
    for (const job of jobs.values()) job.reject(Error("scenery worker: " + event.message));
    jobs.clear();
  };
  signal.addEventListener("abort", () => worker.terminate(), { once: true });
  const unpack = ({ name, kind, x, z }, pages, stop, extras) => new Promise((resolve, reject) => {
    if (stop.aborted) return;
    const id = ++last;
    jobs.set(id, { resolve, reject });
    stop.addEventListener("abort", () => jobs.delete(id) && worker.postMessage({ cancel: id }), { once: true });
    worker.postMessage({ id, url: new URL(name, directory).href, kind, x, z, ...pages, ...extras });
  });
  // the years of plain houses.
  const date = (spots) => new Promise((resolve, reject) => {
    jobs.set(++last, { resolve, reject });
    worker.postMessage({ id: last, spots });
  });
  return Object.assign(unpack, { date });
}

// the pages of memory to set aside: all that shows from any one street, and the shells of the
// city and the fine work below a plane as far as the budget goes. a city without far houses
// holds every shell. scene/pack/scenery.mjs puts them into the index.
export function roomFor(files, size, far = false) {
  const keys = Object.keys(pageBytes), none = keys.map(() => 0), step = cellSize / 4, around = new Map();
  const add = (list) => list.reduce((sum, { need }) => sum.map((n, k) => n + need[k]), none);
  const top = (...sums) => none.map((_, k) => Math.max(...sums.map((sum) => sum[k])));
  const bytes = (pages) => keys.reduce((sum, key, k) => sum + pages[k] * pageBytes[key], 0);
  const listed = files.filter(({ kind }) => kind !== "life").map((file) => ({ ...file, need: Object.values(pagesFor(file)) }));
  // only the cells around a place can matter to it, so a large city takes no longer to work out.
  const wide = Math.ceil((sightline + margin) / cellSize) + 1;
  for (const file of listed) for (let i = -wide; i <= wide; i++) for (let j = -wide; j <= wide; j++) {
    const key = cellKey(file.x + i, file.z + j);
    if (!around.has(key)) around.set(key, []);
    around.get(key).push(file);
  }
  let street = none, fine = none;
  for (const { x, z } of listed) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const rate = reach({ x: x * cellSize + i * step, z: z * cellSize + j * step }, size);
    const seen = around.get(cellKey(x, z)).filter((file) => rate(file, true) <= 0);
    street = top(street, add(seen));
    fine = top(fine, add(seen.filter(({ kind }) => kind === "detail")));
  }
  const shells = add(listed.filter(({ kind }) => kind === "base"));
  const least = far ? street : top(street, shells), all = top(least, shells.map((n, k) => n + fine[k]));
  const spare = Math.max(0, (far ? limit : budget)[size] - bytes(least));
  const part = Math.min(1, spare / (bytes(all) - bytes(least) || 1));
  return Object.fromEntries(keys.map((key, k) => [key, least[k] + Math.floor((all[k] - least[k]) * part)]));
}

// copies says who wants to read the shape of a few small parts, by the name of the material.
// prepare gets the shaders of new meshes ready, and send copies something to the card between two
// shaders, see warmup.js.
export function createScenery({ index, directory }, {
  renderer, scene, surfaces, copies = {}, mobile, signal, free = Promise.resolve(), prepare, send, changed, arrived,
}) {
  const size = mobile ? "phone" : "desktop";
  const arena = createArena(renderer, index.room[size]), { geometry } = arena;
  const root = new T.Group(), files = { list: [], version: 0 };
  root.name = "city";
  scene.add(root);
  const pavement = cityPavement(), rooflines = cityRooflines(), lamps = lampField(), held = heldCells(index), far = farCity(held);
  // toronto knows where its trees hide the ground.
  const cover = index.cover ? groundCover(renderer, held.uniforms) : null;
  root.userData.pavement = pavement;
  const life = createLife();
  // the plates of all streets are one surface.
  const names = index.materials.map((name) => isPlate(name) ? "plates" : name);
  const ids = new Map(names.map((name, i) => [name, i]));
  const meshes = new Map(), dressers = [], watchers = [];
  // what the camera and the sun draw of each material. every solid one casts the same kind of
  // shade, so all of those share a single draw.
  const shown = [], shade = [], solid = sheet(), expected = new Set();
  let live = false, last, since = performance.now(), until = Infinity;

  const look = cityView(files, shown), shine = cityView(files, shade);
  let chosen, picture;
  function choose(camera) {
    // every material asks, and nothing changes while one picture is drawn.
    const { frame } = renderer.info.render;
    if (chosen === camera && picture === frame) return;
    chosen = camera;
    picture = frame;
    const target = renderer.getRenderTarget();
    const height = target ? target.viewport.w : renderer.domElement.height;
    look(camera, camera.projectionMatrix.elements[5] * height / 2);
  }
  // leave out every material that this camera has no part of in view.
  scene.onBeforeRender = (renderer, scene, camera) => {
    choose(camera);
    for (const list of shown) if (list) {
      list.mesh.boundingSphere = list.near.length || list.far.length ? list.bounds : nothing;
    }
  };

  // the sun only reaches a few streets around the player. keep them exact.
  function castShade(mesh, { near }) {
    mesh.castShadow = true;
    mesh.onBeforeShadow = (renderer, object, camera, sun) => {
      shine(sun, Infinity);
      firstRange(geometry, near);
    };
    mesh.onAfterShadow = (renderer) => {
      drawRanges(renderer, near, 1);
      geometry.setDrawRange(0, 0);
    };
  }

  function surface(name) {
    if (meshes.has(name)) return meshes.get(name);
    const material = surfaces(name), mesh = new T.Mesh(geometry, material), id = ids.get(name);
    // a material that shows one side only leaves out the inner side of a wall by itself.
    const list = { mesh, bounds: new T.Sphere(), ...(material.side === T.DoubleSide ? { near: rangeList(), far: rangeList() } : sheet()) };
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.boundingSphere = nothing;
    // keep the order of the model. cut-out shapes come last, so what hides them is known.
    if (!material.transparent) {
      list.bounds.radius = Infinity;
      mesh.renderOrder = (material.alphaTest ? -1000 : -2000) + (id ?? 0);
    }
    mesh.onBeforeRender = (renderer, scene, camera) => {
      choose(camera);
      firstRange(geometry, list.near);
    };
    mesh.onAfterRender = (renderer) => {
      drawRanges(renderer, list.near, 1);
      if (list.far !== list.near && list.far.length) {
        const { CULL_FACE } = renderer.getContext();
        renderer.state.enable(CULL_FACE);
        drawRanges(renderer, list.far, 0);
        renderer.state.disable(CULL_FACE);
      }
      geometry.setDrawRange(0, 0);
    };
    // the street is in every picture, so it draws the shade of everything solid.
    if (name === "asphalt") {
      castShade(mesh, solid);
      mesh.frustumCulled = false;
    }
    if (castsShadow(name)) {
      shade[id] = material.alphaTest ? sheet() : solid;
      if (material.alphaTest) castShade(mesh, shade[id]);
    }
    meshes.set(name, mesh);
    root.add(mesh);
    for (const dress of dressers) dress(mesh);
    // the first picture waits for all of its shaders. later a material shows once it has its own.
    if (!live) shown[id] = list;
    if (dressers.length) prepare([mesh]).then(() => {
      if (signal.aborted || shown[id]) return;
      shown[id] = list;
      settle();
      changed();
    });
    return mesh;
  }
  // make the materials of the files on their way.
  function foresee(most = Infinity) {
    for (const name of expected) {
      if (!most--) return;
      expected.delete(name);
      surface(name);
    }
  }

  // water, airports and suburbs borrow a material by its name, wherever the player is.
  const { getObjectByProperty } = root;
  root.getObjectByProperty = (key, value) =>
    key === "name" && ids.has(value) ? surface(value) : getObjectByProperty.call(root, key, value);

  // see-through materials are drawn from back to front, so those need to know where they are.
  function settle() {
    // what lies in front is drawn first, so what it hides costs little.
    const away = (file) => cellDistance(file.x, file.z, last.x, last.z);
    files.list.sort((a, b) => away(a) - away(b));
    files.version++;
    for (const list of shown) if (list?.mesh.material.transparent) list.box = new T.Box3();
    for (const { parts } of files.list) for (const { id, box } of parts) if (shown[id]?.box) {
      for (let i = 0; i < box.length; i += 3) shown[id].box.expandByPoint(corner.fromArray(box, i));
    }
    for (const list of shown) list?.box?.getBoundingSphere(list.bounds);
  }

  function lie(file, ground) {
    held.mark(file.x, file.z, !!ground, ground?.cover && leavesOf(ground.cover));
    if (ground?.cover) cover.add(file, ground.cover);
    else cover?.remove(file);
    far.follow(file);
  }
  const all = cityFiles(index), ways = cityWays(all.filter(({ kind }) => kind === "base"));
  const unpack = unpacker(directory, {
    copied: Object.keys(copies), density: pictureDensity[size], streets: index.materials.filter(isPlate),
  }, signal);
  function open(file, ...where) {
    for (const id of file.surfaces) if (!meshes.has(names[id])) expected.add(names[id]);
    // its shaders can begin at once. the file itself waits until the line is free.
    return free.then(() => unpack(file, ...where, aged && { births: true }));
  }
  // give every building its year, those that are here and those that come later. see deck/past.js.
  let aged = false;
  async function date(file) {
    const pages = stream.pages(file), { births } = await unpack(file, pages, signal, { births: true, only: true });
    // the file may have left its place meanwhile.
    if (stream.pages(file) === pages) for (const _ of arena.date(pages, births)) ;
  }
  async function age() {
    const rows = arena.age();
    if (!aged) {
      aged = true;
      watchers.push((file, here) => here && !file.dated && date(file).catch((error) => signal.aborted || console.warn("a house has no year", file.name, error)));
    }
    await Promise.all(files.list.filter((file) => !file.dated).map(date));
    return rows;
  }
  const survey = createSurvey({
    files: all.filter(({ kind }) => kind === "life"), open, life, most: looked[size], signal, changed,
  });
  const stream = createStream({
    files: all, arena, signal, open,
    changed() {
      hasten();
      changed();
    },
    show(file, data) {
      if (data.life) return life.add(data.life);
      if (data.far) return far.add(file, data.far);
      file.box = data.box;
      file.walls = data.walls;
      file.dated = !!data.births;
      file.parts = data.parts.map((part) => ({ ...part, id: ids.get(part.name) }));
      for (const { name } of file.parts) surface(name);
      if (data.pavement) pavement.add(file.x, file.z, data.pavement);
      if (data.rooflines) rooflines.add(file.x, file.z, data.rooflines);
      if (data.lamps?.length) lamps.add(file.x, file.z, data.lamps);
      if (data.ways) ways.add(file.x, file.z, data.ways);
      if (file.kind === "base") lie(file, data);
      for (const { name, corners } of data.copies) copies[name](corners);
      files.list.push(file);
      settle();
      for (const heard of watchers) heard(file, true);
    },
    hide(file) {
      if (file.kind === "far") return far.remove(file);
      if (file.kind === "life") {
        const { picture } = life.cell(file.x, file.z);
        life.remove(file.x, file.z);
        return picture?.close();
      }
      files.list.splice(files.list.indexOf(file), 1);
      if (file.kind === "base") {
        pavement.remove(file.x, file.z);
        rooflines.remove(file.x, file.z);
        lamps.remove(file.x, file.z);
        ways.remove(file.x, file.z);
        lie(file);
      }
      settle();
      for (const heard of watchers) heard(file, false);
    },
  });

  // ask for the files around a place. open says that nothing hides the skyline, and a picture that
  // waits needs the heading.
  function seek({ x, y = 0, z, open = false, heading }) {
    const step = last ? Math.hypot(x - last.x, y - last.y, z - last.z) : Infinity;
    if (step <= stride && open === last.open) return;
    if (live && step > leap && !(open && last.open)) {
      since = performance.now();
      until = since + patience;
      setTimeout(changed, patience);
    }
    last = { x, y, z, open };
    cover?.aim(x, z);
    if (until) stream.limit(lanes);
    const rate = reach(last, size);
    stream.aim(until && !open && heading !== undefined ? pictureFirst({ x, z, heading }, rate) : rate);
    settle();
  }

  // true once nothing is missing that this camera would show, as far as this many metres.
  function complete(camera, most = Infinity) {
    camera.updateMatrixWorld();
    const sides = sidesOf(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements);
    const { x, z } = camera.position;
    return !stream.missing((file) => {
      const size = file.kind === "far" ? farTile : cellSize, away = cellDistance(file.x, file.z, x, z, size);
      if (matters(file, away)) return true;
      if (away > most || (file.kind === "detail" && away > 260)) return false;
      const left = file.x * size, top = file.z * size;
      return sight(sides, [left, -5, top, left + size, file.top, top + size], 0) > 0;
    }).length;
  }

  // a picture waits for what has arrived. the page would stand still if it sent all of it while the
  // card builds a shader.
  let sent = true;
  function hasten() {
    if (!until || !sent || !stream.land(0)) return;
    sent = false;
    send(burst, () => {
      sent = true;
      stream.land(burst);
      changed();
    });
  }

  return {
    root, geometry, files, rooflines, lamps, ways, ids, life, survey, held: held.uniforms, ground: cover?.uniforms, far,
    bounds: index.bounds, furniture: index.furniture, buildings: arena.buildings,
    // the mesh of one material. it exists from now on, even while no cell in memory uses it.
    surface,
    has: (name) => ids.has(name),
    // call this for every material before it is first drawn, now and later.
    dress(add) {
      dressers.push(add);
      for (const mesh of [...meshes.values()]) add(mesh);
    },
    age,
    // the years of plain houses far away, see deck/far-houses.js.
    date: (spots) => unpack.date(spots).then(({ births }) => births),
    // take in meshes that another module fills with parts of the city. they get the same light and
    // weather.
    join(...added) {
      for (const mesh of added) for (const dress of dressers) dress(mesh);
      scene.add(...added);
      return prepare(added);
    },
    foresee,
    // hear about every file that is here, comes or goes.
    watch(heard) {
      watchers.push(heard);
      for (const file of files.list) heard(file, true);
    },
    seek,
    // follow the player and show what has arrived. without a place it goes on with the last one.
    follow(place) {
      if (place) seek(place);
      if (live) foresee(1);
      hasten();
      const landing = !until && stream.land(share[size]);
      if ([life.work(until ? Infinity : patch), landing, cover?.work()].some(Boolean)) changed();
    },
    // the first picture, and the first one after a jump, wait for what they would show. this
    // gives the milliseconds so far, and nothing once a frame has everything from its start.
    waiting(camera) {
      if (!until) return 0;
      const now = performance.now();
      if (until - now > longer && complete(camera, near)) {
        until = now + longer;
        setTimeout(changed, longer);
      }
      if (now >= until || complete(camera)) {
        until = 0;
        live = true;
        // from now on everything new must arrive without a pause, and leave room on the line
        // for the rest of the game.
        stream.limit(4);
        arrived();
      }
      return now - since || 1;
    },
    count: stream.count,
    dispose() {
      arena.dispose();
      cover?.dispose();
    },
  };
}
