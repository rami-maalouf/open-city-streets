// open the ground of a city where a road of its region goes down beside it.
//
// the pavement, the parks and the last streets go on for some metres beyond the border of the district, over the first roads of
// the region. one that goes down to a tunnel there would lie below them. scene/editions/openings.mjs knows these places.
import { cornerOf, textureSteps, withCorners } from "./cells.mjs";

// the meshes that lie on the ground, and how low and how high they are with their kerbs. in metres.
const ground = new Set(["asphalt", "grass", "path"]), low = -0.1, high = 0.2;
// two places that are so close to each other are one, and a part that is so small is none.
const close = 0.002, tiny = 1e-5;

// an opening is a line along the middle of a road, and half its width. how far is a place outside of each of its sides?
function holeOf([x, z, u, w, half]) {
  const long = Math.hypot(u - x, w - z), a = (u - x) / long, b = (w - z) / long;
  return {
    box: [Math.min(x, u) - half, Math.min(z, w) - half, Math.max(x, u) + half, Math.max(z, w) + half],
    sides: [
      ([s, , t]) => (x - s) * a + (z - t) * b,
      ([s, , t]) => (s - u) * a + (t - w) * b,
      ([s, , t]) => (s - x) * b - (t - z) * a - half,
      ([s, , t]) => (t - z) * a - (s - x) * b - half,
    ],
  };
}

const between = (a, b, t) => a.map((from, k) => from + t * (b[k] - from));

// whether a loop of corners has an area. a kerb stands upright, so this looks at all three directions.
function real([a, ...rest]) {
  const sum = [0, 0, 0];
  for (let n = 1; n < rest.length; n++) {
    const [p, q] = [rest[n - 1], rest[n]].map((corner) => [0, 1, 2].map((k) => corner[k] - a[k]));
    for (let k = 0; k < 3; k++) sum[k] += p[(k + 1) % 3] * q[(k + 2) % 3] - p[(k + 2) % 3] * q[(k + 1) % 3];
  }
  return Math.hypot(...sum) > 2 * tiny;
}

// the part of a loop of corners outside of a side, and the part inside of it.
function split(loop, away) {
  const out = [], rest = [], far = loop.map((corner) => (Math.abs(away(corner)) < close ? 0 : away(corner)));
  loop.forEach((corner, i) => {
    const n = (i + 1) % loop.length;
    if (far[i] >= 0) out.push(corner);
    if (far[i] <= 0) rest.push(corner);
    if (far[i] * far[n] >= 0) return;
    const middle = between(corner, loop[n], far[i] / (far[i] - far[n]));
    out.push(middle);
    rest.push(middle);
  });
  return [out, rest];
}

// what is left of a loop around an opening. it is the same loop if the opening is not below it.
function around(loop, { sides }) {
  const parts = [];
  let inside = loop;
  for (const side of sides) {
    const [out, rest] = split(inside, side);
    if (!real(rest)) return [loop];
    if (real(out)) parts.push(out);
    inside = rest;
  }
  return parts;
}

export function openGround(mesh, openings = []) {
  const { node, positions: p, indices } = mesh, count = p.length / 3;
  if (!openings.length || !ground.has(node.name)) return mesh;
  const holes = openings.map(holeOf), known = new Map(), ids = new Map(), opened = new Map(), places = [];
  const triangle = (i) => [0, 1, 2].map((n) => {
    const v = indices[i + n];
    if (!known.has(v)) known.set(v, cornerOf(mesh, v));
    ids.set(known.get(v), v);
    return known.get(v);
  });
  // the box of a triangle on the map, if it lies on the ground.
  const boxOf = (i) => {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    if (Math.min(p[a + 1], p[b + 1], p[c + 1]) < low || Math.max(p[a + 1], p[b + 1], p[c + 1]) > high) return;
    return [Math.min(p[a], p[b], p[c]), Math.min(p[a + 2], p[b + 2], p[c + 2]), Math.max(p[a], p[b], p[c]), Math.max(p[a + 2], p[b + 2], p[c + 2])];
  };
  for (let i = 0; i < indices.length; i += 3) {
    const box = boxOf(i), near = box ? holes.filter((hole) => hole.box[0] < box[2] && hole.box[2] > box[0] && hole.box[1] < box[3] && hole.box[3] > box[1]) : [];
    if (!near.length) continue;
    const loop = triangle(i), parts = near.reduce((loops, hole) => loops.flatMap((part) => around(part, hole)), [loop]);
    if (parts.length !== 1 || parts[0] !== loop) opened.set(i, parts);
  }
  if (!opened.size) return mesh;

  // two triangles that share a side must have the very same corners on it, or small gaps open between them. so new corners that
  // are almost at one place get this place, and every side gets the new places that lie on it.
  for (const corner of [...opened.values()].flat(2)) {
    if (ids.has(corner)) continue;
    let place = places.find((place) => place.every((n, k) => Math.abs(n - corner[k]) < close));
    if (!place) places.push((place = corner.slice(0, 3)));
    place.forEach((n, k) => (corner[k] = n));
  }
  places.sort((a, b) => a[0] - b[0]);
  // the places in a box, and those on a side of a loop as corners between its ends.
  const inBox = ([north, east, south, west]) => {
    let from = 0, to = places.length;
    while (from < to) {
      const middle = (from + to) >> 1;
      if (places[middle][0] < north - close) from = middle + 1;
      else to = middle;
    }
    const found = [];
    for (; from < places.length && places[from][0] < south + close; from++) if (places[from][2] > east - close && places[from][2] < west + close) found.push(places[from]);
    return found;
  };
  const onSide = (a, b) => {
    const way = [0, 1, 2].map((k) => b[k] - a[k]), long = Math.hypot(...way), found = [];
    for (const place of inBox([Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])])) {
      const from = place.map((n, k) => n - a[k]), t = from.reduce((sum, n, k) => sum + n * way[k], 0) / long ** 2;
      if (t * long < close || (1 - t) * long < close || Math.hypot(...from.map((n, k) => n - t * way[k])) > close) continue;
      found.push([t, [...place, ...between(a, b, t).slice(3)]]);
    }
    return found.sort((a, b) => a[0] - b[0]).map(([, corner]) => corner);
  };

  const faces = [], added = [], numbers = new Map();
  const idOf = (corner) => {
    if (ids.has(corner)) return ids.get(corner);
    const id = corner.map((n, k) => (k < 6 ? n : Math.round(n * textureSteps))).join();
    if (!numbers.has(id)) numbers.set(id, count + added.push(corner) - 1);
    return numbers.get(id);
  };
  for (let i = 0; i < indices.length; i += 3) {
    const box = boxOf(i);
    if (!opened.has(i) && !(box && inBox(box).length)) {
      faces.push(indices[i], indices[i + 1], indices[i + 2]);
      continue;
    }
    for (const loop of opened.get(i) ?? [triangle(i)]) {
      const whole = loop.flatMap((corner, n) => [corner, ...onSide(corner, loop[(n + 1) % loop.length])]);
      if (whole.length === 3) {
        faces.push(...whole.map(idOf));
        continue;
      }
      // some of these corners can lie on one line, so the triangles meet in the middle.
      const middle = idOf(whole[0].map((_, k) => whole.reduce((sum, corner) => sum + corner[k], 0) / whole.length));
      whole.forEach((corner, n) => faces.push(middle, idOf(corner), idOf(whole[(n + 1) % whole.length])));
    }
  }
  return withCorners(mesh, added, faces);
}
