// local metres, front towards -z. the five bodies and four gangways follow the ttc floor plan.
import * as T from "./three.js";

export const hinges = [-15.1, -7.72, -2.56, 2.56, 7.72, 15.1];
export const doors = [
  [-12.47, 0.93],
  [-5.1, 1.46],
  [5.1, 1.46],
  [12.47, 0.93],
];
const gap = 0.43,
  cap = 13.82;
const red = 0xd41126,
  white = 0xf3f2eb,
  windowFrame = 0x11151a,
  seal = 0x070a0c;
const metal = 0x68727a,
  aluminum = 0xb2bbc1,
  tread = 0x26282c,
  anthracite = 0x373e47;
const amber = 0xff8517,
  led = 0xfffbe6,
  blue = 0x1456ff,
  stop = 0xff0011;
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (t) => Math.min(1, Math.max(0, t));
const ease = (t) => ramp(t) ** 2 * (3 - 2 * ramp(t));

// index all opaque panels, tinted panes and the ground contact separately.
// finish channels control paint roughness and the cabin, headlamp and brake circuits.
function batch() {
  const position = [],
    color = [],
    uv = [],
    finish = [],
    joint = [],
    indices = [];
  const palette = new Map();
  function patch(material, cols, rows, surface, slide) {
    const [paint, rough = 0.229, light = 0, rect, opacity = 1] = Array.isArray(material)
      ? material
      : [material];
    let rgb = palette.get(paint);
    if (!rgb) palette.set(paint, (rgb = new T.Color(paint)));
    const first = position.length / 3;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          v = j / rows;
        const [x, y, z] = surface(u, v);
        position.push(x, y, z);
        color.push(rgb.r, rgb.g, rgb.b, opacity);
        if (rect) uv.push((rect[0] + rect[2] * u) / 1024, (rect[1] + rect[3] * v) / 512);
        else uv.push(0.967, 0.93);
        finish.push(rough, light);
        let section = 0;
        while (section < 4 && z > hinges[section + 1] + gap) section++;
        const blend = section === 4 ? 0 : ramp((z - hinges[section + 1] + gap) / (2 * gap));
        joint.push(section, blend, slide);
        if (i && j) {
          const k = first + j * (cols + 1) + i;
          indices.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1);
        }
      }
  }
  function geometry() {
    const g = new T.BufferGeometry();
    for (const [name, values, size] of [
      ["position", position, 3],
      ["color", color, 4],
      ["uv", uv, 2],
      ["finish", finish, 2],
      ["joint", joint, 3],
    ])
      g.setAttribute(name, new T.Float32BufferAttribute(values, size));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.boundingSphere.radius += 1;
    return g;
  }
  return { patch, geometry };
}

export function buildStreetcarBody() {
  const hull = batch(),
    panes = batch(),
    contact = batch();
  let slide = 0;
  function patch(material, cols, rows, surface) {
    (material === glass ? panes : hull).patch(material, cols, rows, surface, slide);
  }
  function axis(material, axis, x, y, z, width, height, depth) {
    patch(material, 1, 1, (u, v) => {
      if (axis === 0)
        return [x, mix(y + height / 2, y - height / 2, v), mix(z + depth / 2, z - depth / 2, u)];
      if (axis === 1) return [x + width * (u - 0.5), y, z + depth * (v - 0.5)];
      return [x + width * (u - 0.5), y + height * (0.5 - v), z];
    });
  }
  function box(material, x, y, z, w, h, d) {
    for (const sign of [-1, 1]) {
      axis(material, 0, x + (sign * w) / 2, y, z, w, h, d);
      axis(material, 1, x, y + (sign * h) / 2, z, w, h, d);
      axis(material, 2, x, y, z + (sign * d) / 2, w, h, d);
    }
  }
  function rod(material, a, b, r, sides = 7) {
    const forward = new T.Vector3(...b).sub(new T.Vector3(...a)).normalize();
    const normal = new T.Vector3(0, 1, 0);
    if (Math.abs(forward.y) > 0.97) normal.set(1, 0, 0);
    normal.cross(forward).normalize();
    const binormal = new T.Vector3().crossVectors(forward, normal);
    patch(material, sides, 1, (u, v) => {
      const angle = u * 2 * Math.PI;
      return ["x", "y", "z"].map(
        (key, i) =>
          mix(a[i], b[i], v) + r * (Math.cos(angle) * normal[key] + Math.sin(angle) * binormal[key]),
      );
    });
  }
  function oval(material, x, y, z, rx, ry, rz, n = 10) {
    patch(material, n, 7, (u, v) => {
      const lon = u * Math.PI * 2,
        lat = (v - 0.5) * Math.PI;
      return [
        x + rx * Math.cos(lat) * Math.cos(lon),
        y + ry * Math.sin(lat),
        z + rz * Math.cos(lat) * Math.sin(lon),
      ];
    });
  }
  function person(x, y, z, clothes, skin, driver = false) {
    const cx = [clothes, 0.75, -1],
      fx = [skin, 0.67, -1];
    oval(cx, x, y + 0.27, z, 0.238, 0.334, 0.146);
    oval(fx, x, y + 0.69, z - 0.051, 0.109, 0.148, 0.123);
    oval([0x302824, 0.72, -1], x, y + 0.765, z - 0.034, 0.12, 0.097, 0.132);
    rod(fx, [x, y + 0.451, z - 0.024], [x, y + 0.64, z - 0.026], 0.078);
    for (const side of [-1, 1]) {
      const elbow = [x + side * 0.233, y + 0.204, z - 0.073];
      const hand = [x + side * 0.142, y + (driver ? 0.202 : 0.083), z - (driver ? 0.412 : 0.276)];
      rod(cx, [x + side * 0.163, y + 0.432, z], elbow, 0.078);
      rod(cx, elbow, hand, 0.058);
      oval(fx, ...hand, 0.053, 0.058, 0.08, 7);
      if (driver) oval(tread, x + side * 0.041, y + 0.711, z - 0.166, 0.013, 0.01, 0.01, 5);
    }
  }
  const glass = [0x0f1c2b, 0.048, 0, null, 0.674];
  const cabin = [0xd6d7c9, 0.7, -1],
    seat = [0xae2538, 0.6, -1],
    handrail = [0xf4b33c, 0.31, -1];
  const sign = [0xffffff, 0.4, 1.45, [4, 4, 1016, 137]];
  const badge = [0xffffff, 0.36, 0, [4, 255, 224, 110]];
  const fleet = [0xffffff, 0.35, 0, [242, 255, 228, 108]];
  const caution = [0xffffff, 0.4, -1, [488, 264, 490, 116]];
  const doorSticker = [0xffffff, 0.48, -1, [8, 385, 232, 121]];
  const threshold = [0xe3c451, 0.63, -1];
  const tailLamp = [stop, 0.16, -2];
  const lamps = [led, 0.13, 2];
  const ledBar = [led, 0.12, 1.7];

  function nose(end) {
    const front = end < 0;
    // the windshield leans back. above it a radiused cap turns into the roof.
    function face(theta, y, extra = 0) {
      const top = ramp((y - 3.14) / 0.36);
      const turn = 0.27 * (1 - Math.sqrt(1 - top * top));
      const taper = ramp((y - 1.2) / 2);
      const width = 1.27 - 0.067 * (1 - ramp(y / 0.9)) - 0.053 * taper - turn;
      const depth = 1.2 - 0.085 * (1 - ramp(y / 0.9)) - 0.202 * taper - turn;
      const f = Math.max(0, Math.cos(theta));
      return [(width + extra) * Math.sin(theta), y, end * (cap + (depth + extra) * f ** 0.69)];
    }
    function strip(material, lo, hi, push = 0, start = -1, finish = 1, steps = 24, rows = 1) {
      patch(material, steps, rows, (u, v) =>
        face((mix(start, finish, u) * Math.PI) / 2, mix(hi, lo, v), push),
      );
    }
    strip(seal, 0.079, 0.134, -0.18);
    strip(red, 0.13, 0.25);
    strip(front ? white : red, 0.25, 0.696);
    strip(seal, 0.696, 0.722);
    strip(red, 0.722, 0.969, 0.075);
    strip(seal, 0.969, 0.994);
    strip(front ? red : white, 0.994, 1.28);
    strip(windowFrame, 1.28, 1.32);
    strip(glass, 1.32, 3.035, 0, -1, 1, 28, 4);
    strip(seal, 3.035, 3.071);
    strip(front ? red : white, 3.071, 3.245, 0, -1, 1, 26, 3);
    strip(red, 3.245, 3.5, 0, -1, 1, 26, 9);
    for (const y of [0.724, 0.967]) patch(red, 24, 1, (u, v) => face((u - 0.5) * Math.PI, y, v * 0.076));
    for (const side of [-1, 1]) {
      strip(windowFrame, 1.31, 3.056, 0.002, 0.535 * side, 0.575 * side, 2);
      strip(seal, 1.31, 3.056, 0.002, 0.95 * side, side, 2);
      strip(front ? amber : tailLamp, 1.1, 1.14, 0.01, 0.595 * side, 0.84 * side, 7);
      strip(windowFrame, 1.094, 1.147, 0.005, 0.586 * side, 0.849 * side, 7);
      if (front) {
        for (let i = 0; i < 14; i++) {
          const start = 0.075 + i * 0.016;
          strip(ledBar, 1.102, 1.14, 0.012, start * side, (start + 0.011) * side, 1);
        }
      } else strip(tailLamp, 1.102, 1.142, 0.011, 0.074 * side, 0.301 * side, 6);
      strip(windowFrame, 1.093, 1.15, 0.005, 0.07 * side, 0.31 * side, 6);
      for (const [angle, y, r, fill] of [
        [0.585, 1.122, 0.087, front ? lamps : anthracite],
        [0.818, 1.122, 0.08, front ? lamps : tailLamp],
        [0.724, 3.207, 0.052, front ? [blue, 0.13, 5] : tailLamp],
      ]) {
        const th = side * angle;
        const [cx, cy, cz] = face(th, y, 0.012);
        const normal = th * 0.74;
        rod(
          tread,
          [cx - 0.025 * Math.sin(normal), cy, cz - end * 0.025 * Math.cos(normal)],
          [cx + 0.019 * Math.sin(normal), cy, cz + end * 0.019 * Math.cos(normal)],
          r * 0.83,
          14,
        );
        if (front && angle === 0.818) {
          for (const a of [-1, 1])
            for (const b of [-1, 1])
              oval(
                lamps,
                cx + 0.019 * a * Math.cos(normal) + Math.sin(normal) * 0.032,
                cy + 0.018 * b,
                cz + end * (Math.cos(normal) * 0.032 - a * 0.019 * Math.sin(normal)),
                0.011,
                0.011,
                0.013,
                5,
              );
        }
        for (const [radius, offset, paint] of [
          [r, 0, seal],
          [r * 0.89, 0.012, metal],
          [r * 0.81, 0.018, windowFrame],
          [r * (front && angle === 0.818 ? 0.03 : 0.56), 0.032, fill],
        ])
          patch(paint, 14, 1, (u, v) => {
            const dx = radius * v * Math.cos(Math.PI * 2 * u);
            return [
              cx + dx * Math.cos(normal) + offset * Math.sin(normal),
              cy + radius * v * Math.sin(Math.PI * 2 * u),
              cz + end * (offset * Math.cos(normal) - dx * Math.sin(normal)),
            ];
          });
      }
      strip([0x530f16, 0.36], 0.721, 0.967, 0.079, 0.191 * side, 0.196 * side, 1);
      strip([0x4b0c0d, 0.41], 0.13, 0.699, 0.003, 0.672 * side, 0.676 * side, 1, 4);
      for (const [theta, y, r, paint, circuit] of [
        [0.579, 1.12, 0.337, front ? 0xfff7dd : 0xff180c, front ? 3 : 4],
        [0.822, 1.12, 0.236, front ? 0xfff7dd : 0xff1309, front ? 3 : 4],
        [0.724, 3.207, 0.226, front ? 0x187cff : 0xf81100, front ? 3 : 4],
      ]) {
        if (!front && theta === 0.579) continue;
        const [x, , z] = face(theta * side, y, 0.059);
        contact.patch(
          [paint, 0.5, circuit, [734, 151, 268, 94]],
          1,
          1,
          (u, v) => [x + r * (2 * u - 1) * 0.89, y + r * (2 * v - 1), z - r * (2 * u - 1) * 0.4 * end * side],
          0,
        );
      }
      const [sx, sy, sz] = face(0.326 * side, 0.657);
      oval(metal, sx, sy, sz, 0.02, 0.017, 0.01, 7);
    }
    const decal = (material, width, lo, hi, push) =>
      patch(material, 16, 1, (u, v) => face(end * (u - 0.5) * width, mix(hi, lo, v), push));
    decal([0xffffff, 0.41, 0, front ? [4, 154, 238, 85] : [258, 154, 238, 85]], 0.38, 3.085, 3.24, 0.007);
    decal(windowFrame, 1.49, 2.677, 3.035, 0.003);
    decal(sign, 1.41, 2.718, 2.982, 0.008);
    if (front) {
      for (const dx of [0, 0.032]) {
        const blade = [
          face(-0.14 + dx, 1.305, 0.023),
          face(-0.474 + dx, 1.82, 0.029),
          face(-0.688 + dx, 2.075, 0.024),
        ];
        rod(seal, blade[0], blade[1], 0.012);
        rod(tread, blade[1], blade[2], 0.012);
      }
      rod(seal, face(-0.62, 1.47, 0.027), face(-0.62, 2.65, 0.028), 0.018);
      box(anthracite, 0, 1.396, -14.38, 1.51, 0.15, 0.5);
      box(windowFrame, 0, 1.45, -14.25, 1.44, 0.12, 0.36);
      box([0x2c3740, 0.6, -1], 0, 1.59, -13.61, 0.49, 0.92, 0.35);
      person(0, 1.419, -13.786, 0x33465b, 0xc1977a, true);
      box(windowFrame, 0, 1.626, -13.346, 1.83, 2.38, 0.079);
      box(anthracite, 0, 1.489, -14.297, 0.89, 0.164, 0.263);
      for (const x of [-0.143, 0.143]) {
        rod(tread, [x, 1.525, -14.22], [x, 1.617, -14.199], 0.019);
        box(metal, x, 1.615, -14.199, 0.135, 0.031, 0.067);
      }
      for (const s of [-1, 1]) {
        box(anthracite, s * 0.588, 1.474, -14.241, 0.213, 0.148, 0.232);
        box([0x45868f, 0.46, -1], s * 0.588, 1.55, -14.241, 0.173, 0.035, 0.18);
      }
      axis([0xffffff, 0.4, 1.6, [521, 151, 184, 94]], 2, 0.476, 1.537, -14.694, -0.218, 0.114, 0);
    } else {
      patch(caution, 9, 1, (u, v) => face(0.125 + u * 0.632, 1.71 - v * 0.22, 0.015));
      decal(tailLamp, 0.25, 1.62, 1.655, 0.017);
      box(cabin, 0, 0.94, 13.63, 2.14, 1.04, 0.28);
    }
    axis(anthracite, 1, 0, 0.14, end * (cap + 0.365), 1.87, 0, 0.73);
    // a thin gasket masks the curved windscreen-to-side joint.
    for (const x of [-1.232, 1.232]) box(windowFrame, x, 2.02, end * cap, 0.069, 1.463, 0.057);
    axis(cabin, 1, 0, 2.702, end * (cap + 0.36), 1.87, 0, 0.72);
    patch(red, 26, 1, (u, v) => {
      const [x, y, z] = face((u - 0.5) * Math.PI, 3.5);
      return [x, y, mix(z, end * cap, v)];
    });
  }

  function body(lo, hi) {
    const center = (lo + hi) / 2,
      length = hi - lo;
    box(tread, 0, 0.174, center, 2.29, 0.258, length);

    box([0x808285, 0.74, -1], 0, 0.366, center, 2.4, 0.085, length);
    box(cabin, 0, 2.713, center, 2.37, 0.148, length);
    box(anthracite, 0, 3.095, center, 2.32, 0.56, length);
    for (const s of [-1, 1]) {
      box([0xffecc7, 0.6, -3], s * 0.79, 2.611, center, 0.117, 0.066, length - 0.03);
      rod(handrail, [s * 0.844, 2.361, lo + 0.036], [s * 0.844, 2.361, hi - 0.036], 0.019);
      const roof = [
        [2.73, 1.226],
        [3.108, 1.217],
        [3.222, 1.198],
        [3.322, 1.166],
        [3.409, 1.113],
        [3.46, 1.061],
        [3.5, 0.945],
      ];
      for (let i = 1; i < roof.length; i++)
        patch(i === 1 ? white : red, 1, 1, (u, v) => [
          s * mix(roof[i - 1][1], roof[i][1], v),
          mix(roof[i - 1][0], roof[i][0], v),
          mix(lo, hi, u),
        ]);
    }
    axis(red, 1, 0, 3.497, center, 1.91, 0, length);
    box(metal, 0, 3.566, center, 1.655, 0.144, length - 0.49);
    box(anthracite, 0, 3.65, center, 1.591, 0.049, length - 0.57);
    for (let z = lo + 0.42; z < hi - 0.3; z += 0.2) box(metal, 0, 3.685, z, 1.564, 0.025, 0.042);
  }

  function sideWall(side, lo, hi) {
    const nearFront = lo === -cap;
    const x = side * 1.27;
    const tint = 0.044 * side;
    const section = (material, lower, upper, depth = 0, steps = 1) => {
      patch(material, steps, 1, (u, v) => {
        const z = mix(lo, hi, u);
        const y = mix(lower(z), upper(z), v);
        const edge = 0.067 * (1 - ramp(y / 0.9)) + 0.044 * ramp((y - 1.23) / 1.52);
        return [x - side * edge + side * depth, y, z];
      });
    };
    const stripe = (z) => (nearFront ? 0.252 + 0.62 * ease((z + cap) / 0.89) : 0.872);
    section(red, () => 0.13, stripe, 0, nearFront ? 16 : 1);
    section(white, stripe, () => 1.28, 0, nearFront ? 16 : 1);
    section(
      glass,
      () => 1.28,
      () => 2.742,
    );
    section(
      windowFrame,
      () => 1.278,
      () => 1.326,
      0.003,
    );
    section(
      windowFrame,
      () => 2.66,
      () => 2.749,
      0.003,
    );
    const spans = Math.max(1, Math.round((hi - lo) / 1.68));
    box([0xc1bcac, 0.61, -1], side * 1.164, 0.815, (lo + hi) / 2, 0.064, 0.836, hi - lo);
    for (let i = 0; i <= spans; i++) {
      const z = mix(lo + 0.021, hi - 0.021, i / spans);
      box(windowFrame, x - 0.53 * tint, 1.991, z, 0.055, 1.473, 0.049);
      if (i < spans) {
        const a = z + 0.024,
          b = z + (hi - lo) / spans - 0.06;
        if (!nearFront || i > 0) {
          box(windowFrame, x - 0.65 * tint, 2.414, (a + b) / 2, 0.032, 0.032, b - a);
          axis(anthracite, 0, x + side * 0.003, 0.838, (a + b) / 2, 0, 0.009, b - a);
          box([0xa1a4a2, 0.55, -1], x - side * 0.11, 1.259, (a + b) / 2, 0.12, 0.049, b - a);
        }
      }
    }
    if (nearFront) {
      patch(white, 12, 2, (u, v) => {
        const z = mix(lo, lo + 0.83, u);
        const low = 1.262 + 1.49 * (1 - (1 - u) ** 4);
        const y = mix(low, 3.1 - 0.356 * (1 - u) ** 3, v);
        return [side * (1.288 - 0.05 * ramp((y - 1.25) / 1.47)), y, z];
      });
      patch(red, 12, 1, (u, v) => [
        1.224 * side,
        mix(2.744 + 0.356 * (1 - (1 - u) ** 3), 3.116, v),
        mix(lo, lo + 0.83, u),
      ]);
      box(white, side * 1.287, 2.769, lo + 0.79, 0.126, 0.138, 0.192);
    }
    if (nearFront || hi === cap)
      axis(fleet, 0, side * 1.278, 1.148, nearFront ? lo + 0.423 : hi - 0.414, 0, 0.186, 0.41 * side);
    if (hi - lo > 2.2 && !nearFront) {
      const mid = (hi + lo) / 2,
        len = hi - lo - 0.48;
      box(red, 1.231 * side, 0.485, mid, 0.046, 0.641, len);
      axis(tread, 0, 1.262 * side, 0.817, mid, 0, 0.015, len);
      for (const z of [mid - len / 2 + 0.05, mid + len / 2 - 0.05])
        box(aluminum, side * 1.265, 0.26, z, 0.014, 0.021, 0.034);
    }
    for (let z = lo + 0.47; z < hi - 0.32; z += 0.745) {
      if (z < -13 || z > 13 || (nearFront && z < -11.67)) continue;
      const sx = 0.823 * side;
      box(seat, sx, 0.819, z, 0.56, 0.136, 0.497);
      box([0x46515c, 0.53, -1], sx, 1.067, z + 0.248, 0.577, 0.59, 0.072);
      box(seat, sx, 1.082, z + 0.187, 0.524, 0.482, 0.069);
      if ((Math.floor(Math.abs(z * 21) + side) + 3) % 4 === 1) {
        const skin = [0x7b4a30, 0xdaaf96, 0x9c6b54][Math.abs(Math.round(z * 10)) % 3];
        person(sx, 0.864, z - 0.009, side > 0 ? 0x345675 : 0x8b6746, skin);
      }
    }
  }
  function doorway(z, width) {
    const leaves = width > 1 ? 2 : 1;
    const leaf = width / leaves;
    for (const s of [-1, 1]) {
      const edge = z + s * (width / 2 + 0.039);
      box(windowFrame, 1.224, 1.554, edge, 0.082, 2.378, 0.077);
      rod(handrail, [0.92, 0.414, edge], [0.92, 2.58, edge], 0.026);
      box(white, 1.268, 2.792, edge, 0.112, 0.11, 0.151);
      box([amber, 0.23, -4], 1.338, 2.792, edge, 0.031, 0.07, 0.083);
    }
    box(metal, 1.218, 0.303, z, 0.186, 0.131, width + 0.062);
    box(threshold, 1.21, 0.393, z, 0.112, 0.036, width);
    box(seal, 1.227, 2.655, z, 0.079, 0.183, width);
    box(tread, 1.186, 0.185, z, 0.103, 0.101, width);
    for (let i = 0; i < leaves; i++) {
      const dz = z + (i - 0.5 * (leaves - 1)) * leaf;
      slide = leaves === 1 ? -Math.sign(z) * leaf : i === 0 ? -leaf : leaf;
      for (const s of [-1, 1]) box(seal, 1.278, 1.542, dz + (s * (leaf - 0.052)) / 2, 0.052, 2.239, 0.052);
      box(tread, 1.283, 0.46, dz, 0.054, 0.172, leaf);
      box(windowFrame, 1.279, 2.495, dz, 0.047, 0.209, leaf);
      box(windowFrame, 1.281, 1.053, dz, 0.058, 0.227, leaf);
      box(windowFrame, 1.277, 0.735, dz, 0.05, 0.476, leaf);
      axis(glass, 0, 1.286, 1.784, dz, 0, 1.25, leaf - 0.082);
      axis(doorSticker, 0, 1.31, 2.277, dz, 0, 0.171, 0.322);
      const button = dz - (leaf * 0.5 - 0.108) * Math.sign(slide);
      box(aluminum, 1.318, 1.122, button, 0.036, 0.141, 0.081);
      box([0x67d096, 0.19, 1.1], 1.348, 1.122, button, 0.029, 0.066, 0.062);
    }
    slide = 0;
    contact.patch(
      [0xffeac1, 0.4, 2, [734, 151, 268, 94]],
      2,
      2,
      (u, v) => [1.62 + (u - 0.5) * 1.92, 0.009, z + (v - 0.5) * (width + 1.41)],
      0,
    );
  }

  function accordion(z) {
    // the ribbed rubber joins are blended between adjoining rigid modules on the gpu.
    for (let i = 0; i < 19; i++) {
      const a = mix(z - gap, z + gap, i / 19),
        b = mix(z - gap, z + gap, (i + 1) / 19);
      const width = i % 2 === 0 ? 1.193 : 1.128,
        next = i % 2 === 0 ? 1.128 : 1.193;
      for (const s of [-1, 1])
        patch([i % 2 === 0 ? 0x2d3339 : 0x414950, 0.76], 1, 1, (u, v) => [
          s * mix(width, next, u),
          mix(0.28, 3.414, v),
          mix(a, b, u),
        ]);
      patch(tread, 1, 1, (u, v) => [mix(-1.16, 1.16, v), 2.283 + mix(width, next, u), mix(a, b, u)]);
    }
    box(tread, 0, 0.407, z, 2.184, 0.062, 0.86);
    for (const s of [-1, 1])
      for (const side of [-1, 1]) {
        box(tread, side * 1.19, 1.823, z + s * gap, 0.128, 3.17, 0.076);
        box(anthracite, side * 1.215, 1.83, z + s * (gap + 0.02), 0.054, 3.16, 0.028);
      }
  }
  function pantograph() {
    // the collector sits on the second section with its elbow towards the cab (-z).
    const elbow = -5.318, head = -3.691;
    for (const s of [-1, 1]) {
      box(anthracite, 0.46 * s, 3.731, -3.79, 0.115, 0.19, 0.951);
      rod(tread, [0.434 * s, 3.779, -3.55], [0.294 * s, 4.596, elbow], 0.049);
      rod(metal, [0.339 * s, 3.87, -3.63], [0.266 * s, 4.48, -4.87], 0.021);
      rod(anthracite, [0.295 * s, 4.591, elbow], [0.434 * s, 5.447, -3.724], 0.034);
      rod(metal, [0.286 * s, 4.57, -5.103], [0.434 * s, 5.435, -3.604], 0.018);
      box(tread, 0.437 * s, 5.474, -3.684, 0.049, 0.077, 0.484);
      const z = head + s * 0.196;
      box(tread, 0, 5.566, z, 1.45, 0.068, 0.053);
      for (const d of [-1, 1]) rod(metal, [0.724 * d, 5.56, z], [0.943 * d, 5.422, z], 0.02);
    }
    rod(anthracite, [-0.35, 4.599, elbow], [0.35, 4.599, elbow], 0.057);
    box(metal, 0, 5.435, head, 0.97, 0.042, 0.041);
  }

  for (const end of [-1, 1]) nose(end);
  for (let i = 0; i < 5; i++) {
    const lo = i === 0 ? -cap : hinges[i] + gap;
    const hi = i === 4 ? cap : hinges[i + 1] - gap;
    const door = doors.find(([z]) => z > lo && z < hi);
    body(lo, hi);
    sideWall(-1, lo, hi);
    if (door) {
      const [z, width] = door;
      sideWall(1, lo, z - width / 2);
      doorway(z, width);
      sideWall(1, z + width / 2, hi);
    } else sideWall(1, lo, hi);
    if (i < 4) accordion(hinges[i + 1]);
    if (i === 1 || i === 3)
      for (const s of [-1, 1]) axis(badge, 0, s * 1.23, 2.933, (lo + hi) / 2, 0, 0.272, 0.522 * s);
    if (i === 0 || i === 4) {
      const signZ = (i === 0 ? -1 : 1) * 9.981;
      axis(sign, 0, 1.269, 2.537, signZ - 0.382, 0, 0.202, 1.25);
      axis(sign, 0, -1.269, 2.537, signZ - 0.382, 0, 0.202, -1.25);
    }
    if (i % 2 === 0) {
      const center = (lo + hi) / 2;
      for (const s of [-1, 1])
        for (const offset of [-0.91, 0.91]) {
          const z = center + offset;
          rod(tread, [s * 0.69, 0.299, z], [s * 0.823, 0.299, z], 0.299, 18);
          box(anthracite, s * 0.811, 0.305, z, 0.036, 0.414, 0.389);
        }
    }
  }
  pantograph();
  // soft contact stays under the wheels even when cached city shadows are stationary.
  contact.patch(
    [0x030609, 0.75, 0, [514, 396, 372, 99]],
    3,
    36,
    (u, v) => [(u - 0.5) * 3.872, 0.004, (v - 0.5) * 31.7],
    0,
  );
  for (const side of [-1, 1]) {
    contact.patch(
      [0xe6f0ff, 0.4, 1, [734, 151, 268, 94]],
      4,
      4,
      (u, v) => [side * (0.64 + 0.63 * v) + (u - 0.5) * (2.47 + 4.73 * v), 0.008, -13.63 - 11.1 * v],
      0,
    );
    contact.patch(
      [0xff0914, 0.4, 4, [734, 151, 268, 94]],
      2,
      2,
      (u, v) => [side * 0.931 + (u - 0.5) * 1.78, 0.008, 13.985 + 3.12 * v],
      0,
    );
  }
  return [hull.geometry(), panes.geometry(), contact.geometry()];
}
