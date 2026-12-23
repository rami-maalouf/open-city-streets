// the trees around the player.
//
// a tree arrives with the cell that it stands in. those nearby are models, with one draw
// call for each kind and level. all others are cards, with one draw call together. there is
// a largest number of each, so nothing here grows with the city.
import * as T from "./three.js";
import { kept, kindsAtMost, range, shadowShare, treeMaterials } from "./foliage.js";
import { grow } from "./growth.js";
import { createPictures, paintPictures, tiles } from "./leaves.js";
import { place } from "./location.js";
import { species, streets } from "./species.js";
import { randomStream } from "./surfaces.js";
import { blow } from "./wind.js";

const shares = Object.values(streets[place.key]), names = Object.keys(streets[place.key]);
// the shadow map of the street reaches this far from the player.
const shaded = 300;
const most = { full: 96, part: range.models, shade: 512, far: 8192 };

// a corner of a tree takes 40 bytes. each part of it is written as whole numbers.
function pack({ vertices, index }) {
  const geometry = new T.BufferGeometry();
  const write = (name, List, size, scale, read) => {
    const list = new List(vertices.length * size);
    vertices.forEach((vertex, i) => list.set(read(vertex).map((x) => Math.round(x * scale)), i * size));
    geometry.setAttribute(name, new T.BufferAttribute(list, size, true));
  };
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices.flatMap(({ at }) => at), 3));
  write("uv", Uint16Array, 2, 65535, ({ u, v }) => [u, v]);
  write("reach", Int16Array, 4, 32767, ({ reach: [x, y, z], fixed }) => [x / 8, y / 8, z / 8, +fixed]);
  write("face", Int8Array, 4, 127, ({ face, leaf }) => [...face, leaf]);
  write("across", Int8Array, 4, 127, ({ across, turn }) => [...across, turn]);
  write("soft", Int8Array, 4, 127, ({ light: { from, open } }) => [...from, open]);
  write("extra", Uint8Array, 4, 255, ({ rank, flex, phase }) => [rank, flex / 2.55, phase, 0]);
  geometry.setIndex(index);
  return geometry;
}

// eight numbers for each tree: its place and direction, then its size, its green and its kind.
const width = 8;
// one mesh for many trees of a shape.
function crowd(geometry, material, room, corners = Infinity) {
  const own = new T.InstancedBufferGeometry(), data = new T.InstancedInterleavedBuffer(new Float32Array(room * width), width);
  own.setIndex(geometry.index);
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
    mesh, data: data.array,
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

// grow and paint every kind of the city once. pause() lets the page breathe between two.
export async function growTrees(renderer, signal) {
  const pause = () => new Promise((done) => setTimeout(done)).then(() => signal.throwIfAborted());
  const kinds = names.map((name) => species[name]), grown = [];
  for (const kind of kinds) {
    const tree = grow(kind, tiles, randomStream(327)), { ends, index, wide, high } = tree;
    // how many corners of the list a tree needs when only this share of its leaves shows.
    const part = (share) => ends[Math.ceil(share * 1.06 * ends.length)] ?? index.length;
    grown.push({ geometry: pack(tree), wide, high, part: part(kept(range.split)), shade: part(shadowShare) });
    await pause();
  }
  const pictures = createPictures(kinds.length), materials = treeMaterials(pictures.texture, kinds, grown);
  const models = grown.map(({ geometry, wide, high }, i) => {
    const { mesh, data } = crowd(geometry, materials.portrait, 1);
    data.set([0, 0, 0, 0, 1, 1, 0.5, i]);
    mesh.geometry.instanceCount = 1;
    return { kind: kinds[i], mesh, wide, high };
  });
  const paint = () => paintPictures(renderer, pictures, models, pause);
  await paint();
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
  // a mirror shows the cards alone.
  const models = grown.map(({ geometry, part }) => ({
    full: add(geometry, materials.near, most.full),
    part: add(geometry, materials.near, most.part, part),
  }));
  const near = models.flatMap(Object.values);
  for (const level of near) level.mesh.onBeforeRender = (renderer, scene, camera) => level.show(camera === main);
  const shades = grown.map(({ geometry, shade }) => {
    const level = add(geometry, materials.near, most.shade, shade), { mesh } = level;
    mesh.castShadow = true;
    mesh.customDepthMaterial = materials.shadow;
    mesh.onBeforeShadow = () => level.show(true);
    mesh.onAfterShadow = () => level.show(false);
    return level;
  });
  const cards = add(new T.PlaneGeometry(2, 2), materials.far, most.far);
  cards.mesh.onBeforeRender = (renderer, scene, camera) => {
    uniforms.from.value = camera === main ? uniforms.near.value : 0;
    materials.far.uniformsNeedUpdate = true;
    cards.show(true);
  };

  // the trees that are close enough for a model, and the ball around each.
  let close = [];
  const at = new T.Vector3(Infinity, 0, 0), crowds = new Uint16Array(range.far + 4), spare = 3;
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
      if (far >= Math.max(range.split, edge + spare)) return;
      const { wide, high } = grown[kind], half = (high * list[i + 5]) / 2;
      // the camera may still turn a little before the frame is drawn.
      const ball = new T.Sphere(new T.Vector3(list[i], list[i + 1] + half, list[i + 2]), Math.hypot(wide * list[i + 4], half) + 1 + 0.06 * far);
      close.push({ list, i, ball, seen: false, level: models[kind][far < range.split ? "full" : "part"] });
    });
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
