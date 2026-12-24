// the bodies of the people of this city on the graphics card, and every pose they can take.
//
// scene/people/bake.mjs makes them. the poses are rows of a texture, and the vertex shader
// bends a body by itself. all scenes with people in them share the one library.
import * as T from "./three.js";
import { MeshoptDecoder } from "./meshopt.js";
import { bodies, moves, poses } from "./people/cast.js";
import { mobile } from "./mobile.js";
import { begin, bones, mix, readPoses, write } from "./pose.js";
import { umbrella } from "./umbrella.js";
import { cast } from "./wardrobe.js";

// a pose has two texels for each bone, and the table folds before it gets too long.
const column = 2 * bones, tall = 2048;
// a body with its arms out lies in this box, so its points fit into whole numbers.
const reach = 2.2 / 32767;

const file = (name) => new URL("people/" + name, import.meta.url);
// without one of its files the street has no people, so a lost one is asked for again.
async function get(name, tries = 5) {
  try {
    const answer = await fetch(file(name));
    if (!answer.ok) throw Error(name + " returned " + answer.status);
    return answer;
  } catch (error) {
    if (!tries) throw error;
    await new Promise((done) => setTimeout(done, 3000));
    return get(name, tries - 1);
  }
}
async function unpack(name) {
  const { body } = await get(name);
  return new Uint8Array(await new Response(body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
const frame = () => new Promise(requestAnimationFrame);

const libraries = new WeakMap();
export function library(renderer) {
  if (!libraries.has(renderer)) libraries.set(renderer, createLibrary(renderer));
  return libraries.get(renderer);
}

function createLibrary(renderer) {
  const [width, height] = mobile ? [288, 192] : [576, 384];
  const pictures = new T.DataArrayTexture(null, width, height, cast.length);
  pictures.colorSpace = T.SRGBColorSpace;
  pictures.magFilter = T.LinearFilter;
  pictures.minFilter = T.LinearMipmapLinearFilter;
  pictures.source.dataReady = false;
  const table = new T.DataTexture(null, column * Math.ceil(poses / tall), tall, undefined, T.HalfFloatType);
  const geometry = new T.BufferGeometry();
  geometry.setDrawRange(0, 0);
  // where the triangles of a body start and how many corners they have, for each level.
  const starts = [], counts = [];

  // the graphics card has its own copy after the first use.
  const forget = (attribute) => attribute.onUpload(() => (attribute.array = new attribute.array.constructor(0)));

  const parts = { spot: [4, false], normal: [4, true], uv: [2, true], bones: [4, false], hold: [4, true] };
  const empty = (points) => ({
    spot: new Int16Array(4 * points), normal: new Int8Array(4 * points), uv: new Uint16Array(2 * points),
    bones: new Uint8Array(4 * points), hold: new Uint8Array(4 * points),
  });
  function fill(streams, index) {
    for (const [name, [size, share]] of Object.entries(parts)) geometry.setAttribute(name, forget(new T.BufferAttribute(streams[name], size, share)));
    geometry.setIndex(forget(new T.BufferAttribute(index, 1)));
  }
  // one point, so that the shaders of the people can be made with all others at the start.
  fill(empty(3), new Uint16Array(3));

  // all bodies stand in one set of buffers, so a change of body changes nothing else.
  function assemble(files) {
    // after the bodies an umbrella for the hand of each skeleton.
    const held = ["men", "women"].map((kind) => umbrella(kind, reach));
    const points = cast.reduce((sum, name) => sum + bodies[name].points, 0) + 2 * held[0].points;
    const corners = cast.reduce((sum, name) => sum + bodies[name].corners.reduce((a, b) => a + b), 0) + 2 * held[0].index.length;
    const streams = empty(points);
    const index = new (points > 65535 ? Uint32Array : Uint16Array)(corners);
    let first = 0, start = 0;
    files.forEach((bytes, i) => {
      const { points: n, corners: levels } = bodies[cast[i]], sizes = new Uint32Array(bytes.buffer, 0, 6);
      let at = 24;
      Object.values(streams).forEach((all, k) => {
        const step = (all.length / points) * all.BYTES_PER_ELEMENT;
        MeshoptDecoder.decodeVertexBuffer(new Uint8Array(all.buffer, first * step, n * step), n, step, bytes.subarray(at, (at += sizes[k])));
      });
      const list = new Uint32Array(levels.reduce((a, b) => a + b));
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(list.buffer), list.length, 4, bytes.subarray(at, at + sizes[5]));
      list.forEach((v, k) => (index[start + k] = v + first));
      for (const count of levels) {
        starts.push(start);
        counts.push(count);
        start += count;
      }
      first += n;
    });
    for (const thing of held) {
      for (const [name, all] of Object.entries(streams)) all.set(thing[name], first * parts[name][0]);
      thing.index.forEach((v, k) => (index[start + k] = v + first));
      for (let level = 0; level < 3; level++) {
        starts.push(start);
        counts.push(thing.index.length);
      }
      start += thing.index.length;
      first += thing.points;
    }
    fill(streams, index);
    geometry.index.bytes = index.BYTES_PER_ELEMENT;
  }

  // a slice of the work in each frame, so that nobody feels it.
  async function load() {
    const [steps, files] = await Promise.all([
      unpack("moves.gz"), Promise.all(cast.map((name) => unpack(name + ".gz"))), MeshoptDecoder.ready,
    ]);
    readPoses(steps);
    await frame();
    assemble(files);
    await frame();
    const row = new Float32Array(4 * column), { width: across } = table.image, all = new Uint16Array(4 * across * tall);
    for (const move of Object.values(moves)) {
      for (const [kind, [first, count]] of Object.entries(move)) for (let i = first; i < first + count; i++) {
        begin();
        mix(i, 1);
        write(kind, row, 0);
        const to = 4 * ((i % tall) * across + Math.floor(i / tall) * column);
        for (let k = 0; k < row.length; k++) all[to + k] = T.DataUtils.toHalfFloat(row[k]);
      }
      await frame();
    }
    table.image.data = all;
    table.needsUpdate = true;
    renderer.initTexture(table);
    table.image.data = null;
    pictures.needsUpdate = pictures.generateMipmaps = true;
    renderer.initTexture(pictures);
    const at = new T.Vector3();
    for (const name of cast) {
      const bitmap = await createImageBitmap(await (await get(name + ".webp")).blob(), {
        premultiplyAlpha: "none", colorSpaceConversion: "none", resizeWidth: width, resizeHeight: height, resizeQuality: "high",
      });
      // the smaller sizes of all pictures are made once, after the last one.
      pictures.generateMipmaps = at.z === cast.length - 1;
      renderer.copyTextureToTexture(new T.CanvasTexture(bitmap), pictures, null, at);
      bitmap.close();
      at.z++;
      await frame();
    }
  }
  let loading;
  return { geometry, pictures, table, starts, counts, load: () => (loading ??= load()) };
}

// `person()` is the row of the person that is drawn. a row says where they stand, two poses
// and how to mix them, and the colours of their clothes. `bend` moves a point of a body, and
// what it faces, into the world. negative poses are in the table `live`.
export const bending = `
  uniform highp sampler2D rows, live, table;
  #ifdef MANY
    #define lane gl_DrawID
  #else
    uniform int lane;
  #endif
  attribute vec4 spot, bones, hold;

  vec4 bent(float pose, int texel) {
    int row = int(abs(pose));
    return pose < 0. ? texelFetch(live, ivec2(texel, row - 1), 0)
      : texelFetch(table, ivec2((row >> 11) * ${column} + texel, row & ${tall - 1}), 0);
  }
  vec3 spun(vec4 turn, vec3 v) { return v + 2. * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v); }
  int person() {
    vec4 first = texelFetch(rows, ivec2((lane >> 2) & 3, lane >> 4), 0);
    return int(first[lane & 3]) + gl_InstanceID;
  }
  void bend(int person, vec3 body, inout vec3 face, out vec3 point) {
    vec4 place = texelFetch(rows, ivec2(0, person), 0), way = texelFetch(rows, ivec2(1, person), 0);
    vec3 stand = vec3(0.), looks = vec3(0.);
    for (int i = 0; i < 4 && hold[i] > 0.; i++) {
      int bone = 2 * int(bones[i]);
      vec4 turn = bent(way.x, bone), shift = bent(way.x, bone + 1);
      if (way.z > 0.) {
        turn = normalize(mix(turn, bent(way.y, bone), way.z));
        shift = mix(shift, bent(way.y, bone + 1), way.z);
      }
      stand += hold[i] * (spun(turn, body) + shift.xyz);
      looks += hold[i] * spun(turn, face);
    }
    float s = sin(place.w), c = cos(place.w);
    mat3 heading = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
    face = heading * looks;
    point = place.xyz + heading * stand * way.w;
  }
`;
export const bodySize = reach, poseWidth = column;
