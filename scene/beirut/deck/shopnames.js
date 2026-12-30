// the boards over the shops of the quarter. their names are written in ordinary letters on one large picture, and no
// logo or photograph of a real board is copied. at night the boards shine.
import { boards } from "./sidon-quarter.js";
import * as T from "./three.js";

export const sheet = 2048, dots = 96, gap = 4;
const arabic = "'Geeza Pro', 'Noto Kufi Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, sans-serif";
const fonts = {
  plain: `bold %px 'Helvetica Neue', Arial, ${arabic}`,
  serif: `bold %px Georgia, 'Times New Roman', 'Noto Naskh Arabic', ${arabic}`,
  script: `italic bold %px 'Snell Roundhand', 'Segoe Script', Georgia, 'Noto Naskh Arabic', ${arabic}`,
};

// a place on the picture for each board, the tall ones first, in rows.
export function layout(list) {
  const sizes = list.map(({ wide, tall }, k) => {
    const fine = Math.min(dots, (sheet - 2 * gap) / wide);
    return { k, w: Math.ceil(wide * fine), h: Math.ceil(tall * fine), fine };
  }).sort((a, b) => b.h - a.h || a.k - b.k);
  const spots = [];
  let x = gap, y = gap, row = 0;
  for (const { k, w, h, fine } of sizes) {
    if (x + w + gap > sheet) [x, y, row] = [gap, y + row + gap, 0];
    spots[k] = { x, y, w, h, fine };
    x += w + gap;
    row = Math.max(row, h);
  }
  return { spots, high: 2 ** Math.ceil(Math.log2(y + row + gap)) };
}

// what stands on a board: [text, place across, place down, height, colour, font] in parts of the board.
export function lines({ text, sub, ink = "#ffffff", ink2 = ink, font = "plain", write = [] }) {
  if (!text) return write;
  const parts = [].concat(text), rows = parts.map((one, k) => [one, 0.5, (k + 0.5) / parts.length * (sub ? 0.66 : 1) + (sub ? 0.03 : 0.02), (sub ? 0.5 : 0.62) / parts.length, ink, font]);
  return [...rows, ...(sub ? [[sub, 0.5, 0.82, 0.24, ink2, "plain"]] : []), ...write];
}

function draw(pen, { sign }, { x, y, w, h }) {
  pen.save();
  pen.beginPath();
  pen.rect(x, y, w, h);
  pen.clip();
  const [upper, lower = upper] = [sign.paper ?? "#dddddd"].flat(), wash = pen.createLinearGradient(0, y, 0, y + h);
  wash.addColorStop(0, upper);
  wash.addColorStop(1, lower);
  pen.fillStyle = wash;
  pen.fillRect(x, y, w, h);
  // fields of another colour, and a frame.
  for (const [a, b, c, d, fill] of sign.fields ?? []) {
    pen.fillStyle = fill;
    pen.fillRect(x + a * w, y + b * h, (c - a) * w, (d - b) * h);
  }
  if (sign.edge) {
    pen.strokeStyle = sign.edge;
    pen.lineWidth = 0.12 * Math.min(w, h);
    pen.strokeRect(x, y, w, h);
  }
  Object.assign(pen, { textAlign: "center", textBaseline: "middle", lineJoin: "round" });
  for (const [text, u, v, tall, ink, font = "plain", most = 0.92] of lines(sign)) {
    pen.font = fonts[font].replace("%", (tall * h).toFixed(1));
    pen.fillStyle = ink;
    pen.direction = /[\u0600-\u06ff]/.test(text) ? "rtl" : "ltr";
    pen.fillText(text, x + u * w, y + v * h, most * w);
  }
  // four years of sun and dust.
  const dust = pen.createLinearGradient(0, y, 0, y + h);
  dust.addColorStop(0, "rgba(60,50,40,.2)");
  dust.addColorStop(0.2, "rgba(60,50,40,0)");
  dust.addColorStop(1, "rgba(60,50,40,.12)");
  pen.fillStyle = dust;
  pen.fillRect(x, y, w, h);
  pen.restore();
}

export function signs(houses, height) {
  const list = houses.flatMap((one) => boards(one, height)), { spots, high } = layout(list), [x0, , z0] = list[0].corners[0];
  const page = Object.assign(document.createElement("canvas"), { width: sheet, height: high }), pen = page.getContext("2d");
  const position = [], uv = [], index = [];
  for (const [k, one] of list.entries()) {
    const { x, y, w, h } = spots[k];
    draw(pen, one, spots[k]);
    index.push(...[0, 1, 2, 0, 2, 3].map((i) => i + 4 * k));
    for (const [a, b, c] of one.corners) position.push(a - x0, b, c - z0);
    for (const [u, v] of [[x, y + h], [x + w, y + h], [x + w, y], [x, y]]) uv.push(u / sheet, 1 - v / high);
  }
  const map = Object.assign(new T.CanvasTexture(page), { colorSpace: T.SRGBColorSpace, anisotropy: 8 });
  const material = new T.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, roughness: 0.55 }), geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = Object.assign(new T.Mesh(geometry, material), { name: "boards of the shops", receiveShadow: true });
  mesh.position.set(x0, 0, z0);
  return {
    mesh,
    light(lamps) {
      material.emissiveIntensity = 0.7 * lamps;
    },
    dispose() {
      mesh.removeFromParent();
      for (const one of [map, material, geometry]) one.dispose();
    },
  };
}
