// one sampled surface drives road users, traffic and every beam of the crossing.
import * as T from "./three.js";
import { sunlight } from "./time.js";
import { necklace } from "./east-bay-parks.js";
import { bayLandmarks } from "./bay-landmarks.js";
import { strands } from "./strands.js";
import { lineCode } from "./street-look.js";
import { airside } from "./street-finish.js";

const lerp = (a, b, t) => a + (b - a) * t;
const amber = 0xffd699,
  red = 0xc23a25,
  steel = 0x89979c,
  light = 0xd9e0e1,
  slate = 0x4c5a63,
  concrete = 0xbcbab4;
const tones = { asphalt: 0x5a5856, white: 0xf4f1e6, yellow: 0xf0b429 };
const up = new T.Vector3(0, 1, 0);

function frame(a, b) {
  const d = b.clone().sub(a),
    length = Math.hypot(d.x, d.z);
  const right = new T.Vector3(-d.z / length, 0, d.x / length);
  return (t, side = 0, h = 0) => a.clone().lerp(b, t).addScaledVector(right, side).addScaledVector(up, h);
}

// a beam is made of plates with a seam between them. each took its paint a little differently, dust lies on
// what looks up, and the rain draws it down the sides.
function paint(shader) {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 beamAt, beamFace, beamPlace;")
    .replace("#include <begin_vertex>", `#include <begin_vertex>
      #ifdef USE_INSTANCING
        beamAt = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        beamFace = abs(normal);
        beamPlace = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
      #endif`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>
      varying vec3 beamAt, beamFace, beamPlace;
      ${lineCode}
      float dice(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 437.58); }
      float cloud(vec2 p) {
        vec2 i = floor(p), f = smoothstep(0., 1., fract(p));
        return mix(mix(dice(i), dice(i + vec2(1., 0.)), f.x), mix(dice(i + vec2(0., 1.)), dice(i + 1.), f.x), f.y);
      }`)
    .replace("#include <color_fragment>", `#include <color_fragment>
      vec2 at = beamFace.x > .5 ? beamAt.yz : beamFace.y > .5 ? beamAt.xz : beamAt.xy, px = fwidth(at) + 1e-4;
      float up = normalize(cross(dFdx(beamPlace), dFdy(beamPlace))).y, across = beamPlace.x + beamPlace.z;
      float plate = dice(floor(vec2(at.x / 2.7 + 50., at.y / 3.6 + 50.)));
      float rain = cloud(vec2(across * 1.9, beamPlace.y * .055)) * .6 + cloud(vec2(across * .23, beamPlace.y * .021)) * .4;
      diffuseColor.rgb *= (.88 + .2 * plate) * mix(1.14, .72, rain * (1. - abs(up)));
      diffuseColor.rgb *= 1. - .4 * max(joints(at.y, 3.6, .07, px.y), joints(at.x, 2.7, .05, px.x));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.34))) + .05, .22 * max(up, 0.));`);
}

// group repeated members into a small set of instanced draws per crossing.
function construction(scene, name) {
  const layers = [[], [], []],
    group = new T.Group();
  group.name = name;
  const dummy = new T.Object3D(),
    axis = new T.Vector3(0, 0, 1),
    spin = new T.Quaternion();
  // a member that stands upright has no direction of its own. turn is the direction of its bridge.
  const add = (a, b, w, h, color, layer = 0, turn = 0) => {
    const delta = b.clone().sub(a),
      length = delta.length();
    if (length < 0.001) return;
    dummy.position.lerpVectors(a, b, 0.5);
    dummy.scale.set(w, h, length);
    if (Math.abs(delta.y) < length * 0.995)
      dummy.rotation.set(-Math.asin(delta.y / length), Math.atan2(delta.x, delta.z), 0, "YXZ");
    else dummy.quaternion.setFromUnitVectors(axis, delta.normalize()).premultiply(spin.setFromAxisAngle(up, turn));
    dummy.updateMatrix();
    layers[layer].push([dummy.matrix.clone(), color]);
  };
  const road = (a, b, w, h, color) => add(a, b, w, h, color, 1);
  // the ropes that carry the deck, by colour.
  const ropes = new Map();
  const rope = (a, b, wide, color) => {
    if (!ropes.has(color)) ropes.set(color, []);
    ropes.get(color).push(...a.toArray(), ...b.toArray(), wide, 0);
  };
  // a deck and its lines wear the look of a runway. one mesh holds all that has the same colour.
  const flats = { asphalt: [], white: [], yellow: [] };
  // lean lifts the right edge by so many metres and lowers the left one.
  const flat = (name, a, b, w, lean = 0) => {
    const side = new T.Vector3(a.z - b.z, 0, b.x - a.x).setLength(w / 2).setY(lean);
    const [p, q, r, s] = [a.clone().sub(side), a.clone().add(side), b.clone().add(side), b.clone().sub(side)];
    for (const { x, y, z } of [p, q, r, p, r, s]) flats[name].push(x, y, z);
  };
  const lamp = (a, b, w, h, color = amber) => add(a, b, w, h, color, 2);
  const geometry = new T.BoxGeometry();
  const materials = [
    new T.MeshStandardMaterial({ roughness: 0.66, metalness: 0.08 }),
    new T.MeshStandardMaterial({ roughness: 0.94 }),
    new T.MeshBasicMaterial({ toneMapped: false }),
  ];
  materials[0].onBeforeCompile = paint;
  return {
    add,
    road,
    rope,
    flat,
    lamp,
    group,
    finish() {
      for (const [name, points] of Object.entries(flats)) {
        if (!points.length) continue;
        const sheet = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(points, 3));
        sheet.computeVertexNormals();
        const lift = name === "asphalt" ? 1 : 2;
        const material = new T.MeshStandardMaterial({
          name, color: tones[name], roughness: 0.77, vertexColors: true, onBeforeCompile: airside[name],
          polygonOffset: true, polygonOffsetFactor: -lift, polygonOffsetUnits: -4 * lift,
        });
        const mesh = new T.Mesh(sheet, material);
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      layers.forEach((entries, i) => {
        // a mesh without boxes shows nothing, but its first frame would wait for a shader of its own.
        if (!entries.length) return;
        const mesh = new T.InstancedMesh(geometry, materials[i], entries.length);
        const tint = new T.Color();
        for (let j = 0; j < entries.length; j++) {
          mesh.setMatrixAt(j, entries[j][0]);
          mesh.setColorAt(j, tint.setHex(entries[j][1]));
        }
        mesh.receiveShadow = i !== 2;
        mesh.computeBoundingSphere();
        group.add(mesh);
        entries.length = 0;
      });
      for (const [color, rows] of ropes) group.add(strands("ropes", Float32Array.from(rows), { color }));
      scene.add(group);
    },
    update(night) {
      materials[2].color.setScalar(0.52 + night * 2.6);
    },
    dispose() {
      group.removeFromParent();
      for (const m of group.children)
        if (m.isInstancedMesh) m.dispose();
        else {
          m.geometry.dispose();
          m.material.dispose();
        }
      geometry.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

// the deck lies a hand higher than the street, so a wedge leads up to it at either end.
function ramp(batch, end, back, w) {
  const foot = end.clone().sub(back).setY(0).setLength(2.4).add(end);
  batch.flat("asphalt", foot.setY(end.y - 0.112), end, w);
}

// the two directions of the golden gate run a little apart near its ends, but the deck is one. so asphalt closes it
// wherever they do not touch, from the edge of this direction to the edge of the other one.
function median(batch, field, other) {
  const beside = (end, edge) => {
    let gap = Infinity,
      rise = 0;
    for (const { a, b } of other) {
      const x = b.x - a.x,
        z = b.z - a.z,
        t = Math.min(1, Math.max(0, ((end.x - a.x) * x + (end.z - a.z) * z) / (x * x + z * z))),
        away = Math.hypot(end.x - a.x - t * x, end.z - a.z - t * z) - 2 * edge;
      if (away < gap) [gap, rise] = [away, lerp(a.y, b.y, t) - end.y];
    }
    return [gap, rise];
  };
  for (const { a, b, width } of field) {
    const edge = width + 0.08,
      ends = [beside(a, edge), beside(b, edge)],
      gap = Math.max(ends[0][0], ends[1][0]);
    if (gap < 0) continue;
    const at = frame(a, b),
      [from, to] = ends.map(([wide, rise], t) => at(t, -edge - wide / 2, 0.124 + rise / 2));
    batch.flat("asphalt", from, to, gap + 0.2, (ends[0][1] + ends[1][1]) / -4);
    if (a === field[0].a) ramp(batch, from, to, gap + 0.2);
    if (b === field.at(-1).b) ramp(batch, to, from, gap + 0.2);
  }
}

function roadway(batch, section, chainage) {
  const { add, road, flat, lamp } = batch,
    { a, b, width, lane } = section;
  const gate = lane < 3,
    len = a.distanceTo(b),
    at = frame(a, b),
    extension = Math.min(0.11, 0.096 / len);
  const barrier = gate ? red : light,
    lines = gate ? 3 : 5;
  const tunnel = !gate && a.z < -2650 && a.z > -2890;
  const separate = !gate && a.z < -3170;
  // edge thickness is visible from below. the two decks of the west span
  // share their structural truss but have independent traffic surfaces.
  road(at(-extension, 0, -0.44), at(1 + extension, 0, -0.44), 2 * width + 0.16, 1.12, 0x42464b);
  flat("asphalt", at(-extension, 0, 0.124), at(1 + extension, 0, 0.124), 2 * width + 0.16);
  for (const sign of [-1, 1]) {
    const side = gate && sign < 0 ? -4.29 : sign * (width - 0.16);
    if (gate && sign === -1) {
      add(at(0, side, 0.36), at(1, side, 0.36), 0.32, 0.57, concrete);
    } else {
      add(at(0, side, 0.4), at(1, side, 0.4), 0.34, 0.66, barrier);
      for (const y of [0.85, 1.15]) add(at(0, side, y), at(1, side, y), 0.11, 0.1, barrier);
      for (let step = 0; step < len; step += 3.4)
        add(at(step / len, side, 0.66), at(step / len, side, 1.18), 0.09, 0.09, barrier);
    }
    flat(sign < 0 ? "yellow" : "white", at(0, side - sign * 0.35, 0.13), at(1, side - sign * 0.35, 0.13), 0.14);
    if (tunnel) {
      add(at(0, side, 3.62), at(1, side, 3.62), 0.36, 7.5, concrete);
      lamp(at(0, side * 0.93, 5.97), at(0.6, side * 0.93, 5.97), 0.18, 0.14);
    }
  }
  if (tunnel) add(at(0, 0, 7.2), at(1, 0, 7.2), width * 2, 0.64, concrete);
  for (let x = 1; x < lines; x++) {
    const q = ((2 * x) / lines - 1) * (width - 0.41);
    for (let m = Math.floor(chainage / 11) * 11; m < chainage + len; m += 11) {
      const t = Math.max(0, (m - chainage) / len),
        u = Math.min(1, (m + 4.1 - chainage) / len);
      if (u > t) flat("white", at(t, q, 0.13), at(u, q, 0.13), 0.136);
    }
  }
  const pole = gate ? red : steel;
  const s = (Math.ceil(chainage / 46) * 46 - chainage) / len;
  if (s < 1 && !tunnel && (lane !== 3 || separate)) {
    const post = width - 0.08;
    add(at(s, post, 0.7), at(s, post, 8.2), 0.16, 0.16, pole);
    add(at(s, post, 8.2), at(s, post - 0.9, 9.15), 0.14, 0.14, pole);
    add(at(s, post - 0.9, 9.15), at(s, post - 2.2, 9.15), 0.12, 0.12, pole);
    lamp(at(s, post - 2.2, 9), at(s, post - 3.1, 9), 0.45, 0.17);
  }
  if (gate) {
    road(at(0, width + 1.3, -0.18), at(1, width + 1.3, -0.18), 2.7, 0.68, concrete);
    for (const y of [0.56, 1.3]) add(at(0, width + 2.55, y), at(1, width + 2.55, y), 0.14, 0.13, red);
    for (let t = 0; t < 1; t += 2.4 / len)
      add(at(t, width + 2.55, 0.1), at(t, width + 2.55, 1.3), 0.085, 0.09, red);
  }
  // on the west span the two mapped centrelines are about 3.4 m apart.
  // place the truss outside the full width of both sets of traffic.
  const sides = gate ? [width + 1.9] : [-width - 3.9, width + 0.28];
  if (lane === 4 && a.z < -740 && a.z > -2930 && !tunnel) {
    road(at(-extension, -width - 1.84, -0.5), at(1 + extension, -width - 1.84, -0.5), 3.8, 1, steel);
  }
  if (lane === 3 && !tunnel && a.z < -740 && a.z > -2930) {
    add(at(0, -width - 3.6, 8.47), at(0, width + 0.3, 8.47), 0.5, 0.96, steel);
    for (const q of [-6.8, 6.8]) {
      add(at(0, q, 8.28), at(1, q, 8.28), 0.36, 0.7, slate);
      lamp(at(0.1, q, 7.9), at(0.33, q, 7.9), 0.35, 0.12);
    }
  }
  // the first piece lies on the ground, so its truss would come out of the street.
  if ((gate && chainage > 0) || (lane === 4 && a.z < -740 && a.z > -2930 && !tunnel))
    for (const q of sides) {
      const h = gate ? 7.6 : 10.1,
        tone = gate ? red : steel;
      add(at(0, q, -h), at(1, q, -h), 0.62, 0.63, tone);
      add(at(0, q, -h), at(0, q, 0), 0.49, 0.48, tone);
      add(at(0, q, -h), at(0.5, q, -0.5), 0.33, 0.38, tone);
      add(at(0.5, q, -0.5), at(1, q, -h), 0.33, 0.38, tone);
    }
  if (
    ((separate && a.z < -3800) || (gate && a.x < -3580)) &&
    Math.floor((chainage + len) / 87) > Math.floor(chainage / 87)
  ) {
    const q = at(0, 0, -1);
    add(q, new T.Vector3(q.x, -4, q.z), 4.7, 7, concrete);
    add(at(0, -width, -1.35), at(0, width, -1.35), 4.5, 1.8, concrete);
  }
  return chainage + len;
}

// the golden gate in metres above the water: where each part of a leg begins and ends, how far it reaches along the
// bridge and across it, and the top and the height of the strut that ends it. openstreetmap has the heights.
const stages = [
  [21, 74, 16.4, 10, 52, 4.6],
  [74, 123, 14.2, 8.8, 122, 10.4],
  [123, 162, 12, 7.6, 161, 9.4],
  [162, 195, 10, 6.4, 193.5, 8.4],
  [195, 225, 8.4, 5.4, 223, 7.4],
];

// a leg is a bundle of cells. its corners step in, and it loses some of them at every strut.
function gateTower(add, pt, deck, fender) {
  const upright = (m, q, low, high, long, wide, color = red) => add(pt(m, q, low), pt(m, q, high), long, wide, color);
  for (const side of [-1, 1]) {
    upright(0, side * 15.7, 13, 20.4, 18.6, 7.4);
    upright(0, side * 15.7, 13, 20.4, 12, 12.2);
    upright(0, side * 15.7, 20, 21.4, 17.4, 10.8);
  }
  stages.forEach(([low, high, long, wide, top, tall], n) => {
    const q = 15.7 - 0.35 * n,
      half = q - wide / 2 + 0.4,
      deep = long * 0.36,
      middle = top - tall / 2;
    for (const side of [-1, 1]) {
      upright(0, side * q, low, high, long, wide * 0.62);
      upright(0, side * q, low, high - 0.2, long * 0.84, wide * 0.84);
      upright(0, side * q, low, high - 0.4, long * 0.62, wide);
      upright(0, side * q, high - 1.7, high - 0.6, long * 0.84 + 0.7, wide * 0.84 + 0.7);
      upright(0, side * q, high - 1.7, high - 0.7, long * 0.62 + 0.5, wide + 0.6);
    }
    const strut = (y, w, h, from = -half, to = half, m = 0) => add(pt(m, from, y), pt(m, to, y), w, h, red);
    strut(middle, deep, tall);
    if (n === 0) {
      strut(24.4, deep, 3.4);
      strut(deck - 10, deep, 4);
      // two crosses hold the legs below the road, in front and behind.
      for (const m of [-long * 0.27, long * 0.27])
        for (const [lo, hi] of [[26, 47.4], [52, deck - 11.5]])
          for (const side of [-1, 1]) add(pt(m, -side * half, lo), pt(m, side * half, hi), 1.3, 1.7, red);
      return;
    }
    for (const side of [-1, 1]) {
      strut(middle + side * (tall / 2 - 0.45), deep + 1.1, 0.9);
      // steps lead from the leg to the strut above the road.
      for (const k of [0, 1, 2])
        strut(middle - tall / 2 - 0.7 - 1.4 * k, deep * (0.94 - 0.1 * k), 1.4, side * half, side * (half - 4.4 + 1.35 * k));
      for (let k = -5; k <= 5; k++)
        upright((side * deep) / 2, k * half * 0.165, middle - tall / 2 + 1.3, middle + tall / 2 - 1.3, 0.8, half * 0.075);
    }
  });
  upright(0, 0, -4, 8.5, 23, 47, concrete);
  upright(0, 0, 8.5, 13.1, 20, 43, concrete);
  // the ring that keeps ships away from the southern tower.
  const round = (k) => pt(27 * Math.cos((k * Math.PI) / 14), 47 * Math.sin((k * Math.PI) / 14), 0.2);
  if (fender) for (let k = 0; k < 28; k++) add(round(k), round(k + 1.06), 3.4, 8.6, concrete);
  for (const side of [-1, 1]) upright(0, side * 13.9, 225, 228.4, 7.4, 3.2);
}

// a pair of concrete pylons beside the road. they step in twice above it.
function pylons(add, road, along) {
  const across = new T.Vector3(-along.z, 0, along.x),
    turn = Math.atan2(-along.z, along.x);
  for (const side of [-1, 1]) {
    const at = (y) => road.clone().addScaledVector(across, side * 15.4).setY(y),
      part = (low, high, long, wide) => add(at(low), at(high), long, wide, concrete, 0, turn);
    part(-4, road.y + 5.4, 12.4, 7);
    part(road.y + 5.4, road.y + 10.6, 9.6, 5.4);
    part(road.y + 10.6, road.y + 13.4, 5, 5);
  }
}

// the arch that carries the road over the old fort at the southern end, and the lattice that stands on it.
function fortArch(add, from, to) {
  const panels = 12,
    at = frame(from.clone().setY(0), to.clone().setY(0)),
    floor = (t) => lerp(from.y, to.y, t) - 8,
    arch = (t, deep = 0) => 6 + (36 - deep) * (1 - (2 * t - 1) ** 2);
  for (let i = 0; i <= panels; i++) {
    const t = i / panels,
      next = (i + 1) / panels,
      half = lerp(arch(t), floor(t), 0.5);
    for (const q of [-13.6, 13.6]) {
      const pt = (t, y) => at(t, q).setY(y);
      add(pt(t, arch(t)), pt(t, floor(t)), 0.9, 0.9, red);
      if (i === panels) continue;
      add(pt(t, arch(t)), pt(next, arch(next)), 1.2, 1.4, red);
      add(pt(t, arch(t, 6)), pt(next, arch(next, 6)), 1.2, 1.4, red);
      add(pt(t, arch(t, 6)), pt(next, arch(next)), 0.6, 0.6, red);
      add(pt(t, half), pt(next, lerp(arch(next), floor(next), 0.5)), 0.6, 0.6, red);
      add(pt(t, floor(t)), pt(next, lerp(arch(next), floor(next), 0.5)), 0.5, 0.5, red);
      add(pt(t, half), pt(next, arch(next)), 0.5, 0.5, red);
    }
    for (const y of [arch(t), arch(t, 6), half]) add(at(t, -13.6).setY(y), at(t, 13.6).setY(y), 0.7, 0.7, red);
    if (i % 2) add(at(t, -13.6).setY(arch(t)), at(t, 13.6).setY(floor(t)), 0.6, 0.6, red);
    else add(at(t, 13.6).setY(arch(t)), at(t, -13.6).setY(floor(t)), 0.6, 0.6, red);
  }
}

function bayTower(add, pt, deck, top) {
  const width = 13.1;
  for (const side of [-1, 1]) {
    const q = side * (width + 2.1);
    add(pt(0, q, -4), pt(0, q, 7), 19, 21, concrete);
    for (let n = 0; n < 5; n++) {
      const lo = 7 + ((top - 7) * n) / 5,
        hi = 7 + ((top - 7) * (n + 1)) / 5,
        w = 6.5 - n * 0.58;
      add(pt(0, q, lo), pt(0, q, hi), w, w + 1.2, steel);
      for (const k of [-1, 1])
        add(pt(k * (w + 1.2) * 0.49, q, lo), pt(k * (w + 1.2) * 0.49, q, hi), 1.25, w * 0.67, light);
    }
  }
  for (const h of [9, deck - 16, deck + 24, lerp(deck, top, 0.46), lerp(deck, top, 0.72), top - 8]) {
    add(pt(0, -width, h), pt(0, width, h), 5.4, 3.9, steel);
    add(pt(0, -width, h + 2.2), pt(0, width, h + 2.2), 5.7, 0.55, slate);
  }
  for (let k = 0; k < 3; k++)
    for (const s of [-1, 1]) {
      const y = deck + 24 + ((top - deck - 32) * k) / 3;
      add(pt(0, -s * width, y), pt(0, s * width, y + (top - deck - 32) / 3), 1.42, 1.38, steel);
    }
}

function suspension(batch, from, to, sideSpan, top, gate, center) {
  const { lamp } = batch;
  const span = Math.hypot(to.x - from.x, to.z - from.z),
    at = frame(from, to);
  const width = gate ? 13.6 : 13.1,
    shade = gate ? red : steel,
    turn = Math.atan2(from.z - to.z, to.x - from.x);
  const add = (a, b, w, h, color) => batch.add(a, b, w, h, color, 0, turn);
  const pt = (m, q, y) => at(m / span, q).setY(y);
  for (const m of [0, span]) {
    const deck = at(m / span).y,
      near = (along, q, y) => pt(m + along, q, y);
    if (gate) gateTower(add, near, deck, m === 0);
    else bayTower(add, near, deck, top);
    const high = gate ? top + 3.4 : top,
      beside = width + (gate ? 0.3 : 2.1);
    for (const q of [-beside, beside]) lamp(near(0, q, high), near(0, q, high + 1.7), 1.16, 1.16, 0xff4533);
  }
  for (const side of [-1, 1]) {
    const q = side * width;
    for (const [start, end] of [
      [-sideSpan, 0],
      [0, span],
      [span, span + sideSpan],
    ]) {
      const count = Math.round((end - start) / 14.9);
      let last;
      for (let i = 0; i <= count; i++) {
        const t = i / count,
          m = lerp(start, end, t);
        const curve = start === 0 ? (2 * t - 1) ** 2 : start < 0 ? t ** 1.75 : (1 - t) ** 1.75;
        const offset = at(m / span, q).sub(at(m / span));
        const foot = center(at(m / span)).add(offset);
        const cable = foot.clone().setY(lerp(foot.y + (start === 0 ? 12 : 2), top - 2, curve));
        if (last) batch.rope(last, cable, gate ? 0.92 : 0.76, shade);
        if (i > 0 && i < count) batch.rope(foot.addScaledVector(up, -4), cable, 0.24, shade);
        last = cable;
      }
    }
  }
}

// use the same sampled alignment and grade as the tyres. the cable side spans
// follow bends on the approaches and the main towers straddle both roadways.
function station(lane, axis, value) {
  const section = lane.find(({ a, b }) => (value - a[axis]) * (value - b[axis]) <= 0);
  if (!section) throw Error("bridge member lies beyond the roadway");
  const { a, b } = section;
  return a.clone().lerp(b, (value - a[axis]) / (b[axis] - a[axis]));
}

function architecture(gold, bay, lanes) {
  const p = (x, y, z) => new T.Vector3(x, y, z);
  const golden = ({ x }) => station(lanes[1], "x", x).lerp(station(lanes[2], "x", x), 0.5);
  // openstreetmap has the place of each tower and each pylon of the golden gate.
  suspension(gold, golden({ x: -2224 }), golden({ x: -3500 }), 341, 225, true, golden);
  for (const x of [-1770, -1884, -3843, -3942])
    pylons(gold.add, golden({ x }), golden({ x: x - 5 }).sub(golden({ x: x + 5 })).setY(0).normalize());
  fortArch(gold.add, golden({ x: -1776 }), golden({ x: -1878 }));
  const west = ({ z }) => {
    const top = station(lanes[4], "z", z);
    const lower = station(lanes[3], "z", z);
    return top.clone().lerp(lower, 0.5).setY(top.y);
  };
  const tower = (s) => west({ z: -583 - (2035 * s) / 3143 });
  for (const s of [665, 2076]) suspension(bay, tower(s), tower(s + 704), 337, 158, false, west);
  const anchor = tower(1720);
  bay.add(anchor.clone().setY(-5), anchor.clone().setY(anchor.y - 13), 29, 34, concrete);
  // the east span has a single white mast between the parallel viaducts.
  const mast = west({ z: -3501 }).setY(0);
  for (const side of [-1, 1]) {
    const foot = mast.clone().add(p(side * 6, 0, 0)),
      tip = mast.clone().add(p(side * 1.6, 160, 0));
    bay.add(foot, tip, 6.2, 6.2, light);
    bay.lamp(tip, tip.clone().add(p(0, 2, 0)), 1, 1, 0xff5233);
    for (const dir of [-1, 1]) {
      let last = tip;
      const count = dir === 1 ? 14 : 26;
      for (let i = 1; i <= count; i++) {
        const t = i / count;
        const m = dir * t * (dir === 1 ? 174 : 385);
        const base = station(lanes[side > 0 ? 3 : 4], "z", mast.z + m * 0.83);
        base.x += side * 12.4;
        const cable = base.clone().lerp(tip, (1 - t) ** 1.6);
        bay.add(last, cable, 0.86, 0.86, light);
        if (i < count) bay.add(base, cable, 0.16, 0.16, light);
        last = cable;
      }
    }
  }
}

export async function bridges({ scene, data, height, signal, roads, pace }) {
  const response = await fetch(new URL("bridges.bin", import.meta.url), { signal });
  if (!response.ok) throw Error("Missing bay bridge profiles");
  const bytes = new Float32Array(await response.arrayBuffer());
  const gold = construction(scene, "Golden Gate Bridge"),
    bay = construction(scene, "San Francisco–Oakland Bay Bridge");
  // the upper approach meets grade over the same street as the lower
  // approach. cut away only the overlapping lip for a car entering underneath.
  const lip = construction(scene, "West approach");
  const sections = new Map(),
    lanes = [[], [], [], [], []];
  for (let j = 0; j < bytes.length; j += 12) {
    const [x, z, y, u, v, h, width, lane, r, k, i, count] = bytes.subarray(j, j + 12);
    const s = { a: new T.Vector3(x, y, z), b: new T.Vector3(u, h, v), width, lane, r, k, i, count };
    const key = r * 65536 + k;
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(s);
    lanes[lane].push(s);
  }
  for (let id = 1; id <= 4; id++) {
    const field = lanes[id];
    field.sort((a, b) =>
      id <= 2 ? (a.a.x - b.a.x) * (id === 1 ? -1 : 1) : (a.a.z - b.a.z) * (id === 3 ? -1 : 1),
    );
    let chainage = 0;
    for (const s of field) {
      const batch = id <= 2 ? gold : id === 4 && s.a.z > -740 ? lip : bay;
      chainage = roadway(batch, s, chainage);
      const top = (end) => end.clone().setY(end.y + 0.124);
      if (s === field[0]) ramp(batch, top(s.a), s.b, 2 * s.width + 0.16);
      if (s === field.at(-1)) ramp(batch, top(s.b), s.a, 2 * s.width + 0.16);
      await pace.rest();
    }
  }
  median(gold, lanes[1], lanes[2]);
  let lake;
  const sites = construction(scene, "Landmarks of the bay");
  bayLandmarks(sites, height);
  await pace.rest();
  architecture(gold, bay, lanes);
  for (const part of [sites, lip, gold, bay]) {
    await pace.rest();
    part.finish();
  }
  function rise(r, k, t, x, z) {
    const span = sections.get(r * 65536 + k);
    if (!span) return;
    const scaled = t * span.length;
    const index = Math.min(span.length - 1, Math.floor(scaled));
    const { a, b } = span[index],
      f = scaled - index;
    return lerp(a.y, b.y, f) - height(x ?? lerp(a.x, b.x, f), z ?? lerp(a.z, b.z, f));
  }
  // the atlas passes the projected road point, including on overlaid carriageways.
  const launches = ["Golden Gate Bridge", "Golden Gate south", "Bay Bridge", "Bay Bridge west"].map(
    (label, i) => {
      const pin = data.places.find(([name]) => name === label);
      const { x, z } = roads.nearest(pin[1], pin[2]);
      return { x, z, lane: i + 1 };
    },
  );
  function arrival(pin) {
    const lane = launches.find((p) => Math.hypot(p.x - pin.x, p.z - pin.z) < 0.2)?.lane;
    if (!lane) return;
    const s = lanes[lane].reduce((best, p) =>
      Math.hypot(p.a.x - pin.x, p.a.z - pin.z) < Math.hypot(best.a.x - pin.x, best.a.z - pin.z) ? p : best,
    );
    const { a, b, r, k, i, count } = s;
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2,
      t = (i + 0.5) / count;
    return {
      x,
      z,
      r,
      k,
      t,
      heading: Math.atan2(b.x - a.x, a.z - b.z),
      width: data.roads.at(r)[1],
      distance: Math.hypot(x - pin.x, z - pin.z),
      name: data.roads.at(r)[0],
      rise: rise(r, k, t, x, z),
    };
  }
  return {
    rise,
    arrival,
    // an atlas arrival can be at rest until the first physics tick. use the
    // grade of that carriageway instead of probing across both decks.
    position(pose, hit) {
      const path = sections.get(hit.r * 65536 + hit.k);
      if (!path || pose.walking || hit.distance > path[0].width) return false;
      const s = path[Math.min(path.length - 1, Math.floor(hit.t * path.length))];
      const { a, b } = s;
      pose.roadY = height(pose.x, pose.z) + hit.rise + 0.12;
      pose.roadPitch = Math.atan2(
        (b.y - a.y) * Math.cos(pose.heading - hit.heading),
        Math.hypot(b.x - a.x, b.z - a.z),
      );
      pose.carriageway = s.lane;
      return true;
    },
    replaces: (r, k) => sections.has(r * 65536 + k),
    update(p, flight, weather, hour) {
      const night = sunlight(hour).lights;
      gold.group.visible = Math.hypot(p.x + 2700, p.z - 7140) < (flight ? 22000 : 3900);
      bay.group.visible = Math.hypot(p.x + 1700, p.z + 3080) < (flight ? 22000 : 5900);
      lip.group.visible = bay.group.visible && (!!flight || p.carriageway !== 3 || p.z < -790);
      lip.update(night);
      gold.update(night);
      bay.update(night);
      sites.update(night);
      const nearLake = Math.hypot(p.x + 1116, p.z + 12314) < (flight ? 4400 : 1850);
      if (!lake && nearLake) {
        lake = construction(scene, "Lake Merritt");
        necklace(lake, data.eastBay.lake, height);
        lake.finish();
      }
      if (lake) {
        lake.group.visible = nearLake;
        lake.update(night);
      }
      if (!flight && p.carriageway >= 3 && p.z < -2580 && p.z > -2950) p.tunnel = true;
    },
    dispose() {
      lip.dispose();
      gold.dispose();
      bay.dispose();
      sites.dispose();
      lake?.dispose();
    },
  };
}
