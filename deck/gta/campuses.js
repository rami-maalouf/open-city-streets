import * as T from "../three.js";
import { spatialGrid } from "../spatial.js";
import { campus } from "./shared.js";
import { streetFronts } from "./fronts.js";
import { hallEntrances } from "./halls.js";
import { streetSigns } from "./corners.js";

// a small kit of stonework and painted metal. every solid joins the campus
// mesh, including the stone reveals inside the arch at university hall.
function mason(solid) {
  return (x, y, z, width, height, depth, ink, angle = 0) => {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const corner = (a, b, h) => [x + c * a + s * b, y + h, z - s * a + c * b];
    const a = width / 2,
      b = depth / 2;
    const points = [
      [-a, b],
      [a, b],
      [a, -b],
      [-a, -b],
    ];
    const low = points.map(([u, v]) => corner(u, v, 0));
    const high = points.map(([u, v]) => corner(u, v, height));
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      solid.face(low[i], low[j], high[j], high[i], ink);
    }
    solid.face(...high, ink);
  };
}

function panel(group, canvas, width, height, x, y, z, angle) {
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const sign = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({ map }));
  sign.position.set(x, y, z);
  sign.rotation.y = angle;
  group.add(sign);
}

function universityHall(solid, height) {
  const box = mason(solid);
  const x = 41920.3,
    z = 42448.4,
    y = height(x, z);
  const stone = 0x999488,
    trim = 0xd5c6ab;
  // stone flags from one threshold to the other. the mapped walk carries
  // on at either end and shows through the narrow joints between stones.
  const flags = [0xb7afa0, 0xc7bba8, 0xbdb3a3, 0xc2b7a8];
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 6; j++) {
      const a = x - 5.6 + i * 0.7,
        b = z - 2.1 + j * 0.7;
      const corner = (u, v) => [a + u, y - 0.055, b + v];
      solid.face(
        corner(0, 0),
        corner(0, 0.687),
        corner(0.687, 0.687),
        corner(0.687, 0),
        flags[(i * 7 + j * 3 + i * j) % 4],
      );
    }
  box(x, y + 5.5, z, 10.4, 21.5, 8.8, stone);
  for (const side of [-1, 1]) {
    box(x, y - 0.3, z + side * 3.25, 10.4, 6, 2.3, stone);
    // alternating courses line the passage below the spring of the arch.
    for (let i = 0; i < 7; i++) {
      const point = (a, h) => [x + a, y + i * 0.4 + h, z + side * 2.076];
      for (let j = -7; j <= 6; j++) {
        const a = Math.max(-5.2, (j + (i % 2) / 2) * 0.87);
        const b = Math.min(5.2, (j + 1 + (i % 2) / 2) * 0.87 - 0.016);
        if (b > a) solid.face(point(a, 0), point(b, 0), point(b, 0.38), point(a, 0.38), flags[(i * 3 + j + 8) % 4]);
      }
    }
    box(x, y + 2.68, z + side * 2.11, 10.82, 0.16, 0.23, trim);
    for (const end of [-1, 1]) {
      const u = x + end * 4.98,
        v = z + side * 4.16;
      box(u, y, v, 1.36, 28, 1.36, stone);
      for (const h of [0.4, 6, 15.5, 24, 27.7]) box(u, y + h, v, 1.56, 0.29, 1.56, trim);
    }
  }
  for (const h of [6, 15.5, 24, 26.8]) box(x, y + h, z, 10.9, 0.34, 9.2, trim);
  for (const end of [-1, 1]) {
    const face = x + end * 5.21;
    for (const side of [-1, 1])
      for (let i = 0; i < 7; i++)
        box(face + end * 0.07, y + i * 0.4, z + side * 2.3, 0.17, 0.39, 0.41, i % 2 ? trim : 0xbfb298);
    for (let i = -3; i <= 3; i++) {
      box(face, y + 27, z + i * 1.24, 0.52, 0.85, 0.72, trim);
      box(x + i * 1.44, y + 27, z + end * 4.29, 0.84, 0.85, 0.52, trim);
    }
    for (const h of [8, 17.1]) {
      for (const d of [-1.72, 0, 1.72]) {
        box(face, y + h, z + d, 0.09, 5.2, 1.2, trim);
        box(face + end * 0.06, y + h + 0.2, z + d, 0.09, 4.8, 0.93, 0x304255);
        box(face + end * 0.14, y + h + 0.2, z + d, 0.1, 4.8, 0.1, trim);
        box(face + end * 0.14, y + h + 3.6, z + d, 0.1, 0.1, 0.96, trim);
      }
    }
    for (let i = 0; i < 16; i++) {
      const arc = (t, r, a = face) => [a, y + 2.8 + r * Math.sin(t), z + r * Math.cos(t)];
      const a = (i * Math.PI) / 16,
        b = ((i + 1) * Math.PI) / 16;
      solid.face(arc(a, 2.1), arc(b, 2.1), [face, y + 5.6, arc(b, 2.1)[2]], [face, y + 5.6, arc(a, 2.1)[2]], stone);
      const front = face + end * 0.13;
      solid.face(
        arc(a, 2.1, front),
        arc(b, 2.1, front),
        arc(b, 2.5, front),
        arc(a, 2.5, front),
        i % 2 ? trim : 0xbfb298,
      );
      solid.face(arc(a, 2.1, front), arc(b, 2.1, front), arc(b, 2.1, x), arc(a, 2.1, x), stone);
    }
  }
}

// the bright bands on the square library follow the mapped ten-storey part.
function porter(group, solid, height, buildings) {
  const [, x, z, , , volumes] = buildings.find(([name]) => name === "Dana Porter Library");
  const [top, [ring]] = volumes[0],
    y = height(x, z);
  for (let h = 11; h <= top; h += 3.7) {
    const p = (i, lift) => [x + (ring[i] - x) * 1.02, y + h + lift, z + (ring[i + 1] - z) * 1.02];
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length;
      solid.face(p(i, -0.72), p(j, -0.72), p(j, 0.2), p(i, 0.2), 0xf0efe7);
    }
  }

  // the two paths across the west lawn meet this face of the podium.
  const angle = Math.atan2(22.1, 44.8),
    box = mason(solid);
  const at = (side, out, h) => [
    19005.7 + side * Math.cos(angle) + out * Math.sin(angle),
    y + h,
    92657.3 - side * Math.sin(angle) + out * Math.cos(angle),
  ];
  const block = (side, out, h, w, d, tall, color) => box(...at(side, out, h), w, tall, d, color, angle);
  const frame = 0x30383c,
    stone = 0xe5e1d6;
  for (let i = -5; i < 5; i++)
    for (let j = 0; j < 4; j++) {
      const a = i * 0.86,
        b = j * 0.86;
      const corner = (u, v) => at(a + u, b + v, -0.05);
      solid.face(
        corner(0, 0),
        corner(0, 0.845),
        corner(0.845, 0.845),
        corner(0.845, 0),
        (i + j) % 2 ? 0xc5bcad : 0xbbb4aa,
      );
    }
  block(0, 0.04, -0.14, 7.6, 0.2, 3.46, frame);
  for (let i = 0; i < 6; i++) {
    const side = (i - 2.5) * 1.23;
    block(side, 0.16, 0.08, 1.14, 0.09, 2.28, 0x355365);
    block(side, 0.16, 2.46, 1.14, 0.09, 0.58, 0x77959c);
    block(side, 0.22, 0.09, 1.15, 0.06, 0.22, 0x938f85);
    block(side, 0.22, 1.42, 1.15, 0.05, 0.065, frame);
    if (i > 0 && i < 5) block(side + (i % 2 ? 0.4 : -0.4), 0.26, 0.88, 0.05, 0.1, 0.51, stone);
  }
  // a shallow cantilever leaves the walk clear right up to the doors.
  block(0, 1.15, 3.12, 8.6, 2.6, 0.88, frame);
  solid.face(at(-4.3, 0, 3.12), at(4.3, 0, 3.12), at(4.3, 2.45, 3.12), at(-4.3, 2.45, 3.12), stone);
  block(0, 1.14, 4, 8.8, 2.7, 0.13, stone);
  for (const side of [-3.86, 3.86]) block(side, 0.11, -0.12, 0.43, 0.58, 3.26, stone);
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 128;
  const c = canvas.getContext("2d");
  c.fillStyle = "#20252a";
  c.fillRect(0, 0, 1280, 128);
  c.fillStyle = "#ffcd38";
  c.fillRect(0, 0, 28, 128);
  c.textAlign = "center";
  c.fillStyle = "#f9f8f6";
  c.font = "600 84px system-ui";
  c.fillText("Dana Porter Library", 640, 92, 1140);
  panel(group, canvas, 8.48, 0.84, ...at(0, 2.47, 3.56), angle);
}

// a narrow planted ledge sits within the same solid base as the sign.
function flowers(solid, x, y, z, angle, mac) {
  const local = (u, v, h) => [x + u * Math.cos(angle) + v * Math.sin(angle), y + h,
    z - u * Math.sin(angle) + v * Math.cos(angle)];
  const box = mason(solid);
  box(...local(0, 0.47, -0.17), 7.78, 0.37, 0.29, 0x9b917f, angle);
  box(...local(0, 0.47, 0.2), 7.8, 0.064, 0.33, 0xd7cbb6, angle);
  const colors = mac ? [0xa92945, 0xf0b83f, 0xc54660] : [0xffc73f, 0xf9ad28, 0xfff5db];
  const greens = [0x4a6a39, 0x324c2d, 0x668442];
  for (let j = 0; j < 96; j++) {
    const u = j * 0.079 - 3.75, v = 0.44 + 0.075 * Math.sin(j * 5.13);
    const h = 0.45 + Math.sin(j * 8.5) * 0.06 + 0.06 * Math.cos(j * 0.51);
    for (const side of [-1, 1]) {
      solid.face(local(u - 0.09, v, 0.26), local(u + 0.08, v, 0.26),
        local(u + side * 0.14, v + 0.08, h), local(u, v, h - 0.08), greens[j % 3]);
    }
    if (j % 4) {
      const tip = local(u, v, h + 0.075);
      solid.face(local(u - 0.045, v, h), local(u, v + 0.055, h - 0.045), local(u + 0.045, v, h), tip,
        colors[Math.floor(j / 8) % 3]);
    }
  }
}

function entrance(group, solid, height, data) {
  const mac = data.id === "mcmaster";
  const [x, z, angle] = data.gate;
  const y = height(x, z);
  const box = mason(solid),
    trim = 0xf2c251,
    color = mac ? 0x791f37 : 0x17191d;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 320;
  const c = canvas.getContext("2d");
  c.fillStyle = mac ? "#761c38" : "#16181d";
  c.fillRect(0, 0, 1024, 320);
  c.fillStyle = "#ffce50";
  c.fillRect(0, 0, 1024, 14);
  c.textAlign = "center";
  c.font = mac ? "bold 159px Georgia,serif" : "800 126px system-ui";
  c.fillStyle = "#fffefa";
  c.fillText(mac ? "McMaster" : "WATERLOO", 512, 176, 930);
  c.font = "600 42px system-ui";
  c.fillStyle = "#ffda76";
  c.fillText(mac ? "U N I V E R S I T Y" : "S O U T H   C A M P U S", 512, 263);
  panel(group, canvas, 7.68, 2.4, x + Math.sin(angle) * 0.36, y + 1.86, z + Math.cos(angle) * 0.36, angle);
  box(x, y - 0.4, z, 8.45, 1.12, 0.7, 0x928779, angle);
  flowers(solid, x, y, z, angle, mac);
  box(x, y + 0.6, z, 7.9, 2.56, 0.68, color, angle);
  for (const dx of [-4.1, 4.1]) {
    const u = x + dx * Math.cos(angle),
      v = z - dx * Math.sin(angle);
    box(u, y, v, 0.56, 3.3, 0.91, 0xc4b79e, angle);
    box(u, y + 3.29, v, 0.69, 0.14, 1.06, trim, angle);
  }
  hallEntrances(group, box, panel, height, mac);
  if (mac) universityHall(solid, height);
  else porter(group, solid, height, data.buildings);
}

// highlight institutions and transit on the map. neighbouring houses keep
// their normal colour even where the campus survey includes both sides.
const landmarks = new Set([
  "university", "college", "dormitory", "hospital", "civic", "public",
  "transportation", "train_station", "sports_centre", "grandstand",
]);

export function campuses(scene, { campuses: universities, centres = [], roads, fronts }, height, grove, maps) {
  const sites = [...universities, ...centres].map((data) =>
    campus({
      scene, data: { campus: { ...data, mapFade: 110, landmarks } },
      height, grove, grass: maps.grass,
      fronts: fronts && (() => streetFronts(maps, fronts, height, !!data.gate)),
      decorate: data.gate ? entrance : (group, solid) => streetSigns(group, mason(solid), height, data),
    }),
  );
  const streets = new Set(centres.flatMap(({ links }) => links));
  const campusStreets = new Set(universities.flatMap(({ links }) => links));
  const posts = spatialGrid(64);
  for (const centre of centres) {
    for (const post of centre.posts ?? []) {
      const [x, z] = post;
      posts.add(x - 2, z - 2, x + 2, z + 2, post);
    }
  }
  return {
    replaces: () => false,
    paves(r, k) {
      if (!streets.has(r)) return false;
      const [, , layer, , p, bridge] = roads.at(r);
      return !layer && !bridge && Math.hypot(p[k + 2] - p[k], p[k + 3] - p[k + 1]) > 0.1;
    },
    // keep the curb beside an entrance free, so a lamp never obscures the sign.
    reserved: (x, z) => universities.some(({ gate: [u, v] }) => Math.hypot(x - u, z - v) < 31)
      || (x > 42005 && x < 42023 && z > 42278 && z < 42329)
      || posts.at(x, z).some(([a, b]) => Math.hypot(x - a, z - b) < 2),
    residential: (r) => streets.has(r) || campusStreets.has(r),
    trafficSpeed: (r) => campusStreets.has(r) ? 7 : undefined,
    drawMap: (...args) => sites.forEach((site) => site.drawMap(...args)),
    update: (p, hour) => sites.forEach((site) => site.update(p, null, hour)),
    dispose: () => sites.forEach((site) => site.dispose()),
  };
}
