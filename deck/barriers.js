// fences, walls and hedges. every straight piece is a box, and the shader draws what its kind is made
// of. so all that stand around the player are one draw, and wires far away thin out by themselves.
import { cellDistance } from "./cells.js";
import { sendCrowd } from "./crowds.js";
import { lampMap, lampsAt } from "./lamps.js";
import { worldPoint } from "./lean.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";
import { lineCode, scanCode } from "./street-look.js";
import { scanned } from "./street-finish.js";
import { num, vec } from "./street-surface.js";
import * as T from "./three.js";

// metres from one side to the other, in the order that the life files count the kinds.
export const thick = { chain: 0.06, bars: 0.06, planks: 0.08, stone: 0.4, concrete: 0.24, brick: 0.24, hedge: 0.7 };
export const kinds = Object.keys(thick);

// the walls of a city: the share of the light that a stone sends back, its size, and the stone on top.
// a wall without a size has plaster.
const walls = {
  "toronto-drive": { stone: [0.3, 0.27, 0.225], size: [0.62, 0.24], cap: [0.4, 0.38, 0.34] },
  "midtown-drive": { stone: [0.16, 0.148, 0.132], size: [0.56, 0.3], cap: [0.27, 0.26, 0.24] },
  "sf-drive": { stone: [0.42, 0.39, 0.33], size: [0.7, 0.3], cap: [0.5, 0.48, 0.43] },
  "calgary-drive": { stone: [0.36, 0.28, 0.185], size: [0.6, 0.26], cap: [0.42, 0.37, 0.29] },
  "beirut-drive": { stone: [0.46, 0.35, 0.21], size: [0.46, 0.26], cap: [0.5, 0.43, 0.32] },
  "dubai-drive": { stone: [0.6, 0.53, 0.42], cap: [0.66, 0.61, 0.52] },
};
const reach = mobile ? 120 : 220, most = mobile ? 220 : 520, longest = 30;

const tones = ({ stone, size, cap }) => `
  // how much of the pixel is there, what it is made of, and how bare and how rough that is.
  float share = 1., bare = 0., rough = .92, kind = floor(fenceOf.x + .5), top = fenceOf.y - fenceAt.y;
  vec2 at = fenceOf.z > 1.5 ? fenceAt.zy : fenceOf.z > .5 ? fenceAt.xz : fenceAt.xy, px = fwidth(at) + 1e-4, tilt = vec2(0.);
  bool front = abs(fenceOf.z - 1.) > .5;
  if (kind < .5) {
    vec2 turned = vec2(at.x + at.y, at.x - at.y) * .7071 + 90., fine = fwidth(turned) + 1e-4;
    float wire = 1. - (1. - stripes(turned.x, .052, .0045, fine.x)) * (1. - stripes(turned.y, .052, .0045, fine.y));
    if (fenceOf.z < .5) share = max(wire, max(stripes(at.x + .03, 3., .06, px.x), stripe(top - .03, .045, px.y)));
    diffuseColor.rgb = vec3(.3, .315, .32);
    bare = .5; rough = .5;
  } else if (kind < 1.5) {
    float rail = max(stripe(at.y - .16, .045, px.y), stripe(top - .15, .045, px.y));
    if (fenceOf.z < .5) share = max(max(stripes(at.x, .125, .021, px.x), rail), stripes(at.x + .035, 2.5, .07, px.x));
    diffuseColor.rgb = vec3(.018, .021, .021);
    rough = .45;
  } else if (kind < 2.5) {
    float board = floor(at.x / .145), age = fract(sin(board * 12.99) * 437.58);
    diffuseColor.rgb = mix(vec3(.37, .25, .15), vec3(.31, .285, .25), .3 + .6 * age);
    diffuseColor.rgb *= .5 + scan(WEAR, vec2(at.x * 1.7 + board * .37, at.y * .16)).b;
    if (front) diffuseColor.rgb *= 1. - .85 * max(stripes(at.x, .145, .01, px.x), stripe(top - .1, .012, px.y));
  } else if (kind < 5.5) {
    vec3 grit = scan(kind < 3.5 ? WORN : CONCRETE, at / 1.9);
    float stain = scan(WEAR, vec2(at.x * .31, at.y * .07 + at.x * .02)).b - .5;
    tilt = (grit.rg - .5) * .7;
    if (kind < 3.5) {
      diffuseColor.rgb = ${vec(stone)} * (.62 + .76 * grit.b) * (1. + ${size ? ".5" : ".3"} * stain);
      ${size ? `vec2 cell = at / vec2(${num(size[0])}, ${num(size[1])});
      cell.x += .37 * floor(cell.y) + .3 * sin(floor(cell.y) * 2.4);
      float dice = fract(sin(dot(floor(cell), vec2(12.99, 78.23))) * 437.58);
      vec2 gap = (.5 - abs(fract(cell) - .5)) * vec2(${num(size[0])}, ${num(size[1])});
      float joint = 1. - smoothstep(.004, .016 + px.x, gap.x) * smoothstep(.004, .016 + px.y, gap.y);
      if (front) {
        diffuseColor.rgb *= (.74 + .52 * dice) * (1. - .55 * joint);
        tilt += (.5 - fract(cell)) * (1. - smoothstep(0., .04, gap)) * .5;
      }` : `if (front) diffuseColor.rgb *= 1. - .18 * joints(at.x + .2, 4., .03, px.x) - .18 * joints(at.x - .2, 4., .03, px.x);`}
      float cap = front ? 1. - smoothstep(.1, .1 + px.y, top) : 1.;
      diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .5 * (1. - smoothstep(.1, .19, top)) * float(front)), ${vec(cap)} * (.7 + .6 * grit.b), cap);
    } else if (kind < 4.5) {
      // rain draws its lines from the top, and the street throws dirt at the foot.
      float slab = fract(sin(floor(at.x / 2.4) * 12.99) * 437.58), washed = exp(-1.6 * max(top, 0.)), splashed = exp(-5. * at.y);
      diffuseColor.rgb = vec3(.35, .338, .305) * (.66 + .68 * grit.b);
      if (front) diffuseColor.rgb *= (.93 + .14 * slab) * (1. + (.2 + .6 * washed) * stain) * (1. - .16 * washed - .3 * splashed) * (1. - .55 * max(joints(at.x, 2.4, .018, px.x), joints(at.y - .02, 1.2, .008, px.y)));
    } else {
      float line = floor(at.y / .075), brick = at.x / .215 + .5 * mod(line, 2.), dice = fract(sin(dot(vec2(floor(brick), line), vec2(12.99, 78.23))) * 437.58);
      float mortar = max(stripes(at.y, .075, .01, px.y), stripes(at.x + .1075 * mod(line, 2.), .215, .01, px.x));
      diffuseColor.rgb = mix(vec3(.225, .085, .055) * (.6 + .8 * dice), vec3(.33, .31, .27), mortar) * (.6 + .8 * grit.b) * (1. + .5 * stain);
      if (front && top < .1) diffuseColor.rgb = vec3(.36, .34, .3) * (.7 + .6 * grit.b);
    }
  } else {
    // small leaves, dark between them. some reach over the edge.
    vec3 leaf = scan(WORN, at / 2.3), small = scan(WORN, at.yx / 1.1), lump = scan(WEAR, at / 5.1);
    float lit = leaf.b * .5 + small.b * .5 + (lump.b - .5) * .16;
    diffuseColor.rgb = mix(vec3(.014, .028, .008), vec3(.1, .16, .04), smoothstep(.3, .76, lit));
    tilt = (leaf.rg - .5) * 1.8 + (small.rg - .5) * 1.2;
    if (front) share = step(0., top + .12 * (lit - .56));
  }
  if (share < 1. && grain(gl_FragCoord.xy) >= share) discard;`;

function material() {
  const iron = new T.MeshStandardMaterial({ name: "barriers" });
  iron.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, scanned, lampMap);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        // the metres since the start of the line, the height and the kind.
        attribute vec3 made;
        varying vec3 fenceAt, fenceOf;
        varying vec2 fenceWay;`)
      .replace("#include <beginnormal_vertex>", `
        float long_ = length(instanceMatrix[0].xyz), wide_ = length(instanceMatrix[2].xyz);
        // before it is so far away, it goes into the ground.
        float grown = 1. - smoothstep(${num(0.84 * reach)}, ${num(0.97 * reach)}, distance(cameraPosition.xz, (instanceMatrix * vec4(position, 1.)).xz));
        // the leaves at the edge of a hedge stand above its top.
        if (made.z > 5.5 && normal.y > .5) grown -= .07 / made.y;
        vec3 transformed = position * vec3(1., grown, 1.);
        fenceAt = vec3(made.x + position.x * long_, position.y * made.y, position.z * wide_);
        fenceOf = vec3(made.z, made.y, abs(normal.y) + 2. * abs(normal.x));
        fenceWay = instanceMatrix[0].xz / long_;
        vec3 objectNormal = normal;`)
      .replace("#include <begin_vertex>", "");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 fenceAt, fenceOf;\nvarying vec2 fenceWay;\n${lampsAt}${scanCode}${lineCode}`)
      .replace("#include <map_fragment>", tones(walls[place.key]))
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = rough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = bare;")
      .replace("#include <normal_fragment_maps>", "normal = normalize(normal + mat3(viewMatrix) * (vec3(fenceWay.x, 0., fenceWay.y) * tilt.x + (front ? vec3(0., tilt.y, 0.) : vec3(-fenceWay.y, 0., fenceWay.x) * tilt.y)));\n#include <normal_fragment_maps>")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        // the leaves of a hedge look in every direction, so many of them see the lamp.
        if (lamplight > 0. && fenceOf.x > 5.5) {
          vec3 way, lamps = lampsAt(${worldPoint}, fenceAt.y, way);
          totalEmissiveRadiance += diffuseColor.rgb * leafUnderLamp * lamplight * lamps * (.5 + .7 * max(0., dot(normal * mat3(viewMatrix), way)));
        }`)
      .replace("#include <aomap_fragment>", `
        // the ground takes the sky from the foot of a wall.
        float skyward = mix(.5, 1., smoothstep(0., .7, fenceAt.y));
        reflectedLight.indirectDiffuse *= skyward;
        reflectedLight.indirectSpecular *= skyward;`);
  };
  return iron;
}

// a box without a floor, one metre long, high and wide.
function box() {
  const corners = [], normals = [], index = [];
  for (const [n, u, v] of [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]]]) {
    const first = corners.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [x, y, z] = n.map((c, k) => (c + u[k] * a + v[k] * b) / 2);
      corners.push(x + 0.5, y + 0.5, z);
      normals.push(...n);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { corners, normals, index };
}

// the straight pieces of a cell: where the box of each stands, and what it is made of. light falls through wires and
// bars, so they are apart from the others.
function straight({ start, x, z, kind, height, count }) {
  const solid = [], open = [];
  for (let i = 0; i < count; i++) for (let k = start[i] + 1, sum = 0; k < start[i + 1]; k++) {
    const dx = x[k] - x[k - 1], dz = z[k] - z[k - 1], all = Math.hypot(dx, dz), parts = Math.ceil(all / longest), long = all / parts;
    const u = dx / all, v = dz / all, wide = thick[kinds[kind[i]]];
    // a wall closes its corners. it stops a little short of the face of the next one.
    const over = kind[i] > 2 ? wide - 0.01 : 0, side = long + over;
    for (let n = 0; n < parts; n++, sum += long) (kind[i] < 2 ? open : solid).push({
      x: x[k - 1] + u * long * (n + 0.5), z: z[k - 1] + v * long * (n + 0.5), made: [sum - over / 2, height[i], kind[i]],
      matrix: [u * side, 0, v * side, 0, 0, height[i], 0, 0, -v * wide, 0, u * wide, 0, x[k - 1] + u * (long * n - over / 2), 0, z[k - 1] + v * (long * n - over / 2), 1],
    });
  }
  return [solid, open];
}

export function raiseBarriers(parent, life) {
  const { corners, normals, index } = box(), geometry = new T.BufferGeometry().setIndex(index), cells = new Map(), eye = new T.Vector2(Infinity, 0);
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  const made = new T.InstancedBufferAttribute(new Float32Array(most * 3), 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("made", made);
  const mesh = new T.InstancedMesh(geometry, material(), most);
  mesh.name = "barriers";
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  parent.add(mesh);
  // the solid ones are first, and only they have a shadow.
  let solid = 0, all = 0;
  mesh.onBeforeShadow = () => (mesh.count = solid);
  mesh.onAfterShadow = () => (mesh.count = all);
  life.use({
    add(cell) {
      if (!cell.barriers) return;
      cells.set(cell, straight(cell.barriers));
      eye.x = Infinity;
    },
    remove(cell) {
      if (cells.delete(cell)) eye.x = Infinity;
    },
  });
  function gather(range) {
    let count = 0;
    for (const part of [0, 1]) {
      for (const [{ x, z }, pieces] of cells) {
        if (cellDistance(x, z, eye.x, eye.y) > range) continue;
        for (const piece of pieces[part]) {
          if (Math.hypot(piece.x - eye.x, piece.z - eye.y) > range + longest / 2) continue;
          if (count === most) return false;
          mesh.instanceMatrix.array.set(piece.matrix, count * 16);
          made.array.set(piece.made, count++ * 3);
        }
      }
      if (!part) solid = count;
    }
    mesh.count = all = count;
    sendCrowd(mesh);
    made.clearUpdateRanges();
    made.addUpdateRange(0, count * 3);
    made.needsUpdate = true;
    return true;
  }
  return {
    follow({ x, z }) {
      if (Math.hypot(x - eye.x, z - eye.y) < 6) return;
      eye.set(x, z);
      // a place with more of them than there is room for shows the ones close by.
      for (let range = reach; range > 1 && !gather(range);) range *= 0.8;
    },
    // one piece, so that the shaders are ready before the first fence comes near.
    sample: () => Object.assign(new T.InstancedMesh(geometry, mesh.material, 1), { castShadow: true, receiveShadow: true }),
  };
}
