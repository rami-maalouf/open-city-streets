// six 23 m cars, four paired sliding doors on each side and continuous gangways.
import * as T from "./three.js";
import { batch, material, linear, grain, crest, label, lightPool } from "./subway-mesh.js";
import { randomStream } from "./surfaces.js";

const steel = 0xe3e2df,
  stripe = 0x95142a,
  trim = 0x2c303b;
export const doorCenters = [-3.35, -8.8, -14.25, -19.7];

function nose(destination, tail) {
  return material(
    (c, w, h) => {
      function path(d, fill, stroke, width = 3) {
        const p = new Path2D(d);
        if (fill) {
          c.fillStyle = fill;
          c.fill(p);
        }
        if (stroke) {
          c.lineWidth = width;
          c.strokeStyle = stroke;
          c.stroke(p);
        }
      }
      function mirror(draw) {
        draw();
        c.save();
        c.translate(w, 0);
        c.scale(-1, 1);
        draw();
        c.restore();
      }
      function lamp(x, y, r, fill) {
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fillStyle = fill;
        c.fill();
        c.strokeStyle = "#23242a";
        c.lineWidth = 6;
        c.stroke();
        c.strokeStyle = "#aea9a4";
        c.lineWidth = 2;
        c.stroke();
      }
      c.fillStyle = linear(c, 0, h, ["#494e51", "#bdbfc0", "#d5d6d8", "#c6c4bd", "#bcb7ac", "#999997"]);
      c.fillRect(0, 0, w, h);
      path(
        "M 0 0 H 1024 V 377 Q 1024 684 603 694 H421 Q0 684 0 377 Z",
        linear(c, 0, 697, ["#22242f", "#080b16", "#2c3038", "#292931", "#0d101a"]),
        "#cacbc7",
        5,
      );
      path("M0 737 Q 512 891 1024 737 L1024 910 H0 Z", "#15141b", "#5c5c5b", 3);
      mirror(() => {
        path(
          "M36 232 H336 L339 639 C108 624 27 577 36 232Z",
          linear(c, 0, 630, ["#1d2130", "#4d5256", "#282d35", "#101017"]),
          "#01040a",
          17,
        );
        path("M58 329 L89 301 L113 568 L80 552Z", "#e1dab817");
        path("M133 266 L147 266 L181 602 L169 602Z", "#e5f0fe1e");
        path("M216 252 L243 252 L257 414 L233 412Z", "#f9fbff0e");
        path("M59 419 L65 300 L220 292 L235 323 L59 348Z", "#b0b4ac37");
        path("M58 269 L320 244 L320 265 L68 298Z", "#d2cdb12d");
        path("M101 202 L117 99 Q122 80 155 80 H283 Q314 81 318 194 Z", "#383842", "#0b0d11", 6);
        lamp(185, 137, 23, tail ? "#ff2d27" : "#929699");
        lamp(257, 137, 25, tail ? "#862527" : "#f7f6f5");
        lamp(81, 833, 40, tail ? "#716865" : "#fffce9");
        lamp(161, 845, 20, "#b35614");
        path("M326 14 L352 198 L350 962", null, "#101116", 7);
        path("M10 580 L56 620 L95 629 L99 710 L19 694Z", "#ffffff12");
      });
      path("M380 221 H644 V633 H380 Z", linear(c, 0, 633, ["#2c3039", "#414242", "#131516"]), "#080914", 14);
      path("M379 303 L643 271 L643 288 L386 323Z", "#dedabc33");
      path("M359 62 H665 V184 H359 Z", "#070914", "#32323c", 7);
      c.shadowColor = "#ff7f00";
      c.shadowBlur = 10;
      label(c, destination, 512, 124, 76, "#ffae23", 272, 600);
      c.shadowBlur = 0;
      for (let y = 68; y < 184; y += 4) {
        c.fillStyle = "#2f16073a";
        c.fillRect(364, y, 294, 1);
      }
      label(c, "129", 201, 526, 42, "#ffab31", 100, 600);
      c.save();
      c.translate(415, 711);
      crest(c, 194, 87);
      c.restore();
      c.fillStyle = "#c4ae3a";
      c.fillRect(332, 935, 360, 33);
      label(c, "STAND CLEAR OF DOOR", 512, 952, 19, "#18171a", 250, 700);
      c.fillStyle = "#454449";
      c.fillRect(0, 974, w, 22);
      c.fillStyle = "#bdbeba";
      c.fillRect(0, 980, w, 4);
      grain(c, w, h, 28000, "#fff", 0.056);
    },
    1024,
    1024,
  );
}

function finishCab(b, mat, tail) {
  const { face, box, quad, tube } = b;
  function surface(u, v) {
    const y = 2.72 - 2.91 * v;
    const slope = Math.max(0, y - 0.62);
    const z = -0.102 * slope * slope - 0.29 * u * u;
    const width = 1.55 - 0.21 * Math.max(0, y - 1.7) ** 2;
    return [u * width, y, z];
  }
  const n = 28,
    m = 18;
  for (let i = 0; i < n; i++) {
    const a = (i * 2) / n - 1,
      d = ((i + 1) * 2) / n - 1;
    for (let j = 0; j < m; j++) {
      const v = j / m,
        q = (j + 1) / m;
      const k = 1 - 0.36 * (a * a) + 0.065 * Math.sin(i * 1.4);
      quad(
        surface(a, q),
        surface(d, q),
        surface(d, v),
        surface(a, v),
        0xffffff,
        tail ? mat.tail : mat.front,
        [i / n, v, 1 / n, 1 / m],
        1,
        k,
        k,
      );
    }
  }
  for (const s of [-1, 1]) {
    // taper in the cab cheeks around the windscreen.
    for (let j = 0; j < m; j++) {
      const v = j / m,
        q = (j + 1) / m;
      const u = surface(s, q),
        w = surface(s, v);
      quad([s * 1.55, u[1], -1.85], u, w, [s * 1.55, w[1], -1.85], steel, mat.steel, [0, v, 1, 1 / m]);
    }
    box(s * 1.56, 1.02, -1.3, 0.025, 2.14, 0.73, trim);
    box(s * 1.58, 1.02, -1.3, 0.02, 2.1, 0.698, steel, mat.steel);
    box(s * 1.599, 1.49, -1.29, 0.02, 0.88, 0.5, 0x21232a);
    box(s * 1.604, 0.72, -1.56, 0.035, 0.24, 0.029, 0x646363);
    tube([s * 1.57, 0.42, -0.79], [s * 1.57, 1.64, -0.84], 0.022, steel);
    face(
      s * 1.56,
      1.4,
      -2.27,
      0.65,
      0.265,
      0xffffff,
      tail ? mat.lastNumber : mat.firstNumber,
      s > 0 ? "x" : "-x",
    );
    const anchor = surface(s * 0.76, 0.686),
      link = surface(s * 0.48, 0.54);
    const blade = surface(s * 0.48, 0.292);
    for (const p of [anchor, link, blade]) p[2] += 0.042;
    tube(anchor, link, 0.017, 0x16191e);
    tube(link, blade, 0.017, 0x0b0f13);
    const [x, y, z] = surface(s * 0.842, 0.814);
    face(x, y, z + 0.118, 1.35, 1.35, 0xffffff, tail ? mat.redGlow : mat.glow);
    const [u, v, w] = surface(s * 0.513, 0.133);
    face(u, v, w + 0.082, 0.55, 0.55, 0xffffff, tail ? mat.redGlow : mat.glow);
  }
  box(0, -0.21, -0.47, 2.98, 0.1, 0.67, 0x46474d);
  box(0, -0.35, -0.41, 0.63, 0.32, 1.14, 0x232329);
  box(0, -0.39, 0.11, 0.44, 0.12, 0.25, 0x5b5a56);
}

function doorDisplay(c, current, next) {
  c.fillStyle = "#101216";
  c.fillRect(0, 0, 1536, 192);
  c.beginPath();
  c.arc(106, 96, 77, 0, 2 * Math.PI);
  c.fillStyle = "#ffcb12";
  c.fill();
  label(c, "1", 105, 102, 126, "#101216", 100, 800);
  label(c, current.toUpperCase(), 581, 102, 144, "#fff", 740, 800);
  c.fillStyle = "#74777a";
  c.fillRect(982, 27, 4, 138);
  label(c, "NEXT", 1258, 50, 55, "#ffcb12", 470, 700);
  label(c, next, 1258, 125, 94, "#fff", 477, 700);
}

function materials(plain, { destination, current, next }) {
  const number = (text) =>
    material(
      (c, w, h) => {
        label(c, text, w / 2, h / 2, h * 0.78, "#b72c26", w - 5, 600);
      },
      256,
      96,
      { transparent: true },
    );
  const white = material(
    (c, w, h) => {
      const r = randomStream(891);
      c.fillStyle = linear(c, 0, h, [
        "#898783",
        "#d5d0bc",
        "#aaa89e",
        "#faf7ec",
        "#d8d5c7",
        "#c6c4bf",
        "#9f9e98",
        "#a7a7a4",
        "#b6b4ad",
        "#a59e90",
        "#79776e",
      ]);
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 490; i++) {
        c.fillStyle = i % 2 ? "#38383512" : "#ffffff29";
        c.fillRect(r() * w - 84, r() * h, r() * 126, 0.7);
      }
    },
    512,
    512,
  );
  const windows = material(
    (c, w, h) => {
      c.fillStyle = linear(c, 0, h, ["#96b7c8", "#46678d", "#354157", "#121725"]);
      c.fillRect(0, 0, w, h);
      for (let i = -70; i < w; i += 127) {
        c.fillStyle = "#ffffff37";
        c.fillRect(i, 19, 116, 6);
      }
    },
    512,
    256,
    { transparent: true, opacity: 0.21, depthWrite: false },
  );
  const display = material((c) => doorDisplay(c, current, next), 1536, 192);
  const floor = material(
    (c, w, h) => {
      c.fillStyle = linear(c, w, 0, [
        "#43434a",
        "#676870",
        "#a39fa0",
        "#98959c",
        "#a39fa0",
        "#676870",
        "#43434a",
      ]);
      c.fillRect(0, 0, w, h);
      grain(c, w, h, 34000, "#302932", 0.22);
      grain(c, w, h, 29000, "#e3dfd8", 0.13);
    },
    512,
    512,
  );
  const velour = material(
    (c, w, h) => {
      c.fillStyle = linear(c, w, 0, ["#888", "#eee", "#fff", "#eee", "#888"]);
      c.fillRect(0, 0, w, h);
      grain(c, w, h, 3600, "#261c27", 0.2);
    },
    128,
    128,
  );
  const warning = material(
    (c, w, h) => {
      c.fillStyle = "#e8bf25";
      c.fillRect(0, 0, w, h);
      label(c, "STAND CLEAR OF DOORS", w / 2, h / 2, 22, "#222", w - 16, 700);
    },
    288,
    36,
  );
  return {
    plain,
    floor,
    velour,
    steel: white,
    windows,
    warning,
    display,
    firstNumber: number("5416"),
    lastNumber: number("5411"),
    front: nose(destination, false),
    tail: nose(destination, true),
    glow: lightPool("#ffe8b7", 0.74),
    redGlow: lightPool("#ff4433", 0.79),
  };
}

function car(mat, cab, tail = false) {
  const root = new T.Object3D();
  const b = batch(root, mat.plain);
  const { box, face, tube, quad } = b;
  const start = cab ? -1.85 : -0.23,
    end = -22.77,
    length = start - end,
    mid = (start + end) / 2;
  box(0, -0.14, mid, 3.075, 0.26, length, 0x797879);
  face(0, -0.001, mid, 3.02, length, 0xffffff, mat.floor, "y", 1, 9);
  for (const x of [-0.68, 0.68]) {
    face(x, 2.227, mid, 0.286, length, 0xfffef5, mat.plain, "y");
    for (const edge of [-0.17, 0.17]) box(x + edge, 2.243, mid, 0.025, 0.045, length, 0x454545);
  }
  box(0, -0.42, -11.5, 2.71, 0.41, 20.8, 0x292b30);
  box(0, 2.49, mid, 3.05, 0.41, length, 0xaca9a2);
  for (const s of [-1, 1]) {
    box(s * 1.49, 2.25, mid, 0.142, 0.43, length, 0xdbd8c9);
    box(s * 1.48, 2.48, mid, 0.08, 0.15, length, steel, mat.steel);
    box(s * 1.52, 2.13, mid, 0.09, 0.035, length, 0x373738);
    box(s * 1.54, 0.01, mid, 0.1, 0.077, length, 0xeceadf);
    box(s * 0.68, 2.257, mid, 0.283, 0.049, length, 0xffffff);
    box(s * 0.59, -0.001, mid, 0.048, 0.014, length, stripe);
    box(s * 0.35, 2.268, mid, 0.039, 0.03, length, 0x736d5d);
    for (let i = 0; i < 8; i++) box(s * 0.5, 2.218, start - 1 - i * 2.65, 1.35, 0.02, 0.02, 0x898989);
    for (const z of [-4.1, -18.9]) {
      box(s * 1.2, -0.69, z, 0.3, 0.39, 2.67, 0x25262a);
      for (const d of [-0.96, 0.96])
        tube([s * 0.68, -0.77, z + d], [s * 0.85, -0.77, z + d], 0.38, 0x49494a, 16);
    }
    function wall(z, width) {
      if (width <= 0) return;
      box(1.47 * s, 1.057, z, 0.168, 2.005, width, 0xe1dfd3);
      face(1.556 * s, 1.052, z, width, 2.026, 0xffffff, mat.steel, "x");
    }
    let prior = start;
    for (const z of doorCenters) {
      const last = z + 0.78;
      if (prior === start) wall((prior + last) / 2, prior - last);
      else {
        const mid = (prior + last) / 2,
          w = prior - last,
          glass = 2.42;
        wall(prior - (w - glass) / 4, (w - glass) / 2);
        wall(last + (w - glass) / 4, (w - glass) / 2);
        box(s * 1.47, 0.417, mid, 0.17, 0.759, glass, 0xcecfc9);
        face(s * 1.56, 0.411, mid, glass, 0.735, 0xffffff, mat.steel, "x", [0, 0.64, 1, 0.36]);
        box(s * 1.47, 1.935, mid, 0.17, 0.31, glass, 0xe2dfd5);
        face(s * 1.56, 1.925, mid, glass, 0.29, 0xffffff, mat.steel, "x", [0, 0, 1, 0.15]);
        for (const u of [-1, 1]) {
          box(s * 1.495, 1.29, mid + u * 1.175, 0.145, 1.02, 0.073, trim);
          box(s * 1.495, 1.29 + u * 0.48, mid, 0.15, 0.071, glass, trim);
        }
        face(s * 1.496, 1.29, mid, glass, 0.99, 0xffffff, mat.windows, "x");
        // recessed plinths and blue priority pairs beside the outer doors.
        box(s * 1.25, 0.053, mid, 0.41, 0.106, 2.89, 0x414249);
        box(s * 1.198, 0.245, mid, 0.48, 0.292, 3.03, 0xb9bab6);
        for (let i = -2; i <= 2; i++) {
          const at = mid + 0.556 * i;
          const priority = (z === doorCenters[1] && i > 0) || (z === doorCenters[3] && i < 0);
          const fabric = priority ? 0x226caf : 0xc51f37;
          box(s * 1.153, 0.445, at, 0.479, 0.096, 0.54, fabric, mat.velour);
          box(s * 1.349, 0.672, at, 0.079, 0.42, 0.54, fabric, mat.velour);
          box(s * 1.151, 0.398, at, 0.51, 0.018, 0.55, steel);
        }
        for (const u of [-1, 1]) {
          const t = mid + 1.493 * u;
          tube([s * 0.935, 0.01, t], [s * 0.935, 2.223, t], 0.024, steel);
          tube([s * 0.935, 0.8, t], [s * 0.935, 1.71, t], 0.026, stripe);
          tube([s * 0.935, 0.71, t], [s * 1.35, 0.71, t], 0.021, steel);
        }
        tube([s * 0.935, 2.05, mid - 1.49], [s * 0.935, 2.05, mid + 1.49], 0.018, steel);
        for (const i of [-1, 0, 1]) {
          const z = mid + 0.65 * i;
          tube([s * 0.935, 2.05, z], [s * 0.935, 1.832, z - 0.078], 0.011, 0x49444a);
          tube([s * 0.935, 2.05, z], [s * 0.935, 1.832, z + 0.078], 0.011, 0x49444a);
          tube([s * 0.935, 1.832, z - 0.078], [s * 0.935, 1.832, z + 0.078], 0.013, 0x696569);
        }
      }
      prior = z - 0.78;
      for (const u of [-1, 1]) box(s * 1.472, 1.04, z + u * 0.77, 0.184, 2.058, 0.057, 0x555250);
      box(s * 1.481, 2.079, z, 0.193, 0.054, 1.542, 0xeeeeee);
      box(s * 1.38, 2.084, z, 0.033, 0.03, 1.51, stripe);
      face(s * 1.378, 2.191, z, 1.51, 0.185, 0xffffff, mat.display, s === 1 ? "-x" : "x");
      box(s * 1.333, 0.003, z, 0.405, 0.025, 1.503, 0xbebbb1);
      box(s * 0.57, 0.004, z + 0.66, 1.16, 0.013, 0.042, stripe);
      box(s * 0.57, 0.004, z - 0.66, 1.16, 0.013, 0.042, stripe);
    }
    wall((prior + end) / 2, prior - end);
    box(s * 1.22, 1.095, end, 0.47, 2.18, 0.075, 0xe6e5dc);
    for (let j = 0; j < 6; j++) {
      box(s * 1.119, 1.11, end - j * 0.082, 0.32, 0.71 + 1.53, 0.089, j % 2 ? 0x888680 : 0x45454a);
      box(0, 0.002, end - j * 0.082, 2, 0.025, 0.074, j % 2 ? 0x808084 : 0x57575b);
    }
    quad(
      [s * 1.55, 2.45, start],
      [s * 1.55, 2.45, end],
      [s * 1.326, 2.72, end],
      [s * 1.326, 2.72, start],
      0xc7c7bf,
    );
  }
  if (cab) {
    box(0, 1.1, -1.845, 2.908, 2.22, 0.08, 0xf2efea);
    finishCab(b, mat, tail);
  }
  b.finish();
  return root;
}

function doors(mat, side, dir) {
  const group = new T.Object3D();
  const { box, face, finish } = batch(group, mat.plain);
  const x = side * 1.473;
  for (const center of doorCenters) {
    const z = center + 0.366 * dir;
    box(x, 0.39, z, 0.047, 0.76, 0.726, steel, mat.steel);
    box(x, 1.874, z, 0.047, 0.331, 0.726, steel, mat.steel);
    box(x, 1.25, z + 0.293 * dir, 0.047, 1.01, 0.14, steel, mat.steel);
    box(x, 1.25, z - 0.293 * dir, 0.047, 1.01, 0.14, steel, mat.steel);
    box(x, 1.25, z - 0.35 * dir, 0.053, 1.96, 0.026, trim);
    for (const u of [-1, 1]) {
      box(x, 1.239, z + u * 0.232, 0.061, 0.979, 0.045, trim);
      box(x, 1.239 + u * 0.47, z, 0.061, 0.036, 0.49, trim);
    }
    face(x, 1.235, z, 0.48, 0.93, 0xffffff, mat.windows, "x");
    for (const sign of [-1, 1])
      face(x + sign * 0.031, 0.93, z, 0.48, 0.066, 0xffffff, mat.warning, sign > 0 ? "x" : "-x");
  }
  finish();
  return group;
}

export function createRocket(root, plain, service) {
  const group = new T.Object3D();
  group.name = "Toronto Rocket 5411-5416";
  root.add(group);
  const mat = materials(plain, service);
  let headsign = service.destination;
  const coach = car(mat, false);
  const doorSets = [-1, 1].flatMap((side) =>
    [-1, 1].map((dir) => ({ mesh: doors(mat, side, dir), side, dir })),
  );
  const moving = [];
  for (let i = 0; i < 6; i++) {
    const end = i === 5;
    const g = i === 0 ? car(mat, true) : end ? car(mat, true, true) : coach.clone();
    g.position.z = -23 * (i + (end ? 1 : 0));
    if (end) g.rotation.y = Math.PI;
    group.add(g);
    for (const { mesh, side, dir } of doorSets) {
      const leaf = mesh.clone();
      g.add(leaf);
      if (side === (end ? 1 : -1)) moving.push([leaf, dir]);
    }
  }
  return {
    group,
    open(amount) {
      for (const [leaf, dir] of moving) leaf.position.z = dir * amount * 0.685;
    },
    arrive({ destination, current, next }) {
      const display = mat.display.map;
      doorDisplay(display.image.getContext("2d"), current, next);
      display.needsUpdate = true;
      if (headsign === destination) return;
      headsign = destination;
      const old = mat.front.map;
      const replacement = nose(destination, false);
      mat.front.map = replacement.map;
      replacement.dispose();
      old.dispose();
    },
  };
}
