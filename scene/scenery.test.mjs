import { expect, test } from "bun:test";
import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, FrontSide, Mesh, MeshBasicMaterial, OrthographicCamera,
  PerspectiveCamera, Vector3,
} from "../deck/three.js";
import { showDetail } from "../deck/blocks.js";
import { loadScenery, partitionScenery, streamTiles } from "../deck/scenery.js";

function city(xs, { mobile = false, mb = 1 } = {}) {
  const events = new AbortController();
  const loads = [], attached = [], released = [], stats = {};
  const tiles = xs.map(x => ({ x, z: -1, bytes: mb * 1024 * 1024, file: x + ".glb" }));
  const update = streamTiles({ cellSize: 512, tiles }, {
    signal: events.signal, mobile,
    load(tile, signal) {
      return new Promise((resolve, reject) => loads.push({ x: tile.x, signal, resolve, reject }));
    },
    attach: detail => attached.push(detail),
    release: detail => released.push(detail),
    report: (resident, pending, bytes, errors) => Object.assign(stats, { resident, pending, bytes, errors }),
  });
  return { move: (x, y = 0) => update({ x, y, z: -250 }), loads, attached, released, stats, events };
}

test("nearby requests are bounded, prioritized and cancelled across a map jump", async () => {
  const c = city([-2, -1, 0, 1, 2, 9]);
  c.move(16);
  expect(c.loads.map(load => load.x)).toEqual([0, -1, 1]);
  c.move(17);
  expect(c.loads).toHaveLength(3);
  c.loads[0].resolve("home");
  await Bun.sleep(0);
  expect(c.attached).toEqual(["home"]);
  expect(c.loads[3].x).toBe(-2);
  c.move(4777);
  expect(c.released).toEqual(["home"]);
  expect(c.loads.slice(1, 4).every(r => r.signal.aborted)).toBe(true);
  for (const request of c.loads.slice(1, 4)) request.resolve("obsolete");
  await Bun.sleep(0);
  expect(c.loads[4].x).toBe(9);
  expect(c.released.filter(name => name === "obsolete")).toHaveLength(3);
  expect(c.attached).toEqual(["home"]);
  c.loads[4].resolve("arrival");
  await Bun.sleep(0);
  expect(c.stats).toEqual({ resident: 1, pending: 0, bytes: 1048576, errors: 0 });
  c.events.abort();
  expect(c.released.at(-1)).toBe("arrival");
});

test("mobile budget holds the nearest cells, with hysteresis and altitude eviction", async () => {
  const c = city([-1, 0, 1], { mobile: true, mb: 8 });
  c.move(240);
  expect(c.loads.map(r => r.x)).toEqual([0, -1]);
  for (const load of c.loads) load.resolve(load.x);
  await Bun.sleep(0);
  expect(c.stats.bytes).toBe(16 * 1024 * 1024);
  c.move(275);
  expect(c.loads).toHaveLength(2);
  c.move(475);
  expect(c.loads[2].x).toBe(1);
  expect(c.released).toEqual([-1]);
  c.move(470, 990);
  expect(c.stats.resident).toBe(0);
  expect(c.loads[2].signal.aborted).toBe(true);
  c.loads[2].resolve("late");
  await Bun.sleep(0);
  expect(c.released).toEqual([-1, 0, "late"]);
  c.move(470, 600);
  expect(c.loads).toHaveLength(5);
  c.events.abort();
  expect(c.loads[4].signal.aborted).toBe(true);
});

test("a failed tile is retried even at a stationary spawn", async () => {
  const c = city([0]);
  try {
    c.move(15);
    c.loads[0].reject(Error("simulated network interruption"));
    await Bun.sleep(0);
    expect(c.stats.errors).toBe(1);
    expect(c.stats.pending).toBe(0);
    for (let i = 0; i < 50 && c.loads.length === 1; i++) await Bun.sleep(50);
    expect(c.loads).toHaveLength(2);
    c.loads[1].resolve("recovered");
    await Bun.sleep(0);
    expect(c.stats.errors).toBe(0);
    expect(c.attached).toEqual(["recovered"]);
  } finally {
    c.events.abort();
  }
});

test("the standalone exact build still uses the original model", async () => {
  const loader = { loadAsync: async url => url };
  expect(await loadScenery(loader, false)).toEndWith("/deck/bremner.glb");
});

// a view of the city and a stand-in renderer that records which faces it draws.
function draw(mesh, camera, { shadow, multi = true, height = 500 } = {}) {
  const { geometry } = mesh, faces = [], before = { ...geometry.drawRange };
  let culling = false;
  const add = (start, count) => {
    expect(start % 3 + count % 3).toBe(0);
    for (let i = start; i < start + count; i += 3) faces.push(geometry.index.array.subarray(i, i + 3).join() + (culling ? " front" : ""));
  };
  const bytes = geometry.index.array.BYTES_PER_ELEMENT;
  const renderer = {
    getRenderTarget: () => null, domElement: { height }, info: { update() {} },
    state: { enable: name => { culling = name === "cull"; }, disable: () => { culling = false; } },
    getContext: () => ({ CULL_FACE: "cull", drawElements: (mode, count, type, offset) => add(offset / bytes, count) }),
    extensions: { get: () => !multi ? null : {
      multiDrawElementsWEBGL(mode, counts, a, type, offsets, b, length) {
        for (let i = 0; i < length; i++) add(offsets[b + i] / bytes, counts[a + i]);
      },
    } },
  };
  camera.updateMatrixWorld();
  mesh.updateMatrixWorld();
  if (shadow) mesh.onBeforeShadow(renderer, mesh, null, camera);
  else mesh.onBeforeRender(renderer, null, camera);
  add(geometry.drawRange.start, geometry.drawRange.count);
  mesh[shadow ? "onAfterShadow" : "onAfterRender"](renderer);
  expect(geometry.drawRange).toEqual(before);
  expect(culling).toBe(false);
  return faces;
}

function looking(from, to, camera = new PerspectiveCamera(50, 2, 1, 3000)) {
  camera.position.set(...from);
  camera.lookAt(...to);
  return camera;
}

test("a large mesh draws the blocks in view, once, and never drops a face in view", () => {
  // three kilometres of small faces, with one that crosses many blocks.
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const positions = [];
  for (let i = 0; i < 22000; i++) {
    const x = random() * 3000 - 1500, z = random() * 3000 - 1500, y = random() * 90;
    positions.push(x, y, z, x + random() * 20, y, z, x, y + random() * 9, z + random() * 20);
  }
  positions.push(-1300, 0, 0, 10, 100, 35, 880, 4, 35);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setIndex(Array.from({ length: positions.length / 3 }, (_, i) => i));
  const original = geometry.index.array.slice();
  const wall = new Mesh(geometry, new MeshBasicMaterial());
  wall.position.set(1, 2, 3);
  partitionScenery(wall);
  expect(wall.children).toHaveLength(0);

  const wide = new OrthographicCamera(-4000, 4000, 4000, -4000, 1, 9000);
  const all = draw(wall, looking([0, 4000, 0], [0, 0, 1], wide));
  expect(all).toHaveLength(22001);
  expect(new Set(all).size).toBe(22001);
  const sun = new OrthographicCamera(-80, 80, 80, -80, 1, 900);
  const views = Array.from({ length: 12 }, () => looking(
    [random() * 2000 - 1000, 2 + random() * 300, random() * 2000 - 1000],
    [random() * 2000 - 1000, random() * 60, random() * 2000 - 1000]));
  const point = new Vector3();
  for (const camera of [...views, looking([300, 400, 300], [200, 0, 200], sun)]) {
    const shadow = camera === sun;
    const drawn = draw(wall, camera, { shadow });
    expect(draw(wall, camera, { shadow, multi: false })).toEqual(drawn);
    expect(drawn.length).toBeLessThan(shadow ? 1500 : 16000);
    const seen = new Set(drawn);
    expect(seen.size).toBe(drawn.length);
    for (let i = 0; i < original.length; i += 3) {
      if (seen.has([i, i + 1, i + 2].join())) continue;
      for (let v = i; v < i + 3; v++) {
        const { x, y, z } = point.fromArray(positions, v * 3).add(wall.position).project(camera);
        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1) throw Error("a face in view was left out");
      }
    }
  }

  // blended surfaces depend on the order of their faces.
  geometry.setIndex([...original]);
  const glass = new Mesh(geometry, new MeshBasicMaterial({ transparent: true }));
  const { onBeforeRender } = glass;
  partitionScenery(glass);
  expect(glass.onBeforeRender).toBe(onBeforeRender);
  expect(geometry.index.array).toEqual(original);
});

test("a distant block uses its coarser copy, and the sun never does", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(27), 3));
  // two blocks of two faces. only the first has a copy worth drawing.
  geometry.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7, 0, 1, 3]);
  geometry.userData.blocks = {
    boxes: [[-10, 0, -10, 10, 10, 10], [20, 0, -10, 40, 10, 10]],
    counts: [[6, 6], [3, -1]], errors: [0, 1],
  };
  const mesh = new Mesh(geometry, new MeshBasicMaterial());
  showDetail(geometry);
  expect(geometry.drawRange).toEqual({ start: 0, count: 12 });
  partitionScenery(mesh);
  const near = ["0,1,2", "2,1,3", "4,5,6", "6,5,7"];
  // a metre covers 500 / 2 / tan(25 degrees) / distance pixels.
  expect(draw(mesh, looking([15, 5, 500], [15, 5, 0])).sort()).toEqual(near);
  expect(draw(mesh, looking([15, 5, 560], [15, 5, 0])).sort()).toEqual(["0,1,3", "4,5,6", "6,5,7"]);
  expect(draw(mesh, looking([15, 5, 560], [15, 5, 0]), { height: 1000 }).sort()).toEqual(near);
  expect(draw(mesh, looking([15, 5, -500], [15, 5, -900]))).toEqual([]);
  const sun = new OrthographicCamera(-80, 80, 80, -80, 1, 2900);
  expect(draw(mesh, looking([15, 2500, 1], [15, 0, 0], sun), { shadow: true }).sort()).toEqual(near);
});

test("only walls that face outward hide their inner side, and only once a parapet is too small to see", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(27), 3));
  geometry.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const box = [-10, 0, -10, 10, 10, 10];
  geometry.userData.blocks = { boxes: [box, box, box], counts: [[3, 3, 3]], errors: [0], parapet: 1, outward: 2 };
  const wall = side => {
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ side }));
    partitionScenery(mesh);
    return mesh;
  };
  const both = wall(DoubleSide), near = ["0,1,2", "3,4,5", "6,7,8"];
  for (const multi of [true, false]) {
    expect(draw(both, looking([0, 5, 500], [0, 5, 0]), { multi })).toEqual(near);
    expect(draw(both, looking([0, 5, 560], [0, 5, 0]), { multi })).toEqual(["6,7,8", "0,1,2 front", "3,4,5 front"]);
  }
  // a surface with one side needs no switch, and must keep its own.
  expect(draw(wall(FrontSide), looking([0, 5, 560], [0, 5, 0]))).toEqual(near);
  const sun = new OrthographicCamera(-80, 80, 80, -80, 1, 2900);
  expect(draw(both, looking([0, 2500, 1], [0, 0, 0], sun), { shadow: true })).toEqual(near);
});
