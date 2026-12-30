// the streets of old toronto: brick houses, wooden poles with their wires, and old city hall.
//
// the houses are stand-ins, one box for each lot, and all of them are one draw. scene/past.mjs says where
// they stand and when they were torn down. old city hall has its true outline and its tower of 103.6 m.
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { addCode } from "./layers.js";
import { ageCorners, deepest, film, year } from "./past-look.js";

const { sin, cos, PI, hypot, min } = Math;
// metres from the front of a house to its back.
const deep = 12;

// the same dice in every visit.
function diceBox(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
function paper(width, height, draw) {
  const map = canvasMap(width, height, draw);
  map.flipY = true;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}

// eight houses side by side. below each other lie the crown, a floor, the shop, a bare wall and the roof.
const cell = 512, sheetHigh = 1024;
const bricks = ["#8d4a3a", "#74392e", "#b0906a", "#80604a", "#97503b", "#8f8578", "#a5674a", "#633029"];
const signs = ["DRY GOODS", "HATS & CAPS", "STATIONERY", "BOOTS & SHOES", "WOOLLENS", "TEA & COFFEE", "PRINTERS", "PAPER BOXES"];
const shopPaint = ["#20382e", "#4a1f1a", "#22304a", "#3c2a1c"], goods = ["#a5814f", "#7a3b30", "#d3c7a4", "#51635a"];
function drawHouse(ctx, i, dice) {
  const box = (colour, x, y, w, h) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x, y, w, h);
  };
  box(bricks[i], 0, 0, cell, sheetHigh);
  for (let y = 0; y < 892; y += 8) for (let x = (y / 8) % 2 ? -10 : 0; x < cell; x += 20) {
    const tone = dice() < 0.5 ? "#0000001c" : "#ffffff10";
    if (dice() < 0.6) box(tone, x, y, 19, 7);
  }
  // the cornice.
  box("#c0ab8c", 0, 10, cell, 22);
  box("#6f5f4c", 0, 32, cell, 8);
  for (let x = 8; x < cell; x += 26) box("#b29d7f", x, 40, 13, 20);
  // the windows of a floor, with a round head or a straight one.
  const round = i % 3 !== 1, count = i % 2 ? 3 : 4, gap = cell / count;
  const opening = (colour, x, y, w, h, rim, lift) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    if (round) ctx.arc(x + w / 2, y, w / 2 + rim, PI, 0);
    ctx.rect(x - rim, round ? y : y - lift, w + 2 * rim, h + (round ? rim * 1.5 : rim * 1.5 + lift));
    ctx.fill();
  };
  for (let k = 0; k < count; k++) {
    const w = gap * 0.46, x = gap * (k + 0.5) - w / 2, y = 162, h = 148;
    opening("#cdb796", x, y, w, h, 9, 34);
    opening("#15191d", x, y, w, h, 0, 24);
    const shine = ctx.createLinearGradient(0, y - 30, 0, y + h);
    shine.addColorStop(0, "#a9bccaaa");
    shine.addColorStop(1, "#39434a22");
    box(shine, x + 3, y - 20, w - 6, h + 16);
    box("#e6dcc6", x + w / 2 - 3, y - 26, 6, h + 26);
    box("#e6dcc6", x, y + h / 2 - 8, w, 7);
    if (dice() < 0.6) box("#e9dfc4cc", x + 3, y - 20, w - 6, 30 + dice() * 50);
  }
  // the shop.
  const top = 346;
  box("#3a2b20", 0, top, cell, 290);
  box(shopPaint[i % 4], 0, top + 8, cell, 62);
  ctx.fillStyle = "#eadfba";
  ctx.font = "700 46px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(signs[i], cell / 2, top + 41, cell - 40);
  for (const x of [22, 314]) {
    const w = 176;
    box("#0f1317", x, top + 88, w, 150);
    ctx.fillStyle = "#93a7b566";
    ctx.beginPath();
    [[0, 238], [0.5, 88], [0.8, 88], [0.3, 238]].forEach(([a, y]) => ctx.lineTo(x + w * a, top + y));
    ctx.fill();
    for (let k = 0; k < 7; k++) box(goods[k % 4], x + 8 + k * 23, top + 200 - (k % 3) * 12, 17, 38 + (k % 3) * 12);
  }
  box("#231a13", 214, top + 84, 84, 206);
  box("#5b7080", 224, top + 96, 64, 120);
  box("#3a3633", 0, 892, cell, 132);
}
function brickSheet() {
  const dice = diceBox(11);
  return paper(cell * bricks.length, sheetHigh, (ctx) => bricks.forEach((_, i) => {
    ctx.save();
    ctx.translate(i * cell, 0);
    ctx.beginPath();
    ctx.rect(0, 0, cell, sheetHigh);
    ctx.clip();
    drawHouse(ctx, i, dice);
    ctx.restore();
  }));
}

// the same shops later: glass tiles and neon from the twenties on, and lit plastic from the sixties on. eight shops side
// by side, and the later ones below. the upper third is the sign, and it shines at night.
const later = [
  [["LUNCH", "#f4ead2", "#a3261f"], ["SHOES", "#16181b", "#f2b13c"], ["CIGARS", "#6d1f1a", "#f6e3b0"], ["RADIO", "#12302f", "#7fe3d0"],
    ["SODA BAR", "#e9e4d6", "#1d5b8c"], ["HATTER", "#1c2438", "#f0d9a2"], ["CAMERAS", "#101113", "#ff6b4a"], ["JEWELLER", "#24402f", "#f3e7c4"]],
  [["RECORDS", "#f6c21c", "#c2201c"], ["JEANS", "#1f3f8f", "#ffffff"], ["ARCADE", "#1a1026", "#ff5fc0"], ["DONUTS", "#e8622a", "#fff3da"],
    ["STEREO", "#e7e9ea", "#17191c"], ["PIZZA", "#1f6b39", "#fff4e0"], ["DISCOUNT", "#d3231e", "#ffe45c"], ["PHOTO", "#f3f1ea", "#1665ad"]],
];
const shop = 256;
function laterShops() {
  const dice = diceBox(23);
  return paper(shop * 8, shop * 2, (ctx) => later.forEach((row, era) => row.forEach(([name, ground, letters], i) => {
    const x = i * shop, y = era * shop, box = (colour, u, v, w, h) => {
      ctx.fillStyle = colour;
      ctx.fillRect(x + u, y + v, w, h);
    };
    box(era ? "#8b8d8d" : "#23262a", 0, 0, shop, shop);
    // the sign.
    box(ground, 0, 6, shop, 74);
    if (era) box("#00000030", 0, 74, shop, 6);
    else for (const v of [10, 72]) box("#cfd3d6", 0, v, shop, 3);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = letters;
    ctx.font = era ? "800 46px Helvetica, Arial, sans-serif" : "700 42px Futura, 'Trebuchet MS', sans-serif";
    ctx.fillText(name, x + shop / 2, y + 44, shop - 28);
    // the windows: two with a deep door between them, and later one sheet of glass beside a door.
    const panes = era ? [[10, 158]] : [[10, 84], [162, 84]], [door, wide] = era ? [180, 62] : [104, 48];
    for (const [u, w] of panes) {
      box("#11161b", u, 90, w, 128);
      for (let k = 0; k < w / 15 - 1; k++) {
        const high = 16 + dice() * (era ? 46 : 26);
        box(["#c9b27c", "#a8473a", "#dcd6c6", "#4e6f8a", "#d08a3a"][Math.floor(dice() * 5)], u + 4 + k * 15, 218 - high, 11, high);
      }
      if (era) for (let k = 0; k < 2; k++) box(k ? letters : ground, u + 10 + k * 78, 100, 44, 30);
      ctx.fillStyle = "#a9c0cc3c";
      ctx.beginPath();
      [[0.1, 218], [0.42, 90], [0.66, 90], [0.34, 218]].forEach(([a, v]) => ctx.lineTo(x + u + w * a, y + v));
      ctx.fill();
    }
    box(era ? "#5d6163" : "#3a2a1f", door, 86, wide, 170);
    box("#33434e", door + 7, 94, wide - 14, 132);
    box(era ? "#6e6a64" : "#15181b", 0, 222, door, 34);
    if (!era) box("#15181b", door + wide, 222, shop - door - wide, 34);
    // a striped awning keeps the sun from half of the older ones.
    if (!era && i % 2) for (let u = 0; u < shop; u += 16) box(u % 32 ? "#e8dfc9" : letters, u, 82, 16, 26);
  })));
}

// one shape for all, and a row of numbers for each of them.
function crowd() {
  const corners = [], normals = [], sides = [], index = [];
  return {
    quad(points, normal, side) {
      const from = corners.length / 3;
      points.forEach((point, i) => {
        corners.push(...point);
        normals.push(...normal);
        sides.push(Array.isArray(side) ? side[i] : side);
      });
      index.push(from, from + 1, from + 2, from, from + 2, from + 3);
    },
    mesh(name, material, rows, width, names) {
      const geometry = new T.InstancedBufferGeometry(), shared = new T.InstancedInterleavedBuffer(rows, width, 1);
      for (const [key, list, size] of [["position", corners, 3], ["normal", normals, 3], ["side", sides, 1]])
        geometry.setAttribute(key, new T.Float32BufferAttribute(list, size));
      geometry.setIndex(index);
      names.forEach((key, i) => geometry.setAttribute(key, new T.InterleavedBufferAttribute(shared, 4, i * 4)));
      geometry.instanceCount = rows.length / width;
      const mesh = new T.Mesh(geometry, material);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
  };
}
// the same lines move a shape in the picture and in the shadow.
function moved(material, name, code, normal, uniforms = {}, pixels) {
  return addCode(material, name, { yearNow: year, deepest, ...uniforms }, (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\n" + code)
      .replace("#include <beginnormal_vertex>", normal).replace("#include <begin_vertex>", "vec3 transformed = stand(position);");
    if (pixels) shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\n" + pixels)
      .replace("#include <map_fragment>", "diffuseColor.rgb *= brickwork();").replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += neon;");
  });
}
function standing(shape, name, material, rows, width, names, code, normal, uniforms, pixels) {
  const mesh = shape.mesh(name, moved(material, name, code, normal, uniforms, pixels), rows, width, names);
  mesh.customDepthMaterial = moved(new T.MeshDepthMaterial({ side: T.DoubleSide }), name + "-shade", code, "");
  return mesh;
}

const lotCode = `
  attribute vec4 lot, trade;
  attribute float side;
  uniform float yearNow, deepest;
  varying vec3 brick;
  varying vec4 trader;
  varying vec3 shopfront;
  float chance(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 stand(vec3 p) {
    // the first street was low. most of its houses got their upper floors in the last decades of that century.
    float rich = smoothstep(0., 1., clamp((yearNow - 1866. - 34. * chance(lot.yx * 1.7)) / 3., 0., 1.));
    float tall = 5.8 + mix(min(trade.y, 2.), trade.y, rich) * 3.75, up = smoothstep(0., 1., clamp((trade.w + 2.4 + chance(lot.xy) - yearNow) / 4., 0., 1.));
    vec2 along = vec2(lot.w, -lot.z);
    bool open = normal.x > .5 ? mod(floor(trade.z / 8.), 2.) > .5 : normal.x < -.5 && trade.z > 15.5;
    brick = vec3(side == 1. && normal.x != 0. ? p.z * ${deep}. : p.x * trade.x, p.y * tall, open ? 3. : side);
    trader = vec4(trade.x, tall, mod(trade.z, 8.), .84 + .3 * chance(lot.yx));
    // neighbours never sell the same, and every shop is rebuilt in a year of its own.
    float own = chance(lot.xy * 1.3);
    shopfront = vec3(mod(trade.z + float(gl_InstanceID % 8) * 3., 8.), step(1921. + 16. * own, yearNow), step(1961. + 15. * fract(own * 7.), yearNow));
    return vec3(lot.x + along.x * p.x * trade.x - lot.z * p.z * ${deep}., max(p.y * tall - (1. - up) * (tall + .5), deepest), lot.y + along.y * p.x * trade.x - lot.w * p.z * ${deep}.);
  }`;
const lotNormal = "vec3 objectNormal = vec3(lot.w * normal.x + lot.z * normal.z, normal.y, -lot.z * normal.x + lot.w * normal.z);";
// brick.z says which side it is: nought the front, one a bare wall, two the roof, three a wall with windows.
const lotPixels = `
  uniform sampler2D bricks, shops;
  uniform float day;
  varying vec3 brick;
  varying vec4 trader;
  varying vec3 shopfront;
  // the light of a sign at night.
  vec3 neon = vec3(0.);
  vec3 brickwork() {
    float up = brick.y, tall = trader.y, across, row;
    float upper = up > tall - 1.4 ? 96. * (tall - up) / 1.4 : 346. - 250. * fract((up - 4.4) / 3.75);
    if (brick.z < .5) {
      across = brick.x / trader.x + .5;
      row = up < 4.4 ? 636. - 290. * up / 4.4 : upper;
    } else if (brick.z > 2.5) {
      across = brick.x / ${deep}.;
      row = up < 4.4 ? 892. - 256. * fract(up / 4.4) : upper;
    } else {
      across = fract(brick.x / 9.);
      row = brick.z < 1.5 ? 892. - 256. * fract(up / 4.) : 900. + 100. * across;
    }
    vec2 size = vec2(brick.z < .5 ? 1. / (8. * trader.x) : 1. / 84., 66.7 / 1024.), slow = vec2(brick.x, up);
    // a shop is not always as old as its house.
    float column = floor(trader.z + .5);
    if (brick.z < .5 && up < 4.4) {
      column = floor(shopfront.x + .5);
      if (shopfront.y > .5) {
        vec2 sized = vec2(size.x, 1. / 8.8), in_ = vec2(clamp(across, .004, .996), clamp(up / 4.4, .006, .994));
        vec3 later = textureGrad(shops, vec2((column + in_.x) / 8., (in_.y + (shopfront.z > .5 ? 0. : 1.)) / 2.), dFdx(slow) * sized, dFdy(slow) * sized).rgb;
        neon = later * smoothstep(3., 3.1, up) * (1. - day) * 1.5;
        return later * trader.w;
      }
    }
    vec2 at = vec2((column + .004 + clamp(across, 0., 1.) * .992) / 8., 1. - clamp(row, 1., 1023.) / 1024.);
    return textureGrad(bricks, at, dFdx(slow) * size, dFdy(slow) * size).rgb * trader.w * (brick.z < .5 ? 1. : .86);
  }`;
function brickHouses(rows) {
  const shape = crowd();
  shape.quad([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]], [0, 0, 1], 0);
  shape.quad([[0.5, 0, 0], [0.5, 0, 1], [0.5, 1, 1], [0.5, 1, 0]], [1, 0, 0], 1);
  shape.quad([[0.5, 0, 1], [-0.5, 0, 1], [-0.5, 1, 1], [0.5, 1, 1]], [0, 0, -1], 1);
  shape.quad([[-0.5, 0, 1], [-0.5, 0, 0], [-0.5, 1, 0], [-0.5, 1, 1]], [-1, 0, 0], 1);
  shape.quad([[-0.5, 1, 0], [0.5, 1, 0], [0.5, 1, 1], [-0.5, 1, 1]], [0, 1, 0], 2);
  const material = new T.MeshStandardMaterial({ name: "old-town", roughness: 0.93, side: T.DoubleSide });
  return standing(shape, "old-town", material, rows, 8, ["lot", "trade"], lotCode, lotNormal, { bricks: { value: brickSheet() }, shops: { value: laterShops() }, day: film.day }, lotPixels);
}

// a wire is never thinner than a pixel, so it does not break into dashes. far away it is left out.
const poleCode = `
  attribute vec4 lot;
  attribute float side;
  uniform float yearNow, deepest;
  vec3 stand(vec3 p) {
    vec2 way = lot.zw - lot.xy;
    float l = length(way), gone = 14. * smoothstep(1919., 1926., yearNow);
    way /= l;
    vec2 right = vec2(-way.y, way.x);
    float far = side > .5 ? p.z * (l > 2. ? l : 0.) : p.z, low = side > .5 ? 2.4 * p.z * (1. - p.z) * min(1., l / 36.) : 0.;
    vec2 at = lot.xy + way * far + right * p.x;
    if (side > .5) {
      float away = distance(cameraPosition.xz, at), thick = away > 150. ? 0. : max(.013, away * .0006) * (side > 1.5 ? 1. : -1.);
      at += right * thick;
      low -= thick * .7;
    }
    return vec3(at.x, max(p.y - low - gone, deepest), at.y);
  }`;
// the lamp of today that stands in the place of each pole, so the two fall together.
function poles(numbers) {
  const count = numbers.length / 5, rows = new Float32Array(count * 4), lamps = new Map(), shape = crowd();
  for (let i = 0; i < count; i++) {
    rows.set(numbers.subarray(i * 5, i * 5 + 4), i * 4);
    lamps.set(numbers[i * 5 + 4], i);
  }
  const beam = (x, y, z, u, v, w) => {
    shape.quad([[x, y, z], [u, y, z], [u, v, z], [x, v, z]], [0, 0, -1], 0);
    shape.quad([[u, y, w], [x, y, w], [x, v, w], [u, v, w]], [0, 0, 1], 0);
    shape.quad([[u, y, z], [u, y, w], [u, v, w], [u, v, z]], [1, 0, 0], 0);
    shape.quad([[x, y, w], [x, y, z], [x, v, z], [x, v, w]], [-1, 0, 0], 0);
  };
  beam(-0.14, 0, -0.14, 0.14, 12.4, 0.14);
  for (const y of [9.6, 10.6, 11.6]) {
    beam(-1.3, y - 0.06, -0.06, 1.3, y + 0.06, 0.06);
    for (const x of [-1.2, -0.7, 0.7, 1.2]) for (let i = 0; i < 4; i++) {
      const [from, to] = [[x, y + 0.12, i / 4], [x, y + 0.12, (i + 1) / 4]];
      shape.quad([from, from, to, to], [0, 1, 0], [1, 2, 2, 1]);
    }
  }
  const material = new T.MeshStandardMaterial({ name: "old-poles", color: 0x3a2e22, roughness: 1, side: T.DoubleSide });
  const mesh = standing(shape, "old-poles", material, rows, 4, ["lot"], poleCode, "vec3 objectNormal = normal;");
  const { data } = mesh.geometry.getAttribute("lot"), whole = rows.slice();
  let last = "";
  // a pole that a car has knocked down is gone, like the lamp there. broken lists them, see deck/props.js.
  function fall(broken) {
    if (broken === last) return;
    last = broken;
    rows.set(whole);
    for (const entry of broken.split(";")) {
      const i = lamps.get(parseInt(entry, 10));
      if (i !== undefined) rows.set([0, 1e6, 1, 1e6], i * 4);
    }
    data.needsUpdate = true;
  }
  return { mesh, fall };
}

// a heap of flat faces, for a shape that exists once. born is the year of its building and how deep that sinks.
function heap(born) {
  const lists = { position: [], uv: [], color: [], birth: [] }, sizes = { position: 3, uv: 2, color: 3, birth: 2 };
  return {
    face(points, uv, colour = [1, 1, 1]) {
      for (const i of points.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) {
        lists.position.push(...points[i]);
        lists.uv.push(...uv[i]);
        lists.color.push(...colour);
        lists.birth.push(...born);
      }
    },
    mesh(name, options) {
      const geometry = new T.BufferGeometry();
      for (const key in lists) geometry.setAttribute(key, new T.Float32BufferAttribute(lists[key], sizes[key]));
      geometry.computeVertexNormals();
      const mesh = new T.Mesh(geometry, ageCorners(new T.MeshStandardMaterial({ name, vertexColors: true, roughness: 0.92, ...options })));
      mesh.customDepthMaterial = ageCorners(new T.MeshDepthMaterial({ side: T.DoubleSide }));
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
  };
}

// one bay of the walls from the pavement to the eaves, eight metres wide and 21 high: a rough base, tall arches, a
// row of straight windows, and an arcade below the cornice. plain is the same stone without windows, for the tower.
const bay = { wide: 512, high: 1344, metre: 64 };
function sandstone(plain) {
  const dice = diceBox(5), { wide, high, metre } = bay;
  return paper(wide, high, (ctx) => {
    const box = (colour, x, y, w, h) => {
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, w, h);
    };
    // courses of stone, larger near the ground. y counts metres upwards.
    const from = (y) => high - y * metre;
    box("#7d6a5a", 0, 0, wide, high);
    for (let y = 0, row = 0; y < 21; row++) {
      const course = plain || y > 5 ? 0.33 : 0.6, long = plain || y > 5 ? 64 : 102.4;
      for (let x = row % 2 ? -long / 2 : 0; x < wide; x += long) {
        const tone = 128 + dice() * 26, warm = 0.86 + dice() * 0.05;
        box(`rgb(${tone + 14},${tone * warm + 8},${tone * warm * 0.84})`, x + 1.5, from(y + course) + 1.5, long - 2, course * metre - 2);
      }
      y += course;
    }
    if (plain) return;
    const band = (y, tall, colour) => box(colour, 0, from(y + tall), wide, tall * metre);
    // an opening from its sill to where the arch begins, all in metres. straight ones have no arch.
    function opening(x, sill, spring, w, arched) {
      for (const [colour, rim] of [["#a8927a", 0.24], ["#4a3a30", 0.06], ["#1b2126", 0]]) {
        const r = (w / 2 + rim) * metre;
        ctx.fillStyle = colour;
        ctx.beginPath();
        if (arched) ctx.arc(x * metre, from(spring), r, PI, 0);
        ctx.rect(x * metre - r, from(spring) - (arched ? 0 : rim * metre), 2 * r, (spring - sill + (arched ? 0 : rim)) * metre);
        ctx.fill();
      }
      const shine = ctx.createLinearGradient(0, from(spring + w / 2), 0, from(sill));
      shine.addColorStop(0, "#90a4b078");
      shine.addColorStop(1, "#26303600");
      box(shine, (x - w / 2) * metre, from(spring), w * metre, (spring - sill) * metre);
      box("#8b7a68", (x - 0.05) * metre, from(spring + (arched ? w / 2 : 0)), 0.1 * metre, (spring - sill + (arched ? w / 2 : 0)) * metre);
      box("#8b7a68", (x - w / 2) * metre, from(spring), w * metre, 0.12 * metre);
    }
    for (const x of [2, 6]) opening(x, 1.4, 3.4, 1.7, true);
    band(4.9, 0.4, "#8f7b67");
    for (const x of [2, 6]) opening(x, 6, 9.6, 2.5, true);
    band(11.5, 0.3, "#8f7b67");
    for (const x of [1, 3, 5, 7]) opening(x, 12.5, 15.2, 1.15, false);
    band(16, 0.25, "#8f7b67");
    for (let x = 0.8; x < 8; x += 1.6) opening(x, 16.9, 18.5, 0.95, true);
    // the cornice on its small stones.
    band(20.1, 0.9, "#97836d");
    for (let x = 0; x < wide; x += 32) box("#4b3d33", x, from(20.1), 14, 0.38 * metre);
  });
}
function clockFace() {
  return paper(256, 256, (ctx) => {
    ctx.fillStyle = "#2b2620";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#efe9d6";
    ctx.beginPath();
    ctx.arc(128, 128, 112, 0, 7);
    ctx.fill();
    ctx.fillStyle = "#17130f";
    const hand = (turn, x, y, w, h) => {
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(turn);
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    };
    for (let i = 0; i < 12; i++) hand((i / 6) * PI, -5, -106, 10, 26);
    hand(2.15, -5.5, -62, 11, 74);
    hand(0.6, -3.5, -92, 7, 104);
  });
}

export const tower = { x: -1282.5, y: 103.6, z: -786.5 };
const square = [[0, 0], [1, 0], [1, 1], [0, 1]];
function cityHall(outlines) {
  const born = [1899, 112], walls = heap(born), stone = heap(born), roofs = heap(born), plain = heap(born), dials = heap(born), eaves = 21;
  const slate = [0.075, 0.085, 0.085], copper = [0.1, 0.17, 0.14], warm = [0.36, 0.28, 0.2], pale = [0.44, 0.35, 0.26], dark = [0.012, 0.014, 0.016];
  const turn = (ring) => ring.reduce((sum, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    return sum + x * v - u * z;
  }, 0);
  const ring = (role, sign) => {
    const points = outlines.find((line) => line.role === role).points.slice(0, -1);
    return turn(points) * sign > 0 ? points.reverse() : points;
  };
  // a whole number of bays fits every wall, so no window is cut.
  const outer = ring("outer", 1), yard = ring("inner", -1);
  for (const points of [outer, yard]) points.forEach(([x, z], i) => {
    const [u, v] = points[(i + 1) % points.length], long = hypot(u - x, v - z), w = long < 4 ? 0.01 : Math.max(1, Math.round(long / 4)) / 2;
    walls.face([[x, 0, z], [u, 0, v], [u, eaves, v], [x, eaves, z]], [[0, 0], [w, 0], [w, 1], [0, 1]]);
  });
  // the four wings carry steep roofs along their middle line.
  const middle = yard.reduce(([a, b], [x, z]) => [a + x / yard.length, b + z / yard.length], [0, 0]);
  const corners = [[-1277, -770], [-1291, -827], [-1375, -806], [-1358, -746]].map((p) => p.map((n, k) => middle[k] + (n - middle[k]) * 0.98));
  const hole = [[-1309.5, -776], [-1318, -804], [-1351, -793], [-1341, -763]];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % 4], d = hole[i], e = hole[(i + 1) % 4], top = 33;
    const m = [(a[0] + d[0]) / 2, top, (a[1] + d[1]) / 2], n = [(b[0] + e[0]) / 2, top, (b[1] + e[1]) / 2];
    roofs.face([[b[0], eaves, b[1]], [a[0], eaves, a[1]], m, n], square, slate);
    roofs.face([[d[0], eaves, d[1]], [e[0], eaves, e[1]], n, m], square, slate);
  });
  // a square shaft around a place, that may get narrower. ahead is where one of its faces looks.
  const facing = Math.atan2(-0.302, 0.953), ahead = [cos(facing), sin(facing)], aside = [-ahead[1], ahead[0]];
  const around = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  const placer = (x, z) => (a, b, y) => [x + ahead[0] * a + aside[0] * b, y, z + ahead[1] * a + aside[1] * b];
  function storey(target, at, w0, w1, y0, y1, tone, uv = square) {
    around.forEach(([a, b], i) => {
      const [d, e] = around[(i + 1) % 4], p = w0 / 2, q = w1 / 2;
      target.face([at(a * p, b * p, y0), at(d * p, e * p, y0), at(d * q, e * q, y1), at(a * q, b * q, y1)], uv, tone);
    });
  }
  // the stone of the tower is as large as that of the walls.
  const courses = (w, y0, y1) => [[0, y0 / 21], [w / 8, y0 / 21], [w / 8, y1 / 21], [0, y1 / 21]];
  // a pavilion on each corner, and steep gables in the long walls.
  corners.forEach(([x, z]) => {
    const at = placer(middle[0] + (x - middle[0]) * 0.86, middle[1] + (z - middle[1]) * 0.86);
    storey(stone, at, 12.5, 12.5, eaves - 1, 26, [1, 1, 1], courses(12.5, 20, 26));
    storey(plain, at, 13.3, 13.3, 25.6, 26.4, pale);
    storey(roofs, at, 13.3, 1.2, 26.4, 41, slate);
  });
  outer.forEach(([x, z], i) => {
    const [u, v] = outer[(i + 1) % outer.length], long = hypot(u - x, v - z), count = Math.floor(long / 15);
    const along = [(u - x) / long, (v - z) / long], inward = [-along[1], along[0]];
    if (hypot((x + u) / 2 + inward[0] - middle[0], (z + v) / 2 + inward[1] - middle[1]) > hypot((x + u) / 2 - middle[0], (z + v) / 2 - middle[1])) inward.forEach((n, k) => (inward[k] = -n));
    for (let k = 0; k < count; k++) {
      const m = (long * (k + 0.5)) / count, spot = (s, d, y) => [x + along[0] * (m + s) + inward[0] * d, y, z + along[1] * (m + s) + inward[1] * d];
      const half = 3.6, top = eaves + 7.5;
      stone.face([spot(-half, -0.15, eaves), spot(half, -0.15, eaves), spot(0, -0.15, top)], [[0, 0], [0.9, 0], [0.45, 0.36]]);
      plain.face([spot(-0.8, -0.2, eaves + 1), spot(0.8, -0.2, eaves + 1), spot(0.8, -0.2, eaves + 3.6), spot(-0.8, -0.2, eaves + 3.6)], square, dark);
      for (const s of [-1, 1]) roofs.face([spot(s * (half + 0.4), -0.5, eaves - 0.2), spot(0, -0.5, top + 0.4), spot(0, 8, top + 0.4), spot(s * (half + 0.4), 5, eaves - 0.2)], square, slate);
    }
  });
  // the clock tower. one of its faces looks down bay street.
  const at = placer(tower.x, tower.z);
  storey(stone, at, 11.6, 11.4, 0, 52, [1, 1, 1], courses(11.6, 0, 52));
  storey(stone, at, 11.4, 11.4, 52, 74, [1, 1, 1], courses(11.4, 52, 74));
  for (const [w0, w1, y0, y1, tone] of [[12.4, 12.4, 27, 28, pale], [12.2, 12.2, 51.5, 52.4, pale], [13.6, 13.6, 73.4, 75.6, pale], [13.6, 11.2, 75.6, 76.2, pale], [11.2, 11.2, 76, 86.4, warm], [12.6, 12.6, 86.2, 87.4, pale]])
    storey(plain, at, w0, w1, y0, y1, tone);
  storey(roofs, at, 12.6, 0.1, 87.4, 104, copper);
  for (const [a, b] of [[1, 0], [0, -1], [-1, 0], [0, 1]]) {
    const pane = (away, u0, u1, y0, y1) => [[u1, y0], [u0, y0], [u0, y1], [u1, y1]].map(([u, y]) => at(a * away - b * u, b * away + a * u, y));
    // narrow windows up the shaft, the long openings of the bells, and a clock above them.
    for (const y of [31, 37.5, 44]) for (const u of [-1.6, 1.6]) plain.face(pane(5.95, u - 0.45, u + 0.45, y, y + 4), square, dark);
    for (const [y0, y1] of [[55, 61.5], [63.5, 71]]) for (const u of [-3.2, 0, 3.2]) plain.face(pane(5.76, u - 0.85, u + 0.85, y0, y1), square, dark);
    dials.face(pane(5.72, -3.3, 3.3, 77.9, 84.5), square);
    // the great arches of the entrance.
    for (const u of [-3.4, 0, 3.4]) {
      const y = 4.6, r = 1.35, arch = (i) => at(a * 5.95 - b * (u + cos((i / 8) * PI) * r), b * 5.95 + a * (u + cos((i / 8) * PI) * r), y + sin((i / 8) * PI) * r);
      plain.face(pane(5.95, u - r, u + r, 0, y), square, dark);
      for (let i = 0; i < 8; i++) plain.face([at(a * 5.95 - b * u, b * 5.95 + a * u, y), arch(i), arch(i + 1)], square, dark);
    }
  }
  for (const [a, b] of around) {
    const [x, , z] = at(a * 5.9, b * 5.9, 0), edge = (i, r, y) => [x + cos((i / 3) * PI) * r, y, z + sin((i / 3) * PI) * r];
    for (let i = 0; i < 6; i++) {
      plain.face([edge(i + 1, 0.95, 76), edge(i, 0.95, 76), edge(i, 0.95, 89), edge(i + 1, 0.95, 89)], square, warm);
      roofs.face([edge(i + 1, 1.15, 89), edge(i, 1.15, 89), [x, 93.5, z]], square, copper);
    }
  }
  const face = clockFace();
  return [
    walls.mesh("old-hall", { map: sandstone(false) }), stone.mesh("old-shaft", { map: sandstone(true), side: T.DoubleSide }), plain.mesh("old-tower", { side: T.DoubleSide }),
    roofs.mesh("old-roofs", { side: T.DoubleSide, roughness: 0.86 }),
    dials.mesh("old-clocks", { map: face, emissiveMap: face, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.6 }),
  ];
}

// how far a look goes from a place before it meets an old house, for the camera. dx and dz have the length one.
const tile = 32, margin = 0.45;
function oldWalls(rows) {
  const tiles = new Map(), key = (i, j) => i * 4096 + j;
  for (let n = 0; n < rows.length; n += 8) {
    const x = rows[n] - (rows[n + 2] * deep) / 2, z = rows[n + 1] - (rows[n + 3] * deep) / 2, r = hypot(deep, rows[n + 4]) / 2 + margin;
    for (let i = Math.floor((x - r) / tile); i <= Math.floor((x + r) / tile); i++) for (let j = Math.floor((z - r) / tile); j <= Math.floor((z + r) / tile); j++) {
      if (!tiles.has(key(i, j))) tiles.set(key(i, j), []);
      tiles.get(key(i, j)).push(n);
    }
  }
  return (x, z, dx, dz, reach) => {
    const u = x + dx * reach, v = z + dz * reach;
    for (let i = Math.floor(min(x, u) / tile); i <= Math.floor(Math.max(x, u) / tile); i++) for (let j = Math.floor(min(z, v) / tile); j <= Math.floor(Math.max(z, v) / tile); j++)
      for (const n of tiles.get(key(i, j)) ?? []) {
        if (rows[n + 7] + 1 < year.value) continue;
        // along the front of the house and into it.
        const nx = rows[n + 2], nz = rows[n + 3], a = x - rows[n], b = z - rows[n + 1];
        let near = 0, far = reach;
        for (const [from, step, low, high] of [
          [a * nz - b * nx, dx * nz - dz * nx, -rows[n + 4] / 2 - margin, rows[n + 4] / 2 + margin],
          [-a * nx - b * nz, -dx * nx - dz * nz, -margin, deep + margin],
        ]) {
          if (Math.abs(step) < 1e-6) {
            if (from < low || from > high) far = -1;
            continue;
          }
          const [p, q] = [(low - from) / step, (high - from) / step];
          near = Math.max(near, min(p, q));
          far = min(far, Math.max(p, q));
        }
        // who stands inside one looks out of it.
        if (near > 0 && near < far) reach = near;
      }
    return reach;
  };
}

// everything that stood here, as meshes for the scene. show hides what does not exist in a year.
export async function oldTown(signal) {
  const get = async (name) => {
    const response = await fetch(new URL("./past/" + name, import.meta.url), { signal });
    if (!response.ok) throw Error(name + " returned " + response.status);
    return response;
  };
  const [town, wood, outlines] = await Promise.all([
    get("town.bin").then((r) => r.arrayBuffer()), get("poles.bin").then((r) => r.arrayBuffer()), get("hall.json").then((r) => r.json()),
  ]);
  const rows = new Float32Array(town), houses = brickHouses(rows), { mesh: wires, fall } = poles(new Float32Array(wood)), hall = cityHall(outlines);
  return {
    meshes: [houses, wires, ...hall], fall, sight: oldWalls(rows),
    show(now, open) {
      houses.visible = open && now < 2024;
      wires.visible = open && now < 1926;
      for (const mesh of hall) mesh.visible = open;
    },
  };
}
