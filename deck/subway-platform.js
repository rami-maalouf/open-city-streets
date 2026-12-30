import * as T from "./three.js";
import { material, linear, grain, lightPool, label, batch, crest } from "./subway-mesh.js";
import { randomStream } from "./surfaces.js";

function pavement(yellow) {
  return material(
    (c, w, h) => {
      c.fillStyle = yellow ? "#cc9227" : "#807d72";
      c.fillRect(0, 0, w, h);
      const r = randomStream(521);
      for (let y = 0; y < h; y += 128)
        for (let x = 0; x < w; x += 128) {
          c.fillStyle = yellow ? "#ffce35" : `hsl(36,10%,${73 + 5 * r()}%)`;
          c.fillRect(x + 1, y + 1, 126, 126);
          if (yellow) {
            for (let u = 8; u < 128; u += 16)
              for (let v = 8; v < 128; v += 16) {
                for (const [color, off] of [
                  ["#c48616", 1],
                  ["#ffe873", -1],
                ]) {
                  c.beginPath();
                  c.arc(x + u + off, y + v + off, 3.8, 0, Math.PI * 2);
                  c.fillStyle = color;
                  c.fill();
                }
              }
          }
        }
      grain(c, w, h, 46000, "#18151a", 0.18);
      grain(c, w, h, 25000, "#f8f6ee", 0.12);
      c.fillStyle = linear(c, 0, h, ["#17141d27", "#ffffff20", "#fff0", "#0000000a", "#17141d27"]);
      c.fillRect(0, 0, w, h);
    },
    512,
    512,
  );
}

function tiles(name) {
  return material(
    (c, w, h) => {
      const random = randomStream(923);
      c.fillStyle = "#b1aea3";
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++)
        for (let j = -1; j <= 14; j++) {
          const x = (j + (i % 2) / 2) * 144,
            y = i * 68;
          const hue = {
            Queen: 50,
            Museum: 39,
            King: 46,
            Osgoode: 69,
            "St Andrew": 163,
            Wellesley: 51,
            College: 85,
            TMU: 154,
            "St George": 150,
            "Queen's Park": 140,
          }[name];
          c.fillStyle = hue ? `hsl(${hue},23%,${74 + random() * 5}%)` : `hsl(35,17%,${87 + random() * 4}%)`;
          c.fillRect(x, y, 142, 66);
          c.fillStyle = "#fff5";
          c.fillRect(x + 2, y + 1, 140, 2);
        }
      c.fillStyle = linear(c, 0, h, ["#322b2655", "#ffecb913", "#fff0", "#352b2340", "#090608aa"]);
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#2b2828";
      c.fillRect(0, h - 32, w, 32);
    },
    2016,
    544,
  );
}
function stationName(name) {
  return material(
    (c, w, h) => {
      c.fillStyle = "#faf8ee";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#edb307";
      c.fillRect(0, h - 15, w, 15);
      label(c, name.toUpperCase(), w / 2, h * 0.47, 113, "#25252b", w - 70, 700);
    },
    1024,
    176,
  );
}
function sign(station, dest, next) {
  return material(
    (c, w, h) => {
      c.fillStyle = "#16161b";
      c.fillRect(0, 0, w, h);
      c.fillStyle = "#ffbf00";
      c.beginPath();
      c.arc(131, 136, 92, 0, 2 * Math.PI);
      c.fill();
      label(c, "1", 131, 142, 141, "#111", 120, 700);
      label(c, station.toUpperCase(), 555, 141, 159, "#fff", 570, 700);
      c.fillStyle = "#696972";
      c.fillRect(880, 39, 4, 192);
      c.fillStyle = "#fff";
      c.textAlign = "left";
      c.font = "600 70px Helvetica, sans-serif";
      c.fillText((station === "Union" ? "Northbound to " : "To ") + dest, 925, 97, 568);
      c.fillStyle = "#cecbc7";
      c.font = "500 50px Helvetica, sans-serif";
      c.fillText("Next station   " + next, 928, 187, 568);
      c.fillStyle = "#edb307";
      c.fillRect(0, h - 17, w, 17);
    },
    1536,
    288,
  );
}

function exitSign(station) {
  const detail = station === "Union" ? "GO Trains · VIA Rail · UP Express" : "Street level";
  return displayMaterial("EXIT ↑", detail, "#c92230");
}

function displayMaterial(title, detail, color) {
  return material(
    (c, w, h) => {
      c.fillStyle = "#19191f";
      c.fillRect(0, 0, w, h);
      c.fillStyle = color;
      c.fillRect(0, 0, w * 0.31, h);
      label(c, title, w * 0.155, h * 0.52, 62, "#fff", w * 0.276, 700);
      label(c, detail, w * 0.65, h * 0.52, 48, "#fff", w * 0.64, 500);
    },
    768,
    102,
  );
}
function ad(seed) {
  const topics = [
    ["WATERFRONT", "Toronto • After dark", "#233762", "#92c8f7"],
    ["THE CITY", "Summer on the island", "#96333c", "#ffbb57"],
    ["NORTH", "The ravine trails", "#193f36", "#88c296"],
  ];
  const [word, tag, bg, ink] = topics[seed];
  return material(
    (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      const r = randomStream(seed + 732);
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.43, 162, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 60; i++) {
        const x = r() * w,
          y = h * (0.39 + 0.36 * r());
        ctx.fillStyle = bg;
        ctx.fillRect(x, y, w * r() * 0.23, h - y);
        if (seed === 2) {
          ctx.beginPath();
          ctx.moveTo(x - 35, y + 50);
          ctx.lineTo(x, y - 130);
          ctx.lineTo(x + 35, y + 50);
          ctx.fill();
        }
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      label(ctx, word, w / 2, h * 0.11, 67, "white", w * 0.85, 800);
      label(ctx, tag, w / 2, h * 0.82, 36, ink, w * 0.85, 500);
      ctx.fillStyle = ink;
      ctx.fillRect(w * 0.39, h * 0.92, w * 0.22, 4);
      grain(ctx, w, h, 47000, "#111", 0.26);
    },
    512,
    768,
  );
}

export function platform(root, plain, station, dest, next) {
  const group = new T.Object3D();
  group.name = "Line 1 platform";
  root.add(group);
  const { box, face, finish, tube } = batch(group, plain);
  const tileSign = stationName(station);
  const wall = tiles(station),
    board = sign(station, dest, next);
  const concrete = material(
    (c, w, h) => {
      c.fillStyle = "#858077";
      c.fillRect(0, 0, w, h);
      c.fillStyle = linear(c, w, 0, ["#15111b66", "#cdcbbe11", "#b0aa9911", "#110e111f"]);
      c.fillRect(0, 0, w, h);
      grain(c, w, h, 37000, "#3e3931", 0.53);
    },
    512,
    512,
  );
  const floor = pavement(false),
    edge = pavement(true);
  const ads = [0, 1, 2].map(ad);
  const exit = exitSign(station);
  const light = lightPool("#fff1cc", 0.23);
  const shadow = lightPool("#0b0911", 0.72, false);
  const spot = lightPool("#ffedbc", 0.34);
  face(-4.63, 0, -66, 5.93, 158, 0xffffff, floor, "y", 3, 79);
  face(-1.956, 0.009, -66, 0.609, 158, 0xffffff, edge, "y", 0.5, 132);
  box(-1.63, -0.15, -66, 0.058, 0.32, 158, 0xbdb9aa);
  box(-2.73, -0.746, -66, 0.61, 0.99, 158, 0x444341);
  face(-7.57, 1.68, -66, 158, 3.37, 0xffffff, wall, "x", 13, 1);
  face(2.35, 1.68, -66, 158, 3.37, 0xc6c1ba, wall, "-x", 13, 1);
  box(2.46, -0.4, -66, 0.21, 1.2, 158, 0x3d3834);
  for (const y of [-0.28, -0.39, -0.48, -0.66]) tube([2.285, y, -145], [2.285, y, 13], 0.037, 0x181719);
  for (let i = 0; i < 80; i++) box(2.254, -0.53, 12 - i * 1.98, 0.047, 0.81, 0.088, 0x75706a);
  box(-7.53, 2.18, -3.35, 0.1, 0.441, 3.12, 0x17171e);
  face(-7.475, 2.18, -3.35, 3.09, 0.41, 0xffffff, exit, "x");
  face(-2.65, 3.218, -66, 10.04, 158, 0xffffff, concrete, "y", 6, 79);
  for (const end of [-145, 13]) {
    box(-5, 1.5, end, 5.5, 4.2, 0.27, 0x343434);
    box(-2.28, 1.44, end, 0.102, 4.25, 0.52, 0x16161c);
    box(0, 3.01, end, 4.55, 0.335, 0.61, 0x282626);
  }
  for (const x of [-7.23, -5.7, -4.6, -3.5, -1.86, -0.98, 0.77, 1.75]) {
    box(x, 3.214, -66, 0.165, 0.21, 158, 0x525052);
  }
  // cable trays, ribbed ceiling and fluorescent housings follow the tracks.
  for (const x of [-1.52, -1.39, 0.19, 0.33]) tube([x, 3.114, 13], [x, 3.114, -145], 0.052, 0x36373b);
  for (let i = 0; i < 66; i++) {
    const z = 11.76 - i * 2.398;
    box(-2.65, 3.125, z, 9.8, 0.175, 0.133, 0x8b877d);
    for (const x of [-6.65, -2.6, 1.976]) {
      box(x, 3.017, z, 0.41, 0.123, 2.396, 0xa59f93);
      for (const off of [-0.087, 0.087]) box(x + off, 2.942, z, 0.138, 0.048, 2.298, 0xfffbe7);
      face(x, 2.919, z, 0.275, 2.289, 0xfffcea, plain, "y");
      if (x < 0) face(x, 0.032, z, 1.74, 4.32, 0xffffff, light, "y");
    }
    if (i % 3 === 1) {
      face(2.318, 2.464, z, 6, 2.56, 0xffffff, light, "-x");
      face(-7.531, 2.364, z, 6, 2.56, 0xffffff, light, "x");
    }
  }
  for (let i = 0; i < 21; i++) {
    const z = 9.8 - i * 7.35;
    // keep the names between posters and columns, with a clear bay for transfers.
    face(2.312, 1.717, i === 1 ? 0.59 : z - 4.68, 3.15, 0.552, 0xffffff, tileSign, "-x");
    if (i !== 1) face(-7.545, 1.717, z - 4.68, 3.15, 0.552, 0xffffff, tileSign, "x");
    box(-5.5, 1.59, z, 0.555, 3.18, 0.555, 0xd0cec5);
    box(-5.5, 0.137, z, 0.61, 0.274, 0.61, 0x605e57);
    box(-5.5, 2.91, z, 0.72, 0.31, 0.7, 0xcac5b8);
    box(-5.5, 1.94, z, 0.574, 0.145, 0.574, 0x21202a);
    face(-5.21, 1.94, z, 0.57, 0.122, 0xffffff, tileSign, "x");
    face(-5.79, 1.94, z, 0.57, 0.122, 0xffffff, tileSign, "-x");
    face(-5.5, 1.94, z + 0.29, 0.57, 0.122, 0xffffff, tileSign);
    face(-5.5, 1.94, z - 0.29, 0.57, 0.122, 0xffffff, tileSign, "z", [1, 0, -1, 1]);
    face(-5.5, 0.029, z, 2.23, 1.78, 0xffffff, shadow, "y");
    if (i % 3 === 1) {
      const x = -3.92,
        at = z - 1.22;
      for (const dx of [-0.96, 0.96]) box(x + dx, 2.969, at, 0.03, 0.455, 0.029, 0x23232a);
      box(x, 2.54, at, 2.69, 0.538, 0.112, 0x383841);
      face(x, 2.54, at + 0.06, 2.65, 0.497, 0xffffff, board);
      face(x, 2.54, at - 0.06, 2.65, 0.497, 0xffffff, board, "z", [1, 0, -1, 1]);
    }
    if (i % 3 === 0) {
      box(-5.5, 2.56, z + 0.37, 2.54, 0.354, 0.142, 0x14141b);
      face(-5.5, 2.56, z + 0.445, 2.51, 0.334, 0xffffff, exit);
    }
    if (i % 2 === 0) {
      face(-7.07, 0.016, z - 2.5, 1.43, 3.42, 0xffffff, shadow, "y");
      box(-7.12, 0.38, z - 2.5, 0.52, 0.151, 2.26, 0xb5b0a8);
      box(-7.35, 0.66, z - 2.5, 0.112, 0.467, 2.26, 0xb5b0a8);
      for (const dz of [-0.85, 0.85]) box(-7.12, 0.19, z - 2.5, 0.15, 0.38, 0.09, 0x454343);
    }
    for (const x of [-7.539, 2.31]) {
      if (i === 1) continue;
      box(x, 1.48, z - 1.6, 0.072, 1.928, 1.337, 0x343436);
      const s = Math.sign(x);
      face(x - s * 0.041, 1.48, z - 1.6, 1.206, 1.81, 0xffffff, ads[i % 3], s === 1 ? "-x" : "x");
      face(x - s * 0.055, 2.38, z - 1.6, 1.51, 0.91, 0xffffff, spot, "x");
    }
  }
  finish();
  return {
    group,
    rename(name, dest, next) {
      for (const [current, replacement] of [
        [tileSign, stationName(name)],
        [wall, tiles(name)],
        [board, sign(name, dest, next)],
        [exit, exitSign(name)],
      ]) {
        current.map.dispose();
        current.map = replacement.map;
        replacement.dispose();
      }
    },
  };
}

export function tunnel(root, plain) {
  const group = new T.Object3D();
  root.add(group);
  const { box, face, tube, finish } = batch(group, plain);
  const halo = lightPool("#efdbc0", 0.45);
  const gravel = material(
    (c, w, h) => {
      c.fillStyle = "#373231";
      c.fillRect(0, 0, w, h);
      grain(c, w, h, 19000, "#ddd7bb", 0.12);
      grain(c, w, h, 19000, "#0c090b", 0.44);
    },
    256,
    256,
  );
  face(-2.65, -1.302, 0, 11.45, 680, 0xffffff, gravel, "y", 6, 340);
  for (const s of [-1, 1]) {
    box(s * (s === 1 ? 2.78 : 7.95), 1.04, 0, 0.35, 4.79, 680, 0x1b1b20);
    for (let i = 0; i < 5; i++)
      tube(
        [s * (s === 1 ? 2.485 : 7.68), i * 0.145 - 0.39, -340],
        [s * (s === 1 ? 2.485 : 7.68), i * 0.145 - 0.39, 340],
        0.036,
        0x64584a,
      );
    const x = s * 0.7475;
    box(x, -1.176, 0, 0.057, 0.165, 680, 0x6b6561);
    box(x, -1.083, 0, 0.087, 0.033, 680, 0xaaa599);
    box(x, -1.261, 0, 0.151, 0.027, 680, 0x464343);
  }
  box(-2.65, 3.53, 0, 11.45, 0.51, 680, 0x121217);
  for (let j = -16; j < 16; j++) {
    const z = j * 20;
    for (const s of [-1, 1]) {
      box(s * (s === 1 ? 2.465 : 7.67), 1.865, z, 0.056, 0.118, 1.66, 0xffedb7);
      face(s * (s === 1 ? 2.401 : 7.632), 1.866, z, 4.59, 2.61, 0xffffff, halo, "x");
      for (let k = 0; k < 8; k++)
        box(s * (s === 1 ? 2.554 : 7.715), 1.05, z + k * 2.5, 0.082, 4.65, 0.144, 0x353437);
    }
    for (let k = 0; k < 31; k++) box(0, -1.292, z + (20 * k) / 31, 2.59, 0.053, 0.245, 0x4f4b47);
  }
  finish();
  return group;
}

export function entranceSigns(root, stations) {
  const group = new T.Object3D();
  group.name = "TTC subway entrances";
  root.add(group);
  const plain = material();
  const sign = material(crest, 384, 164, { alphaTest: 0.5 });
  const graphics = batch(group, plain);
  const { box, finish } = graphics;
  for (const station of stations) {
    const ink = displayMaterial("1", station.name, "#e0ad26");
    for (const [, , x, z, yaw] of station.entrances) {
      box(x, 1.82, z, 0.105, 3.49, 0.105, 0x484b50);
      box(x, 0.21, z, 0.3, 0.42, 0.3, 0x3a3937);
      box(x, 1.155, z, 0.139, 0.92, 0.139, 0xd81928);
      for (const direction of [yaw, yaw + Math.PI]) {
        const s = Math.sin(direction),
          c = Math.cos(direction);
        function board(y, w, h, map) {
          const a = w / 2,
            b = h / 2;
          const p = (u, v) => [x + 0.065 * s + c * u, y + v, z + 0.065 * c - u * s];
          graphics.quad(p(-a, -b), p(a, -b), p(a, b), p(-a, b), 0xffffff, map);
        }
        board(3.785, 1.623, 0.69, sign);
        board(3.19, 1.672, 0.314, ink);
      }
    }
    if (!station.entrances.length) {
      ink.map.dispose();
      ink.dispose();
    }
  }
  finish();
  return group;
}
