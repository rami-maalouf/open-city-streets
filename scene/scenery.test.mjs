import { expect, setDefaultTimeout, test } from "bun:test";
import { createArena, pageBytes, pageLedger, pagesFor } from "../deck/arena.js";
import { chooseBlocks, cityView, drawRanges, firstRange, rangeList, sidesOf, sight } from "../deck/blocks.js";
import { bounds, cityFiles, drawable, joinPlates, positions, readCell, repage } from "../deck/cell-file.js";
import { cellDistance, cellSize, cornerPage, vertexPage } from "../deck/cells.js";
import { MeshoptDecoder } from "../deck/meshopt.js";
import { limit, pictureFirst, reach, roomFor } from "../deck/scenery.js";
import { createStream } from "../deck/stream.js";
import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3, Vector4 } from "../deck/three.js";
import { encodeCell } from "./pack/encode.mjs";
import { addLevels } from "./pack/levels.mjs";
import { gather } from "./pack/cells.mjs";

// some of these fill a whole small city, and other work may fill the machine.
setDefaultTimeout(60000);

const soon = () => Bun.sleep(0);

// a row of cells along x, each of one page of vertices and one of corners.
function row(xs, { pages = 4, wide = 1 } = {}) {
  const events = new AbortController(), asked = [], shown = [];
  let changes = 0;
  const vertices = pageLedger(pages), corners = pageLedger(pages);
  const arena = {
    size: { vertexPages: pages, cornerPages: pages },
    take: (need) => need.vertexPages > vertices.left ? null
      : { vertexPages: vertices.take(need.vertexPages), cornerPages: corners.take(need.cornerPages) },
    give(taken) {
      vertices.give(taken.vertexPages);
      corners.give(taken.cornerPages);
    },
    *copy() {
      yield 60;
      yield 40;
    },
  };
  const stream = createStream({
    arena, signal: events.signal, changed: () => changes++,
    files: xs.map((x) => ({ name: "cell " + x, x, z: 0, vertices: wide * vertexPage, corners: wide * cornerPage })),
    open: (file, taken, signal) => new Promise((resolve, reject) => asked.push({ x: file.x, taken, signal, resolve, reject })),
    show: (file) => shown.push(file.x),
    hide: (file) => shown.splice(shown.indexOf(file.x), 1),
  });
  const aim = (x, range = 700) => stream.aim((file, held) => cellDistance(file.x, file.z, x, 100) - range - (held ? 150 : 0));
  // answer everything that was asked for and show it.
  async function arrive() {
    for (const job of asked.splice(0)) job.resolve({});
    await soon();
    stream.land(Infinity);
  }
  return { stream, aim, arrive, asked, shown, left: () => vertices.left, changes: () => changes, stop: () => events.abort() };
}

test("the nearest cells come first, and a jump across town drops what is still on its way", async () => {
  const city = row([-2, -1, 0, 1, 2, 9]);
  city.stream.limit(4);
  city.aim(20);
  expect(city.asked.map(({ x }) => x)).toEqual([0, -1, 1, -2]);
  city.asked[0].resolve({});
  await soon();
  expect(city.changes()).toBe(1);
  city.stream.land(Infinity);
  expect(city.shown).toEqual([0]);
  city.aim(9 * cellSize + 20);
  expect(city.asked.slice(1, 4).every(({ signal }) => signal.aborted)).toBe(true);
  expect(city.asked.map(({ x }) => x)).toEqual([0, -1, 1, -2, 9]);
  // a late answer to a dropped request changes nothing.
  for (const job of city.asked) job.resolve({});
  await soon();
  city.stream.land(Infinity);
  expect(city.shown.sort()).toEqual([0, 9]);
  expect(city.stream.count()).toEqual({ here: 2, pending: 0, errors: 0, attempts: 0 });
  city.stop();
});

test("the memory never grows. what lies behind stays until something nearer needs its place", async () => {
  const city = row([0, 1, 2, 3, 4, 5]), middle = (x) => (x + 0.5) * cellSize;
  city.aim(100);
  await city.arrive();
  expect(city.shown.sort()).toEqual([0, 1]);
  city.aim(middle(3));
  expect(city.asked.map(({ x }) => x)).toEqual([3, 2, 4]);
  // there is room for four. the farthest gives way.
  expect(city.shown).toEqual([1]);
  expect(city.left()).toBe(0);
  await city.arrive();
  city.aim(middle(5));
  expect(city.asked.map(({ x }) => x)).toEqual([5]);
  await city.arrive();
  // nobody needs the place of the second cell, so turning back costs nothing.
  expect(city.shown.sort()).toEqual([2, 3, 4, 5]);
  city.aim(middle(3) + 40);
  expect(city.asked).toEqual([]);
  city.stop();
});

test("a view that asks for more than the memory holds gets the nearest cells", async () => {
  const city = row([0, 1, 2, 3, 4], { pages: 5, wide: 2 });
  city.aim(1000, 9000);
  expect(city.asked.map(({ x }) => x)).toEqual([1, 2]);
  await city.arrive();
  expect(city.stream.count()).toEqual({ here: 2, pending: 0, errors: 0, attempts: 0 });
  city.stop();
});

test("a failed cell is asked for again, even when the player does not move", async () => {
  const warn = console.warn;
  console.warn = () => {};
  const city = row([0]);
  try {
    city.aim(15);
    city.asked[0].reject(Error("simulated network interruption"));
    await soon();
    expect(city.stream.count()).toEqual({ here: 0, pending: 1, errors: 1, attempts: 1 });
    expect(city.left()).toBe(4);
    for (let i = 0; i < 60 && city.asked.length === 1; i++) await Bun.sleep(50);
    expect(city.asked).toHaveLength(2);
    city.asked[1].resolve({});
    await soon();
    city.stream.land(Infinity);
    expect(city.shown).toEqual([0]);
    expect(city.stream.count().errors).toBe(0);
  } finally {
    console.warn = warn;
    city.stop();
  }
});

test("a frame copies no more than its share, and a cell shows only when all of it is there", async () => {
  const city = row([0, 1]);
  city.aim(300);
  for (const { resolve } of city.asked) resolve({});
  await soon();
  // a cell is a step of sixty bytes and one of forty here.
  expect(city.stream.land(50)).toBe(true);
  expect(city.shown).toEqual([]);
  city.stream.land(30);
  expect(city.shown).toEqual([]);
  city.stream.land(30);
  expect(city.shown).toEqual([0]);
  city.stream.land(500);
  expect(city.shown).toEqual([0, 1]);
  expect(city.stream.land(500)).toBe(false);
  city.stop();
});

test("pages are taken in one piece where they can be, and always when they are free", () => {
  const ledger = pageLedger(8), a = ledger.take(3), b = ledger.take(2);
  expect([[...a], [...b]]).toEqual([[0, 1, 2], [3, 4]]);
  ledger.give(a);
  expect([...ledger.take(3)]).toEqual([0, 1, 2]);
  ledger.give(b);
  const c = ledger.take(1);
  expect([...c]).toEqual([3]);
  expect([...ledger.take(4)]).toEqual([4, 5, 6, 7]);
  expect(ledger.take(1)).toBe(null);
  ledger.give(new Uint16Array([1, 3, 6]));
  expect([...ledger.take(3)]).toEqual([1, 3, 6]);
});

test("every number of a cell reaches its own page of the graphics memory", () => {
  // buffers that remember what was copied into them.
  const buffers = [], bound = {};
  const gl = {
    FLOAT: 1, INT_2_10_10_10_REV: 2, UNSIGNED_INT: 3, ARRAY_BUFFER: "array", ELEMENT_ARRAY_BUFFER: "index", COPY_WRITE_BUFFER: "copy",
    bindVertexArray() {}, deleteBuffer() {},
    createBuffer: () => buffers[buffers.push({}) - 1],
    bindBuffer: (target, buffer) => (bound[target] = buffer),
    bufferData: (target, bytes) => (bound[target].data = new Uint32Array(bytes / 4)),
    bufferSubData(target, offset, array, from, count) {
      expect(count).toBeGreaterThan(0);
      expect(from + count).toBeLessThanOrEqual(array.length);
      bound[target].data.set(new Uint32Array(array.buffer, array.byteOffset + from * 4, count), offset / 4);
    },
  };
  const arena = createArena({ getContext: () => gl, resetState() {} }, { vertexPages: 5, cornerPages: 4 });
  const vertices = vertexPage + 17, corners = cornerPage * 2 + 6, need = pagesFor({ vertices, corners });
  const first = arena.take({ vertexPages: 2, cornerPages: 1 });
  const hole = arena.take({ vertexPages: 1, cornerPages: 1 });
  arena.give(first);
  arena.take({ vertexPages: 1, cornerPages: 0 });
  arena.take({ vertexPages: 2, cornerPages: 0 });
  const pages = arena.take(need);
  expect(pages).toBe(null);
  arena.give(hole);
  const taken = arena.take(need);
  expect(taken.vertexPages).toHaveLength(2);
  let n = 1;
  const fill = (array) => array.map(() => n++);
  const data = {
    positions: fill(new Float32Array(vertices * 3)), normals: fill(new Uint32Array(vertices)),
    uv: fill(new Float32Array(vertices * 2)), corners: fill(new Uint32Array(corners)),
  };
  const bytes = [...arena.copy(taken, data)].reduce((sum, count) => sum + count, 0);
  expect(bytes).toBe(vertices * 24 + corners * 4);
  [["positions", 3, vertexPage], ["normals", 1, vertexPage], ["uv", 2, vertexPage], ["corners", 1, cornerPage]].forEach(([key, width, page], i) => {
    const list = key === "corners" ? taken.cornerPages : taken.vertexPages, bits = new Uint32Array(data[key].buffer);
    for (let v = 0; v < bits.length / width; v += 7) for (let k = 0; k < width; k++) {
      expect(buffers[i].data[(list[Math.floor(v / page)] * page + v % page) * width + k]).toBe(bits[v * width + k]);
    }
  });
});

test("a picture that waits gets its own streets first, from near to far, and asks for nothing more", () => {
  const files = [-3, -2, -1, 0, 1, 2, 3].flatMap((x) => [-3, -2, -1, 0, 1, 2, 3].flatMap((z) =>
    ["base", "detail", "life"].map((kind) => ({ kind, x, z, top: 12 }))));
  // the player looks north, along lower x.
  const at = { x: 256, z: 256, heading: -Math.PI / 2 }, rate = reach(at, "desktop"), first = pictureFirst(at, rate);
  const wanted = (rate) => files.filter((file) => rate(file, false) <= 0);
  expect(new Set(wanted(first))).toEqual(new Set(wanted(rate)));
  const order = wanted(first).filter(({ kind }) => kind === "base").sort((a, b) => first(a) - first(b));
  const shown = order.filter((file) => first(file) < -5e4);
  expect(shown.map(({ x, z }) => [x, z])[0]).toEqual([0, 0]);
  expect(shown.some(({ x, z }) => x === -3 && z === 0)).toBe(true);
  expect(shown.some(({ x }) => x > 0)).toBe(false);
  // the fine work of this street comes before the houses of the next one.
  expect(first({ kind: "detail", x: 0, z: 0 })).toBeLessThan(first({ kind: "base", x: -2, z: 0, top: 12 }));
  // the walls behind the player come too, because their shadow may fall into the view.
  const back = { x: 400, z: 256, heading: -Math.PI / 2 }, turned = pictureFirst(back, reach(back, "desktop"));
  expect(turned({ kind: "base", x: 1, z: 0, top: 12 })).toBeLessThan(-5e4);
  expect(turned({ kind: "detail", x: 1, z: 0 })).toBeGreaterThan(-5e4);
});

test("the ground sees as far as the haze lets it, and a plane sees every tower it has room for", () => {
  const file = (kind, x, z, top = 12) => ({ kind, x, z, top });
  const drive = reach({ x: 10, z: 10 }, "phone"), fly = reach({ x: 10, y: 500, z: 10, open: true }, "phone");
  expect(drive(file("base", 3, 0))).toBeLessThan(0);
  expect(drive(file("base", 4, 0))).toBeGreaterThan(0);
  expect(drive(file("base", 4, 0), true)).toBeLessThan(0);
  expect(drive(file("detail", 0, -1))).toBeLessThan(0);
  expect(drive(file("detail", 1, 0))).toBeGreaterThan(0);
  expect(fly(file("base", 90, 0))).toBeLessThan(0);
  expect(fly(file("detail", 0, 0))).toBeGreaterThan(0);
  // low over the city the next street matters more than a district far away.
  const low = reach({ x: 10, y: 60, z: 10, open: true }, "phone");
  expect(low(file("detail", 0, 0))).toBeLessThan(low(file("base", 8, 0)));
  expect(low(file("detail", 0, 0))).toBeGreaterThan(low(file("base", 0, 0)));
  // a tower counts more than houses at the same distance, and the houses below more than both.
  expect(low(file("base", 8, 0, 300))).toBeLessThan(low(file("base", 4, 0)));
  expect(low(file("base", 0, 0))).toBeLessThan(low(file("base", 8, 0, 300)));
});

const heavy = (room) => Object.keys(pageBytes).reduce((sum, key) => sum + room[key] * pageBytes[key], 0);

test("the memory holds the whole view from every street, and never grows with the city", async () => {
  const index = await Bun.file(new URL("../deck/city/index.json", import.meta.url)).json();
  const files = cityFiles(index).map((file) => ({ ...file, need: Object.values(pagesFor(file)) }));
  const add = (list) => list.reduce((sum, { need }) => sum.map((n, k) => n + need[k]), [0, 0, 0]);
  for (const [size, bytes] of Object.entries(limit)) {
    expect(index.room[size]).toEqual(roomFor(files, size, true));
    const room = Object.values(index.room[size]);
    expect(heavy(index.room[size])).toBeLessThanOrEqual(bytes);
    for (const { x, z } of files) for (const [u, v] of [[0, 0], [0.5, 0.5], [0.3, 0], [0, 0.7]]) {
      const rate = reach({ x: (x + u) * cellSize, z: (z + v) * cellSize }, size);
      add(files.filter((file) => rate(file, true) <= 0)).forEach((pages, k) => expect(pages).toBeLessThanOrEqual(room[k]));
    }
  }
});

test("a city twice as large takes the same memory, and a small one keeps every shell", () => {
  const block = (x, z, kind = "base") => ({ kind, x, z, top: 20, vertices: 12000, corners: 30000, buildings: 60 });
  const town = (wide, long) => Array.from({ length: wide * long }, (_, i) => block(i % wide, Math.floor(i / wide)))
    .flatMap((file) => [file, { ...file, kind: "detail", vertices: 2000, corners: 4000 }]);
  for (const size of ["phone", "desktop"]) {
    expect(roomFor(town(14, 40), size, true)).toEqual(roomFor(town(14, 20), size, true));
    expect(heavy(roomFor(town(14, 40), size, true))).toBeLessThanOrEqual(limit[size]);
  }
  const small = town(5, 5), room = roomFor(small, "phone");
  expect(room.vertexPages).toBeGreaterThanOrEqual(small.reduce((sum, file) => sum + (file.kind === "base" ? pagesFor(file).vertexPages : 0), 0));
});

test("from the air the boxes for the houses far away come before everything else, and only from there", () => {
  const boxes = { kind: "far", x: 2, z: 0, top: 80 }, below = { kind: "base", x: 0, z: 0, top: 80 };
  const fly = reach({ x: 10, y: 400, z: 10, open: true }, "desktop");
  expect(fly(boxes)).toBeLessThan(fly(below));
  expect(fly({ ...boxes, x: 9 })).toBeGreaterThan(0 - 2e5);
  expect(reach({ x: 10, z: 10 }, "desktop")({ ...boxes, x: 0 })).toBeGreaterThan(0);
});

test("every street keeps its own name on the shared picture, and all plates become one surface", () => {
  const streets = ["1 Avenue", "2 Avenue", "3 Avenue", "4 Avenue", "5 Avenue", "Broadway"].map((name) => "nyroad_" + name);
  const quad = (v) => [v, v + 1, v + 2, v + 2, v + 3, v], corners = [0, 0, 1, 0, 1, 1, 0, 1];
  const cell = {
    // the second one has a coarse copy, which shares its corners.
    parts: [{ name: "steel", counts: [[6]] }, { name: streets[5], counts: [[6], [3]] }, { name: streets[0], counts: [[6], [-1]] }],
    corners: Uint32Array.from([...quad(0), ...quad(4), 4, 5, 6, ...quad(8)]),
    uv: Float32Array.from([...corners, ...corners, ...corners]),
  };
  joinPlates(cell, streets);
  expect(cell.parts.map(({ name }) => name)).toEqual(["steel", "plates", "plates"]);
  // four names in a row, so the sixth is the second of the second row.
  expect([...cell.uv.slice(0, 8)]).toEqual(corners);
  expect([...cell.uv.slice(8, 16)]).toEqual([0.25, 0.5, 0.5, 0.5, 0.5, 1, 0.25, 1]);
  expect([...cell.uv.slice(16)]).toEqual([0, 0, 0.25, 0, 0.25, 0.5, 0, 0.5]);
});

// pack loose faces like the city, then load the cells into scattered pages.
async function build(positions, material = "steel", outward) {
  await MeshoptDecoder.ready;
  const count = positions.length / 3, cells = new Map();
  for (let i = 0; i < count; i += 3) {
    const middle = [0, 2].map((k) => Math.floor((positions[i * 3 + k] + positions[i * 3 + 3 + k] + positions[i * 3 + 6 + k]) / 3 / cellSize));
    const key = middle.join("_");
    if (!cells.has(key)) cells.set(key, { x: middle[0], z: middle[1], faces: [] });
    cells.get(key).faces.push(i, i + 1, i + 2);
  }
  const source = { positions: Float32Array.from(positions), normals: new Int16Array(count * 4).fill(9), uv: new Float32Array(count * 2) };
  // the number of a face hides in its texture, so it can be found again.
  for (let i = 0; i < count; i++) source.uv[i * 2] = Math.floor(i / 3);
  const vertices = pageLedger(400), corners = pageLedger(400), memory = { corners: new Uint32Array(400 * cornerPage), face: new Int32Array(400 * vertexPage) };
  // leave holes, so that no cell lies in one piece.
  const holes = [vertices.take(240), corners.take(240)];
  vertices.give(holes[0].filter((page) => page % 3));
  corners.give(holes[1].filter((page) => page % 2));
  const files = { version: 1, list: [] };
  for (const { x, z, faces } of cells.values()) {
    const near = gather([{ mesh: source, faces: Uint32Array.from(faces) }]);
    const { indices, blocks } = addLevels({ ...near, outward: outward?.(near) ?? 0 }, material);
    const part = { name: material, blocks, ...gather([{ mesh: near, faces: indices }]) };
    const { bytes } = encodeCell([part], x, z), plain = Bun.gunzipSync(bytes);
    const cell = readCell(plain.buffer.slice(plain.byteOffset, plain.byteOffset + plain.length), MeshoptDecoder);
    const size = pagesFor({ vertices: cell.places.length / 3, corners: cell.corners.length });
    const pages = { vertexPages: vertices.take(size.vertexPages), cornerPages: corners.take(size.cornerPages) };
    for (let v = 0; v < cell.places.length / 3; v++) {
      memory.face[pages.vertexPages[Math.floor(v / vertexPage)] * vertexPage + v % vertexPage] = Math.round(cell.uv[v * 2]);
    }
    const parts = drawable(cell.parts, pages.cornerPages).map((part) => ({ ...part, id: 0 }));
    repage(cell.corners, pages.vertexPages);
    cell.corners.forEach((corner, i) => (memory.corners[pages.cornerPages[Math.floor(i / cornerPage)] * cornerPage + i % cornerPage] = corner));
    files.list.push({ box: bounds(cell.parts), parts });
  }
  return { files, memory };
}

// draw the way deck/scenery.js does, with a stand-in renderer that notes every face.
function draw(list, memory, multi = true) {
  const faces = [], geometry = { setDrawRange: (start, count) => (geometry.range = [start, count]) };
  const add = (start, count) => {
    expect(start % 3 + count % 3).toBe(0);
    for (let i = start; i < start + count; i += 3) faces.push(memory.face[memory.corners[i]]);
  };
  firstRange(geometry, list);
  if (geometry.range[1]) add(...geometry.range);
  drawRanges({
    getContext: () => ({ drawElements: (mode, count, type, offset) => add(offset / 4, count) }), info: { update() {} },
    extensions: { get: () => !multi ? null : {
      multiDrawElementsWEBGL(mode, counts, a, type, starts, b, length) {
        for (let i = 0; i < length; i++) add(starts[b + i] / 4, counts[a + i]);
      },
    } },
  }, list, 1);
  return faces;
}

function looking(from, to, camera = new PerspectiveCamera(50, 2, 1, 3000)) {
  camera.position.set(...from);
  camera.lookAt(...to);
  camera.updateMatrixWorld();
  return camera;
}

test("a view draws the blocks it sees, once, and never drops a face in view", async () => {
  // three kilometres of small faces, with one that crosses many blocks.
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647, places = [];
  for (let i = 0; i < 22000; i++) {
    const x = random() * 3000 - 1500, z = random() * 3000 - 1500, y = random() * 90;
    places.push(x, y, z, x + 1 + random() * 20, y, z, x, y + 1 + random() * 9, z + 1 + random() * 20);
  }
  places.push(-1300, 0, 0, 10, 100, 35, 880, 4, 35);
  const { files, memory } = await build(places);
  const list = rangeList(), look = cityView(files, [{ near: list, far: list }]);
  const wide = new OrthographicCamera(-4000, 4000, 4000, -4000, 1, 9000);
  look(looking([0, 4000, 0], [0, 0, 1], wide), 0);
  const all = draw(list, memory);
  expect(all).toHaveLength(22001);
  expect(new Set(all).size).toBe(22001);
  const sun = new OrthographicCamera(-80, 80, 80, -80, 1, 900);
  const views = Array.from({ length: 12 }, () => looking(
    [random() * 2000 - 1000, 2 + random() * 300, random() * 2000 - 1000],
    [random() * 2000 - 1000, random() * 60, random() * 2000 - 1000]));
  const point = new Vector3();
  for (const camera of [...views, looking([300, 400, 300], [200, 0, 200], sun)]) {
    look(camera, 0);
    const drawn = draw(list, memory), seen = new Set(drawn);
    expect(draw(list, memory, false)).toEqual(drawn);
    expect(drawn.length).toBeLessThan(camera === sun ? 1500 : 16000);
    expect(seen.size).toBe(drawn.length);
    for (let i = 0; i < places.length / 9; i++) {
      if (seen.has(i)) continue;
      for (let v = i * 3; v < i * 3 + 3; v++) {
        const { x, y, z } = point.fromArray(places, v * 3).project(camera);
        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1) throw Error("a face in view was left out");
      }
    }
  }
});

// one file with a few blocks. every range is named after the first corner it draws.
function ranges(part, camera, scale) {
  const near = rangeList(), far = rangeList(), box = Float32Array.from(part.boxes.flat());
  const total = Int32Array.from(part.counts.flat()), first = new Int32Array(total.length + 1), list = [];
  let start = 0;
  total.forEach((count, i) => {
    first[i] = list.length / 2;
    // a gap keeps the ranges apart.
    if (count > 0) list.push(start, count);
    start += Math.max(0, count) + 3;
  });
  first[total.length] = list.length / 2;
  const clip = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).elements;
  chooseBlocks({ blocks: part.boxes.length, outward: part.outward ?? 0, box, total, first, ranges: Int32Array.from(list) }, clip, scale, false, near, far);
  const names = ({ starts, counts, length }) => Array.from({ length }, (_, i) => starts[i] / 4 + "+" + counts[i]);
  return [names(near), names(far)];
}

test("a distant block uses its coarser copy, and an exact view never does", () => {
  // two blocks of two faces. only the first has a copy worth drawing.
  const part = { boxes: [[-10, 0, -10, 10, 10, 10], [20, 0, -10, 40, 10, 10]], counts: [[6, 6], [3, -1]] };
  const near = ["0+6", "9+6"], eye = (z, to = 0) => looking([15, 5, z], [15, 5, to]);
  // the coarser copy strays 0.6 metres. a metre covers 500 / 2 / tan(25 degrees) / distance pixels.
  const scale = 500 / 2 / Math.tan(25 * Math.PI / 180);
  expect(ranges(part, eye(320), scale)).toEqual([near, []]);
  expect(ranges(part, eye(340), scale)).toEqual([["18+3", "9+6"], []]);
  expect(ranges(part, eye(340), scale * 2)).toEqual([near, []]);
  expect(ranges(part, eye(340), Infinity)).toEqual([near, []]);
  expect(ranges(part, eye(-340, -900), scale)).toEqual([[], []]);
});

test("only walls that face outward go to the far list, and only once a parapet is too small to see", () => {
  const box = [-10, 0, -10, 10, 10, 10], part = { boxes: [box, box, box], counts: [[3, 3, 3]], outward: 2 };
  const scale = 500 / 2 / Math.tan(25 * Math.PI / 180);
  expect(ranges(part, looking([0, 5, 500], [0, 5, 0]), scale)).toEqual([["0+3", "6+3", "12+3"], []]);
  expect(ranges(part, looking([0, 5, 560], [0, 5, 0]), scale)).toEqual([["12+3"], ["0+3", "6+3"]]);
});

test("a view knows which boxes it sees whole, in part and not at all", () => {
  const camera = new PerspectiveCamera(60, 1.6, 1, 500);
  camera.position.set(3, 4, 5);
  camera.lookAt(80, 10, -40);
  camera.updateMatrixWorld();
  const { elements } = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), sides = sidesOf(elements), found = [0, 0, 0];
  for (let i = 0; i < 4000; i++) {
    const middle = new Vector3(((i * 37) % 700) - 350, ((i * 13) % 90) - 30, ((i * 61) % 700) - 350), half = 1 + (i % 40);
    const corners = Array.from({ length: 8 }, (_, k) => new Vector4(middle.x + (k & 1 ? half : -half), middle.y + (k & 2 ? half : -half), middle.z + (k & 4 ? half : -half), 1).applyMatrix4({ elements }));
    const behind = [(c) => c.w + c.x, (c) => c.w - c.x, (c) => c.w + c.y, (c) => c.w - c.y, (c) => c.w + c.z, (c) => c.w - c.z];
    const out = behind.some((side) => corners.every((c) => side(c) < 0)), whole = behind.every((side) => corners.every((c) => side(c) >= 0));
    const seen = sight(sides, [middle.x - half, middle.y - half, middle.z - half, middle.x + half, middle.y + half, middle.z + half], 0);
    expect(seen).toBe(out ? 0 : whole ? 2 : 1);
    found[seen]++;
  }
  expect(Math.min(...found)).toBeGreaterThan(20);
});
