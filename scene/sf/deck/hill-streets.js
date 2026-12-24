import * as T from "./three.js";

const blades = [
  "Hyde",
  "Steiner",
  "Filbert",
  "Lombard",
  "Hayes",
  "Wisconsin",
  "Fillmore",
  "Chestnut",
  "Francisco",
  "Taylor",
  "Jones",
  "Grove",
];

// one sheet carries the stop sign and the names of the streets.
export function streetSigns() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  for (let i = 0; i <= blades.length; i++) {
    ctx.setTransform(1, 0, 0, 1, (i % 4) * 256, Math.floor(i / 4) * 256);
    if (!i) {
      ctx.beginPath();
      for (let j = 0; j < 8; j++)
        ctx.lineTo(
          128 + 131 * Math.cos(((j + 0.5) * Math.PI) / 4),
          128 + 131 * Math.sin(((j + 0.5) * Math.PI) / 4),
        );
      ctx.closePath();
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.fillStyle = "#c12221";
      ctx.fill();
      ctx.font = "bold 73px Arial";
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff";
      ctx.fillText("STOP", 128, 154, 208);
    } else {
      ctx.fillStyle = "#f8f8ed";
      ctx.fillRect(0, 0, 256, 256);
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#3b3e38";
      ctx.strokeRect(6, 8, 244, 240);
      ctx.setTransform(1, 0, 0, 3, (i % 4) * 256, Math.floor(i / 4) * 256);
      ctx.fillStyle = "#202328";
      ctx.font = "bold 39px Arial";
      ctx.textAlign = "center";
      ctx.fillText(blades[i - 1].toUpperCase() + " ST", 128, 57, 225);
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return new T.MeshBasicMaterial({
    map,
    side: T.DoubleSide,
    vertexColors: true,
    alphaTest: 0.44,
    toneMapped: false,
  });
}

const white = 0xffffff;

function post(face, x, y, z, h, r, color) {
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5,
      b = ((i + 1) * 2 * Math.PI) / 5;
    const at = (u, v) => [x + r * Math.cos(u), y + v, z + r * Math.sin(u)];
    face(at(a, 0), at(b, 0), at(b, h), at(a, h), color);
  }
}

export function streetDetails(solid, cutout, plant, height, [a, b, c, d, half, left, right, name]) {
  const length = Math.hypot(c - a, d - b);
  if (length < 28) return;
  const dx = (c - a) / length,
    dz = (d - b) / length;
  const at = (p, q, h) => {
    const x = a + dx * p - dz * q,
      z = b + dz * p + dx * q;
    return [x, height(x, z) + h, z];
  };
  const index = blades.indexOf(name.split(" ")[0]);
  const n = Math.abs(Math.floor(a * 73 + b * 7));
  const hyde = name === "Hyde Street";
  const park = name === "Steiner Street" && a >= 1935 && a < 2142;
  if (park) {
    // the lawn on the far side of steiner rises toward alamo square.
    for (let u = 7; u < length - 7; u += 4)
      for (let q = 9; q < 81; q += 4) {
        const v = Math.min(u + 4, length - 7);
        solid(at(u, q, 0.082), at(v, q, 0.082), at(v, q + 4, 0.082), at(u, q + 4, 0.082), 0x87925b);
      }
    for (let k = 0; k < 22; k++) {
      // cypresses and other old evergreens stand around the top of the lawn.
      plant(...at(14 + ((k * 71) % 75), 14 + ((k * 37) % 61), 0), k % 3 ? "montereyCypress" : "eucalyptus", 8 + (k % 6) * 1.3);
    }
  }
  for (let dir of [-1, 1]) {
    const off = dir * (half + 1.05);
    for (let u = 14 + ((n + (dir + 1) * 5) % 13); u < length - 9; u += 20 + (n % 8)) {
      const [x, y, z] = at(u, off, 0.2);
      if (Math.abs(x + 900) < 22 && z > 1843 && z < 2002) continue;
      const h = (park || hyde ? 4.15 : 4.85) + Math.abs(Math.sin(u * 0.38)) * 1.8;
      // leave the views across the plaza and the lake open. the campus
      // survey supplies its own trees on the approach to sather gate.
      if (
        z < -10000 &&
        ((name === "Lakeside Drive" && dir > 0) ||
          (name === "14th Street" && x < -1100 && x > -1300) ||
          (name === "Telegraph Avenue" && (x < -8190 || (x > -1710 && x < -1450))))
      )
        continue;
      // soil and iron edging anchor each trunk in the sidewalk.
      const grate = (i, j) => at(u + i, off + j, 0.326);
      solid(grate(-0.74, -0.61), grate(0.74, -0.61), grate(0.74, 0.61), grate(-0.74, 0.61), 0x574d44);
      plant(x, y, z, "", 1.3 * h);
    }
    if (index < 0 || !(dir === 1 ? right : left)) continue;
    const [x, y, z] = at(dir === 1 ? length - 7.25 : 7.25, dir * (half + 1.18), 0.2);
    post(solid, x, y, z, 3.67, 0.042, 0x6a6a66);
    const board = (u, h) => [x - dx * dir * 0.075 - dz * u * dir, y + h, z - dz * dir * 0.075 + dx * u * dir];
    const blade = (u, h) => [x - dx * u * dir, y + h, z - dz * u * dir];
    if (!hyde) cutout(board(-0.37, 2.1), board(0.37, 2.1), board(0.37, 2.84), board(-0.37, 2.84), white, 0);
    cutout(blade(-0.62, 3.19), blade(0.62, 3.19), blade(0.62, 3.46), blade(-0.62, 3.46), white, 1 + index);
  }
  if (name === "Filbert Street" || name === "Wisconsin Street" || name === "Fillmore Street") {
    const steps = Math.ceil(length / 44),
      side = half + 1.83;
    for (let i = 0; i <= steps; i++) {
      const pos = 8 + (i * (length - 16)) / steps;
      const [x, y, z] = at(pos, side, 0);
      post(solid, x, y, z, 9.25, 0.12, 0x6c5742);
      if (i === steps) break;
      const end = 8 + ((i + 1) * (length - 16)) / steps;
      for (const q of [-0.42, 0.42]) {
        const cable = (t, h) => at(pos + (end - pos) * t, side + q, 9 - 2.6 * t * (1 - t) + h);
        for (let j = 0; j < 6; j++) {
          const t = j / 6,
            u = (j + 1) / 6;
          solid(cable(t, 0), cable(u, 0), cable(u, 0.032), cable(t, 0.032), 0x323231);
        }
        solid(
          at(pos - 0.08, side, 8.86),
          at(pos - 0.08, side + q, 8.86),
          at(pos - 0.08, side + q, 9.02),
          at(pos - 0.08, side, 9.02),
          0x534738,
        );
      }
    }
  }
}
