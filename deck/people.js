// real people, near and far, all drawn by one mesh.
//
// scene/people/bake.mjs makes the bodies and the moves. every pose of every move is a row of
// a texture, and the vertex shader bends the body itself, so a person costs the processor
// one row of numbers in each view: where they stand, two poses and the colours of their
// clothes. a body has three levels of detail, and each view chooses its own.
import * as T from "./three.js";
import { bodies, moves, poses } from "./people/cast.js";
import { mobile } from "./mobile.js";
import { begin, bones, mix, readPoses, write } from "./pose.js";
import { cast } from "./wardrobe.js";

// the largest numbers: people in one view, and people with a pose of their own.
const most = mobile ? 320 : 640, close = 64;
// how tall a person stands in a view, in pixels, before the next level takes over.
const detail = mobile ? [190, 40] : [150, 34];

// a body with its arms out lies in this box, so its points fit into whole numbers.
const reach = 2.2 / 32767;
const column = 2 * bones, tall = 2048;

const file = (name) => new URL("people/" + name, import.meta.url);
async function unpack(name) {
  const packed = await fetch(file(name));
  if (!packed.ok) throw Error(name + " returned " + packed.status);
  return new Uint8Array(await new Response(packed.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}
const frame = () => new Promise(requestAnimationFrame);

// the bodies of this city on the graphics card. every scene with people in it shares them.
const libraries = new WeakMap();
function library(renderer) {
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

  // all bodies stand in one set of buffers, so a change of body changes nothing else.
  function assemble(files) {
    const points = cast.reduce((sum, name) => sum + bodies[name].points, 0);
    const corners = cast.reduce((sum, name) => sum + bodies[name].corners.reduce((a, b) => a + b), 0);
    const streams = {
      spot: new Int16Array(4 * points), normal: new Int8Array(4 * points), uv: new Uint16Array(2 * points),
      bones: new Uint8Array(4 * points), hold: new Uint8Array(4 * points),
    };
    const index = new (points > 65535 ? Uint32Array : Uint16Array)(corners);
    let first = 0, start = 0;
    files.forEach((bytes, i) => {
      const { points: n, corners: levels } = bodies[cast[i]], sizes = new Uint32Array(bytes.buffer, 0, 6);
      let at = 24;
      Object.values(streams).forEach((all, k) => {
        const step = (all.length / points) * all.BYTES_PER_ELEMENT;
        T.MeshoptDecoder.decodeVertexBuffer(new Uint8Array(all.buffer, first * step, n * step), n, step, bytes.subarray(at, (at += sizes[k])));
      });
      const list = new Uint32Array(levels.reduce((a, b) => a + b));
      T.MeshoptDecoder.decodeIndexBuffer(new Uint8Array(list.buffer), list.length, 4, bytes.subarray(at, at + sizes[5]));
      list.forEach((v, k) => (index[start + k] = v + first));
      for (const count of levels) {
        starts.push(start);
        counts.push(count);
        start += count;
      }
      first += n;
    });
    const parts = { spot: [4, false], normal: [4, true], uv: [2, true], bones: [4, false], hold: [4, true] };
    for (const [name, [size, share]] of Object.entries(parts)) geometry.setAttribute(name, forget(new T.BufferAttribute(streams[name], size, share)));
    geometry.setIndex(forget(new T.BufferAttribute(index, 1)));
    geometry.index.bytes = index.BYTES_PER_ELEMENT;
  }

  // the graphics card has its own copy after the first use.
  function forget(attribute) {
    return attribute.onUpload(() => (attribute.array = new attribute.array.constructor(0)));
  }

  // a slice of the work in each frame, so that nobody feels it.
  async function load() {
    const [steps, files] = await Promise.all([
      unpack("moves.gz"), Promise.all(cast.map((name) => unpack(name + ".gz"))), T.MeshoptDecoder.ready,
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
      const bitmap = await createImageBitmap(await (await fetch(file(name + ".webp"))).blob(), {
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

const vertex = `
  uniform sampler2D rows, live, table;
  #ifdef MANY
    #define lane gl_DrawID
  #else
    uniform int lane;
  #endif
  attribute vec4 spot, bones, hold;
  varying vec4 print;
  flat varying vec4 dress;
  flat varying float present;

  vec4 bent(float pose, int texel) {
    int row = int(abs(pose));
    return pose < 0. ? texelFetch(live, ivec2(texel, row - 1), 0)
      : texelFetch(table, ivec2((row >> 11) * ${column} + texel, row & 2047), 0);
  }
  vec3 spun(vec4 turn, vec3 v) { return v + 2. * cross(turn.xyz, cross(turn.xyz, v) + turn.w * v); }
  int person() {
    vec4 first = texelFetch(rows, ivec2((lane >> 2) & 3, lane >> 4), 0);
    return int(first[lane & 3]) + gl_InstanceID;
  }
  // bend a point of a body and what it faces, then put it where the person stands.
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

const body = `
  int me = person(), zone = int(spot.w) & 7;
  vec4 cloth = texelFetch(rows, ivec2(2, me), 0), form = texelFetch(rows, ivec2(3, me), 0);
  vec3 point = spot.xyz * ${reach}, objectNormal = normal, stands;
  point.xz *= form.y;
  // a thick coat stands off the body.
  if (zone == 1) point += objectNormal * form.z;
  bend(me, point, objectNormal, stands);
  present = form.x;
  float paint = zone == 0 ? 0. : zone == 1 ? cloth.x : zone == 2 ? cloth.y : cloth.z;
  vec3 part = mod(floor(paint / vec3(1., 256., 65536.)), 256.) / 255.;
  dress = vec4(paint > 0. ? 8. * part * part : vec3(-1.), cloth.w);
  print = vec4(uv, zone == 4, 0.);
  if (spot.w > 7.5) {
    // down the avenue a point has its own colour instead of a place in the picture.
    vec2 pair = floor(uv * 65535. + .5);
    print = vec4(mod(pair, 256.), floor(pair / 256.)).xzyw / 255.;
    print.rgb *= print.rgb;
    dress.a = -1.;
  }
`;

const colour = `
  float share = print.a;
  diffuseColor.rgb = print.rgb;
  if (dress.a >= 0.) {
    vec4 cloth = texture(pictures, vec3(print.xy, dress.a));
    diffuseColor.rgb = cloth.rgb;
    share = print.z > .5 ? 1. : 2. - 2. * cloth.a;
    if (print.z > .5) diffuseColor.a = cloth.a;
  }
  // new cloth keeps the folds and the shade of the old one.
  if (dress.r >= 0.) diffuseColor.rgb = mix(diffuseColor.rgb, dress.rgb * luminance(diffuseColor.rgb), share);
  if (present < 1. && present <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;
`;

// everybody in one scene. each owner of people, the street or a tram stop, joins with a list.
const crowds = new WeakMap();
export function crowdIn(scene, renderer) {
  if (!crowds.has(scene)) crowds.set(scene, createCrowd(scene, renderer));
  return crowds.get(scene);
}

// the first rows say where the people of each draw begin.
const head = 8;

function createCrowd(scene, renderer) {
  const { geometry, pictures, table, starts, counts, load } = library(renderer);
  const texels = (width, height) => new T.DataTexture(new Float32Array(4 * width * height), width, height, undefined, T.FloatType);
  const rows = texels(4, head + most), live = texels(column, close);
  const uniforms = {
    rows: { value: rows }, live: { value: live }, table: { value: table }, pictures: { value: pictures }, lane: { value: 0 },
  };
  const many = renderer.extensions.get("WEBGL_multi_draw");
  const material = new T.MeshStandardMaterial({ side: T.DoubleSide, alphaTest: 0.5, alphaToCoverage: true });
  // daylight.js reads the shade around a wall some steps in front of it. people are small.
  material.userData.small = true;
  if (many) {
    material.defines.MANY = "";
    material.extensions = { multiDraw: true };
  }
  material.customProgramCacheKey = () => "people";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "$&\n" + vertex)
      .replace("#include <beginnormal_vertex>", body)
      .replace("#include <begin_vertex>", "vec3 transformed = stands;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `$&
        uniform sampler2DArray pictures;
        varying vec4 print;
        flat varying vec4 dress;
        flat varying float present;`)
      .replace("#include <map_fragment>", colour)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(.6, .9, share);");
  };
  const group = new T.Object3D();
  group.name = "pedestrians";
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "people";
  mesh.receiveShadow = true;
  mesh.frustumCulled = mesh.visible = false;
  group.add(mesh);
  scene.add(group);

  const lists = new Set();
  // sixteen numbers for each person, the same as their row in a view.
  const all = new Float32Array(16 * most);
  let total = 0, stale = false;

  // copy everybody once for all views of a frame. who is close gets a pose of their own.
  function gather() {
    let bent = 0;
    total = 0;
    for (const list of lists) for (let i = 0; i < list.count && total < most; i++) {
      const p = list.people[i], { who, top, bottom, hair, girth, coat } = p.clothes;
      const { kind, size } = bodies[cast[who]], to = 16 * total++;
      let row = p.row, next = row, part = 0;
      if ((p.pose || p.distance2 < 200 || p.changing < 1) && bent < close) {
        if (p.pose) p.pose(p);
        else {
          begin();
          mix(p.row, p.changing);
          if (p.changing < 1) mix(p.before, 1 - p.changing);
        }
        write(kind, live.image.data, 4 * column * bent);
        row = next = -++bent;
      } else {
        row = Math.floor(p.row);
        next = row + 1;
        part = p.row - row;
      }
      all[to] = p.x;
      all[to + 1] = p.y;
      all[to + 2] = p.z;
      all[to + 3] = p.yaw;
      all[to + 4] = row;
      all[to + 5] = next;
      all[to + 6] = part;
      all[to + 7] = p.scale * size;
      all[to + 8] = top;
      all[to + 9] = bottom;
      all[to + 10] = hair;
      all[to + 11] = who;
      all[to + 12] = p.present ?? 1;
      all[to + 13] = girth;
      all[to + 14] = coat;
    }
    if (bent) live.needsUpdate = true;
  }

  const kinds = 3 * cast.length, bucket = new Uint8Array(most), size = new Int32Array(kinds), start = new Int32Array(kinds);
  const corners = new Int32Array(kinds), offsets = new Int32Array(kinds), copies = new Int32Array(kinds);
  const clip = new T.Matrix4();
  let draws = 0;

  // who can be seen in this view, sorted by body and level of detail.
  function choose(camera, height) {
    const m = clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const { elements: lens } = camera.projectionMatrix, pixels = 0.875 * height * lens[5];
    // one and a half metres around the middle of a person.
    const wide = 1.5 * Math.hypot(lens[0], 1), tall = 1.5 * Math.hypot(lens[5], 1);
    size.fill(0);
    for (let i = 0; i < total; i++) {
      const at = 16 * i, x = all[at], y = all[at + 1] + 0.9, z = all[at + 2];
      const depth = m[3] * x + m[7] * y + m[11] * z + m[15];
      bucket[i] = 255;
      if (depth < -1.5 || Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) > depth + wide ||
          Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) > depth + tall) continue;
      const stands = pixels * all[at + 7] / Math.max(0.5, depth);
      bucket[i] = 3 * all[at + 11] + (stands > detail[0] ? 0 : stands > detail[1] ? 1 : 2);
      size[bucket[i]]++;
    }
    const data = rows.image.data;
    draws = 0;
    for (let k = 0, row = head; k < kinds; k++) {
      start[k] = row;
      if (!size[k]) continue;
      data[draws] = row;
      corners[draws] = counts[k];
      offsets[draws] = starts[k] * geometry.index.bytes;
      copies[draws++] = size[k];
      row += size[k];
    }
    for (let i = 0; i < total; i++) {
      if (bucket[i] === 255) continue;
      const to = 16 * start[bucket[i]]++;
      for (let k = 0; k < 15; k++) data[to + k] = all[16 * i + k];
    }
    rows.needsUpdate = true;
  }

  // three.js binds the shader and the buffers and draws nothing. all people follow in one call.
  mesh.onBeforeRender = (_, __, camera) => {
    if (stale) gather();
    stale = false;
    const target = renderer.getRenderTarget();
    choose(camera, target ? target.viewport.w : renderer.domElement.height);
  };
  mesh.onAfterRender = () => {
    if (!draws) return;
    const gl = renderer.getContext(), type = geometry.index.bytes === 2 ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT;
    if (many) many.multiDrawElementsInstancedWEBGL(gl.TRIANGLES, corners, 0, type, offsets, 0, copies, 0, draws);
    else {
      const program = renderer.properties.get(material).currentProgram.getUniforms();
      for (let i = 0; i < draws; i++) {
        program.setValue(gl, "lane", i);
        gl.drawElementsInstanced(gl.TRIANGLES, corners[i], type, offsets[i], copies[i]);
      }
    }
    for (let i = 0; i < draws; i++) renderer.info.update(corners[i], gl.TRIANGLES, copies[i]);
  };

  return {
    async load() {
      await load();
      await renderer.compileAsync(group, new T.PerspectiveCamera(), scene);
      mesh.visible = true;
    },
    join() {
      const list = { people: [], count: 0, draw(people, count) { list.people = people; list.count = count; stale = true; } };
      lists.add(list);
      return list;
    },
    leave(list) {
      lists.delete(list);
      stale = true;
    },
  };
}
