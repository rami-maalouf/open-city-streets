// real people, near and far, all drawn by one mesh, and their shade on the ground by another.
//
// a person costs the processor one row of numbers in each view. a body has three levels of
// detail, and each view chooses its own.
import * as T from "./three.js";
import { bending, bodySize, library, poseWidth } from "./bodies.js";
import { light } from "./air.js";
import { mobile } from "./mobile.js";
import { follow } from "./motion.js";
import { bodies } from "./people/cast.js";
import { write } from "./pose.js";
import { cast } from "./wardrobe.js";

// the largest numbers: people in one view, people with a pose of their own, and people who
// tell the picture how they move.
const most = mobile ? 320 : 640, close = 64, movers = mobile ? 40 : 90;
// how tall a person stands in a view, in pixels, before the next level takes over.
const detail = mobile ? [190, 40] : [150, 34];
// the first rows say where the people of each draw begin.
const head = 8;

const body = `
  int me = person(), zone = int(spot.w) & 7;
  vec4 cloth = texelFetch(rows, ivec2(2, me), 0), form = texelFetch(rows, ivec2(3, me), 0);
  vec3 point = spot.xyz * ${bodySize}, objectNormal = normal, stands;
  point.xz *= form.y;
  // a thick coat stands off the body.
  if (zone == 1) point += objectNormal * form.z;
  bend(me, point, objectNormal, stands);
  present = form.x;
  float paint = zone == 0 ? 0. : zone == 1 ? cloth.x : zone == 2 ? cloth.y : cloth.z;
  vec3 part = mod(floor(paint / vec3(1., 128., 16384.)), 128.) / 127.;
  other = exp2(-.5 * floor(paint / 2097152.));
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
  float share = print.a, cover = present;
  diffuseColor.rgb = print.rgb;
  if (dress.a >= 0.) {
    vec4 cloth = texture(pictures, vec3(print.xy, dress.a));
    diffuseColor.rgb = cloth.rgb;
    share = print.z > .5 ? 1. : 2. - 2. * cloth.a;
    // hair is a picture of strands. the frames add up, so each one draws a part of the edge.
    if (print.z > .5) cover *= smoothstep(.2, .75, cloth.a);
  }
  if (cover < 1. && cover <= grain(gl_FragCoord.xy)) discard;
  // new cloth keeps the folds and the shade of the old one. a shirt under a jacket keeps its own colour.
  if (dress.r >= 0.) {
    float old = luminance(diffuseColor.rgb);
    diffuseColor.rgb = mix(diffuseColor.rgb, dress.rgb * old, share * (1. - smoothstep(other, 1.6 * other, old)));
  }
`;

// a body laid flat on the ground along the sun. its depth comes from the plane of the ground
// and not from its triangles, so where two of them cover a pixel the second one is not
// nearer, and nothing gets dark twice.
const flatten = `
  vec3 transformed, upwards = vec3(0., 1., 0.);
  int me = person();
  bend(me, spot.xyz * ${bodySize}, upwards, transformed);
  float ground = texelFetch(rows, ivec2(0, me), 0).y + .006;
  transformed -= sun * max(0., transformed.y - ground) / sun.y;
  transformed.y = ground;
  lies = transformed;
  vec3 rise = viewMatrix[1].xyz;
  vec2 lens = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  float k = projectionMatrix[3][2] / (ground - cameraPosition.y);
  plane = vec3(k * rise.xy / lens, k * (dot(rise.xy / lens, projectionMatrix[2].xy) - rise.z) - projectionMatrix[2][2]);
`;
// what is left of the light on the ground when the sun is gone. the shade of a building
// holds no second one.
const darken = `
  gl_FragDepth = .5 + .5 * dot(plane, vec3(gl_FragCoord.xy * pixel - 1., 1.));
  float beyond = max(reachBeyond, smoothstep(145., 185., distance(lies.xz, reachCentre)));
  float open = (1. - beyond * (1. - roofReach(lies))) * cloudReach(lies);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow map = directionalLightShadows[0];
    open *= getShadow(directionalShadowMap[0], map.shadowMapSize, map.shadowIntensity, map.shadowBias, map.shadowRadius,
      sunLens * vec4(lies, 1.));
  #endif
  if (open < .02) discard;
  vec3 left = .15 * ambient(vec3(0., 1., 0.), lies), gone = .15 * sunlight * sun.y * open;
  gl_FragColor = vec4(air(left, lies) / air(left + gone, lies), 0.);
`;

// everybody in one scene. each owner of people, the street or a tram stop, joins with a list.
const crowds = new WeakMap();
export function crowdIn(scene, renderer) {
  if (!crowds.has(scene)) crowds.set(scene, createCrowd(scene, renderer));
  return crowds.get(scene);
}

function createCrowd(scene, renderer) {
  const { geometry, pictures, table, starts, counts, load } = library(renderer);
  const texels = (width, height) => new T.DataTexture(new Float32Array(4 * width * height), width, height, undefined, T.FloatType);
  const rows = texels(4, head + most), live = texels(poseWidth, close), pixel = new T.Vector2();
  const uniforms = {
    rows: { value: rows }, live: { value: live }, table: { value: table }, pictures: { value: pictures },
    lane: { value: 0 }, pixel: { value: pixel },
  };
  const many = renderer.extensions.get("WEBGL_multi_draw");

  // the shader of a material, with people instead of the points of its geometry.
  function people(material, name, changes) {
    if (many) {
      material.defines = { ...material.defines, MANY: "" };
      material.extensions = { multiDraw: true };
    }
    material.customProgramCacheKey = () => name;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      for (const [part, list] of Object.entries(changes))
        for (const [from, to] of list) shader[part] = shader[part].replace(from, () => to);
    };
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
  const varyings = "varying vec4 print;\nflat varying vec4 dress;\nflat varying float present, other;\n";
  const mesh = people(new T.MeshStandardMaterial({ side: T.DoubleSide }), "people", {
    vertexShader: [
      ["#include <common>", "#include <common>\n" + bending + varyings],
      ["#include <beginnormal_vertex>", body],
      ["#include <begin_vertex>", "vec3 transformed = stands;"],
    ],
    fragmentShader: [
      ["#include <common>", "#include <common>\nuniform sampler2DArray pictures;\n" + varyings],
      ["#include <map_fragment>", colour],
      ["#include <roughnessmap_fragment>", "float roughnessFactor = mix(.6, .9, share);"],
    ],
  });
  const lying = "varying highp vec3 lies;\nflat varying highp vec3 plane;\n";
  const shade = people(new T.ShadowMaterial({
    fog: false, side: T.DoubleSide, depthFunc: T.LessDepth, blending: T.CustomBlending,
    blendSrc: T.ZeroFactor, blendDst: T.SrcColorFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.SrcAlphaFactor,
  }), "people-shade", {
    vertexShader: [
      ["#include <common>", "#include <common>\nuniform highp vec3 sun;\n" + bending + lying],
      ["#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0., 1., 0.);"],
      ["#include <begin_vertex>", flatten],
    ],
    fragmentShader: [
      ["#include <common>", "#include <common>\nuniform highp vec2 pixel;\n" + lying],
      ["#include <shadowmask_pars_fragment>", ""],
      ["gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );", darken],
    ],
  });
  // before the glass, the smoke and everything else that lets light through.
  shade.renderOrder = -1;
  // three.js lets a thing with levels of detail choose them right before a view is drawn. the
  // numbers must be on the graphics card before that, because a texture that comes in the
  // middle of a picture has the card start that picture twice.
  const group = Object.assign(new T.Object3D(), {
    name: "pedestrians", visible: false, isLOD: true, autoUpdate: true,
    update(camera) {
      if (stale) gather();
      stale = false;
      const { width, height } = renderer.getRenderTarget() ?? renderer.domElement;
      pixel.set(2 / width, 2 / height);
      choose(camera, height);
      mesh.visible = shown.draws > 0;
      const { r, g } = light.sunlight.value;
      shade.visible = laid.draws > 0 && light.sun.value.y > 0.04 && r + g > 0.02;
    },
  });
  group.add(mesh, shade);
  // in the scene from the start, so that the lamps of the night find them there.
  scene.add(group);

  const lists = new Set();
  // sixteen numbers for each person, the same as their row in a view.
  const all = new Float32Array(16 * most), box = new T.Matrix4();
  let total = 0, stale = false, near = 3600;

  function add(p, sunk, yaw, row, next, part, size, top, bottom, hair, who, girth, coat) {
    const to = 16 * total++;
    all[to] = p.x;
    all[to + 1] = p.y - sunk;
    all[to + 2] = p.z;
    all[to + 3] = yaw;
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
  // copy everybody once for all views of a frame. who is close gets a pose of their own.
  function gather() {
    let bent = 0, boxes = 0, wanted = 0;
    total = 0;
    for (const { people, count, sunk, pose } of lists) for (let i = 0; i < count && total < most; i++) {
      const p = people[i], { who, top, bottom, hair, girth, coat } = p.clothes;
      const { kind, size } = bodies[cast[who]], yaw = p.fall?.yaw ?? p.yaw;
      let row = p.row, next = row, part = 0;
      if ((p.distance2 < 200 || p.changing < 1 || p.fall || p.reply) && bent < close) {
        pose(p);
        write(kind, live.image.data, 4 * poseWidth * bent);
        row = next = -++bent;
      } else {
        row = Math.floor(p.row);
        next = row + 1;
        part = p.row - row;
      }
      add(p, sunk, yaw, row, next, part, size, top, bottom, hair, who, girth, coat);
      // an umbrella bends like the body that holds it.
      const covered = p.umbrella && !p.fall;
      if (covered && total < most) add(p, sunk, yaw, row, next, part, size, p.umbrella, 0, 0, cast.length + (kind === "men" ? 0 : 1), 1, 0);
      if (p.distance2 > near) continue;
      wanted++;
      if (boxes++ < movers) follow(p, box.makeRotationY(yaw).setPosition(p.x, p.y - sunk, p.z), middle, p.fall ? wide : covered ? high : slim);
    }
    // in a dense crowd only the nearest ones find room.
    near = Math.min(3600, Math.max(25, near * (wanted > movers ? 0.9 : 1.03)));
    if (bent) send(live);
  }
  function send(texture) {
    texture.needsUpdate = true;
    renderer.initTexture(texture);
  }

  // three levels of each body and of the two umbrellas, and last the far ones again without a shade.
  const sorts = cast.length + 2, bare = 3 * sorts, kinds = 4 * sorts, bucket = new Uint8Array(most), size = new Int32Array(kinds), start = new Int32Array(kinds);
  const sizes = () => ({ corners: new Int32Array(kinds), offsets: new Int32Array(kinds), draws: 0 });
  const shown = sizes(), laid = sizes(), copies = new Int32Array(kinds), clip = new T.Matrix4();

  // who can be seen in this view, sorted by body and level of detail.
  function choose(camera, height) {
    const m = clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const { elements: lens } = camera.projectionMatrix, pixels = 0.875 * height * lens[5];
    // two metres around the middle of a person, for the shade beside them too.
    const wide = 2 * Math.hypot(lens[0], 1), tall = 2 * Math.hypot(lens[5], 1), eye = camera.matrixWorld.elements[13];
    size.fill(0);
    for (let i = 0; i < total; i++) {
      const at = 16 * i, x = all[at], y = all[at + 1] + 0.9, z = all[at + 2];
      const depth = m[3] * x + m[7] * y + m[11] * z + m[15];
      bucket[i] = 255;
      if (depth < -2 || Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) > depth + wide ||
          Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) > depth + tall) continue;
      const near = Math.max(0.5, depth), stands = pixels * all[at + 7] / near, who = all[at + 11];
      // seen from the street, a shade far away is thinner than a line.
      bucket[i] = stands > detail[0] ? 3 * who : stands > detail[1] ? 3 * who + 1 : stands * (eye - y) > 4 * near ? 3 * who + 2 : bare + who;
      size[bucket[i]]++;
    }
    const data = rows.image.data, { bytes } = geometry.index;
    let draws = 0;
    const put = (list, level) => {
      list.corners[draws] = counts[level];
      list.offsets[draws] = starts[level] * bytes;
      list.draws = draws + 1;
    };
    shown.draws = laid.draws = 0;
    for (let k = 0, row = head; k < kinds; k++) {
      start[k] = row;
      if (!size[k]) continue;
      put(shown, k < bare ? k : 3 * (k - bare) + 2);
      // the shade of a body needs less detail than the body.
      if (k < bare) put(laid, k % 3 < 2 ? k + 1 : k);
      data[draws] = row;
      copies[draws++] = size[k];
      row += size[k];
    }
    for (let i = 0; i < total; i++) {
      if (bucket[i] === 255) continue;
      const to = 16 * start[bucket[i]]++;
      for (let k = 0; k < 15; k++) data[to + k] = all[16 * i + k];
      // far away one pose is enough. nobody sees the step to the next one.
      if (bucket[i] < bare && bucket[i] % 3 < 2) continue;
      if (data[to + 6] > 0.5) data[to + 4] = data[to + 5];
      data[to + 6] = 0;
    }
    if (draws) send(rows);
  }

  // three.js binds the shader and the buffers and draws nothing. all people follow in one call.
  function draw({ corners, offsets, draws }, { material }) {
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
  }
  mesh.onAfterRender = () => draw(shown, mesh);
  shade.onAfterRender = () => draw(laid, shade);
  // its numbers change with every view.
  shade.onBeforeRender = () => (shade.material.uniformsNeedUpdate = true);

  return {
    async load() {
      await load();
      group.visible = true;
    },
    // pose bends the skeleton of a person of this list.
    join(pose) {
      // sunk is how many metres this list is below the street, see past.js.
      const list = { people: [], count: 0, sunk: 0, pose, draw(people, count) { list.people = people; list.count = count; stale = true; } };
      lists.add(list);
      return list;
    },
    leave(list) {
      lists.delete(list);
      stale = true;
    },
  };
}
const middle = [0, 0.9, 0], slim = [0.45, 0.95, 0.45], high = [0.65, 1.2, 0.65], wide = [1.1, 1, 1.1];
