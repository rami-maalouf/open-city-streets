import * as T from "./three.js";

const tau = 2 * Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// the numbers from a to b in n equal steps, and the same closer together at both ends.
export const steps = (n, a = 0, b = 1) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
export const eased = (n, a = 0, b = 1) => steps(n).map((t) => a + (b - a) * (0.5 - 0.5 * Math.cos(Math.PI * t)));
export const foil = (t) => Math.sqrt(t) * (1 - t) * (1.5 - 0.67 * t);

// a curve through the rows of a table. it never swings past a value of the table, so a
// straight tube stays straight. the rows count by the way along the curve, and a blunt
// nose with many rows close together stays round.
export function smoothRows(rows) {
  const way = [0];
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1], rows[i]];
    way.push(way[i - 1] + Math.max(1e-4, Math.hypot(b[0] - a[0], b[1] - a[1], b[3] - a[3], b[4] - a[4])));
  }
  const slope = rows.map((row, i) => row.map((value, k) => {
    if (!i || i === rows.length - 1) {
      const j = i || 1;
      return (rows[j][k] - rows[j - 1][k]) / (way[j] - way[j - 1]);
    }
    const before = (value - rows[i - 1][k]) / (way[i] - way[i - 1]);
    const after = (rows[i + 1][k] - value) / (way[i + 1] - way[i]);
    return before * after > 0 ? (2 * before * after) / (before + after) : 0;
  }));
  // t counts rows: 2.5 lies half way between the third and the fourth.
  return (t) => {
    const i = Math.min(rows.length - 2, Math.floor(t)), s = t - i, wide = way[i + 1] - way[i];
    const h = [2 * s ** 3 - 3 * s * s + 1, (s ** 3 - 2 * s * s + s) * wide, 3 * s * s - 2 * s ** 3, (s ** 3 - s * s) * wide];
    return rows[i].map((_, k) => h[0] * rows[i][k] + h[1] * slope[i][k] + h[2] * rows[i + 1][k] + h[3] * slope[i + 1][k]);
  };
}

// the whole outside of an aircraft is one mesh. each vertex names the joint that moves it
// and the finish that covers it. it knows its place on the sheet metal in metres and its
// place on the livery, where each finish has its own region.
const half = (n) => Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === 0 || i === n - 1);

export function createShell(finishes, regions) {
  const position = [], normal = [], sheet = [], trait = [], coat = [];
  const code = Object.keys(finishes), sections = {};
  let into;
  // the triangles of each section lie together, so that a section can be left out.
  const section = (name) => (into = sections[name] ??= { near: [], far: [] });
  section("body");

  // loft a grid. point(u, v) returns x, y, z, the place on the sheet and the shares of the
  // region. the skin faces the direction out, or away from the middle of each row, or
  // inwards for the wall of a duct. far leaves small things out of the aircraft in the distance.
  // a bar between two moving parts asks for the joint of each end: joint(x, y, z).
  function grid(us, vs, point, finish, { joint = 0, blade = 0, lamp = 0, closed = false, inside = false, far = true, out } = {}) {
    const [left, top, width, height] = regions[finish] ?? regions.plain;
    const base = position.length / 3, wide = vs.length;
    const p = us.map((u) => vs.map((v) => point(u, v)));
    const n = p.map((row) => row.map(() => [0, 0, 0]));
    const middles = p.map((row) => [0, 1, 2].map((k) => row.reduce((sum, at) => sum + at[k], 0) / wide));
    let outward = 0;
    for (let i = 0; i + 1 < us.length; i++) {
      for (let j = 0; j + 1 < wide; j++) {
        for (const corners of [[[i, j], [i + 1, j], [i, j + 1]], [[i + 1, j], [i + 1, j + 1], [i, j + 1]]]) {
          const [a, b, c] = corners.map(([r, s]) => p[r][s]);
          const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
          const face = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
          for (const [r, s] of corners) for (let k = 0; k < 3; k++) n[r][s][k] += face[k];
          for (let k = 0; k < 3; k++) outward += face[k] * (out ? out[k] : a[k] - middles[i][k]);
        }
      }
    }
    const turn = outward < 0 !== inside ? -1 : 1;
    // the two edges of a tube meet, so light has to run across them without a line.
    if (closed) for (const row of n) row[0] = row[wide - 1] = row[0].map((value, k) => value + row[wide - 1][k]);
    for (const [i, row] of p.entries()) {
      for (const [j, [x, y, z, s = 0, t = 0, a = 0, b = 0]] of row.entries()) {
        const size = turn / (Math.hypot(...n[i][j]) || 1);
        position.push(x, y, z);
        normal.push(...n[i][j].map((value) => Math.round(127 * value * size)), 0);
        sheet.push(s, t);
        trait.push(joint.call ? joint(x, y, z) : joint, code.indexOf(finish), blade, lamp);
        coat.push(left + clamp(a, 0, 1) * width, top + clamp(b, 0, 1) * height);
      }
    }
    weave(into.near, [...us.keys()], [...vs.keys()]);
    // from far away every second row and column is enough.
    if (far) weave(into.far, half(us.length), half(wide));
    function weave(list, rows, columns) {
      for (let i = 1; i < rows.length; i++) for (let j = 1; j < columns.length; j++) {
        const [a, b] = [rows[i - 1], rows[i]].map((r) => base + r * wide), [c, d] = [columns[j - 1], columns[j]];
        list.push(...(turn > 0 ? [a + c, b + c, a + d, b + c, b + d, a + d] : [a + c, a + d, b + c, b + c, a + d, b + d]));
      }
    }
  }

  // rows run nose to tail: z, half width, height of the middle, of the top and of the
  // bottom, and how far the belly flares. the ring starts on the crown and runs down the
  // starboard side. square makes a box with round edges of it.
  function hull(rows, finish, { x = 0, around = 40, square = 2, floor = -Infinity, dense = 3, from = 0, to = rows.length - 1, sheetFrom = rows[0][0], arc = [0, 1], ...options } = {}) {
    const long = rows.at(-1)[0] - sheetFrom || 1, girth = tau * Math.max(...rows.map((row) => row[1]));
    const at = smoothRows(rows.map((row) => [...row, ...Array(6 - row.length).fill(0)]));
    const us = [from];
    for (let i = Math.floor(from); i < to; i++) {
      const way = Math.abs((rows[i + 1]?.[0] ?? 0) - rows[i][0]);
      us.push(...steps(clamp(Math.round(way / 1.2), dense, 14), Math.max(from, i), Math.min(to, i + 1)).slice(1));
    }
    const power = 2 / square;
    grid(us, steps(around, ...arc), (u, v) => {
      const [z, r, mid, top, bottom, flare] = at(u);
      const s = Math.sin(v * tau), h = Math.cos(v * tau);
      const px = Math.sign(s) * Math.abs(s) ** power, py = Math.sign(h) * Math.abs(h) ** power;
      return [
        x + r * px * (1 + flare * Math.min(h, 0) ** 2),
        Math.max(floor, mid + py * (h > 0 ? top - mid : mid - bottom)),
        z,
        z - sheetFrom,
        v * girth,
        (z - sheetFrom) / long,
        v,
      ];
    }, finish, { closed: arc[0] === 0 && arc[1] === 1, ...options });
  }

  // turned on a lathe around the line from one point to another. the profile lists how
  // far along the line each ring lies, in metres, and its radius. a repeated ring makes a
  // hard edge. a wheel counts its sheet by the share of its radius and of its turn.
  function turned(from, to, profile, finish, { around = 12, wheel, ...options } = {}) {
    const a = new T.Vector3(...from), along = new T.Vector3(...to).sub(a).normalize();
    const side = new T.Vector3(...(Math.abs(along.x) > 0.8 ? [0, 0, 1] : [1, 0, 0])).cross(along).normalize();
    const up = along.clone().cross(side), ring = steps(around);
    for (let start = 0, i = 1; i <= profile.length; i++) {
      if (i < profile.length && Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]) > 1e-6) continue;
      const part = profile.slice(start, i);
      start = i;
      if (part.length < 2) continue;
      // the direction away from the metal of a flat disc is not away from the middle of its ring.
      const face = part.every(([w]) => w === part[0][0]);
      const out = face ? along.toArray().map((k) => k * Math.sign(part[0][0] - (profile.at(-1)[0] + profile[0][0]) / 2 || 1)) : undefined;
      grid(steps(part.length - 1, 0, part.length - 1), ring, (u, v) => {
        const [w, r] = part[Math.round(u)], c = Math.cos(v * tau) * r, s = Math.sin(v * tau) * r;
        return [0, 1, 2].map((k) => a.getComponent(k) + along.getComponent(k) * w + side.getComponent(k) * c + up.getComponent(k) * s)
          .concat(wheel ? [r / wheel, v] : [w, v * tau * r]);
      }, finish, { closed: true, out, ...options });
    }
  }

  // a round bar with closed ends.
  function strut(from, to, radius, finish, { end = radius, ...options } = {}) {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    turned(from, to, [[0, 1e-3], [0, radius], [0, radius], [long, end], [long, end], [long, 1e-3]], finish, options);
  }

  return {
    grid,
    hull,
    turned,
    strut,
    section,
    // the sections stand in the order of the names, once for near and once for far, so that
    // the first ones or the last one can be drawn alone.
    geometry(names) {
      const index = [], ranges = {};
      for (const level of ["near", "far"]) {
        const start = index.length;
        for (const name of names) {
          const from = index.length;
          for (const at of sections[name][level]) index.push(at);
          ranges[level + " " + name] = [from, index.length - from];
        }
        ranges[level] = [start, index.length - start];
      }
      const mesh = new T.BufferGeometry();
      mesh.setAttribute("position", new T.BufferAttribute(new Float32Array(position), 3));
      mesh.setAttribute("normal", new T.BufferAttribute(new Int8Array(normal), 4, true));
      mesh.setAttribute("sheet", new T.BufferAttribute(new Float32Array(sheet), 2));
      mesh.setAttribute("trait", new T.BufferAttribute(new Uint8Array(trait), 4));
      mesh.setAttribute("coat", new T.BufferAttribute(new Uint16Array(coat.map((share) => Math.round(share * 65535))), 2, true));
      mesh.setIndex(index);
      return { geometry: mesh, ranges };
    },
  };
}
