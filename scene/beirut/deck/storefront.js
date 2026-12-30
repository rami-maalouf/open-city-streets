// the front of a shop that people know, on the ground floor of its house: a band with the name over three bays of
// glass, and the light of the shop behind them. it is drawn here, from looking at pictures of the street.
import * as T from "./three.js";

const wide = 10.7, sill = 3.05, high = 4.1, dots = 168;
// the bays between the columns, in metres from the left. the doors are in the middle one.
const bays = [[0.35, 3.1], [3.5, 7.2], [7.6, 10.35]];
const frame = "#4d5763";

function canvas(tall) {
  const one = document.createElement("canvas"), pen = Object.assign(one, { width: wide * dots, height: Math.round(tall * dots) }).getContext("2d");
  // metres, with the ground at zero.
  pen.setTransform(dots, 0, 0, -dots, 0, one.height);
  return [one, pen];
}
function picture(one) {
  const map = new T.CanvasTexture(one);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// the letters of the name. at night the same letters shine alone.
function name([latin, arabic], night) {
  const [one, pen] = canvas(high - sill), middle = (high - sill) / 2;
  pen.fillStyle = night ? "#000" : frame;
  pen.fillRect(0, 0, wide, high);
  const write = (text, x, size, font, away) => {
    pen.save();
    pen.translate(x, middle);
    pen.scale(1 / 100, -1 / 100);
    pen.font = font.replace("%", size * 100);
    Object.assign(pen, { textAlign: "center", textBaseline: "middle" });
    if (!night) {
      pen.fillStyle = "#252b33";
      pen.fillText(text, 3, 4 + away);
    }
    pen.fillStyle = "#fff";
    pen.fillText(text, 0, away);
    pen.restore();
  };
  for (const x of [1.8, 8.9]) write(arabic, x, 0.51, "bold %px 'Geeza Pro', 'Noto Naskh Arabic', 'Times New Roman', serif", -4);
  write(latin, wide / 2, 0.68, "italic bold %px Georgia, 'Times New Roman', serif", 2);
  return picture(one);
}

// what the glass shows: a bright room, shelves on its wall, and trays of sweets behind the counter.
function glass() {
  const [one, pen] = canvas(sill);
  const box = (x, y, w, h, fill) => {
    pen.fillStyle = fill;
    pen.fillRect(x, y, w, h);
  };
  const sweets = ["#c8872c", "#87a33c", "#d9772a", "#ead8ae", "#a8642a", "#d8b04e"];
  box(0, 0, wide, sill, frame);
  for (const [k, [a, b]] of bays.entries()) {
    const w = b - a, door = k === 1, room = pen.createLinearGradient(0, 0, 0, 2.5);
    room.addColorStop(0, "#8d7352");
    room.addColorStop(0.25, "#b99b6e");
    room.addColorStop(1, "#d9bf90");
    box(a, 2.5, w, sill - 2.5, "#a9bac8");
    box(a, 0, w, 2.5, room);
    // lamps in the ceiling, smaller towards the back.
    box(a, 2.18, w, 0.32, "#c7ad80");
    for (let row = 0; row < 3; row++)
      for (let x = a + 0.35 + 0.2 * row; x < b - 0.2; x += 0.75 - 0.12 * row) {
        pen.fillStyle = "#fffbe8";
        pen.beginPath();
        pen.ellipse(x, 2.42 - 0.09 * row, 0.07 - 0.015 * row, 0.022 - 0.004 * row, 0, 0, 7);
        pen.fill();
      }
    for (const y of [1.4, 1.72]) {
      box(a + 0.3, y, w - 0.6, 0.035, "#6e5232");
      for (let n = 0, x = a + 0.4; x < b - 0.55; x += 0.3, n++) box(x, y + 0.035, 0.2, 0.12 + 0.07 * ((n * 7 + k) % 3), ["#6d4034", "#d9ccab", "#626f55", "#ae9055"][(n * 5 + k) % 4]);
    }
    // the counter with its trays.
    box(a + 0.12, 0.16, w - 0.24, 0.98, "#efe6d2");
    for (const [y, tall] of [[0.42, 0.27], [0.78, 0.29]]) {
      box(a + 0.18, y, w - 0.36, tall, "#fff3d0");
      for (let n = 0, x = a + 0.24; x < b - 0.5; x += 0.42, n++) {
        box(x, y + 0.02, 0.37, 0.14, "#b9bdc0");
        for (let i = 0; i < 6; i++) box(x + 0.02 + i * 0.057, y + 0.06, 0.05, 0.09 + 0.02 * (i % 2), sweets[(n + k * 2 + Math.round(y * 3)) % 6]);
      }
    }
    if (door) {
      // two leaves between two fixed panes, with frosted stripes and long handles.
      for (const x of [a + 0.9, wide / 2, b - 0.9]) box(x - 0.012, 0, 0.024, 2.5, "#5a4c38");
      for (const x of [a, b - 0.9]) for (let y = 0.12; y < 1; y += 0.17) box(x, y, 0.9, 0.09, "rgba(236,240,240,.72)");
      for (const x of [wide / 2 - 0.14, wide / 2 + 0.1]) box(x, 0.75, 0.045, 1.05, "#dfe3e6");
    } else {
      box(a, 0, w, 0.92, "rgba(168,180,186,.55)");
      box((a + b) / 2 - 0.01, 0, 0.02, 2.5, "#5a4c38");
    }
    // the band throws its shade on the top of the glass.
    const shade = pen.createLinearGradient(0, 2.1, 0, sill);
    shade.addColorStop(0, "rgba(30,34,42,0)");
    shade.addColorStop(1, "rgba(30,34,42,.5)");
    box(a, 2.1, w, sill - 2.1, shade);
    // the sky in the glass.
    pen.fillStyle = "rgba(205,222,235,.13)";
    for (const [from, broad] of [[0.12, 0.2], [0.42, 0.09]]) {
      pen.beginPath();
      for (const [u, y] of [[from, 0], [from + broad, 0], [from + broad + 0.14, 2.5], [from + 0.14, 2.5]]) pen.lineTo(a + u * w, y);
      pen.fill();
    }
  }
  return picture(one);
}

// a place in the middle of the wall at the ground, and where it looks: zero is west.
export function storefront([label, x, z, turn], signs, height) {
  const group = new T.Group(), y = height(x, z) + 0.1;
  const room = glass(), letters = name(signs, false), shining = name(signs, true);
  const plain = new T.MeshStandardMaterial({ color: frame, roughness: 0.55 });
  const window = new T.MeshStandardMaterial({ map: room, emissive: 0xffffff, emissiveMap: room, roughness: 0.22 });
  const sign = new T.MeshStandardMaterial({ map: letters, emissive: 0xffffff, emissiveMap: shining, roughness: 0.5 });
  const add = (shape, material, u, v, w, solid) => {
    const one = new T.Mesh(shape, material);
    one.position.set(u - wide / 2, v, w);
    // the glass has its shade in the picture.
    one.castShadow = one.receiveShadow = solid;
    group.add(one);
  };
  const box = (from, to, low, top, depth) => add(new T.BoxGeometry(to - from, top - low, depth), plain, (from + to) / 2, (low + top) / 2, depth / 2, true);
  add(new T.PlaneGeometry(wide, sill), window, wide / 2, sill / 2, 0.2, false);
  add(new T.PlaneGeometry(wide, high - sill), sign, wide / 2, (sill + high) / 2, 0.565, false);
  box(0, wide, sill, high, 0.56);
  for (const [a, b] of [[0, bays[0][0]], [bays[0][1], bays[1][0]], [bays[1][1], bays[2][0]], [bays[2][1], wide]]) box(a, b, -0.5, sill, 0.42);
  // the step before the glass.
  box(0, wide, -0.6, 0, 0.62);
  group.position.set(x, y, z);
  group.rotation.y = turn;
  group.name = label;
  return {
    group,
    light(lamps) {
      window.emissiveIntensity = 0.12 + 0.75 * lamps;
      sign.emissiveIntensity = 0.9 * lamps;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((one) => one.geometry?.dispose());
      for (const one of [room, letters, shining, plain, window, sign]) one.dispose();
    },
  };
}
