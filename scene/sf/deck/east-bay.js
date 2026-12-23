import * as T from "./three.js";
import { surfaces } from "./house-materials.js";
import { campus } from "./campus.js";
import { oakland } from "./oakland.js";

// bake the lettering onto one shared sheet per district, including both faces
// of the fox blade. preserve the proportions of the type on narrow signs.
function lettering() {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const pen = canvas.getContext("2d");
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new T.MeshBasicMaterial({ map, side: T.DoubleSide, toneMapped: false });
  function write(slot, text, bg, ink, aspect) {
    if (slot >= 16) throw new Error("too many signs on one lettering sheet");
    pen.setTransform(1, 0, 0, 1, (slot % 4) * 512, Math.floor(slot / 4) * 256);
    pen.fillStyle = bg;
    pen.fillRect(0, 0, 512, 256);
    pen.fillStyle = ink;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.scale(2 / aspect, 1);
    pen.font = "900 224px Arial";
    pen.fillText(text, 128 * aspect, 136, 222 * aspect);
  }
  return { material, write };
}

function district(model, height, material) {
  const walls = surfaces(true),
    signs = surfaces(),
    grove = [];
  const sheet = lettering();
  const slots = new Map();
  model({
    height,
    face: walls.face,
    tree(x, z, size) {
      grove.push([x, height(x, z), z, "", size]);
    },
    sign(a, b, c, d, text, bg, ink) {
      const width = Math.hypot(a[0] - b[0], a[2] - b[2]);
      const aspect = width / (d[1] - a[1]);
      const key = [text, bg, ink, aspect.toFixed(3)].join("/");
      if (!slots.has(key)) {
        sheet.write(slots.size, text, bg, ink, aspect);
        slots.set(key, slots.size);
      }
      signs.face(a, b, c, d, 0xffffff, slots.get(key));
    },
  });
  const group = new T.Group();
  group.add(walls.finish(material), signs.finish(sheet.material));
  return { group, grove, lettering: sheet.material };
}

export function eastBayLandmarks(scene, height, material, trees) {
  const sites = [
    { x: -1400, z: -11000, build: oakland },
    { x: -8530, z: -12140, build: campus },
  ];
  return {
    update(p, flight, day) {
      for (const site of sites) {
        const close = Math.hypot(p.x - site.x, p.z - site.z) < (flight ? 5000 : 2050);
        if (!site.group && close) {
          Object.assign(site, district(site.build, height, material));
          scene.add(site.group);
        }
        if (site.group) {
          if (close !== site.close) close ? trees.plant(site, site.grove) : trees.clear(site);
          site.close = site.group.visible = close;
          site.lettering.color.setScalar(0.8 + 0.2 * day);
        }
      }
    },
    dispose() {
      for (const { group, lettering } of sites) {
        if (!group) continue;
        group.removeFromParent();
        for (const mesh of group.children) mesh.geometry.dispose();
        lettering.map.dispose();
        lettering.dispose();
      }
    },
  };
}

const shops = [
  "BROADWAY COFFEE",
  "EAST BAY RECORDS",
  "JACK LONDON BOOKS",
  "THE OAK ROOM",
  "LAKESIDE MARKET",
  "PORTSIDE",
  "UPTOWN DINER",
  "OAKLAND PRINT",
  "TELEGRAPH BOOKS",
  "BANCROFT CAFE",
  "BLUE & GOLD",
  "CAMPUS RECORDS",
  "BEAR MARKET",
  "BERKELEY BIKE CO.",
  "SHATTUCK DELI",
  "PAPER & INK",
];
const paints = ["#7c3428", "#254244", "#183352", "#8e5433", "#274d38", "#393240", "#833a36", "#2c4247"];

export function shopSigns() {
  const sheet = lettering();
  shops.forEach((name, i) => sheet.write(i, name, paints[i % 8], i === 10 ? "#ffca42" : "#fff4d7", 7));
  return sheet.material;
}

const terracotta = [0xb77252, 0xc09a78, 0xa97059, 0xe6cfaa, 0xceac8e, 0xd6c5ad];
const stucco = [0xf0debd, 0xcfbea6, 0xdaba91, 0xd1a778, 0xe9d9c2];
const glass = [0x7d979d, 0xb3c3c7, 0x888e90, 0x98aeb0];

// the survey rotates each shop so its front faces the closest street.
export function eastBayBuilding({ face }, signs, height, [x, z, w, d, h, angle, style], high) {
  const c = Math.cos(angle),
    s = Math.sin(angle),
    floor = height(x, z);
  const seed = Math.abs(Math.round(53 * x + 29 * z));
  const shop = style === "shop",
    tower = style === "tower",
    hall = style === "hall";
  const colors = tower ? glass : hall || x < -7000 ? stucco : terracotta;
  const paint = colors[seed % colors.length];
  const at = (u, y, v) => [x + c * u - s * v, floor + y, z + s * u + c * v];
  const a = w / 2,
    b = d / 2;
  const top = h + 0.2;
  face(at(-a, top, b), at(a, top, b), at(a, top, -b), at(-a, top, -b), hall ? 0xb26041 : 0x857e76);
  for (let side = 0; side < 4; side++) {
    const p = [
      (u, y, v) => at(u, y, b + v),
      (u, y, v) => at(a + v, y, -u),
      (u, y, v) => at(-u, y, -b - v),
      (u, y, v) => at(-a - v, y, u),
    ][side];
    const half = side % 2 ? b : a;
    const panel = (l, r, low, up, v) => [p(l, low, v), p(r, low, v), p(r, up, v), p(l, up, v)];
    face(...panel(-half, half, -Math.max(4, (a + b) * 0.23), top, 0), paint, tower ? 0 : 2);
    if (!high) {
      if (h > 14) {
        for (let y = 3; y < h - 2; y += 4)
          face(...panel(-half * 0.93, half * 0.93, y, y + 2.2, 0.15), 0x51616a);
      }
      continue;
    }
    face(...panel(-half, half, h - 0.4, top, 0.14), 0xf3e1c4);
    face(...panel(-half, half, h - 0.66, h - 0.4, 0.07), 0x6c5747);
    const cols = Math.max(1, Math.floor((half * 2) / (tower ? 4.6 : 3.2)));
    const step = (half * 2 - 1) / cols;
    const ground = (shop || tower) && h >= 5 ? 4.55 : 0.6;
    const levels = Math.max(1, Math.round((h - ground) / 3.7));
    const pitch = (h - ground - 0.72) / levels;
    for (let j = 0; j < levels && pitch > 1.5; j++) {
      const y = ground + j * pitch;
      for (let i = 0; i < cols; i++) {
        const u = -half + 0.5 + step * (i + 0.5);
        const radius = step * (tower ? 0.48 : hall ? 0.26 : 0.34);
        face(
          ...panel(u - radius, u + radius, y + 0.12 * pitch, y + pitch * 0.87, 0.08),
          tower ? 0xabbfc8 : 0xfff6df,
          8 + ((seed + i * 7 + j * 3) % 8),
        );
      }
    }
    if (ground < 4) continue;
    const bays = Math.max(1, Math.round(half / 1.56));
    for (let i = 0; i < bays; i++) {
      const l = -half + (2 * half * i) / bays;
      face(
        ...panel(l + 0.15, l + (2 * half) / bays - 0.15, 0.28, 3.35, 0.1),
        0xd4e6ec,
        i === Math.floor(bays / 2) ? 5 : 8 + ((i + seed) % 8),
      );
    }
    if (!shop || side || w < 5) continue;
    const slot = (x < -7000 ? 8 : 0) + (seed % 8);
    const span = Math.min(half - 0.3, 6.8);
    signs.face(...panel(-span, span, 3.44, 4.87, 0.21), 0xffffff, slot);
    const tint = paints[slot % 8];
    face(p(-span, 3.13, 1.24), p(span, 3.13, 1.24), p(span, 3.45, 0.16), p(-span, 3.45, 0.16), tint);
    face(...panel(-span, span, 2.92, 3.13, 1.24), tint);
  }
}
