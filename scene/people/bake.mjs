// make deck/people/ from the numbers of read.py and the pictures of the library.
//
// each body becomes one picture and one file of triangles in three levels: near enough to
// talk to, across the street, and down the avenue. see README.md for the whole recipe.
//
// bun scene/people/bake.mjs <library> <work folder>
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { cast } from "./cast.js";
import { moves } from "./moves.js";

const [library, work] = process.argv.slice(2);
const out = join(import.meta.dir, "../../deck/people");
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready, mkdir(out, { recursive: true })]);

// the picture of a body: clothes at the left, the head and then hair or a scarf at the right.
export const tile = { width: 576, height: 384 };
const places = { body: [0, 0, 384], head: [384, 0, 192], other: [384, 192, 192] };

const kinds = { float32: Float32Array, int32: Int32Array };
async function numbers(name) {
  const info = await Bun.file(join(work, name + ".json")).json();
  const data = await Bun.file(join(work, name + ".bin")).arrayBuffer();
  for (const [key, { type, from, count }] of Object.entries(info.arrays)) info[key] = new kinds[type](data, from, count);
  return info;
}

// an uncompressed targa file, with the first row at the top.
async function picture(path) {
  const file = new DataView(await Bun.file(path).arrayBuffer());
  const width = file.getUint16(12, true), height = file.getUint16(14, true), depth = file.getUint8(16) / 8;
  if (file.getUint8(2) !== 2 || depth < 3) throw Error("cannot read " + path);
  const flip = !(file.getUint8(17) & 32), from = 18 + file.getUint8(0);
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    const at = from + ((flip ? height - 1 - y : y) * width + x) * depth;
    pixels[i] = file.getUint8(at + 2);
    pixels[i + 1] = file.getUint8(at + 1);
    pixels[i + 2] = file.getUint8(at);
    pixels[i + 3] = depth > 3 ? file.getUint8(at + 3) : 255;
  }
  return { width, height, pixels };
}

const linear = Float32Array.from({ length: 256 }, (_, i) => (i > 10 ? ((i / 255 + 0.055) / 1.055) ** 2.4 : i / 255 / 12.92));
const display = (v) => Math.round(255 * Math.min(1, v > 0.0031308 ? 1.055 * v ** (1 / 2.4) - 0.055 : Math.max(0, v) * 12.92));

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// visit every pixel of a picture whose centre lies in a triangle, or just beside it.
function fill([a, b, c], width, height, visit) {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-9) return;
  const slack = 0.6 * Math.max(...[[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]))) / Math.abs(area);
  const [low, high] = [0, 1].map((k) => [Math.floor(Math.min(a[k], b[k], c[k]) - 1), Math.ceil(Math.max(a[k], b[k], c[k]) + 1)]);
  for (let y = Math.max(0, high[0]); y <= Math.min(height - 1, high[1]); y++) for (let x = Math.max(0, low[0]); x <= Math.min(width - 1, low[1]); x++) {
    const px = x + 0.5, py = y + 0.5;
    const v = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / area;
    const w = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area;
    if (v > -slack && w > -slack && v + w < 1 + slack) visit(y * width + x, 1 - v - w, v, w);
  }
}

// clothes and skin meet along the seams of the picture, so an island of triangles is
// either skin, cloth or shoe. colours that belong to skin tell which.
const zones = { fixed: 0, top: 1, bottom: 2, hair: 3, strands: 4 };
function islands({ vertex, uv, part }) {
  const parent = new Map();
  const find = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const key = (i) => part[i / 3 | 0] + ":" + vertex[i] + ":" + Math.round(uv[2 * i] * 4096) + ":" + Math.round(uv[2 * i + 1] * 4096);
  const keys = Array.from(vertex, (_, i) => key(i));
  for (const k of keys) parent.set(k, k);
  for (let i = 0; i < keys.length; i += 3) for (const k of [1, 2]) parent.set(find(keys[i]), find(keys[i + k]));
  const groups = Map.groupBy(Array.from(part.keys()), (t) => find(keys[3 * t]));
  return [...groups.values()];
}

const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];
const hue = ([r, g, b]) => [Math.log((r + 0.004) / (g + 0.004)), Math.log((g + 0.004) / (b + 0.004))];
const alike = (a, b) => Math.hypot(hue(a)[0] - hue(b)[0], hue(a)[1] - hue(b)[1]) + 0.35 * Math.abs(Math.log((a[1] + 0.01) / (b[1] + 0.01)));

// the colours of a body in one small picture. folds and the shade under a chin or an arm
// go into it, so the game needs no second picture for them.
function paint({ part, vertex, uv, slots, maps, bumps, position, normal, open, zone, skin, crown }) {
  const { width, height } = tile, fine = 2;
  const w = width * fine, h = height * fine, sum = new Float32Array(w * h * 5);
  for (let t = 0; t < part.length; t++) {
    const p = part[t], place = places[slots[p]], map = maps[p], bump = bumps[p];
    if (!place) continue;
    const v = [0, 1, 2].map((k) => vertex[3 * t + k]), at = [0, 1, 2].map((k) => [uv[6 * t + 2 * k], 1 - uv[6 * t + 2 * k + 1]]);
    // which way is up for the bumps of this triangle.
    const e = [1, 2].map((k) => minus(position.subarray(3 * v[k], 3 * v[k] + 3), position.subarray(3 * v[0], 3 * v[0] + 3)));
    const d = [1, 2].map((k) => [at[k][0] - at[0][0], at[0][1] - at[k][1]]), turn = d[0][0] * d[1][1] - d[1][0] * d[0][1];
    const along = [d[1][1] * e[0][1] - d[0][1] * e[1][1], d[0][0] * e[1][1] - d[1][0] * e[0][1]].map((x) => x / (turn || 1));
    const long = [[1, 0], [0, 1]].map(([a, b]) => Math.hypot(...[0, 1, 2].map((k) => (a ? d[1][1] * e[0][k] - d[0][1] * e[1][k] : d[0][0] * e[1][k] - d[1][0] * e[0][k]) / (turn || 1))));
    const slope = [along[0] / (long[0] || 1), along[1] / (long[1] || 1)];
    fill(at.map(([x, y]) => [(place[0] + x * place[2]) * fine, (place[1] + y * place[2]) * fine]), w, h, (i, a, b, c) => {
      const u = [0, 1].map((k) => at[0][k] * a + at[1][k] * b + at[2][k] * c);
      const up = normal[3 * v[0] + 1] * a + normal[3 * v[1] + 1] * b + normal[3 * v[2] + 1] * c;
      const shade = 0.35 + 0.65 * Math.min(1, Math.max(0, open[v[0]] * a + open[v[1]] * b + open[v[2]] * c) * 1.15);
      // take every pixel of the large picture that falls into this small one.
      const size = map.width / place[2] / fine, n = Math.max(1, Math.round(size)), got = [0, 0, 0, 0];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const px = Math.min(map.width - 1, Math.max(0, Math.floor(u[0] * map.width + (x + 0.5) * size / n - size / 2)));
        const py = Math.min(map.height - 1, Math.max(0, Math.floor(u[1] * map.height + (y + 0.5) * size / n - size / 2)));
        const from = (py * map.width + px) * 4;
        let fold = 1;
        if (bump) {
          const q = (Math.floor(py * bump.height / map.height) * bump.width + Math.floor(px * bump.width / map.width)) * 4;
          const nx = bump.pixels[q] / 127.5 - 1, ny = bump.pixels[q + 1] / 127.5 - 1, nz = bump.pixels[q + 2] / 127.5 - 1;
          fold = Math.min(1.6, Math.max(0.4, 1 + 0.8 * (nx * slope[0] + ny * slope[1] + (nz - 1) * up)));
        }
        const cover = zone[t] === zones.strands ? map.pixels[from + 3] / 255 : 1;
        for (let k = 0; k < 3; k++) got[k] += linear[map.pixels[from + k]] * fold * cover;
        got[3] += cover;
      }
      const o = i * 5, all = n * n;
      if (sum[o + 4]) return;
      const colour = got.map((g) => (got[3] ? g / got[3] : 0));
      for (let k = 0; k < 3; k++) sum[o + k] = colour[k] * shade;
      // the last channel says how much of a strand is there. everywhere else it goes from
      // one for skin to a half for cloth and hair, which can take another colour. it is
      // never nothing, because a picture forgets the colour of what cannot be seen.
      const flesh = alike(colour, skin), hair = alike(colour, crown);
      const other = zone[t] === zones.fixed ? 0 : zone[t] === zones.hair ? 0.5 + 2 * (flesh - hair) / (flesh + hair + 0.01) : (flesh - 0.18) * 8;
      sum[o + 3] = zone[t] === zones.strands ? Math.max(0.04, got[3] / all) : 1 - Math.min(1, Math.max(0, other)) / 2;
      sum[o + 4] = got[3] ? 1 : 0.001;
    });
  }
  // halve it, then let the colours run over the edges, so that no far view mixes in black.
  const small = new Float32Array(width * height * 5);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = (y * w + x) * 5, to = ((y / fine | 0) * width + (x / fine | 0)) * 5, weight = sum[from + 4];
    for (let k = 0; k < 4; k++) small[to + k] += sum[from + k] * weight;
    small[to + 4] += weight;
  }
  let empty = 0;
  for (let i = 0; i < small.length; i += 5) if (small[i + 4] > 0) for (let k = 0; k < 4; k++) small[i + k] /= small[i + 4]; else empty++;
  const inside = (x, y, place) => x >= place[0] && y >= place[1] && x < place[0] + place[2] && y < place[1] + place[2];
  for (let round = 0; round < 24 && empty; round++) {
    const next = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 5;
      if (small[i + 4] > 0) continue;
      const home = Object.values(places).find((p) => inside(x, y, p)), got = [0, 0, 0, 0];
      let n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const j = ((y + dy) * width + x + dx) * 5;
        if (!inside(x + dx, y + dy, home) || !(small[j + 4] > 0)) continue;
        for (let k = 0; k < 4; k++) got[k] += small[j + k];
        n++;
      }
      if (n) next.push([i, got.map((g) => g / n)]);
    }
    for (const [i, got] of next) { small.set(got, i); small[i + 4] = 0.5; empty--; }
  }
  return small;
}

// one level of a body: fewer triangles, but the same outline, the same seams and enough
// rings at the knees and elbows, because a bone's hold on a point counts like a colour.
// people look at heads first, so a head counts as if it were larger.
const bonesOf = 26;
function lower(points, index, count, { neck, larger = 1, colours } = {}) {
  const n = points.length, spot = new Float32Array(n * 3), wide = 3 + bonesOf + (colours ? 4 : 2), extra = new Float32Array(n * wide);
  const swell = (p, by) => (neck && p[1] > neck[1] ? neck.map((c, k) => c + (p[k] - c) * by) : p);
  points.forEach((v, i) => {
    spot.set(swell(v.p, larger), 3 * i);
    extra.set(v.n, wide * i);
    extra.set(v.w, wide * i + 3);
    extra.set(colours ? v.colour : v.uv, wide * i + 3 + bonesOf);
  });
  const weights = [0.25, 0.25, 0.25, ...Array(bonesOf).fill(0.35), ...(colours ? [0.6, 0.6, 0.6] : [0.6, 0.6])];
  const kept = index.slice();
  const [left] = MeshoptSimplifier.simplifyWithUpdate(kept, spot, 3, extra, wide, weights, null, Math.min(count * 3, index.length), 1, colours ? ["Permissive", "Prune"] : ["Prune"]);
  const final = kept.slice(0, left), used = [...new Set(final)], where = new Map(used.map((v, i) => [v, i]));
  const unit = (list) => { const l = Math.hypot(...list) || 1; return list.map((x) => x / l); };
  return {
    index: final.map((v) => where.get(v)),
    points: used.map((v) => ({
      ...points[v],
      p: swell([...spot.subarray(3 * v, 3 * v + 3)], 1 / larger),
      n: unit([...extra.subarray(wide * v, wide * v + 3)]),
      w: [...extra.subarray(wide * v + 3, wide * v + 3 + bonesOf)].map((x) => Math.max(0, x)),
      ...(colours ? { colour: [...extra.subarray(wide * v + 3 + bonesOf, wide * v + wide)] } : { uv: [...extra.subarray(wide * v + 3 + bonesOf, wide * v + wide)] }),
    })),
  };
}

// every corner of the library's triangles that differs from the others at its place.
function corners({ part, vertex, uv, slots, zone, position, normal, weights, open }, wanted) {
  const points = [], index = [], known = new Map();
  for (let t = 0; t < part.length; t++) {
    const place = places[slots[part[t]]], three = [0, 1, 2].map((k) => vertex[3 * t + k]);
    // the inside of a mouth and the back of an eye.
    if (!place || !wanted(zone[t]) || Math.max(...three.map((v) => open[v])) < 0.03) continue;
    const at = [0, 1, 2].map((k) => {
      const u = [(place[0] + uv[6 * t + 2 * k] * place[2]) / tile.width, (place[1] + (1 - uv[6 * t + 2 * k + 1]) * place[2]) / tile.height];
      const key = `${three[k]} ${u.map((x) => Math.round(x * 8192))} ${zone[t]}`;
      if (!known.has(key)) {
        known.set(key, points.length);
        const v = three[k];
        points.push({ p: [...position.subarray(3 * v, 3 * v + 3)], n: [...normal.subarray(3 * v, 3 * v + 3)], w: [...weights.subarray(bonesOf * v, bonesOf * (v + 1))], uv: u, zone: zone[t] });
      }
      return known.get(key);
    });
    if (at[0] !== at[1] && at[1] !== at[2] && at[2] !== at[0]) index.push(...at);
  }
  return { points, index: Uint32Array.from(index) };
}

// the skeleton of a child is the one of a grown person at another size. scale a child up to
// it, joint by joint, and the game bends everybody with the same poses.
const grown = { b: "Male_Adult_01", g: "Female_Adult_01" };
async function sized(name, me) {
  if (!grown[name[0]]) return 1;
  const { rest } = await numbers(grown[name[0]]), size = me.rest[0][5] / rest[0][5];
  const { position, weights } = me, count = me.rest.length;
  for (let v = 0; v < position.length / 3; v++) for (let k = 0; k < 3; k++) {
    let shift = 0, all = 0;
    for (let b = 0; b < count; b++) {
      const w = weights[v * count + b];
      shift += w * (rest[b][4 + k] - me.rest[b][4 + k] / size);
      all += w;
    }
    position[3 * v + k] = position[3 * v + k] / size + shift / all;
  }
  return size;
}

export async function body(name, { from, long }) {
  const me = await numbers(from), size = await sized(name, me);
  const { vertex, uv, part, position, normal, open, weights, bones } = me;
  const folder = [];
  for (const kind of ["Adults", "Children", "Professions"]) {
    const at = join(library, "Assets/Avatars", kind, from, "Textures");
    if (await readdir(at).catch(() => null)) folder.push(at);
  }
  const slots = me.parts.map((p) => (p === "body" || p === "head" ? p : /opacity|helmet|keffiyeh/.test(p) ? "other" : null));
  const maps = await Promise.all(me.files.map((f, i) => slots[i] && picture(join(folder[0], f + "_color.tga"))));
  const bumps = await Promise.all(me.files.map((f, i) => slots[i] && me.parts[i] !== "opacity" && picture(join(folder[0], f + "_normal.tga"))));
  const texel = (p, u, v) => {
    const { width, height, pixels } = maps[p];
    const x = Math.min(width - 1, Math.max(0, Math.floor(u * width))), y = Math.min(height - 1, Math.max(0, Math.floor((1 - v) * height)));
    return [0, 1, 2].map((k) => linear[pixels[(y * width + x) * 4 + k]]);
  };

  // the colour of the cheeks is the colour of the skin.
  const head = me.parts.indexOf("head"), cheeks = [];
  for (let y = 0.5; y < 0.62; y += 0.01) for (const x of [0.42, 0.44, 0.46, 0.54, 0.56, 0.58]) cheeks.push(texel(head, x, y));
  const skin = [0, 1, 2].map((k) => middle(cheeks.map((c) => c[k])));
  const share = (t, names) => [0, 1, 2].reduce((sum, k) => sum + names.reduce((s, b) => s + weights[vertex[3 * t + k] * bones.length + bones.indexOf(b)], 0), 0) / 3;
  const feet = ["L Foot", "R Foot", "L Toe0", "R Toe0"], hands = ["L Hand", "R Hand", "L Finger2", "R Finger2"], legs = ["Pelvis", "L Thigh", "R Thigh", "L Calf", "R Calf"];
  const zone = new Uint8Array(part.length);
  const report = [];
  for (const island of islands(me)) {
    const slot = slots[part[island[0]]], p = part[island[0]];
    let kind = "fixed";
    if (me.parts[p] === "opacity") kind = "strands";
    else if (slot === "head") kind = "hair";
    else if (slot === "body") {
      const colours = island.map((t) => texel(p, [0, 1, 2].reduce((s, k) => s + uv[2 * (3 * t + k)] / 3, 0), [0, 1, 2].reduce((s, k) => s + uv[2 * (3 * t + k) + 1] / 3, 0)));
      const colour = [0, 1, 2].map((k) => middle(colours.map((c) => c[k])));
      const mean = (names) => island.reduce((s, t) => s + share(t, names), 0) / island.length;
      kind = alike(colour, skin) < 0.42 || mean([...feet, ...hands]) > 0.5 ? "fixed" : mean(legs) > 0.5 && !long ? "bottom" : "top";
      if (island.length > 30) report.push(kind + ":" + island.length + ":" + alike(colour, skin).toFixed(2));
    }
    for (const t of island) zone[t] = zones[kind];
  }
  // hair, or what covers it: the colour at the top of the head.
  const highest = Array.from(part.keys()).filter((t) => slots[part[t]] === "head").sort((a, b) => position[3 * vertex[3 * b] + 1] - position[3 * vertex[3 * a] + 1]).slice(0, 120)
    .map((t) => texel(part[t], uv[6 * t], uv[6 * t + 1]));
  const crown = [0, 1, 2].map((k) => middle(highest.map((c) => c[k])));
  const all = { ...me, slots, maps, bumps, skin, crown, zone };
  const paper = paint(all), solid = corners(all, (z) => z !== zones.strands), hair = corners(all, (z) => z === zones.strands);
  const near = lower(solid.points, solid.index, 2800), fringe = hair.index.length ? lower(hair.points, hair.index, 260) : { points: [], index: [] };
  near.index = Uint32Array.from([...near.index, ...[...fringe.index].map((i) => i + near.points.length)]);
  near.points.push(...fringe.points);
  const neck = me.rest[bones.indexOf("Neck")].slice(4).map((v) => v / size);
  const middle_ = lower(solid.points, solid.index, 700, { neck, larger: 1.3 });
  for (const v of solid.points) v.colour = around(paper, v.uv);
  const far = lower(solid.points, solid.index, 180, { neck, larger: 2, colours: true });
  return { paper, levels: [near, middle_, far], report, size, colours: means(all, paper) };
}

// the mean colour of what can take another one.
function means({ part, vertex, uv, slots, zone }, paper) {
  const sums = { top: [0, 0, 0, 0], bottom: [0, 0, 0, 0], hair: [0, 0, 0, 0] };
  for (let t = 0; t < part.length; t++) {
    const sum = sums[Object.keys(zones)[zone[t]]], [x, y, size] = places[slots[part[t]]] ?? [];
    if (!sum) continue;
    const at = [0, 1, 2].map((k) => [x + uv[6 * t + 2 * k] * size, y + (1 - uv[6 * t + 2 * k + 1]) * size]);
    fill(at, tile.width, tile.height, (i) => { const share = 1 - paper[5 * i + 3]; for (let k = 0; k < 3; k++) sum[k] += paper[5 * i + k] * share; sum[3] += share; });
  }
  return Object.fromEntries(Object.entries(sums).filter(([, s]) => s[3] > 20).map(([name, s]) => [name, s.slice(0, 3).map((v) => +(v / s[3]).toFixed(3))]));
}

// the points and triangles of all levels in one packed file. steps are as fine as the eye
// needs: half a millimetre, half a pixel. the zeros below them pack away.
const steps = { place: 32767 / 2.2 / 8, uv: 2048 };
function pack(levels) {
  const points = [], index = [], counts = [];
  for (const [far, level] of levels.entries()) {
    const order = Uint32Array.from(level.index), [remap, n] = MeshoptEncoder.reorderMesh(order, true, true), first = points.length;
    level.points.forEach((v, i) => { if (remap[i] < n) points[first + remap[i]] = Object.assign(v, { far }); });
    index.push(...order.map((i) => i + first));
    counts.push(order.length);
  }
  const n = points.length, place = new Int16Array(4 * n), normal = new Int8Array(4 * n), uv = new Uint16Array(2 * n), bones = new Uint8Array(4 * n), hold = new Uint8Array(4 * n);
  points.forEach((v, i) => {
    v.p.forEach((x, k) => (place[4 * i + k] = Math.round(x * steps.place) * 8));
    // a point down the avenue has its own colour instead of a place in the picture.
    place[4 * i + 3] = v.zone + (v.colour ? 8 : 0);
    v.n.forEach((x, k) => (normal[4 * i + k] = Math.round(x * 31) * 4));
    if (v.colour) { const [r, g, b, a] = v.colour.map((x) => Math.round(255 * Math.min(1, Math.max(0, x)))); uv.set([r + 256 * g, b + 256 * a], 2 * i); }
    else v.uv.forEach((x, k) => (uv[2 * i + k] = Math.min(65535, Math.max(0, Math.round(x * steps.uv) * 65536 / steps.uv))));
    // every bone that holds a point costs time, and down the avenue nobody sees more than one.
    const most = [...v.w.keys()].sort((a, b) => v.w[b] - v.w[a]).slice(0, 4 >> v.far), all = most.reduce((s, b) => s + v.w[b], 0);
    let left = 15;
    most.forEach((b, k) => { const share = k === 0 ? 0 : Math.min(left, Math.round((v.w[b] / all) * 15)); hold[4 * i + k] = share * 17; bones[4 * i + k] = share || !k ? b : 0; left -= share; });
    hold[4 * i] = left * 17;
  });
  const bytes = (list) => new Uint8Array(list.buffer);
  const streams = [[place, 8], [normal, 4], [uv, 4], [bones, 4], [hold, 4]].map(([list, wide]) => MeshoptEncoder.encodeVertexBuffer(bytes(list), n, wide));
  streams.push(MeshoptEncoder.encodeIndexBuffer(bytes(Uint32Array.from(index)), index.length, 4));
  const head = Uint32Array.from(streams.map((s) => s.length));
  return { packed: Bun.gzipSync(Buffer.concat([bytes(head), ...streams]), { level: 9 }), points: n, corners: counts };
}

// the mean colour of the picture around a point, and how much of it can change.
function around(paper, [u, v]) {
  const x = Math.round(u * tile.width - 0.5), y = Math.round(v * tile.height - 0.5), got = [0, 0, 0, 0];
  let n = 0;
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    if (x + i < 0 || y + j < 0 || x + i >= tile.width || y + j >= tile.height) continue;
    for (let k = 0; k < 4; k++) got[k] += paper[((y + j) * tile.width + x + i) * 5 + k];
    n++;
  }
  return got.map((g, k) => (k < 3 ? Math.sqrt(g / n) : 2 - (2 * g) / n));
}

// quaternions as w, x, y, z.
const turnBy = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const back = ([w, x, y, z]) => [w, -x, -y, -z];
function between(a, b, t) {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, i) => v * (1 - t) + sign * b[i] * t), l = Math.hypot(...q);
  return q.map((v) => v / l);
}

// how each bone has turned since the body was made, and where the hips are.
async function clip(name, rest) {
  const { pose, rate, count, bones } = await numbers(name);
  const frame = (i) => bones.map((_, b) => turnBy([...pose.subarray((i * bones.length + b) * 7, (i * bones.length + b) * 7 + 4)], back(rest[b].slice(0, 4))));
  const hips = (i) => [...pose.subarray(i * bones.length * 7 + 4, i * bones.length * 7 + 7)];
  return {
    long: (count - 1) / rate, bones,
    at(time) {
      const f = Math.min(count - 1.001, Math.max(0, time * rate)), i = Math.floor(f), a = frame(i), b = frame(i + 1), p = hips(i), q = hips(i + 1);
      return { turns: a.map((v, k) => between(v, b[k], f - i)), hips: p.map((v, k) => v + (q[k] - v) * (f - i)) };
    },
  };
}

async function movement(who, rest, { from, m, f, carry }) {
  const [name, window] = who === "m" ? [[from].flat()[0], m] : [[from].flat().at(-1), f];
  const source = await clip(who + "_" + name, rest);
  const long = window ? window[1] : source.long, start = window ? window[0] : 0, count = Math.round(long * (window ? 10 : 24));
  const first = source.at(0).hips, last = source.at(source.long).hips, reach = window ? 0 : last[2] - first[2];
  const over = carry && (await clip(who + "_" + carry.from, rest)).at(carry.at);
  const frames = [];
  for (let i = 0; i <= count; i++) {
    const t = (i % count) / count, now = source.at(start + t * long);
    now.hips[2] -= first[2] + reach * t;
    now.hips[0] -= first[0];
    // the last half second turns into the moments before the first.
    const mixed = window ? Math.max(0, 1 - (1 - t) * long / Math.min(0.5, start)) : 0;
    if (mixed) {
      const before = source.at(start - (1 - t) * long), soft = mixed * mixed * (3 - 2 * mixed);
      now.turns = now.turns.map((q, b) => between(q, before.turns[b], soft));
      now.hips = now.hips.map((v, k) => v + (before.hips[k] - (k === 0 ? first[0] : k === 2 ? first[2] : 0) - v) * soft);
    }
    if (over) {
      const chest = source.bones.indexOf("Spine2"), lay = turnBy(now.turns[chest], back(over.turns[chest]));
      source.bones.forEach((b, k) => { if (carry.bones.includes(b) || (b[1] === " " && carry.bones.includes(b[0]) && !/Thigh|Calf|Foot|Toe/.test(b))) now.turns[k] = turnBy(lay, over.turns[k]); });
    }
    frames.push(now);
  }
  // the short way from one pose to the next, so that a blend never turns a bone around.
  for (let i = 1; i < frames.length; i++) frames[i].turns = frames[i].turns.map((q, b) => (q.reduce((s, v, k) => s + v * frames[i - 1].turns[b][k], 0) < 0 ? q.map((v) => -v) : q));
  return { frames, reach, long };
}

if (import.meta.main) {
  const table = { bodies: {}, joints: {}, moves: {} }, kinds = { m: "men", w: "women", b: "men", g: "women" };
  const bright = ([r, g, b]) => +(0.2126 * r + 0.7152 * g + 0.0722 * b).toFixed(4);
  let total = 0;
  for (const [name, how] of Object.entries(cast)) {
    const { paper, levels, report, size: tall, colours } = await body(name, how), pixels = new Uint8Array(tile.width * tile.height * 4);
    for (let i = 0; i < pixels.length / 4; i++) {
      for (let k = 0; k < 3; k++) pixels[4 * i + k] = display(paper[5 * i + k]);
      pixels[4 * i + 3] = Math.round(255 * Math.min(1, paper[5 * i + 3]));
    }
    const { size } = await sharp(pixels, { raw: { ...tile, channels: 4 } }).webp({ quality: 78, alphaQuality: 60, effort: 6 }).toFile(join(out, name + ".webp"));
    const { packed, points, corners } = pack(levels);
    await Bun.write(join(out, name + ".gz"), packed);
    await Bun.write(join(work, "try-" + name + ".json"), JSON.stringify({ levels: levels.map((l) => ({ index: [...l.index], points: l.points })) }));
    const shade = ["top", "bottom", "hair"].map((part) => (colours[part] && !how.keep?.includes(part) ? bright(colours[part]) : 0));
    table.bodies[name] = { kind: kinds[name[0]], size: +tall.toFixed(4), points, corners, shade };
    total += size + packed.length;
    console.log(name, levels.map((l) => l.index.length / 3 + "/" + l.points.length).join(" "), Math.round(size / 1000) + "+" + Math.round(packed.length / 1000) + " kB", JSON.stringify(colours), report.join(" "));
  }
  const frames = [];
  for (const [who, from] of [["m", "Male_Adult_01"], ["f", "Female_Adult_01"]]) {
    const { rest } = await numbers(from);
    table.joints[kinds[who === "m" ? "m" : "w"]] = rest.map((r) => r.slice(4).map((v) => +v.toFixed(4)));
    for (const [name, how] of Object.entries(moves)) {
      const move = await movement(who, rest, how);
      (table.moves[name] ??= {})[who === "m" ? "men" : "women"] = [frames.length, move.frames.length, +move.long.toFixed(3), +move.reach.toFixed(3)];
      frames.push(...move.frames);
    }
  }
  // one channel after the other, each as its changes from pose to pose.
  const wide = 26 * 4 + 3, changes = new Int16Array(frames.length * wide), pair = new Uint8Array(changes.length * 2);
  const value = ({ turns, hips }, c) => Math.round(c < 104 ? turns[c >> 2][c & 3] * 2047 : hips[c - 104] * 1000);
  for (let c = 0; c < wide; c++) frames.forEach((f, i) => (changes[c * frames.length + i] = value(f, c) - (i ? value(frames[i - 1], c) : 0)));
  changes.forEach((v, i) => { pair[i] = v & 255; pair[changes.length + i] = (v >> 8) & 255; });
  const packed = Bun.gzipSync(pair, { level: 9 });
  await Bun.write(join(out, "moves.gz"), packed);
  const lines = (part) => Object.entries(part).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join("\n");
  await Bun.write(join(out, "cast.js"), `// made by scene/people/bake.mjs. do not edit.
//
// kind is the skeleton of a body and size how large it stands on it. points and corners say
// what each file holds, corners for one level of detail after the other. shade is how bright
// the clothes above, the clothes below and the hair are. zero keeps its colours.
export const bodies = {\n${lines(table.bodies)}\n};

// where the joints are in a body that stands with its arms out, in metres.
export const joints = {\n${lines(table.joints)}\n};

// the first pose of a move, how many poses, how many seconds, and the ground it covers.
export const poses = ${frames.length};
export const moves = {\n${lines(table.moves)}\n};
`);
  console.log("poses", frames.length, Math.round(packed.length / 1000) + " kB, bodies", Math.round(total / 1000) + " kB");
}
