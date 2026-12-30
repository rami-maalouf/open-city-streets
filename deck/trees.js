// the trees around the player.
//
// a tree arrives with the cell that it stands in. those nearby are models, with one draw
// call for each kind and level. all others are cards, with one draw call together. there is
// a largest number of each, so nothing here grows with the city.
import * as T from "./three.js";
import { kept, kindsAtMost, range, shadowShare, treeMaterials } from "./foliage.js";
import { createPictures, paintPictures, tiles } from "./leaves.js";
import { place } from "./location.js";
import { species, streets } from "./species.js";
import { randomStream } from "./surfaces.js";
import { blow } from "./wind.js";

const shares = Object.values(streets[place.key]), names = Object.keys(streets[place.key]);
// the shadow map of the street reaches this far from the player.
const shaded = 300;
const most = { full: 96, part: range.models, shade: 512, far: 8192 };

// grow one tree of each kind in a worker.
function grow(kinds, signal) {
  const worker = new Worker(new URL("./tree-worker.js", import.meta.url), { type: "module" }), close = () => worker.terminate();
  signal.addEventListener("abort", close, { once: true });
  return new Promise((done, fail) => {
    worker.onmessage = ({ data }) => done(data);
    worker.onerror = ({ message }) => fail(Error("the trees did not grow: " + message));
    worker.postMessage({ kinds, tiles });
  }).finally(close);
}
function geometryOf({ parts, index, corners }) {
  const geometry = new T.BufferGeometry().setIndex(new T.BufferAttribute(index, 1));
  for (const [name, list] of Object.entries(parts)) geometry.setAttribute(name, new T.BufferAttribute(list, list.length / corners, name !== "position"));
  return geometry;
}

// eight numbers for each tree: its place and direction, then its size, its green and its kind.
const width = 8;
// one mesh for many trees of a shape.
function crowd(geometry, material, room, corners = Infinity, index = geometry.index) {
  const own = new T.InstancedBufferGeometry(), data = new T.InstancedInterleavedBuffer(new Float32Array(room * width), width);
  own.setIndex(index);
  for (const [name, attribute] of Object.entries(geometry.attributes)) own.setAttribute(name, attribute);
  data.setUsage(T.DynamicDrawUsage);
  own.setAttribute("place", new T.InterleavedBufferAttribute(data, 4, 0));
  own.setAttribute("build", new T.InterleavedBufferAttribute(data, 4, 4));
  own.setDrawRange(0, corners);
  own.instanceCount = 0;
  const mesh = new T.Mesh(own, material);
  mesh.frustumCulled = false;
  let count = 0;
  return {
    mesh, data: data.array, get count() { return count; },
    clear: () => (count = 0),
    put(list, at) {
      if (count < room) data.array.set(list.subarray(at, at + width), count++ * width);
    },
    send() {
      data.clearUpdateRanges();
      data.addUpdateRange(0, count * width);
      data.needsUpdate = mesh.visible = count > 0;
    },
    show: (yes) => (own.instanceCount = yes ? count : 0),
  };
}

// grow and paint every kind of the city once. the pictures are painted later, when the card has
// their shaders: prepare tells when.
export async function growTrees(renderer, signal, prepare) {
  const kinds = names.map((name) => species[name]);
  const grown = (await grow(kinds, signal)).map((tree) => {
    const { ends, endsNew, index, indexNew, wide, high } = tree;
    // how many corners of each list a tree needs when only this share of its leaves shows.
    // the rank of a spray is a byte, so it can be half a step too low.
    const first = (share) => Math.ceil((share * 1.06 + 0.5 / 255) * ends.length);
    const part = (share) => ends[first(share)] ?? index.length;
    const whole = (share) => endsNew[first(share)] ?? indexNew.length;
    const geometry = geometryOf(tree);
    return {
      // without twigs both lists are the same.
      geometry, woodFirst: ends[0] === endsNew[0] ? geometry.index : new T.BufferAttribute(indexNew, 1), sheds: ends.length > 0,
      wide, high, part, whole, shade: part(shadowShare),
    };
  });
  const pictures = createPictures(kinds.length), materials = treeMaterials(pictures.texture, kinds, grown);
  const models = grown.map(({ geometry, wide, high }, i) => {
    const { mesh, data } = crowd(geometry, materials.portrait, 1);
    data.set([0, 0, 0, 0, 1, 1, 0.5, i]);
    mesh.geometry.instanceCount = 1;
    return { kind: kinds[i], mesh, wide, high };
  });
  const paint = () => paintPictures(renderer, pictures, models, prepare);
  paint();
  renderer.domElement.addEventListener("webglcontextrestored", paint, { signal });
  return {
    grown, materials,
    // one of each, so that their shaders are ready before the first street has a tree.
    samples() {
      const [{ mesh }] = models, shade = new T.Mesh(mesh.geometry, materials.near);
      shade.castShadow = true;
      shade.customDepthMaterial = materials.shadow;
      return [new T.Mesh(mesh.geometry, materials.near), shade, crowd(new T.PlaneGeometry(2, 2), materials.far, 1).mesh];
    },
    dispose() {
      for (const { mesh } of models) mesh.geometry.dispose();
      for (const thing of [pictures, materials.shadow, materials.portrait]) thing.dispose();
    },
  };
}

// the same tree grows at a place on every visit. trees of one block were planted together,
// so most neighbours are of one kind.
const dice = (x, z) => randomStream((Math.imul(x * 100, 73856093) ^ Math.imul(z * 100, 19349663)) >>> 0);
const total = shares.reduce((sum, share) => sum + share);
function kindAt(x, z, random) {
  const block = dice(Math.floor(x / 70) + 0.5, Math.floor(z / 70) + 0.5);
  block();
  let left = (random() < 0.72 ? block() : random()) * total;
  return Math.max(0, shares.findIndex((share) => (left -= share) < 0));
}

// a tree is a row: where it stands in three numbers, then its kind and its height, if they
// are known. a high one is not as much wider.
function build(list, ground) {
  const data = new Float32Array(list.length * width), point = new T.Vector3();
  list.forEach(([x, y, z, name, height], i) => {
    const random = dice(x, z);
    random();
    const own = names.indexOf(name), kind = own < 0 ? kindAt(x, z, random) : own;
    const tall = height / species[names[kind]].height || 0.8 + 0.36 * random();
    point.set(x, y, z).applyMatrix4(ground);
    data.set([...point.toArray(), random() * 6.2832, Math.min(tall, tall ** 0.6) * (0.9 + 0.2 * random()), tall, random(), kind], i * width);
  });
  return data;
}

// all trees of a map below one parent. its meshes stand in world coordinates.
export function plantTrees(parent, life, { grown, materials }) {
  const { uniforms } = materials, groves = new Map();
  const add = (...shape) => {
    const level = crowd(...shape);
    parent.add(level.mesh);
    return level;
  };
  let main, dirty = true;
  // gather runs again after the camera has moved this far, so a band also has the sprays
  // that its nearest tree needs until then.
  const spare = 3;
  // a band draws only the sprays that the shader leaves at its nearest edge. up to the split
  // it has all the wood. a palm keeps every frond, so it needs one band,
  // with room for the trees of all the others.
  const starts = [0, range.full * 1.6, range.split, range.split * 1.6];
  const models = grown.map(({ geometry, woodFirst, sheds, part, whole }) =>
    (sheds ? starts : [0]).map((start) => {
      const share = kept(Math.max(0, start - spare)), close = start < range.split;
      const room = !sheds ? most.full + most.part : close ? most.full : most.part;
      return { start, crowd: add(geometry, materials.near, room, close ? whole(share) : part(share), close ? woodFirst : geometry.index) };
    }),
  );
  const near = models.flatMap((bands) => bands.map(({ crowd }) => crowd));
  // the trees come after everything solid, and the nearest of them first. so no pixel of a
  // leaf is worked out that a car, a wall or a closer tree hides.
  for (const bands of models) bands.forEach(({ crowd }, i) => (crowd.mesh.renderOrder = 0.1 + i / 10));
  // a mirror shows the cards alone.
  for (const level of near) level.mesh.onBeforeRender = (renderer, scene, camera) => level.show(camera === main);
  const shades = grown.map(({ geometry, shade }) => {
    const level = add(geometry, materials.near, most.shade, shade), { mesh } = level;
    mesh.castShadow = true;
    mesh.customDepthMaterial = materials.shadow;
    mesh.onBeforeShadow = () => level.show(true);
    mesh.onAfterShadow = () => level.show(false);
    return level;
  });
  // only the sun sees those, and it does not look at the street in every frame.
  const { onBeforeRender } = parent;
  parent.onBeforeRender = (renderer, ...view) => {
    onBeforeRender.call(parent, renderer, ...view);
    for (const level of shades) level.mesh.visible = renderer.shadowMap.needsUpdate && level.count > 0;
  };
  const cards = add(new T.PlaneGeometry(2, 2), materials.far, most.far);
  cards.mesh.renderOrder = 0.9;
  cards.mesh.onBeforeRender = (renderer, scene, camera) => {
    uniforms.from.value = camera === main ? uniforms.near.value : 0;
    materials.far.uniformsNeedUpdate = true;
    cards.show(true);
  };

  // the trees that are close enough for a model, and the ball around each.
  let close = [];
  const at = new T.Vector3(Infinity, 0, 0), crowds = new Uint16Array(range.far + 4);
  function gather() {
    close = [];
    for (const level of shades) level.clear();
    crowds.fill(0);
    const each = (visit) => {
      for (const list of groves.values()) for (let i = 0; i < list.length; i += width) {
        visit(list, i, Math.hypot(list[i] - at.x, list[i + 1] - at.y, list[i + 2] - at.z));
      }
    };
    each((list, i, far) => far < crowds.length && crowds[far | 0]++);
    // in a wood the pictures take over earlier.
    let edge = 0;
    for (let count = 0; edge < range.far && (count += crowds[edge]) <= most.part; ) edge++;
    uniforms.near.value = Math.min(edge, uniforms.near.value + 1);
    each((list, i, far) => {
      const kind = list[i + 7];
      if (far < shaded) shades[kind].put(list, i);
      if (far >= uniforms.near.value + spare) return;
      const { wide, high } = grown[kind], half = (high * list[i + 5]) / 2;
      // the camera may still turn a little before the frame is drawn.
      const ball = new T.Sphere(new T.Vector3(list[i], list[i + 1] + half, list[i + 2]), Math.hypot(wide * list[i + 4], half) + 1 + 0.06 * far);
      let band = models[kind][0];
      for (const one of models[kind]) if (far >= one.start) band = one;
      close.push({ list, i, far, ball, seen: false, level: band.crowd });
    });
    close.sort((a, b) => a.far - b.far);
    for (const level of near) level.stale = true;
    for (const level of shades) level.send();
  }

  // the graphics card gets only the models that the camera sees.
  const lens = new T.Matrix4(), view = new T.Frustum();
  function aim(camera) {
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const tree of close) {
      const seen = view.intersectsSphere(tree.ball);
      tree.level.stale ||= seen !== tree.seen;
      tree.seen = seen;
    }
    const stale = near.filter((level) => level.stale);
    for (const level of stale) level.clear();
    for (const { list, i, seen, level } of close) if (seen && level.stale) level.put(list, i);
    for (const level of stale) {
      level.send();
      level.stale = false;
    }
  }

  // trees come and go together: those of a cell, or of a block that another map builds.
  function plant(grove, list) {
    if (!list.length) return;
    parent.updateWorldMatrix(true, false);
    groves.set(grove, build(list, parent.matrixWorld));
    dirty = true;
  }
  function clear(grove) {
    dirty = groves.delete(grove) || dirty;
  }
  life.use({
    add(cell) {
      if (!cell.trees) return;
      const { names: words, trees: { count, x, z, kind, height } } = cell;
      plant(cell, Array.from({ length: count }, (_, i) => [x[i], 0, z[i], words[kind[i]], height[i]]));
    },
    remove: clear,
  });
  return {
    plant, clear,
    // true when trees came or went, because their shadows must follow.
    follow(camera, dt, { kind, wind }) {
      main = camera;
      blow(dt, wind, kind);
      uniforms.eye.value.copy(camera.position);
      if (dirty) {
        cards.clear();
        for (const list of groves.values()) for (let i = 0; i < list.length; i += width) cards.put(list, i);
        cards.send();
      }
      if (dirty || at.distanceTo(camera.position) > spare) {
        at.copy(camera.position);
        gather();
      }
      aim(camera);
      const changed = dirty;
      dirty = false;
      return changed;
    },
  };
}
