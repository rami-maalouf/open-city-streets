import { usBody, usFin, usTitles } from "./airliner-us.js";
import { Color } from "./three.js";
import {
  a380Body,
  a380Cabin,
  a380Fin,
  a380Visor,
  meaBody,
  meaFin,
  meaTitles,
  emiratesBody,
  emiratesFin,
  emiratesTitles,
  engineMark,
} from "./airliner-middle-east.js";
import { a380Fence, a380Wing } from "./a380-paint.js";
import { canvasMap } from "./surfaces.js";
import { mobile } from "./mobile.js";
import { whole } from "./pace.js";

// the whole livery is one picture. each part has a place on it: left, top, width, height.
const size = [4096, 1536];
const places = {
  body: [0, 12, 4096, 1000],
  fin: [0, 1024, 768, 512],
  pod: [776, 1024, 1016, 512],
  wing: [1800, 1024, 1536, 512],
  tip: [3344, 1024, 256, 512],
  fence: [3608, 1024, 488, 244],
  blade: [3608, 1276, 488, 122],
  plain: [4072, 1512, 0, 0],
};
// the same in shares of the picture, a little inside, so no part bleeds into the next.
export const regions = Object.fromEntries(Object.entries(places).map(([name, [x, y, w, h]]) => {
  const [dx, dy] = [Math.min(2, w), name === "body" ? 0 : Math.min(2, h)];
  return [name, [(x + dx) / size[0], (y + dy) / size[1], (w - 2 * dx) / size[0], (h - 2 * dy) / size[1]]];
}));
regions.tail = regions.wing;

export const liveryPaint = (profile, spec) => whole(liverySteps(profile, spec));
// the same in short steps, see pace.js.
export function* liverySteps(profile, spec) {
  const scale = mobile ? 0.5 : 1;
  let c;
  const map = canvasMap(size[0] * scale, size[1] * scale, (context) => (c = context));
  c.scale(scale, scale);
  c.fillStyle = white;
  c.fillRect(0, 0, ...size);
  // each painter keeps the size it was drawn at.
  const paint = (name, w, h, draw) => {
    const [x, y, wide, high] = places[name];
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, wide, high);
    c.clip();
    c.scale(wide / w, high / h);
    draw(c, w, h, profile, spec);
    c.restore();
  };
  const { jet, id } = profile;
  yield paint("body", 4096, 1024, fuselagePaint);
  // the crown lies on the upper and on the lower edge. repeat a strip, so it shows no line.
  const [, top, wide, high] = places.body, at = (y) => [0, y * scale, wide * scale, top * scale];
  c.drawImage(c.canvas, ...at(high), 0, 0, wide, top);
  c.drawImage(c.canvas, ...at(top), 0, top + high, wide, top);
  yield paint("fin", 768, 640, finPaint);
  yield paint("wing", 1536, 512, spec.fence ? a380Wing : wingPaint);
  yield paint("blade", 512, 128, bladePaint);
  if (spec.fence) yield paint("fence", 512, 256, a380Fence);
  const plain = (colour) => (c, w, h) => {
    c.fillStyle = new Color(colour).getStyle();
    c.fillRect(0, 0, w, h);
  };
  yield paint("pod", 1024, 512, jet && !["mea", "emirates", "skycargo"].includes(id) ? plain(profile.pod) : nacellePaint);
  paint("tip", 128, 256, ["mea", "southwest", "westjet"].includes(id) ? wingletPaint : plain(profile.tip));
  return map;
}

// glass lets the light of the cabin through. half of the alpha tells the shader where it is.
function glaze(c, path) {
  c.save();
  c.globalCompositeOperation = "destination-out";
  c.globalAlpha = 0.5;
  c.fillStyle = "#000";
  if (path) c.fill(path);
  else c.fill();
  c.restore();
}

const ink = "#14181c",
  navy = "#0b1d45",
  porterBlue = "#18335f",
  white = "#f8fafc",
  red = "#ee142a";
const tau = Math.PI * 2;
const pacific = "#007e89", indigo = "#122758";

// the classic westjet fin and winglets share the same angled teal and navy panels.
function westJetFin(c, w, h) {
  c.fillStyle = pacific;
  c.fillRect(0, 0, w, h);
  shape(c, white, [[0, h * 0.62], [w, h * 0.38], [w * 0.56, h], [0, h]]);
  shape(c, indigo, [[0, h * 0.66], [w * 0.8, h * 0.51], [w * 0.54, h], [0, h]]);
}
function shape(c, color, points) {
  c.fillStyle = color;
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  c.fill();
}
function maple(c, x, y, r, ground) {
  c.save();
  c.translate(x, y);
  c.scale(r, r);
  c.beginPath();
  c.arc(0, 0, 1, 0, tau);
  c.fillStyle = red;
  c.fill();
  mapleLeaf(c, ground);
  c.restore();
}
function mapleLeaf(c, color) {
  const half = [
    [0, -0.94],
    [0.17, -0.61],
    [0.32, -0.7],
    [0.25, -0.16],
    [0.5, -0.43],
    [0.53, -0.32],
    [0.82, -0.38],
    [0.74, -0.09],
    [0.86, -0.04],
    [0.41, 0.34],
    [0.46, 0.49],
    [0.035, 0.44],
    [0.045, 0.86],
  ];
  shape(c, color, half.concat(half.map(([x, y]) => [-x, y]).reverse()));
}
function stencil(c, x, y, side, label, height, width, colour, bold = false, font = "Arial") {
  c.save();
  c.translate(x, y);
  c.scale(-side, 1);
  c.font = (bold ? "bold " : "") + "120px " + font;
  c.textAlign = "center";
  c.fillStyle = colour;
  c.scale(width / c.measureText(label).width, height / 86);
  c.fillText(label, 0, 0);
  c.restore();
}
function rounded(c, x, y, w, h, r, fill, outline, lw = 0.018) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
  if (outline) {
    c.lineWidth = lw;
    c.strokeStyle = outline;
    c.stroke();
  }
}

// coordinates in metres along and around the fuselage, measured from the nose.
function fuselagePaint(c, w, h, profile, spec) {
  const { id, jet, type, registration, cargo } = profile;
  const us = ["delta", "southwest", "united"].includes(id);
  const emirates = id === "emirates" || id === "skycargo";
  const a380 = type === "A380-800";
  const length = spec.body.at(-1)[0] - spec.body[0][0];
  const radius = spec.fuselageRadius,
    girth = tau * radius;
  c.fillStyle = white;
  c.fillRect(0, 0, w, h);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(0, side > 0 ? h * 0.25 : h * 0.75);
    c.scale(w / length, (side * h) / girth);
    const low = girth / 4;
    if (a380) a380Body(c, side, low, registration, stencil);
    else if (us) usBody(c, id, side, length, low);
    else if (id === "mea") meaBody(c, side);
    else if (id === "westjet") {
      shape(c, indigo, [[27.9, -low], [34.3, -low], [35.7, -low + 0.19], [31.1, -low + 0.3]]);
    }
    else if (emirates) emiratesBody(c, side, low, cargo, stencil);
    else if (id === "canada") {
      shape(c, ink, [
        [0, low],
        [0, low - 0.06],
        [3, 1.7],
        [7, 1.12],
        [12, 0.94],
        [26, 0.94],
        [31, 1.05],
        [36, 1.53],
        [length, low - 0.05],
        [length, low + 0.02],
        [0, low + 0.02],
      ]);
    } else {
      for (let i = 0; i < 3; i++) {
        c.fillStyle = ["#a9adb0", "#8d9296", "#74797e"][i];
        c.fillRect(0.95, 1 + 0.082 * i, length - 3.5, 0.034);
      }
    }
    // pressure doors, service hatches and cabin glazing.
    const door = (x, y, h, w) => {
      rounded(
        c,
        x - w / 2,
        y - h / 2,
        w,
        h,
        0.12,
        "transparent",
        id === "southwest" ? white : "#768292",
        0.035,
      );
      rounded(c, x - 0.125, y - 0.34, 0.25, 0.29, 0.09, "#183048", "#b3b6b8");
      c.fillStyle = "#566277";
      c.fillRect(x - 0.15, y + 0.04, 0.3, 0.047);
      c.fillStyle = red;
      c.fillRect(x - 0.1, y + 0.15, 0.15, 0.017);
      c.fillStyle = "#959da5";
      c.fillRect(x - w / 2, y + h / 2 - 0.08, w, 0.05);
    };
    if (a380) {
      a380Cabin(c, side, door, rounded, glaze);
      c.restore();
      continue;
    }
    const doors = {
      "A220-300": [5, 19.6, 32.15],
      "A320-200": [5, 16.68, 17.65, 29.88],
      "737-800": [5.17, 17.97, 18.93, 32.92],
      "777-300ER": cargo ? [7.38] : [7.38, 23.8, 36.61, 49.1, 61.74],
      "Dash 8-400": side < 0 ? [4.97, 22] : [5.35, 6.95, 22],
    }[type];
    if (jet) {
      for (const x of doors) {
        const overwing = !emirates && x > 10 && x < 26;
        if (overwing) door(x, -0.21, 1.31, 0.78);
        else door(x, -0.06, 2.15, emirates ? 1.18 : 0.91);
      }
    } else {
      if (side < 0) {
        door(doors[0], -0.1, 1.98, 0.84);
        rounded(c, 23.1, -0.78, 1.4, 1.6, 0.1, white, "#8b949c", 0.02);
      } else {
        rounded(c, doors[0] - 0.46, -0.52, 0.92, 1.3, 0.08, white, "#8b949c", 0.02);
        door(doors[1], -0.2, 1.42, 0.6);
      }
      door(doors.at(-1), -0.1, 1.84, 0.8);
      // the seam of the radome, the heated plates of the probes and the breather of the tail engine.
      c.fillStyle = "#6e757a";
      c.fillRect(0.97, -low, 0.012, 2 * low);
      for (const [x, y] of [[2.02, 0.42], [2.24, 0.62]]) rounded(c, x, y, 0.2, 0.09, 0.03, "#c9cdcf", "#80878c", 0.012);
      rounded(c, 27.62, -0.62, 0.95, 0.2, 0.02, "#2c2a28", "#9a9fa3", 0.02);
    }
    const glass = c.createLinearGradient(0, -0.61, 0, 0.02);
    glass.addColorStop(0, "#6295b5");
    glass.addColorStop(0.42, "#263e5a");
    glass.addColorStop(1, "#091628");
    const pitch = type === "A220-300" ? 0.74 : jet ? 0.535 : 0.539;
    for (let x = jet ? doors[0] + 1.12 : 6.24; x < doors.at(-1) - 0.78; x += pitch) {
      if (doors.some((d) => Math.abs(d - x) < 0.77)) continue;
      const width = jet ? 0.343 : 0.275;
      rounded(c, x - width / 2 - 0.022, -0.57, width + 0.044, 0.474, 0.13, "#c1c6cb", "#9aa6b3");
      rounded(c, x - width / 2, -0.548, width, 0.431, 0.11, glass, "#ebeff4", 0.022);
      glaze(c);
    }
    if (us) {
      usTitles(c, id, side, length, low);
      stencil(c, 30, -0.8, side, registration, 0.31, 1.94, navy, true);
      c.fillStyle = "#fff";
      c.fillRect(28.25, -1.11, 0.57, 0.32);
      c.fillStyle = "#bb2030";
      for (let i = 0; i < 7; i++) c.fillRect(28.25, -1.11 + 0.049 * i, 0.57, 0.025);
      c.fillStyle = navy;
      c.fillRect(side < 0 ? 28.25 : 28.57, -1.11, 0.25, 0.177);
    } else if (id === "westjet") {
      c.save();
      c.translate(12.8, -0.98);
      c.transform(1, 0, side * 0.6, 1, 0, 0);
      stencil(c, side * 2.41, 0, side, "WEST", 0.75, 7.15, indigo, true);
      stencil(c, -side * 3.28, 0, side, "JET", 0.75, 4.16, pacific, true);
      c.restore();
      stencil(c, 34.5, -0.84, side, registration, 0.31, 1.84, indigo, true);
      for (const x of [29.95, 30.61]) rounded(c, x, -1.36, 0.22, 0.47, 0, red);
      c.save();
      c.translate(30.39, -1.125);
      c.scale(0.21, 0.21);
      mapleLeaf(c, red);
      c.restore();
    } else if (id === "mea") {
      meaTitles(c, side, stencil);
      stencil(c, 31.52, -0.01, side, registration, 0.32, 1.57, ink, true);
    } else if (emirates) {
      emiratesTitles(c, side, cargo, stencil);
      if (registration) stencil(c, 56.1, -1.01, side, registration, 0.43, 2.51, ink);
    } else if (id === "canada") {
      maple(c, 6.72, -1.27, 0.585, white);
      stencil(c, 12.23, -0.885, side, "AIR CANADA", 0.83, 9.12, ink, true);
      stencil(c, 29.9, 0.33, side, registration, 0.31, 1.88, ink);
      stencil(c, 3.95, 0.185, side, type, 0.15, 0.88, ink);
    } else if (id === "porter") {
      stencil(c, 9.05, 0.4, side, "porter", 0.62, 2.4, "#1c2430");
      stencil(c, 3.36, 0.12, side, "porter", 0.16, 0.62, "#4a525c");
      stencil(c, 25.8, -0.42, side, registration, 0.32, 1.44, "#1c2430", true);
      stencil(c, 27.75, -0.12, side, "809", 0.25, 0.53, "#1c2430", true);
    }
    if (id === "canada") {
      const flag = 30.99;
      c.fillStyle = red;
      c.fillRect(flag, 0.02, 0.115, 0.29);
      c.fillRect(flag + 0.44, 0.02, 0.115, 0.29);
      maple(c, flag + 0.278, 0.165, 0.104, white);
    }
    c.restore();
  }
  // wrap the visor continuously over the curved nose, leaving a central post.
  for (const side of [-1, 1]) {
    c.save();
    c.translate(0, side > 0 ? 0 : h);
    if (a380) {
      c.scale(w / length, (side * h) / girth);
      a380Visor(c, glaze);
      c.restore();
      continue;
    }
    c.scale(
      (w / length) * (jet ? spec.cockpit / 3.65 : 0.92),
      ((side * h) / girth) * (jet ? radius / 1.85 : 0.78),
    );
    if (type === "A220-300")
      shape(c, "#0c121a", [
        [1.94, -0.04],
        [2.29, 1.29],
        [2.94, 2.48],
        [4.05, 2.38],
        [4.3, 1.93],
        [3.92, 1.48],
        [3.03, 1.03],
        [2.9, -0.04],
      ]);
    const glass = c.createLinearGradient(2.2, 0, 3.4, 2.34);
    glass.addColorStop(0, "#324e64");
    glass.addColorStop(0.6, "#142336");
    glass.addColorStop(1, "#304e64");
    for (const outline of [
      [
        [2.09, 0.057],
        [2.44, 1.19],
        [2.97, 1.19],
        [2.82, 0.057],
      ],
      [
        [2.49, 1.27],
        [2.99, 2.17],
        [3.38, 2.13],
        [3.38, 1.5],
        [3.035, 1.27],
      ],
      [
        [3.48, 1.55],
        [3.48, 2.13],
        [3.99, 2.04],
        [3.99, 1.74],
      ],
    ]) {
      shape(c, glass, outline);
      glaze(c);
      c.lineWidth = 0.035;
      c.strokeStyle = jet ? "#616e76" : "#303941";
      c.stroke();
    }
    c.restore();
  }
}

function finPaint(c, w, h, { id, jet, type }) {
  c.fillStyle = jet ? ink : id === "porter" ? porterBlue : navy;
  c.fillRect(0, 0, w, h);
  if (type === "A380-800") a380Fin(c);
  else if (id === "canada") maple(c, 499, 342, 151, ink);
  else if (id === "westjet") westJetFin(c, w, h);
  else if (id === "mea") meaFin(c);
  else if (id === "emirates" || id === "skycargo") emiratesFin(c);
  else if (["delta", "united", "southwest"].includes(id)) usFin(c, id, w, h);
  else if (id === "porter") {
    // the name runs down the fin in rows, a bright one after a faint one.
    c.save();
    c.translate(w / 2, h / 2);
    c.rotate(0.68);
    for (let j = -8; j <= 8; j++)
      for (let i = -3; i <= 3; i++)
        stencil(c, i * 171 + j * 41, j * 63, -1, "porter", 45, 141, j % 2 ? "#8294ad" : "#eef2f5", false, "'Helvetica Neue', Arial");
    c.restore();
  } else {
    shape(c, "#5296ba", [
      [0, 445],
      [w, 65],
      [w, 222],
      [0, 607],
    ]);
    shape(c, white, [
      [0, 428],
      [w, 48],
      [w, 75],
      [0, 455],
    ]);
  }
}

function wingletPaint(c, w, h, { id }) {
  if (id === "westjet") return westJetFin(c, w, h);
  if (id === "mea") {
    c.fillStyle = white;
    c.fillRect(0, 0, w, h);
    for (const [i, colour] of ["#1475b4", "#db1d35", "#007450"].entries()) {
      c.fillStyle = colour;
      c.fillRect(0.13 * w, (0.03 + i * 0.327) * h, 0.87 * w, 0.278 * h);
    }
  } else {
    c.fillStyle = "#294bb1";
    c.fillRect(0, 0, w, h);
    shape(c, "#ffbf27", [
      [0, h * 0.68],
      [w, h * 0.86],
      [w, h],
      [0, h],
    ]);
    shape(c, "#ed232f", [
      [0, h * 0.46],
      [w, h * 0.68],
      [w, h * 0.84],
      [0, h * 0.66],
    ]);
  }
}

// the top of a wing: x runs over the share of the span, y over the share of the chord. the
// strip along the front edge stays plain, because the underside takes its colour from there.
function wingPaint(c, w, h, { jet }) {
  c.fillStyle = "#e6e9ea";
  c.fillRect(0, 0, w, h);
  if (!jet) {
    // soot of the exhaust, over the flap behind the engine.
    const soot = c.createLinearGradient(0, 0.62 * h, 0, h);
    soot.addColorStop(0, "#5a504600");
    soot.addColorStop(1, "#5a5046a0");
    c.fillStyle = soot;
    c.fillRect(0.292 * w, 0.62 * h, 0.044 * w, 0.38 * h);
    return;
  }
  const g = c.createLinearGradient(0, 0.1 * h, 0, h);
  g.addColorStop(0, "#d9dddf00");
  g.addColorStop(0.5, "#c9ced2");
  g.addColorStop(1, "#d6dadd");
  c.fillStyle = g;
  c.fillRect(0, 0.1 * h, w, 0.9 * h);
  // both wings wear this picture. the words read the right way from the seats of the left side.
  for (let x = 229; x < 1360; x += 198) stencil(c, x + 38, 348, 1, "NO STEP", 10, 61, "#67778b");
  c.fillStyle = "#b92b27";
  c.fillRect(240, 99, 490, 3);
  c.fillRect(730, 99, 3, 146);
  c.fillRect(240, 245, 493, 3);
}

function nacellePaint(c, w, h, { id, jet }) {
  c.fillStyle = white;
  c.fillRect(0, 0, w, h);
  for (const side of [-1, 1]) {
    c.save();
    c.translate(0, side > 0 ? h / 4 : h * 0.75);
    c.scale(1, side);
    if (jet) {
      engineMark(c, side, id, stencil);
      c.restore();
      continue;
    }
    if (id === "porter") stencil(c, 318, -9, side, "www.flyporter.com", 20, 212, "#2a323c");
    for (let i = 0; i < 3; i++) {
      c.fillStyle = ["#a9adb0", "#8d9296", "#74797e"][i];
      c.fillRect(0, 13 + 8 * i, w, 3.4);
    }
    // the mouth of the exhaust reaches down both sides of the tail.
    shape(c, "#191614", [[838, -h / 4], [846, -78], [872, -46], [916, -24], [w, -8], [w, -h / 4]]);
    const soot = c.createLinearGradient(820, 0, w, 0);
    soot.addColorStop(0, "#3a332c00");
    soot.addColorStop(1, "#3a332c90");
    c.fillStyle = soot;
    c.fillRect(820, -h / 4, w - 820, h / 2);
    c.restore();
  }
}

// one propeller blade: x runs from the hub to the tip, y from the leading edge back.
function bladePaint(c, w, h) {
  c.fillStyle = "#2b2e33";
  c.fillRect(0, 0, w, h);
  shape(c, "#efb41a", [[0.79 * w, 0], [0.84 * w, 0.16 * h], [0.89 * w, 0.42 * h], [0.93 * w, 0.75 * h], [0.945 * w, h], [w, h], [w, 0]]);
  // a strip of nickel guards the leading edge of the outer part and the tip.
  shape(c, "#a5a59e", [[0.57 * w, 0], [w, 0], [w, h], [0.988 * w, h], [0.975 * w, 0.2 * h], [0.93 * w, 0.085 * h], [0.57 * w, 0.075 * h]]);
  stencil(c, 0.43 * w, 0.72 * h, -1, "DOWTY", 7, 30, "#d8dadb", true);
}
