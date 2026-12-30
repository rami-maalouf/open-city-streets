// the small things of a street, as each city has them: bins, hydrants, benches, racks, boxes for
// letters and papers, tubs with plants, tables and chairs, crates, bicycles, mopeds, carts, shelters.
//
// a is a place along the kerb, y the height, and o the way from the road to the houses.
import * as T from "./three.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";
import { canvasMap, randomStream } from "./surfaces.js";

// a surface with this much metal in it is a lamp instead.
const lit = 1;
const iron = 0x24272a, steel = 0x9ba3a7, zinc = 0xb8bcbd, rubber = 0x16171a, timber = 0x94704a, stone = 0xa8a398, glow = 0xf3f1e6;

// one picture holds everything that is written or printed on them. white means no picture.
const labels = {
  plain: [8, 8, (c, w, h) => { c.fillStyle = "#fff"; c.fillRect(0, 0, w, h); }],
  litter: [192, 236, (c, w, h) => {
    c.fillStyle = "#3b3e40"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#1a1c1d";
    for (let y = 108; y < h - 8; y += 9) for (let x = 10; x < w - 8; x += 9) c.fillRect(x, y, 4, 4);
    c.fillStyle = "#717578"; c.fillRect(0, 74, w, 25);
    c.fillStyle = "#e9edee"; c.font = "bold 17px Arial"; c.fillText("Litter", 12, 93); c.fillText("Recycling", 92, 93);
    c.fillStyle = "#0b0c0d";
    for (const [x, r] of [[34, 15], [96, 15], [156, 19]]) { c.beginPath(); c.arc(x, 45, r, 0, 7); c.fill(); }
    c.fillStyle = "#f4f6f7"; c.fillRect(62, 4, 70, 17);
    c.fillStyle = "#1660a5"; c.font = "bold 13px Arial"; c.fillText("TORONTO", 65, 17);
  }],
  mesh: [128, 64, (c, w, h) => {
    c.fillStyle = "#10241a"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "#3f7a58"; c.lineWidth = 2.2;
    for (let x = -h; x < w + h; x += 8) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + h / 2, h); c.moveTo(x, 0); c.lineTo(x - h / 2, h); c.stroke(); }
  }],
  clean: [512, 40, (c, w, h) => {
    c.fillStyle = "#1c5236"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#eef3ee"; c.font = "bold 23px Georgia";
    for (const x of [12, 268]) c.fillText("Keep the City Clean", x, 28);
  }],
  slots: [64, 128, (c, w, h) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#3a3d3f"; for (let x = 6; x < w; x += 11) c.fillRect(x, 8, 5, h - 16);
  }],
  louvre: [64, 64, (c, w, h) => {
    c.fillStyle = "#d8d8d4"; c.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 7) { c.fillStyle = "#343634"; c.fillRect(4, y, w - 8, 4); }
  }],
  paper: [96, 176, (c, w, h) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#17191b"; c.fillRect(9, 9, w - 18, 92);
    c.fillStyle = "#e7e3d7"; c.fillRect(15, 18, w - 30, 80);
    c.fillStyle = "#26282a"; c.font = "bold 14px Georgia"; c.fillText("THE DAILY", 18, 33, w - 36);
    c.fillStyle = "#7f8c94"; c.fillRect(18, 40, 38, 30);
    c.fillStyle = "#77756d"; for (let y = 42; y < 94; y += 5) c.fillRect(y < 72 ? 59 : 18, y, y < 72 ? 19 : 60, 2);
    c.fillStyle = "#0006"; c.fillRect(12, 116, w - 24, 5);
    c.fillStyle = "#f4f4ef"; c.fillRect(16, 134, w - 32, 26);
  }],
  mail: [96, 96, (c, w, h) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#173a75"; c.beginPath(); c.moveTo(12, 58); c.lineTo(84, 24); c.lineTo(66, 50); c.lineTo(84, 50); c.lineTo(22, 70); c.fill();
    c.fillStyle = "#c8202f"; c.fillRect(12, 76, 72, 6);
  }],
  poste: [96, 96, (c, w, h) => {
    c.fillStyle = "#fff"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#cf2030"; c.beginPath(); c.arc(48, 40, 25, 0, 7); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.moveTo(26, 45); c.lineTo(66, 28); c.lineTo(56, 42); c.lineTo(70, 45); c.fill();
    c.fillStyle = "#1c3a6b"; c.font = "bold 13px Arial"; c.fillText("POST  POSTE", 8, 86, 80);
  }],
  snacks: [256, 112, (c, w, h) => {
    c.fillStyle = "#f7d02e"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#c4261d"; c.fillRect(0, 0, w, 36);
    c.fillStyle = "#fff"; c.font = "900 28px Arial"; c.fillText("HOT  DOGS", 46, 28);
    for (const x of [12, 134]) {
      c.fillStyle = "#e9b566"; c.beginPath(); c.ellipse(x + 55, 66, 52, 18, -.12, 0, 7); c.fill();
      c.strokeStyle = "#a2391f"; c.lineWidth = 13; c.lineCap = "round"; c.beginPath(); c.moveTo(x + 10, 68); c.lineTo(x + 100, 58); c.stroke();
      c.strokeStyle = "#f6d53c"; c.lineWidth = 3; c.beginPath(); for (let i = 0; i < 9; i++) c.lineTo(x + 14 + i * 10, 68 - i + (i % 2 ? 4 : -4)); c.stroke();
    }
    c.fillStyle = "#1a3f86"; c.font = "bold 15px Arial"; c.fillText("PRETZELS   SODA   WATER", 24, 104);
  }],
  // six crates: oranges, apples, lemons, limes, aubergines and tomatoes, each with its price.
  fruit: [240, 156, (c, w, h) => {
    const random = randomStream(5);
    c.fillStyle = "#b48d59"; c.fillRect(0, 0, w, h);
    ["#e98a22", "#b9241f", "#edcb33", "#6f9a33", "#43203c", "#d5452a"].forEach((colour, i) => {
      const left = 4 + (i % 3) * 79, top = 4 + (i > 2) * 77;
      c.fillStyle = "#2f2114"; c.fillRect(left, top, 74, 71);
      c.save(); c.beginPath(); c.rect(left, top, 74, 71); c.clip();
      for (let row = 0; row < 7; row++) for (let x = (row % 2) * 6; x < 80; x += 12) {
        const u = left + x + 3 * random(), v = top + 5 + row * 10.5 + 3 * random();
        c.fillStyle = "#0005"; c.beginPath(); c.arc(u + 1, v + 2, 6.8, 0, 7); c.fill();
        c.fillStyle = colour; c.beginPath(); c.arc(u, v, 6.4, 0, 7); c.fill();
        c.fillStyle = "#ffffff4d"; c.beginPath(); c.arc(u - 2, v - 2.4, 2.1, 0, 7); c.fill();
      }
      c.restore();
      c.fillStyle = "#fbf9ee"; c.fillRect(left + 25, top + 50, 25, 16);
      c.fillStyle = "#a3231d"; c.fillRect(left + 29, top + 55, 17, 6);
    });
  }],
  pay: [96, 144, (c, w, h) => {
    c.fillStyle = "#f3f7f0"; c.fillRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = "#036038"; c.lineWidth = 5; c.strokeRect(4, 4, w - 8, h - 8);
    c.beginPath(); c.arc(48, 52, 35, 0, 7); c.stroke();
    c.textAlign = "center"; c.font = "bold 62px Arial"; c.fillText("P", 48, 74); c.font = "bold 14px Arial"; c.fillText("PAY HERE", 48, 112); c.fillRect(16, 124, 64, 4);
  }],
  frost: [64, 128, (c, w, h) => {
    const shade = c.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "#9fb6bd"); shade.addColorStop(.55, "#dfe9ea"); shade.addColorStop(1, "#8fa3a8");
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
    c.fillStyle = "#ffffff70"; c.beginPath(); c.moveTo(8, 0); c.lineTo(30, 0); c.lineTo(8, h); c.lineTo(-14, h); c.fill();
  }],
  plan: [96, 144, (c, w, h) => {
    c.fillStyle = "#eef0ea"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#23415f"; c.fillRect(0, 0, w, 20);
    c.lineWidth = 3;
    for (const [colour, y] of [["#d2202f", 46], ["#2a7f49", 70], ["#e2a21b", 92], ["#2d62ad", 116]]) { c.strokeStyle = colour; c.beginPath(); c.moveTo(6, y); c.lineTo(38, y - 12); c.lineTo(60, y + 8); c.lineTo(90, y - 4); c.stroke(); }
  }],
  poster: [128, 188, (c, w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#1f3c66"); sky.addColorStop(.6, "#df7d4b"); sky.addColorStop(1, "#f2c879");
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    c.fillStyle = "#fbe7b8"; c.beginPath(); c.arc(64, 104, 27, 0, 7); c.fill();
    c.fillStyle = "#14233b"; c.beginPath(); c.moveTo(0, 150); c.lineTo(34, 116); c.lineTo(64, 140); c.lineTo(98, 108); c.lineTo(128, 142); c.lineTo(128, h); c.lineTo(0, h); c.fill();
    c.fillStyle = "#fff6e2"; c.font = "bold 21px Georgia"; c.fillText("OPEN AIR", 11, 33, 106); c.font = "15px Georgia"; c.fillText("music by the water", 11, 54, 106);
  }],
};
const menus = {
  toronto: ["today", "peameal roll", "coffee", "butter tart"], midtown: ["lunch", "bagel + lox", "iced coffee", "slice"],
  sf: ["today", "sourdough", "cold brew", "chowder"], calgary: ["today", "bison burger", "caesar", "coffee"],
  beirut: ["\u0627\u0644\u064a\u0648\u0645", "\u0645\u0646\u0642\u0648\u0634\u0629", "\u0642\u0647\u0648\u0629", "\u0639\u0635\u064a\u0631"], dubai: ["\u0627\u0644\u064a\u0648\u0645", "\u0643\u0631\u0643", "\u0634\u0627\u0648\u0631\u0645\u0627", "\u0642\u0647\u0648\u0629"],
};
const chalk = (lines) => [128, 176, (c, w, h) => {
  c.fillStyle = "#23272a"; c.fillRect(0, 0, w, h);
  c.textAlign = "center"; c.fillStyle = "#f3efe2"; c.font = "bold 27px Georgia"; c.fillText(lines[0], w / 2, 38, w - 20);
  c.fillRect(28, 48, w - 56, 2);
  c.font = "21px Georgia"; lines.slice(1).forEach((line, i) => { c.fillStyle = ["#f1d58c", "#dfe8e2", "#e8b7a5"][i]; c.fillText(line, w / 2, 82 + i * 32, w - 20); });
}];

// a workshop makes one thing, up close with all its parts, or from afar with the large ones only.
function workshop(fine, where) {
  const shapes = [];
  function add(shape, colour, { shine = 0, paint = false, label = "plain" } = {}) {
    const flat = shape.index ? shape.toNonIndexed() : shape, count = flat.attributes.position.count;
    const [u, v, w, h] = where[label], { array: uv } = flat.attributes.uv, rgb = new T.Color(colour);
    for (let i = 0; i < count; i++) { uv[2 * i] = u + w * uv[2 * i]; uv[2 * i + 1] = v + h * (1 - uv[2 * i + 1]); }
    shapes.push({ at: flat.attributes.position.array, out: flat.attributes.normal.array, uv, rgb, shine, paint, count });
  }
  const pose = (shape, a, y, o, { turn = 0, tilt = 0, lean = 0 } = {}) => shape.rotateZ(tilt).rotateX(lean).rotateY(turn).translate(o, y, a);
  const kit = {
    fine,
    // tilt leans a thing over the road or the houses, lean along the kerb.
    box: (along, high, deep, a, y, o, colour, more) => add(pose(new T.BoxGeometry(deep, high, along), a, y + high / 2, o, more), colour, more),
    drum(low, top, high, a, y, o, colour, more = {}) {
      const { sides = 12, lie, open = false, part = [] } = more;
      const shape = new T.CylinderGeometry(top, low, high, fine || sides < 5 ? sides : Math.max(5, sides >> 1), 1, open, ...part);
      if (lie === "a") shape.rotateX(Math.PI / 2); else if (lie === "o") shape.rotateZ(Math.PI / 2);
      add(pose(shape, a, y + (lie ? 0 : high / 2), o, more), colour, more);
    },
    bar(from, to, r, colour, more = {}) {
      const p = new T.Vector3(from[2], from[1], from[0]), q = new T.Vector3(to[2], to[1], to[0]), way = q.clone().sub(p), long = way.length();
      const shape = new T.CylinderGeometry(r, r, long, fine ? more.sides ?? 6 : 3, 1, true);
      add(shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), way.normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2), colour, more);
    },
    ring(wide, r, a, y, o, colour, more = {}) {
      const shape = new T.TorusGeometry(wide, r, fine ? 5 : 3, fine ? more.sides ?? 18 : 9, more.arc);
      add(pose(shape.rotateY(Math.PI / 2), a, y, o, more), colour, more);
    },
    dome: (r, high, a, y, o, colour, more = {}) =>
      add(pose(new T.SphereGeometry(r, fine ? 10 : 6, fine ? 4 : 2, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, high / r, 1), a, y, o, more), colour, more),
    // a printed face that looks to the houses, or to the road with back.
    panel(along, high, a, y, o, label, more = {}) {
      const shape = new T.PlaneGeometry(along, high).rotateY(more.back ? -Math.PI / 2 : Math.PI / 2);
      add(pose(shape, a, y + high / 2, o, more), more.colour ?? 0xffffff, { ...more, label });
    },
    // the end faces of a thing look along the kerb.
    end(deep, high, a, y, o, label, more = {}) {
      add(pose(new T.PlaneGeometry(deep, high).rotateY(a < 0 !== Boolean(more.inside) ? Math.PI : 0), a, y + high / 2, o), more.colour ?? 0xffffff, { ...more, label });
    },
    // a plant is a crowd of leaves around a mound.
    plant(wide, high, a, y, o, greens, seed = 7) {
      const random = randomStream(seed), many = fine ? 150 : 34, size = fine ? 0.085 : 0.2, at = [], out = [], uv = [], shade = [];
      for (let i = 0; i < many; i++) {
        const turn = random() * 2 * Math.PI, rise = Math.acos(random()), n = new T.Vector3(Math.sin(rise) * Math.cos(turn), Math.cos(rise), Math.sin(rise) * Math.sin(turn));
        const p = new T.Vector3(n.x * wide, n.y * high, n.z * wide).multiplyScalar(0.72 + 0.34 * random());
        const s = new T.Vector3(random() - 0.5, random() - 0.2, random() - 0.5).normalize(), t = new T.Vector3().crossVectors(s, n).normalize();
        for (const [k, m] of [[-0.5, 0], [0.5, 0], [0, 1.5]]) {
          at.push(p.x + size * (t.x * k + s.x * m), p.y + size * (t.y * k + s.y * m), p.z + size * (t.z * k + s.z * m));
          out.push(n.x, n.y + 0.4, n.z);
          uv.push(0, 0);
        }
        shade.push(greens[Math.floor(random() * greens.length)]);
      }
      for (const green of new Set(shade)) {
        const pick = (list, size) => list.filter((_, i) => shade[Math.floor(i / size)] === green), shape = new T.BufferGeometry();
        for (const [name, list, n] of [["position", at, 3], ["normal", out, 3], ["uv", uv, 2]]) shape.setAttribute(name, new T.Float32BufferAttribute(pick(list, 3 * n), n));
        add(shape.translate(o, y, a), green);
      }
    },
  };
  // the ground and the parts above keep the light of the sky away from what is low or looks down.
  function finish() {
    const count = shapes.reduce((sum, shape) => sum + shape.count, 0), made = { count, at: new Float32Array(3 * count), out: new Float32Array(3 * count), uv: new Float32Array(2 * count), rgb: new Float32Array(4 * count), paint: new Uint8Array(count) };
    let n = 0;
    for (const { at, out, uv, rgb, shine, paint, count } of shapes) {
      made.at.set(at, 3 * n); made.out.set(out, 3 * n); made.uv.set(uv, 2 * n);
      for (let i = 0; i < count; i++, n++) {
        const open = (0.5 + 0.5 * Math.min(1, Math.max(0, at[3 * i + 1]) / 0.35)) * (out[3 * i + 1] < -0.3 ? 0.45 : 1);
        made.rgb.set([rgb.r * open, rgb.g * open, rgb.b * open, shine], 4 * n);
        made.paint[n] = paint;
      }
    }
    return made;
  }
  return { kit, finish };
}

const bench = ({ slats = timber, frame = iron, back = true, shine = 0, long = 1.85 }) => (k) => {
  const rows = k.fine ? 4 : 1;
  for (let i = 0; i < rows; i++) k.box(long, 0.035, k.fine ? 0.095 : 0.44, 0, 0.42, k.fine ? -0.18 + i * 0.115 : 0, slats, { shine });
  if (back) for (let i = 0; i < (k.fine ? 3 : 1); i++) k.box(long, k.fine ? 0.09 : 0.36, 0.03, 0, 0.53 + i * 0.125, 0.25 + i * 0.035, slats, { tilt: -0.24, shine });
  for (const a of [-0.41 * long, 0.41 * long]) {
    k.box(0.05, 0.42, 0.05, a, 0, -0.19, frame);
    k.box(0.05, back ? 0.86 : 0.42, 0.05, a, 0, 0.24, frame, { tilt: back ? -0.1 : 0 });
    if (k.fine) { k.box(0.05, 0.04, 0.46, a, 0.38, 0.02, frame); if (back) k.box(0.05, 0.035, 0.48, a, 0.63, 0.02, frame); }
  }
};
const hydrant = (body, cap, trim = cap) => (k) => {
  const paint = body === null, colour = body ?? 0xffffff, bonnet = cap ?? 0xffffff;
  k.drum(0.16, 0.16, 0.05, 0, 0, 0, colour, { paint, sides: 10 });
  k.drum(0.115, 0.105, 0.5, 0, 0.05, 0, colour, { paint, sides: 10 });
  k.drum(0.145, 0.145, 0.04, 0, 0.55, 0, colour, { paint, sides: 10 });
  k.dome(0.13, 0.15, 0, 0.59, 0, bonnet, { paint: cap === null });
  if (k.fine) k.drum(0.03, 0.03, 0.06, 0, 0.73, 0, bonnet, { paint: cap === null, sides: 5 });
  for (const a of [-0.13, 0.13]) k.drum(0.055, 0.055, 0.1, a, 0.42, 0, trim ?? colour, { lie: "a", sides: 8 });
  k.drum(0.075, 0.075, 0.1, 0, 0.4, 0.13, trim ?? colour, { lie: "o", sides: 8 });
};
const rack = {
  ring(k) { k.bar([0, 0, 0], [0, 0.98, 0], 0.03, zinc, { shine: 0.7 }); k.ring(0.2, 0.024, 0, 0.62, 0, zinc, { shine: 0.6 }); },
  hoop(k) { k.ring(0.37, 0.03, 0, 0.5, 0, zinc, { shine: 0.7 }); k.bar([0, 0, 0], [0, 0.14, 0], 0.04, zinc, { shine: 0.6 }); k.bar([-0.36, 0.5, 0], [0.36, 0.5, 0], 0.024, zinc, { shine: 0.7 }); },
  arch: (colour, shine) => (k) => { for (const a of [-0.34, 0.34]) k.bar([a, 0, 0], [a, 0.62, 0], 0.027, colour, { shine }); k.ring(0.34, 0.027, 0, 0.62, 0, colour, { shine, arc: Math.PI, sides: 10 }); },
};
const newsbox = (k) => {
  k.box(0.46, 0.8, 0.4, 0, 0.22, 0, 0xffffff, { paint: true, shine: 0.15 });
  k.panel(0.44, 0.78, 0, 0.23, 0.204, "paper", { paint: true, shine: 0.15 });
  k.box(0.5, 0.05, 0.44, 0, 1.02, 0, 0xffffff, { paint: true, shine: 0.15 });
  for (const a of [-0.17, 0.17]) k.box(0.05, 0.22, 0.34, a, 0, 0, iron);
};
const letters = {
  canada(k) {
    k.box(0.62, 1.12, 0.56, 0, 0.12, 0, 0xc91f2c, { shine: 0.12 });
    k.box(0.64, 0.05, 0.62, 0, 1.24, 0, 0xc91f2c, { shine: 0.12, tilt: -0.16 });
    k.box(0.44, 0.12, 0.05, 0, 1.0, 0.29, 0x8f1620);
    k.panel(0.34, 0.34, 0, 0.56, 0.284, "poste");
    for (const a of [-0.311, 0.311]) k.end(0.34, 0.34, a, 0.56, 0, "poste");
    k.box(0.5, 0.12, 0.44, 0, 0, 0, iron);
  },
  states(k) {
    k.box(0.52, 0.78, 0.5, 0, 0.2, 0, 0x1d3d74, { shine: 0.12 });
    k.drum(0.25, 0.25, 0.52, 0, 0.98, 0, 0x1d3d74, { lie: "a", shine: 0.12, sides: 14 });
    k.box(0.4, 0.05, 0.06, 0, 1.03, 0.22, 0x14305f, { tilt: 0.5 });
    k.panel(0.32, 0.32, 0, 0.5, 0.254, "mail");
    for (const a of [-0.22, 0.22]) for (const o of [-0.2, 0.2]) k.box(0.05, 0.2, 0.05, a, 0, o, 0x1d3d74);
  },
  emirates(k) { k.box(0.5, 1.15, 0.45, 0, 0.1, 0, 0xb3202a, { shine: 0.15 }); k.dome(0.3, 0.12, 0, 1.25, 0, 0xb3202a); k.box(0.36, 0.04, 0.04, 0, 1.02, 0.22, 0x5c1016); k.panel(0.3, 0.3, 0, 0.5, 0.23, "poste"); k.box(0.42, 0.1, 0.38, 0, 0, 0, iron); },
};
const greens = [0x4e6b2f, 0x3d5a28, 0x647f3b, 0x2f4a22];
const tub = (colour, { round = false, bloom, shine = 0 } = {}) => (k) => {
  if (round) { k.drum(0.32, 0.44, 0.5, 0, 0, 0, colour, { sides: 14, shine }); k.drum(0.46, 0.46, 0.07, 0, 0.47, 0, colour, { sides: 14, shine }); }
  else { k.box(0.9, 0.52, 0.9, 0, 0, 0, colour, { shine }); if (k.fine) k.box(0.96, 0.06, 0.96, 0, 0.48, 0, colour, { shine }); }
  k.box(0.7, 0.01, 0.7, 0, 0.54, 0, 0x3a2e22);
  k.plant(round ? 0.4 : 0.46, 0.5, 0, 0.5, 0, bloom ? [...greens, bloom] : greens);
};
const parasol = (k, a, y, o, colours, more) => {
  for (let i = 0; i < 8; i++) {
    const piece = { ...more, sides: 1, open: true, part: [(i * Math.PI) / 4, Math.PI / 4] };
    k.drum(1.25, 0.05, 0.42, a, y, o, colours[i % 2], piece);
    k.drum(1.25, 1.25, 0.12, a, y - 0.12, o, colours[i % 2], piece);
  }
};
const table = (top, leg, shade) => (k) => {
  k.drum(0.36, 0.36, 0.025, 0, 0.72, 0, top, { sides: 16 });
  k.bar([0, 0.02, 0], [0, 0.72, 0], 0.03, leg);
  k.drum(0.2, 0.2, 0.025, 0, 0, 0, leg);
  if (!shade) return;
  k.bar([0, 0.7, 0], [0, 2.4, 0], 0.022, zinc);
  parasol(k, 0, 2.02, 0, [0xffffff, 0xffffff], { paint: true });
};
const chair = {
  // one piece of plastic, as everywhere around the mediterranean.
  shell(k) {
    k.box(0.46, 0.03, 0.44, 0, 0.42, 0, 0xffffff, { paint: true });
    k.box(0.42, 0.42, 0.03, 0, 0.45, 0.24, 0xffffff, { paint: true, tilt: -0.2 });
    for (const a of [-0.21, 0.21]) { for (const o of [-0.2, 0.22]) k.box(0.05, 0.43, 0.05, a, 0, o, 0xffffff, { paint: true }); if (k.fine) k.box(0.05, 0.03, 0.44, a, 0.64, 0.02, 0xffffff, { paint: true }); }
  },
  bistro(k) {
    k.drum(0.2, 0.2, 0.025, 0, 0.45, 0, 0xffffff, { paint: true });
    for (const a of [-0.16, 0.16]) for (const o of [-0.15, 0.17]) k.bar([a * 1.15, 0, o * 1.2], [a, 0.45, o], 0.012, iron);
    k.ring(0.17, 0.013, 0, 0.72, 0.19, iron);
    if (k.fine) for (const a of [-0.08, 0, 0.08]) k.bar([a, 0.47, 0.18], [a, 0.87, 0.19], 0.008, iron);
  },
};
const wheel = (k, a, r, wide, spokes) => {
  if (!spokes) { k.drum(r, r, wide, a, r, 0, rubber, { lie: "o", sides: 14 }); k.drum(r * 0.55, r * 0.55, wide + 0.01, a, r, 0, zinc, { lie: "o", sides: 10, shine: 0.6 }); return; }
  k.ring(r - 0.02, 0.018, a, r, 0, rubber, { sides: 20 });
  if (k.fine) for (let i = 0; i < 5; i++) { const t = (i * Math.PI) / 5; k.bar([a - Math.cos(t) * r * 0.94, r - Math.sin(t) * r * 0.94, 0], [a + Math.cos(t) * r * 0.94, r + Math.sin(t) * r * 0.94, 0], 0.003, zinc, { sides: 3 }); }
};
const bike = (basket) => (k) => {
  const paint = { paint: true, shine: 0.25 };
  wheel(k, -0.52, 0.34, 0, true); wheel(k, 0.52, 0.34, 0, true);
  const low = [-0.08, 0.3, 0], seat = [-0.2, 0.78, 0], head = [0.36, 0.8, 0];
  for (const [p, q] of basket ? [[low, seat], [low, head], [[-0.52, 0.34, 0], low]] : [[low, seat], [low, head], [seat, head], [[-0.52, 0.34, 0], low], [[-0.52, 0.34, 0], seat]]) k.bar(p, q, basket ? 0.03 : 0.018, 0xffffff, paint);
  k.bar(head, [0.52, 0.34, 0], 0.018, 0xffffff, paint);
  k.bar(head, [0.33, 0.98, 0], 0.014, iron); k.bar([0.33, 0.98, -0.26], [0.33, 0.98, 0.26], 0.014, iron);
  k.bar(seat, [-0.23, 0.92, 0], 0.013, zinc); k.box(0.25, 0.05, 0.13, -0.24, 0.92, 0, rubber);
  k.drum(0.09, 0.09, 0.02, -0.08, 0.3, 0.04, iron, { lie: "o", sides: 10 });
  if (basket) { k.box(0.28, 0.2, 0.34, 0.5, 0.86, 0, iron); for (const a of [-0.52, 0.52]) k.box(0.5, 0.04, 0.09, a, 0.68, 0, 0xffffff, paint); }
};
const moped = (k) => {
  const paint = { paint: true, shine: 0.3 };
  wheel(k, -0.62, 0.24, 0.11); wheel(k, 0.62, 0.24, 0.1);
  k.box(0.62, 0.3, 0.27, -0.42, 0.46, 0, 0xffffff, paint); k.box(0.5, 0.06, 0.3, 0.12, 0.28, 0, 0x33373a);
  k.box(0.06, 0.62, 0.38, 0.42, 0.3, 0, 0xffffff, { ...paint, lean: -0.24 }); k.box(0.26, 0.09, 0.15, 0.62, 0.47, 0, 0xffffff, paint);
  k.box(0.74, 0.1, 0.27, -0.36, 0.75, 0, rubber); k.box(0.16, 0.2, 0.22, 0.37, 0.88, 0, 0xffffff, paint); k.box(0.03, 0.12, 0.15, 0.46, 0.91, 0, glow);
  k.bar([0.32, 1.06, -0.33], [0.32, 1.06, 0.33], 0.017, rubber); k.bar([0.5, 0.75, 0], [0.62, 0.24, 0], 0.03, zinc, { shine: 0.5 });
  if (k.fine) for (const o of [-0.27, 0.27]) { k.bar([0.33, 1.06, o], [0.3, 1.24, o * 1.15], 0.007, iron); k.box(0.02, 0.07, 0.11, 0.3, 1.23, o * 1.15, iron); }
  k.drum(0.05, 0.055, 0.42, -0.55, 0.3, 0.19, 0x4a4c4e, { lie: "a", shine: 0.4, sides: 8 }); k.box(0.02, 0.07, 0.14, -0.75, 0.55, 0, 0xb01c1c);
};
const board = (k) => {
  for (const back of [false, true]) {
    const o = back ? -0.17 : 0.17, tilt = back ? -0.2 : 0.2;
    k.box(0.6, 0.98, 0.03, 0, 0, o * 0.9, timber, { tilt });
    k.panel(0.52, 0.8, 0, 0.12, o * 0.9 + (back ? -0.018 : 0.018), "menu", { tilt, back });
  }
};
// fruit on a slope in front of the window, so that the street sees all of it.
const crates = (k) => {
  k.box(1.16, 0.36, 0.5, 0, 0, 0.05, 0x5d452c); k.panel(1.24, 0.8, 0, 0.23, 0, "fruit", { back: true, tilt: -1.05 });
  k.box(1.28, 0.14, 0.03, 0, 0.35, -0.36, timber); k.box(1.28, 0.9, 0.03, 0, 0, 0.36, timber);
  for (const a of [-0.63, 0.63]) { k.box(0.03, 0.16, 0.8, a, 0.56, 0, timber, { tilt: 0.52 }); if (k.fine) for (const o of [-0.32, 0.32]) k.box(0.05, o < 0 ? 0.44 : 0.86, 0.05, a, 0, o, timber); }
};
const cart = (k) => {
  k.box(1.9, 0.72, 0.85, 0, 0.32, 0, zinc, { shine: 0.75 }); k.box(1.95, 0.04, 0.95, 0, 1.04, 0, zinc, { shine: 0.75 });
  for (const back of [false, true]) k.panel(1.6, 0.6, 0, 0.38, back ? -0.43 : 0.43, "snacks", { back });
  k.box(0.8, 0.5, 0.6, -0.5, 1.08, 0, 0xd8dedd, { shine: 0.5 }); k.panel(0.7, 0.3, -0.5, 1.15, 0.305, "snacks");
  for (const a of [-0.6, 0.6]) wheel(k, a, 0.26, 0.1);
  k.bar([0.45, 1.05, 0], [0.45, 2.5, 0], 0.03, zinc);
  parasol(k, 0.45, 2.1, 0, [0x1c4fa0, 0xf3c51c]);
  if (k.fine) for (const [a, colour] of [[0.1, 0xc4261d], [0.2, 0xe5b91b], [0.3, 0x3f7f3a], [0.7, 0x2c5fae], [0.8, 0xc4261d]]) k.drum(0.035, 0.03, 0.18, a, 1.08, 0.3, colour, { sides: 6 });
};
// a stop with a roof, a bench, the plan of the lines and a poster that shines at night. it opens to
// the road. where the air inside is cold, the glass is misted.
const shelter = (frame, roof, shine = 0.4, misted = false) => (k) => {
  for (const a of [-1.88, 1.88]) for (const o of [-0.42, 0.44]) k.box(0.07, 2.36, 0.07, a, 0, o, frame, { shine });
  for (const y of [0.16, 2.24]) { k.box(3.7, 0.06, 0.05, 0, y, 0.44, frame, { shine }); if (k.fine) k.box(0.05, 0.06, 0.8, -1.88, y, 0, frame, { shine }); }
  if (k.fine) for (const a of [-0.62, 0.62]) k.box(0.05, 2.1, 0.05, a, 0.16, 0.44, frame, { shine });
  k.box(2.3, 0.05, 0.34, -0.55, 0.43, 0.22, timber); for (const a of [-1.5, 0.4]) k.box(0.05, 0.43, 0.28, a, 0, 0.22, frame, { shine });
  k.box(0.16, 1.96, 1.0, 1.84, 0.2, 0.0, frame, { shine });
  for (const inside of [false, true]) k.end(0.86, 1.7, inside ? 1.755 : 1.925, 0.34, 0, "poster", { inside, shine: lit });
  k.panel(0.6, 0.86, -1.3, 1.05, 0.405, "plan", { back: true });
  if (misted) {
    for (const back of [false, true]) for (const a of [-1.24, 0, 1.24]) k.panel(1.18, 2.02, a, 0.22, back ? 0.43 : 0.45, "frost", { back });
    for (const inside of [false, true]) k.end(0.8, 2.02, inside ? -1.87 : -1.89, 0.22, 0, "frost", { inside });
  }
  k.box(3.0, 0.03, 0.08, -0.1, 2.33, 0, 0xfff4dc, { shine: lit });
  roof(k);
};
const roofs = {
  flat: (colour, shine = 0.3) => (k) => k.box(4.15, 0.1, 1.2, 0, 2.36, 0, colour, { shine }),
  // half a barrel along the kerb.
  barrel: (colour) => (k) => { k.drum(0.8, 0.8, 4.1, 0, 1.8, 0, colour, { lie: "a", sides: 12, open: true, part: [0.73 * Math.PI, 0.54 * Math.PI], shine: 0.2 }); k.box(4.1, 0.03, 1.16, 0, 2.32, 0, colour); },
  wave(k) { for (let i = 0; i < 8; i++) { const a = -1.84 + i * 0.525, t = 0.34 * Math.cos(i * 1.15); k.box(0.56, 0.05, 1.28, a, 2.42 + 0.1 * Math.sin(i * 1.15), 0, 0xc23a22, { lean: -t, shine: 0.1 }); } },
};
// the company of the quarter gives light when the city does not. it stands on the pavement and hums.
const generator = (k) => {
  k.box(2.1, 1.3, 0.96, 0, 0.16, 0, 0xffffff, { paint: true, shine: 0.1 }); k.box(2.16, 0.06, 1.02, 0, 1.46, 0, 0xffffff, { paint: true, shine: 0.1 }); k.box(2.0, 0.16, 0.9, 0, 0, 0, iron);
  for (const back of [false, true]) { for (const a of [-0.62, 0.62]) k.panel(0.62, 0.8, a, 0.4, back ? -0.485 : 0.485, "louvre", { back, paint: true }); }
  k.end(0.7, 0.8, -1.055, 0.4, 0, "louvre", { paint: true });
  k.bar([0.7, 1.5, 0], [0.7, 2.3, 0], 0.055, 0x5a4a3e, { shine: 0.3 }); k.bar([0.7, 2.3, 0], [0.88, 2.42, 0], 0.055, 0x5a4a3e, { shine: 0.3 });
  k.box(0.34, 0.46, 0.05, 0, 0.7, -0.5, 0x2b2d2f);
};
const meter = (k) => { k.bar([0, 0, 0], [0, 1.05, 0], 0.03, 0x6f7678, { shine: 0.4 }); k.box(0.17, 0.26, 0.12, 0, 1.05, 0, 0x54595c, { shine: 0.3 }); k.dome(0.085, 0.08, 0, 1.31, 0, 0xffffff, { paint: true }); if (k.fine) k.box(0.1, 0.07, 0.01, 0, 1.2, 0.064, 0x9fb39a); };
const sign = (k) => { k.bar([0, 0, 0], [0, 3.5, 0], 0.04, steel, { shine: 0.5 }); k.box(0.48, 0.72, 0.03, 0, 2.77, 0, steel, { shine: 0.5 }); for (const back of [false, true]) k.panel(0.46, 0.7, 0, 2.78, back ? -0.018 : 0.018, "pay", { back }); };
const post = (k) => { k.drum(0.12, 0.12, 0.9, 0, 0, 0, steel, { shine: 0.55, sides: 10 }); k.drum(0.126, 0.126, 0.05, 0, 0.74, 0, 0xffb521, { sides: 10 }); k.dome(0.126, 0.05, 0, 0.9, 0, zinc, { shine: 0.55 }); };

const bin = {
  toronto(k) {
    k.box(1.0, 0.07, 0.56, 0, 0, 0, iron); k.box(1.04, 1.18, 0.62, 0, 0.07, 0, 0x3b3e40, { shine: 0.3 });
    k.box(1.1, 0.07, 0.72, 0, 1.29, 0, 0x232527, { tilt: 0.16, shine: 0.3 });
    for (const back of [false, true]) k.panel(1.0, 1.16, 0, 0.08, back ? -0.315 : 0.315, "litter", { back });
  },
  nyc(k) {
    k.drum(0.27, 0.33, 0.68, 0, 0.03, 0, 0xffffff, { label: "mesh", sides: 14, open: true }); k.drum(0.335, 0.345, 0.13, 0, 0.69, 0, 0xffffff, { label: "clean", sides: 14, open: true });
    k.drum(0.31, 0.31, 0.02, 0, 0.7, 0, 0x202422, { sides: 12 }); k.drum(0.28, 0.28, 0.03, 0, 0, 0, 0x1c5236, { sides: 12 });
    if (k.fine) k.dome(0.24, 0.13, 0.03, 0.71, -0.02, 0xc9c6bd);
  },
  sf(k) {
    k.box(0.62, 0.88, 0.62, 0, 0.05, 0, 0x35563f, { shine: 0.2 }); k.drum(0.31, 0.31, 0.62, 0, 0.93, 0, 0x35563f, { lie: "a", shine: 0.2, sides: 14 });
    for (const back of [false, true]) { k.panel(0.54, 0.76, 0, 0.1, back ? -0.314 : 0.314, "slots", { back, colour: 0x3f6249 }); k.box(0.42, 0.16, 0.05, 0, 0.93, back ? -0.29 : 0.29, 0x0d1210); }
    k.box(0.56, 0.05, 0.56, 0, 0, 0, iron);
  },
  calgary(k) { k.drum(0.29, 0.31, 0.86, 0, 0.05, 0, 0xffffff, { label: "slots", sides: 14 }); k.drum(0.33, 0.33, 0.05, 0, 0.88, 0, iron, { sides: 14 }); k.dome(0.31, 0.2, 0, 0.93, 0, iron, { shine: 0.2 }); k.drum(0.3, 0.3, 0.05, 0, 0, 0, iron); },
  // the green container of the street corner, with the bags that did not fit. a lorry lifts it by its
  // two pins, so the body is narrow at the foot and has ribs.
  beirut(k) {
    const green = 0x2f6a45, dark = 0x234c33;
    k.box(1.14, 0.34, 0.8, 0, 0.2, 0, green, { shine: 0.08 }); k.box(1.28, 0.6, 0.95, 0, 0.5, 0, green, { shine: 0.08 });
    k.box(1.4, 0.08, 1.05, 0, 1.06, 0, dark);
    k.drum(0.55, 0.55, 1.34, 0, 0.84, 0, green, { lie: "a", sides: 20, part: [0.67 * Math.PI, 0.66 * Math.PI], shine: 0.1 });
    k.box(1.0, 0.2, 0.05, 0, 1.13, -0.4, 0x0f1311, { tilt: -0.7 });
    for (const a of [-0.7, 0.7]) k.drum(0.045, 0.045, 0.12, a, 0.96, 0, zinc, { lie: "a", sides: 8, shine: 0.5 });
    for (const a of [-0.46, 0.46]) for (const o of [-0.3, 0.3]) { k.drum(0.09, 0.09, 0.05, a, 0.09, o, rubber, { lie: "a", sides: 10 }); k.box(0.08, 0.1, 0.1, a, 0.12, o, zinc); }
    if (k.fine) { for (const a of [-0.48, -0.16, 0.16, 0.48]) for (const o of [-0.485, 0.485]) k.box(0.05, 0.56, 0.03, a, 0.5, o, dark); for (const a of [-0.3, 0.3]) k.bar([a, 1.16, -0.52], [a, 1.3, -0.4], 0.016, zinc); }
    for (const [a, o, r, colour] of [[0.9, 0.08, 0.25, 0x1d1e22], [0.98, -0.28, 0.2, 0xb8bbb6], [-0.88, 0.22, 0.24, 0x26406b]]) {
      const skin = { shine: 0.25, sides: 9 };
      k.drum(0.8 * r, r, 0.4 * r, a, 0, o, colour, skin); k.dome(r, 0.7 * r, a, 0.4 * r, o, colour, skin); k.dome(0.6 * r, 0.6 * r, a + 0.35 * r, 0.62 * r, o - 0.3 * r, colour, skin);
      k.drum(0.4 * r, 0.09 * r, 0.24 * r, a, 1.02 * r, o, colour, { ...skin, lean: 0.3 }); if (k.fine) k.drum(0.07 * r, 0.26 * r, 0.16 * r, a, 1.22 * r, o + 0.05, colour, { ...skin, sides: 5, lean: 0.5 });
    }
  },
  dubai(k) { for (const [a, lid] of [[-0.29, 0x2f6fae], [0.29, 0x5c6468]]) { k.box(0.5, 0.88, 0.5, a, 0.08, 0, zinc, { shine: 0.8 }); k.box(0.54, 0.07, 0.54, a, 0.96, 0, lid); k.box(0.3, 0.12, 0.02, a, 0.78, 0.25, 0x0f1112); } k.box(1.04, 0.08, 0.44, 0, 0, 0, iron); },
};

// what each city puts on its pavements. palette paints single things of a kind.
const reds = [0xb3262b, 0x22457c, 0xd8a51d, 0x2d6a48, 0xc9c7bf, 0x2a2c2f];
const designs = {
  toronto: {
    bin: bin.toronto, hydrant: hydrant(0xd9a81c, 0x2c5b94), bench: bench({ slats: 0x7c8387, shine: 0.5 }), rack: rack.ring, bike: bike(false), newsbox, postbox: letters.canada,
    planter: tub(stone, { bloom: 0xb04a6a }), table: table(0x3a3d3f, iron, true), chair: chair.bistro, board, crates, parking: sign, bollard: post,
    shelter: shelter(0x3c4042, roofs.barrel(0x54595c)),
  },
  midtown: {
    bin: bin.nyc, hydrant: hydrant(0x191b1c, 0xb4b7b6), bench: bench({ slats: 0x9aa0a2, shine: 0.6, back: false }), rack: rack.hoop, bike: bike(false), moped, newsbox, postbox: letters.states,
    planter: tub(0xe2e0d8, { round: true, bloom: 0xd9c04a }), table: table(0x8d2f28, iron, false), chair: chair.bistro, board, crates, cart, parking: sign, bollard: post,
    shelter: shelter(zinc, roofs.flat(0xa9afb0, 0.7), 0.8),
  },
  sf: {
    bin: bin.sf, hydrant: hydrant(0xe9e6db, null, 0xd8d5ca), bench: bench({}), rack: rack.arch(iron, 0.2), bike: bike(false), newsbox, postbox: letters.states,
    planter: tub(0x8e6d4d, { bloom: 0xc56a86 }), table: table(timber, iron, true), chair: chair.bistro, board, crates, meter, parking: sign, bollard: post,
    shelter: shelter(0x84898b, roofs.wave, 0.7),
  },
  calgary: {
    bin: bin.calgary, hydrant: hydrant(0xb7281f, 0xd6d3ca), bench: bench({ slats: 0xa2794e }), rack: rack.arch(zinc, 0.7), bike: bike(false), newsbox, postbox: letters.canada,
    planter: tub(0x6d6a64, { bloom: 0xc4452f }), table: table(0x3a3d3f, iron, false), chair: chair.bistro, board, crates, parking: sign, bollard: post,
    shelter: shelter(0x4a2f26, roofs.barrel(0x6b7f8c), 0.1),
  },
  beirut: {
    bin: bin.beirut, bench: bench({ slats: 0x8b857a, frame: 0x3c4043 }), moped, planter: tub(0xb9673f, { round: true, bloom: 0xc23a5e }), table: table(0xdedbd2, 0xdedbd2, false), chair: chair.shell, board, crates, parking: sign, bollard: post,
    shelter: shelter(0x33506e, roofs.flat(0x33506e, 0.1), 0.1), generator,
  },
  dubai: {
    bin: bin.dubai, hydrant: hydrant(0xb51f22, 0xb51f22), bench: bench({ slats: 0x7b5b3f, frame: stone, back: false }), rack: rack.arch(zinc, 0.8), bike: bike(true), moped, postbox: letters.emirates,
    planter: tub(0xe4ddcf, { round: true, bloom: 0xc13b7a }), table: table(0xe8e4da, zinc, true), chair: chair.bistro, board, crates, parking: sign, bollard: post,
    shelter: shelter(0xd6dadb, roofs.flat(0xe9ebea, 0.5), 0.6, true),
  },
};
const palettes = {
  newsbox: reds, hydrant: [0x2f5f9c, 0xb32a26, 0x1d1f20, 0xe9e6db], bike: [0x1f2326, 0x8f2424, 0x2b4f7d, 0xc9ccca, 0x3d6b4e, 0xd07a24], moped: [0xa3202a, 0x1b1d20, 0xc9c8c2, 0x274a7b, 0x55595c, 0xb8741f],
  chair: [0xe6e4dc, 0xe6e4dc, 0x20523a, 0xe6e4dc, 0x8c2f2b], table: [0xe8e2d2, 0x9c2f2b, 0x2f5a45, 0xe8e2d2], meter: [0x8a8f91, 0x4c7a3f, 0xc4a11f],
  generator: [0xc79a1e, 0x2f6a45, 0xb9bab4, 0x2f5f8c, 0xc79a1e],
};

const city = place.key.replace("-drive", ""), own = designs[city], menu = chalk(menus[city]);
export const known = (kind) => Boolean(own[kind]);

// where people can use a thing: the way, then a place along, up and out from its middle. who sits
// has the back to the houses, unless the whole thing is turned.
export const spots = {
  bench: [["sit", -0.5, 0.45, 0], ["sit", 0.5, 0.45, 0]],
  chair: [["sit", 0, 0.45, 0]],
  shelter: [["sit", -1.15, 0.47, 0.2], ["sit", -0.1, 0.47, 0.2], ["wait", 1.1, 0, 0.05], ["wait", -2.4, 0, 0.1]],
};
// no car can knock these down: some kinds, and the looks of a wooden pole. scene/street_set.py and overhead.py put something
// solid into them.
export const fixed = new Set(["shelter", "generator", "wood", "can"]);

// all of them around the player are one mesh, so a full corner costs one draw. each thing has some
// blocks of triangles in it, and writes itself again when it comes near, goes away or gets a hit.
const reach = mobile ? 75 : 130, near = mobile ? 20 : 38, block = 24, blocks = mobile ? 900 : 2600;
export function smallThings(scene) {
  const models = new Map(), cells = new Set(), used = new Uint8Array(blocks), eye = new T.Vector2(Infinity, 0);
  let where, material, mesh, waiting = [], top = 0;

  function open() {
    // the pictures stand in rows, the tallest first.
    const list = Object.entries({ ...labels, menu }).sort(([, a], [, b]) => b[1] - a[1]), size = [512, 1024];
    where = {};
    material = new T.MeshStandardMaterial({ vertexColors: true });
    material.map = canvasMap(...size, (c, w, h) => {
      let x = 2, y = 2, row = 0;
      for (const [name, [wide, high, draw]] of list) {
        if (x + wide + 2 > w) { x = 2; y += row + 4; row = 0; }
        c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, wide, high); c.clip(); draw(c, wide, high); c.restore();
        // half a point away from the edge, so a neighbour never shows.
        where[name] = name === "plain" ? [(x + 4) / w, (y + 4) / h, 0, 0] : [(x + 0.5) / w, (y + 0.5) / h, (wide - 1) / w, (high - 1) / h];
        x += wide + 4; row = Math.max(row, high);
      }
    });
    // the fourth number of a colour says how much of it is bare metal, and all of it is a lamp.
    // far things sink into the ground.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed.y = mix(transformed.y, .14, smoothstep(${(0.84 * reach).toFixed(1)}, ${(0.97 * reach).toFixed(1)}, distance(cameraPosition.xz, position.xz)));`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <metalnessmap_fragment>", "float lamp = step(.99, vColor.a), metalnessFactor = .9 * vColor.a * (1. - lamp);\nroughnessFactor = mix(.82, .34, vColor.a);")
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += lamp * lamplight * 7. * diffuseColor.rgb;");
    };
  }
  const shape = (size) => {
    const geometry = new T.BufferGeometry();
    for (const [name, List, n, normal] of [["position", Float32Array, 3, false], ["normal", Int8Array, 4, true], ["color", Uint16Array, 4, true], ["uv", Uint16Array, 2, true]])
      geometry.setAttribute(name, new T.BufferAttribute(new List(n * size), n, normal).setUsage(T.DynamicDrawUsage));
    return geometry;
  };
  function model(kind) {
    if (!models.has(kind)) {
      if (!where) open();
      const [fine, far] = [true, false].map((level) => { const { kit, finish } = workshop(level, where); own[kind](kit); return finish(); });
      models.set(kind, { far, fine });
    }
    return models.get(kind);
  }
  function put(item, made) {
    const { position, normal, color, uv } = mesh.geometry.attributes, e = item.at.elements, [r, g, b] = item.tint, first = 3 * block * item.from, last = first + 3 * block * item.blocks;
    for (let n = 0, i = first; i < last; n++, i++) {
      if (n >= made.count) { position.array.fill(0, 3 * i, 3 * last); break; }
      const x = made.at[3 * n], y = made.at[3 * n + 1], z = made.at[3 * n + 2], u = made.out[3 * n], v = made.out[3 * n + 1], w = made.out[3 * n + 2], paint = made.paint[n];
      for (let k = 0; k < 3; k++) {
        position.array[3 * i + k] = e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k];
        normal.array[4 * i + k] = 127 * (e[k] * u + e[4 + k] * v + e[8 + k] * w);
      }
      color.array[4 * i] = 65535 * made.rgb[4 * n] * (paint ? r : 1);
      color.array[4 * i + 1] = 65535 * made.rgb[4 * n + 1] * (paint ? g : 1);
      color.array[4 * i + 2] = 65535 * made.rgb[4 * n + 2] * (paint ? b : 1);
      color.array[4 * i + 3] = 65535 * made.rgb[4 * n + 3];
      uv.array[2 * i] = 65535 * made.uv[2 * n];
      uv.array[2 * i + 1] = 65535 * made.uv[2 * n + 1];
    }
    for (const list of [position, normal, color, uv]) send(list, first, last);
  }
  function send(list, first, last) {
    list.addUpdateRange(first * list.itemSize, (last - first) * list.itemSize);
    list.needsUpdate = true;
  }
  function clear(item) {
    const { position } = mesh.geometry.attributes, first = 3 * block * item.from, last = first + 3 * block * item.blocks;
    position.array.fill(0, 3 * first, 3 * last);
    send(position, first, last);
    used.fill(0, item.from, item.from + item.blocks);
    item.from = -1;
    item.level = 0;
  }
  function draw(item, level) {
    if (item.from >= 0) clear(item);
    if (!level) return;
    const made = level > 1 ? model(item.kind).fine : model(item.kind).far, count = Math.ceil(made.count / 3 / block);
    let from = 0;
    for (let i = 0; i < blocks && i - from < count; i++) if (used[i]) from = i + 1;
    if (from + count > blocks) return;
    used.fill(1, from, from + count);
    Object.assign(item, { from, blocks: count, level });
    put(item, made);
    top = Math.max(top, from + count);
    mesh.geometry.setDrawRange(0, 3 * block * top);
  }
  function start() {
    if (!where) open();
    mesh = new T.Mesh(shape(3 * block * blocks), material);
    mesh.name = "street-things";
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  return {
    // the numbers that a hit needs, from the space that the thing takes.
    body(kind) {
      const known = model(kind);
      if (known.body) return known.body;
      const box = new T.Box3().setFromArray(known.far.at), half = box.getSize(new T.Vector3()).multiplyScalar(0.5), middle = box.getCenter(new T.Vector3());
      const radius = Math.max(0.03, 0.3 * Math.min(half.x, half.y, half.z)), contacts = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1])
        contacts.push({ local: new T.Vector3(middle.x + x * (half.x - radius), y * (half.y - radius), middle.z + z * (half.z - radius)), radius });
      const long = half.y > Math.max(half.x, half.z) ? "y" : half.x > half.z ? "x" : "z", start = new T.Vector3(), delta = new T.Vector3();
      start[long] = -0.8 * half[long];
      delta[long] = 1.6 * half[long];
      const rods = [{ start, delta, radius: 0.6 * Math.min(...["x", "y", "z"].filter((k) => k !== long).map((k) => half[k])) }];
      return (known.body = { contacts, rods, centre: middle.y, balance: new T.Vector3(0, middle.y, 0), radius: Math.max(...contacts.map(({ local, radius }) => local.length() + radius)) });
    },
    add(items) {
      for (const item of items) {
        const list = palettes[item.kind];
        item.tint = new T.Color(list ? list[(item.id * 7919) % 104729 % list.length] : 0xffffff).toArray();
        Object.assign(item, { from: -1, level: 0 });
      }
      cells.add(items);
      eye.x = Infinity;
    },
    remove(items) {
      for (const item of items) if (item.from >= 0) clear(item);
      cells.delete(items);
      eye.x = Infinity;
    },
    // a thing that has moved writes itself again.
    move(item) {
      if (item.from >= 0) put(item, item.level > 1 ? model(item.kind).fine : model(item.kind).far);
    },
    show({ x, z }) {
      const step = Math.hypot(x - eye.x, z - eye.y);
      if (step > 3) {
        eye.set(x, z);
        waiting = [];
        for (const items of cells) for (const item of items) {
          const away = Math.hypot(item.at.elements[12] - x, item.at.elements[14] - z);
          const level = away < near * (item.level > 1 ? 1.15 : 1) ? 2 : away < reach * (item.level ? 1.04 : 1) ? 1 : 0;
          if (level !== item.level) waiting.push([away, item, level]);
        }
        waiting.sort((a, b) => b[0] - a[0]);
      }
      if (!waiting.length) return;
      if (!mesh) start();
      // a jump across the city shows everything at once. a drive takes a few in each frame.
      for (let left = step > 60 ? Infinity : mobile ? 3 : 6; left > 0 && waiting.length; left--) draw(...waiting.pop().slice(1));
    },
    sample() {
      if (!where) open();
      const mesh = new T.Mesh(shape(3), material);
      mesh.castShadow = true;
      return mesh;
    },
  };
}
