// the houses around the survey. only their place, their size and their turn are known, so
// each one is a box with a roof, and it wears a style of its city: see `far` in the tables
// scene/*/styles.toml. the shader is the one of the surveyed streets, see deck/facades.js.
import { dice } from "./facade-parts.js";
import { wallMaterial } from "./facades.js";
import { addLayer } from "./layers.js";
import * as T from "./three.js";
import { addLamps, noLamps } from "./time.js";

// four walls, two gables and two slopes. a height of nought is the foot, one the eaves and
// two the ridge. the vertex shader puts them where they belong.
function shell() {
  const corners = [], normals = [], index = [];
  const face = (n, points) => {
    const first = corners.length / 3;
    corners.push(...points.flat());
    for (const _ of points) normals.push(...n);
    for (let i = 2; i < points.length; i++) index.push(first, first + i - 1, first + i);
  };
  for (const s of [1, -1]) {
    const a = 0.5 * s;
    face([0, 0, s], [[-a, 0, a], [a, 0, a], [a, 1, a], [-a, 1, a]]);
    face([s, 0, 0], [[a, 0, a], [a, 0, -a], [a, 1, -a], [a, 1, a]]);
    face([s, 0.5, 0], [[a, 1, a], [a, 1, -a], [a, 2, 0]]);
    face([0, 1, s], [[-a, 1, a], [a, 1, a], [a, 2, 0], [-a, 2, 0]]);
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  return geometry.setIndex(index);
}

const within = ([low, high], value) => value >= low && value < high;
// a town may have styles of its own. nobody else builds with them, and nobody builds there with others.
const kinds = new Map();
function stylesAt(styles, x, z) {
  if (!kinds.has(styles)) {
    const own = styles.filter((s) => s.near), names = new Set(own.map((s) => s.near.join()));
    kinds.set(styles, { towns: [...names].map((name) => own.filter((s) => s.near.join() === name)), others: styles.filter((s) => !s.near) });
  }
  const { towns, others } = kinds.get(styles);
  return towns.find(([{ near: [south, west, far] }]) => Math.max(Math.abs(x - south), Math.abs(z - west)) < far) ?? others;
}

function dieAt(x, z) {
  const seed = (Math.imul(Math.round(x), 0x9e3779b1) ^ Math.imul(Math.round(z), 0x85ebca77)) >>> 0;
  return (k) => dice(k, 0, seed) / 2 ** 32;
}

// the look of a house as a row of the table of buildings. scene/architecture.py has the same rules.
function dress(styles, trades, x, z, long, wide, high, ground, spots, codes, at) {
  const die = dieAt(x, z);
  const list = stylesAt(styles, x, z), fits = list.filter((s) => within(s.high, high) && within(s.wide, long * wide) && within(s.over, ground));
  let left = die(0) * fits.reduce((sum, s) => sum + s.often, 0);
  const style = fits.find((s) => (left -= s.often) < 0) ?? list[0];
  const slopes = style.roof && high < 22 && wide < 26;
  // a roof takes its height from the house, or it stands on top of the walls.
  const climb = slopes ? Math.min(wide * (0.3 + 0.12 * die(1)), style.loft ? 4.2 : high * 0.45) : 0, top = style.loft ? high : high - climb;
  spots.set([long, wide, top, style.roof === 1 ? -climb : climb], at * 8 + 4);
  codes.set(row(style, trades, top, die), at * 4);
}

// the same four words dress a whole box or a surveyed facade with its own outline.
export function wallRow(style, trades, x, z, top) {
  return row(style, trades, top, dieAt(x, z));
}

function row(style, trades, top, die) {
  const pick = (list, k) => list[Math.floor(die(k) * list.length)];
  // whole floors fill the height between the foot and the crown.
  const crown = top > 7 ? style.crown : 0.4, room = top - crown;
  let count = Math.max(0, Math.round((room - Math.min(style.ground, room)) / style.floor));
  const foot = count && room - count * 2.6 >= 2.6 ? Math.min(style.ground, room - count * 2.6) : Math.min(room, style.ground * 1.25);
  const fifths = Math.min(63, Math.round(5 * Math.max(2.4, foot)));
  const step = count ? Math.min(255, Math.max(20, Math.floor(((room - fifths / 5) / count - 2) / 0.02))) : 55;
  count = Math.max(0, Math.floor((room - fifths / 5) / (2 + step * 0.02) + 0.02));
  const dirt = Math.min(7, Math.max(0, style.dirt + Math.floor(die(2) * 3) - 1));
  return [
    style.style | Math.floor(die(3) * 512) << 7 | pick(style.walls, 4) << 16,
    pick(style.trims, 5) | Math.min(8191, Math.round(top * 10)) << 16 | dirt << 29,
    pick(style.accents, 6) | Math.min(255, count) << 16 | fifths << 26,
    pick(style.roofs, 7) | (trades ? style.shops : style.street) << 16 | step << 20 | Math.floor(die(8) * 8) << 28 | style.ends << 31,
  ];
}

// raise makes the houses of one neighbourhood as one mesh. a row holds x, z, width, depth, height
// and the turn. height tells how high the ground lies, and trades whether shops would open in a
// house there with this depth. stand makes a mesh of houses that are dressed already: eight
// numbers for the place and the size of each, four for its look, and the box around them.
export function farHouses(maps, height = () => 0) {
  const material = new T.MeshStandardMaterial({ name: "far-houses", ...wallMaterial(maps, "far") });
  // no lamp shines here, but with the code for it the card already knows this shader from the survey.
  addLayer(material, "lamps", noLamps, addLamps);
  const pattern = shell(), styles = maps.facades.list.far;
  function stand(spots, codes, box) {
    const geometry = pattern.clone(), places = new T.InstancedInterleavedBuffer(spots, 8);
    geometry.setAttribute("spot", new T.InterleavedBufferAttribute(places, 4, 0));
    geometry.setAttribute("size", new T.InterleavedBufferAttribute(places, 4, 4));
    geometry.setAttribute("row", new T.InstancedBufferAttribute(codes, 4));
    geometry.instanceCount = codes.length / 4;
    geometry.boundingSphere = new T.Box3().setFromArray(box).getBoundingSphere(new T.Sphere());
    const mesh = new T.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    return mesh;
  }
  function raise(rows, trades = () => false) {
    const spots = new Float32Array(rows.length * 8), codes = new Uint32Array(rows.length * 4);
    const bounds = new T.Box3(), corner = new T.Vector3();
    rows.forEach(([x, z, w, d, h, turn], i) => {
      const ground = height(x, z), across = d > w;
      // the ridge runs along the longer side.
      spots.set([x, ground, z, across ? turn + Math.PI / 2 : turn], i * 8);
      dress(styles, trades(x, z, Math.min(w, d)), x, z, Math.max(w, d), Math.min(w, d), h, ground, spots, codes, i);
      const reach = Math.hypot(w, d) / 2 + 1;
      bounds.expandByPoint(corner.set(x - reach, ground - 9, z - reach));
      bounds.expandByPoint(corner.set(x + reach, ground + h + 4.2, z + reach));
    });
    return stand(spots, codes, [...bounds.min, ...bounds.max]);
  }
  return Object.assign(raise, { stand });
}
