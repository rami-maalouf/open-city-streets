// the middle of banff: the strip in its avenue with tubs of flowers and lamps with banners, the paving up to the
// shops, the pillars at the corners, and the trees and benches of the map. see region/avenue.py.
import { mobile } from "./mobile.js";
import * as T from "./three.js";
import { sunlight } from "./time.js";

const far = mobile ? 1100 : 2200;
const linear = (hex) => new T.Color(hex).toArray().map((v) => Math.round(255 * v));
const kerb = linear(0x9d988e), pavers = [0x645f59, 0x5d5953, 0x6a655f].map(linear), flags = [0x918b81, 0x8b857b, 0x979187].map(linear),
  tub = linear(0xaaa498), rim = linear(0xb5afa3), soil = linear(0x3a2f27), green = linear(0x2c7565), head = linear(0xb6bcba), wood = linear(0x8a5a38), iron = linear(0x2e3233),
  stones = [0x8f8a83, 0x7d7871, 0x9b958b, 0x868079].map(linear), blooms = [0xd4377a, 0xe2588f, 0xbb2a62, 0xf0a3bf, 0xe9d9dd, 0xd9702e].map(linear), leaves = [0x4b6a34, 0x5b7a3f, 0x3f5b2e].map(linear);

// these streets have pavements like those of a city, and stone lies so many metres beside them. far from every road
// there is no number of one.
export const paves = ({ roads }) => (r, k) => {
  const [name, width, layer, one, p] = roads.at(r) ?? [];
  return p && p[k + 1] > 105330 && p[k + 1] < 105640 && p[k] > -14640 && p[k] < -14060 && !layer && !one && width > 9 && (name === "Banff Avenue" ? 14 : 4.4);
};

// two banners: a mountain above a meadow, and a bear below the same mountain.
function banners() {
  const canvas = new OffscreenCanvas(256, 320), c = canvas.getContext("2d");
  for (const n of [0, 1]) {
    c.save();
    c.beginPath();
    c.rect(128 * n, 0, 128, 320);
    c.clip();
    c.translate(128 * n, 0);
    c.fillStyle = "#3d8ccb";
    c.fillRect(0, 0, 128, 320);
    c.fillStyle = "#f4f6f5";
    c.beginPath();
    for (const [x, y] of [[-10, 190], [30, 96], [52, 124], [84, 58], [138, 176], [138, 200]]) c.lineTo(x, y);
    c.fill();
    c.fillStyle = "#8fa9b8";
    c.beginPath();
    for (const [x, y] of [[84, 58], [100, 112], [88, 132], [112, 190], [138, 190], [138, 176]]) c.lineTo(x, y);
    c.fill();
    c.fillStyle = "#62a53b";
    c.beginPath();
    c.ellipse(64, 300, 120, 128, 0, 0, 7);
    c.fill();
    if (n) {
      c.fillStyle = "#1d1c1b";
      for (const [x, y, a, b] of [[62, 212, 35, 21], [97, 203, 14, 12], [44, 232, 8, 16], [80, 232, 8, 16], [92, 193, 4, 5]]) {
        c.beginPath();
        c.ellipse(x, y, a, b, 0, 0, 7);
        c.fill();
      }
    } else {
      c.strokeStyle = c.fillStyle = "#f6f3e6";
      c.lineWidth = 3;
      for (const [x, y] of [[34, 208], [62, 196], [92, 212]]) {
        c.beginPath();
        c.moveTo(x, y + 34);
        c.lineTo(x, y);
        c.stroke();
        c.beginPath();
        c.arc(x, y, 7, 0, 7);
        c.fill();
      }
    }
    c.fillStyle = "#ffffff";
    c.font = "bold 40px Georgia, serif";
    c.textAlign = "center";
    c.fillText("Banff", 64, 292);
    c.restore();
  }
  return picture(canvas);
}
const picture = (canvas) => Object.assign(new T.CanvasTexture(canvas), { colorSpace: T.SRGBColorSpace, anisotropy: 8 });

export function avenue({ line, half, corners, strips, tubs, trees: mapped, benches }, { scene, height, shape, material, printed, trees }) {
  const [x0, z0] = line, [x1, z1] = line.slice(-2), middle = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }, grove = {};
  const reach = [0];
  for (let k = 2; k < line.length; k += 2) reach.push(reach.at(-1) + Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1]));
  let group, steps, planted, lights;
  // a place so many metres along the avenue and to the right of its middle, with the way that it goes there.
  function spot(s, right = 0) {
    let k = 1;
    while (k < reach.length - 1 && reach[k] < s) k++;
    const long = reach[k] - reach[k - 1], [x, z, u, v] = line.slice(2 * k - 2, 2 * k + 2), dx = (u - x) / long, dz = (v - z) / long, on = s - reach[k - 1];
    return { x: x + dx * on - dz * right, z: z + dz * on + dx * right, way: [dx, dz] };
  }
  // the asphalt lies on the ground, see partsOf in region-survey.js.
  const level = (s) => {
    const { x, z } = spot(s);
    return height(x, z) + 0.12;
  };
  const at = (s, right, y) => {
    const { x, z } = spot(s, right);
    return [x, y, z];
  };
  // the same dice at the same place on every visit.
  const luck = (a, b) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;

  function* build() {
    const to = shape(), signs = shape(), lamps = shape();
    // the strip, with a kerb around it and narrow ends.
    for (const [from, till] of strips) {
      const cuts = [from, from + 0.5];
      for (let s = from + 2; s < till - 1; s += 2) cuts.push(s);
      cuts.push(till - 0.5, till);
      const wide = (s) => (s === from || s === till ? 0.4 : 0.8);
      cuts.slice(1).forEach((b, n) => {
        const a = cuts[n], [p, q] = [level(a), level(b)], [i, j] = [wide(a), wide(b)], top = 0.13;
        for (const side of [-1, 1]) {
          to.quad(at(a, side * i, p - 0.2), at(a, side * i, p + top), at(b, side * j, q + top), at(b, side * j, q - 0.2), kerb);
          to.quad(at(a, side * i, p + top), at(a, side * (i - 0.2), p + top), at(b, side * (j - 0.2), q + top), at(b, side * j, q + top), kerb);
        }
        to.quad(at(a, 0.2 - i, p + top), at(a, i - 0.2, p + top), at(b, j - 0.2, q + top), at(b, 0.2 - j, q + top), n && b < till ? pavers[(7 * n) % 3] : kerb);
        if (!n || b === till) {
          const [s, y] = n ? [b, q] : [a, p];
          to.quad(at(s, -0.4, y - 0.2), at(s, -0.4, y + top), at(s, 0.4, y + top), at(s, 0.4, y - 0.2), kerb);
        }
      });
      yield;
    }
    // stone from the pavement to the shops.
    for (let n = 1; n < corners.length; n++)
      for (const side of [-1, 1]) {
        const from = corners[n - 1] + 9.2, till = corners[n] - 9.2, count = Math.round((till - from) / 2.4), long = (till - from) / count;
        for (let k = 0; k < count; k++) {
          const a = from + k * long, b = a + long;
          for (let j = 0; j < 2; j++) {
            const [i, o] = [half + 4.3 + 2.5 * j, half + 6.8 + 2.5 * j].map((right) => side * right), y = (s, right) => {
              const [x, , z] = at(s, right, 0);
              return at(s, right, height(x, z) + 0.245);
            };
            to.quad(y(a, i), y(a, o), y(b, o), y(b, i), flags[Math.floor(3 * luck(k + 100 * n, j + 2 * side))]);
          }
        }
        yield;
      }
    // tubs of flowers. every second one holds a lamp with two arms and two banners.
    for (const [n, [x, z, lamp]] of tubs.entries()) {
      const s = Math.hypot(x - x0, z - z0), { way: [dx, dz] } = spot(s), y = level(s) + 0.13, way = [dx, dz], here = [x, z];
      to.box(here, way, 0.55, 0.55, y - 0.02, y + 0.08, soil);
      to.box(here, way, 0.62, 0.62, y + 0.08, y + 0.72, tub);
      to.box(here, way, 0.66, 0.66, y + 0.72, y + 0.86, rim);
      to.box(here, way, 0.56, 0.56, y + 0.8, y + 0.88, soil);
      // a mound of leaves, and leaves and blooms that lie on it.
      const mound = (r, turn, more = 0) => [x + 0.72 * r * Math.cos(turn), y + 0.84 + 0.44 * (1 - r * r) + more, z + 0.72 * r * Math.sin(turn)];
      for (let k = 0; k < 36; k++) {
        const [r, q] = [[1, 0.7], [0.7, 0.4], [0.4, 0.02]][k % 3], [from, till] = [k - (k % 3), k - (k % 3) + 3].map((v) => (v / 36) * 6.2832);
        to.quad(mound(r, from), mound(q, from), mound(q, till), mound(r, till), leaves[2]);
      }
      for (let k = 0; k < (mobile ? 110 : 420); k++) {
        const turn = 6.2832 * luck(k, n), r = Math.sqrt(luck(n, k + 0.5)), size = (mobile ? 0.036 : 0.02) + 0.02 * luck(k, n + 0.3), c = mound(r, turn, 0.01 + 0.05 * luck(k, 3 * n));
        const up = new T.Vector3(1.2 * r * Math.cos(turn) + luck(k + 0.2, n) - 0.5, 1, 1.2 * r * Math.sin(turn) + luck(k + 0.4, n) - 0.5).normalize(), lean = 6.2832 * luck(k + 0.7, n);
        const p = new T.Vector3(Math.cos(lean), 0, Math.sin(lean)).cross(up).setLength(size), q = up.cross(p).toArray(), corner = (i, j) => c.map((v, m) => v + i * p.getComponent(m) + j * q[m]);
        to.quad(corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1), k % 5 < 2 ? leaves[k % 3] : blooms[Math.floor(6 * luck(k, n + 0.9) ** 1.6)]);
      }
      if (lamp) {
        to.round(here, y + 0.8, y + 8.5, 0.095, 0.06, green, 8);
        const over = (right, up) => [x - dz * right, y + up, z + dx * right];
        for (const side of [-1, 1]) {
          const bend = [[0, 7.7], [0.42, 8.5], [1.05, 8.95], [1.75, 9.05]];
          for (let k = 1; k < bend.length; k++) {
            const [[a, b], [c, d]] = [bend[k - 1], bend[k]].map(([right, up]) => [side * right, up]), t = 0.035;
            to.quad(over(a, b - t), over(a, b + t), over(c, d + t), over(c, d - t), green);
            const [p, q] = [over(a, b), over(c, d)], turned = (v, m) => [v[0] + m * t * dx, v[1], v[2] + m * t * dz];
            to.quad(turned(p, -1), turned(p, 1), turned(q, 1), turned(q, -1), green);
          }
          const [u, , v] = over(side * 2.1, 0);
          to.box([u, v], way, 0.13, 0.4, y + 8.98, y + 9.1, head);
          lamps.quad(...[[-0.1, 1.76], [0.1, 1.76], [0.1, 2.44], [-0.1, 2.44]].map(([a, right]) => over(side * right, 8.97).map((w, m) => w + side * a * (m === 0 ? dx : m === 2 ? dz : 0))), head);
          for (const up of [4.2, 6.05]) to.box(over(side * 0.5, 0).filter((_, m) => m !== 1), way, 0.02, 0.42, y + up - 0.02, y + up + 0.02, green);
          // a cloth for those who drive up the avenue, and one for those who drive down.
          for (const seen of [1, -1]) {
            const [left, right] = seen * side > 0 ? [0.12, 0.9] : [0.9, 0.12];
            signs.quad(over(side * right, 4.24), over(side * right, 6.02), over(side * left, 6.02), over(side * left, 4.24), rim);
          }
        }
      }
      if (n % 4 === 3) yield;
    }
    // at the corners a pillar of field stones carries a small green tower with a light.
    for (const [n, corner] of corners.entries())
      for (const along of n === corners.length - 1 ? [-1] : [-1, 1])
        for (const side of [-1, 1]) {
          const s = corner + along * 15, { x, z, way } = spot(s, side * (half + 1.5)), y = height(x, z) + 0.2;
          for (let k = 0; k < 5; k++) to.box([x, z], way, 0.46 - 0.012 * k, 0.46 - 0.012 * k, y + 0.23 * k, y + 0.23 * (k + 1), stones[(k + n + (along + side) / 2 + 4) % 4]);
          to.box([x, z], way, 0.5, 0.5, y + 1.15, y + 1.24, kerb);
          for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) to.box([x + 0.27 * (a * way[0] - b * way[1]), z + 0.27 * (a * way[1] + b * way[0])], way, 0.04, 0.04, y + 1.24, y + 4.4, green);
          for (const up of [2.5, 3.5]) to.box([x, z], way, 0.31, 0.31, y + up, y + up + 0.05, green);
          const peak = [x, y + 5.15, z], eave = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + 0.5 * (a * way[0] - b * way[1]), y + 4.4, z + 0.5 * (a * way[1] + b * way[0])]);
          eave.forEach((p, k) => to.quad(p, peak, peak, eave[(k + 1) % 4], green));
          lamps.box([x, z], way, 0.12, 0.12, y + 3.95, y + 4.3, head);
        }
    yield;
    for (const [x, z, dx, dz] of benches) {
      const y = height(x, z) + 0.23, side = [-dz, dx], back = (out) => [x - out * dx, z - out * dz];
      for (const along of [-0.7, 0.7]) to.box([x + along * side[0], z + along * side[1]], side, 0.03, 0.24, y, y + 0.42, iron);
      for (const out of [-0.17, 0, 0.17]) to.box(back(out), side, 0.9, 0.07, y + 0.42, y + 0.46, wood);
      for (const up of [0.58, 0.76]) to.box(back(0.26), side, 0.9, 0.025, y + up, y + up + 0.13, wood);
    }
    yield;
    group = new T.Group();
    group.name = "banff avenue";
    const solid = to.mesh(material);
    solid.castShadow = solid.receiveShadow = true;
    // the bear hangs on the left, the flowers on the right, and each lamp has light below its head.
    const cloth = printed(banners()), bright = printed(lit());
    lights = bright;
    group.add(solid, sheet(signs, cloth, [0.5, 0.5, 0, 0]), sheet(lamps, bright, [0]));
  }
  function lit() {
    const canvas = new OffscreenCanvas(4, 4), c = canvas.getContext("2d");
    c.fillStyle = "#ffe9c4";
    c.fillRect(0, 0, 4, 4);
    return picture(canvas);
  }
  // the pieces of a shape with a part of a picture. a part is named by its left edge, and the parts come again and again.
  function sheet(pieces, own, parts) {
    const mesh = pieces.mesh(own), { geometry } = mesh, count = geometry.attributes.position.count / 4;
    const spots = Array.from({ length: count }, (_, k) => parts[k % parts.length]).flatMap((left) => [left + 0.5, 0, left + 0.5, 1, left, 1, left, 0]);
    geometry.deleteAttribute("color");
    geometry.setAttribute("uv", new T.Float32BufferAttribute(spots, 2));
    return mesh;
  }
  function dispose() {
    if (planted) trees.clear(grove);
    group?.removeFromParent();
    for (const { geometry, material: own } of group?.children ?? []) {
      geometry.dispose();
      if (own === material) continue;
      own.map.dispose();
      own.dispose();
    }
    group = steps = planted = lights = undefined;
  }
  return {
    busy: () => !!steps,
    dispose,
    update(p, hour, deadline) {
      const away = Math.hypot(p.x - middle.x, p.z - middle.z);
      // it stays a little longer when it is complete. half built it goes at once, so that nobody waits for it.
      if (away > far + (group ? 300 : 0)) return void ((group || planted) && dispose());
      if (lights) lights.emissiveIntensity = 1.4 * sunlight(hour).lights;
      if (group) return;
      if (!planted) {
        planted = true;
        trees.plant(grove, mapped.map(([x, z, needles], k) => {
          const size = luck(x, z);
          return [x, height(x, z) + 0.1, z, needles ? "spruce" : k % 7 === 3 ? "ash" : k % 5 === 2 ? "poplar" : "aspen", needles ? 8 + 8 * size : 6.5 + 4 * size];
        }));
      }
      steps ??= build();
      while (performance.now() < deadline) if (steps.next().done) break;
      if (!group) return;
      steps = undefined;
      scene.add(group);
    },
  };
}
