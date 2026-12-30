// the curved screen of the mall at yonge and dundas. it shows the advertisement of the mall, or
// a poster of a trial that the player has finished: the colour of the car, the course and the time.
//
// every picture is drawn on the one canvas of the screen, so the city stays as it is when the
// player looks at a design, keeps it or takes it down. the poster stays in this browser.
//
// the materials of every city load this file before the city knows its place, so nothing here asks
// for the place or for the races while it loads. the choice of a design is in poster-panel.js.
import { place } from "./location.js";
import { progress } from "./progress.js";
import { randomStream } from "./random.js";

const store = () => place.key + "/poster/v1";
// the screen in units of its height. it bends in six parts of these lengths, in metres, and each
// one shows a sixth of the picture. see scene/yonge_dundas.py.
export const high = 1000;
const parts = [5.02, 5.59, 5.78, 5.17, 5.35, 4.86], round = parts.reduce((sum, n) => sum + n);
export const wide = Math.round((high * round) / 17.25);

const channels = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
const mix = (a, b, share) => "#" + channels(a).map((n, i) => Math.round(n + (channels(b)[i] - n) * share).toString(16).padStart(2, "0")).join("");
export const light = (colour) => channels(colour).reduce((sum, n, i) => sum + [0.3, 0.6, 0.1][i] * n, 0) / 255;
// a colour that shows on a dark ground, whatever the paint of the car is. a grey needs more light than a red.
const bright = (colour) => {
  const all = channels(colour), least = Math.max(...all) - Math.min(...all) < 50 ? 0.74 : 0.42;
  while (light(colour) < least) colour = mix(colour, "#ffffff", 0.18);
  return colour;
};

function text(c, words, x, y, size, { colour = "#ffffff", font = "Arial", style = "bold", align = "left", most } = {}) {
  c.font = `${style} ${size}px ${font}`;
  c.textAlign = align;
  c.fillStyle = colour;
  c.fillText(words, x, y, most);
}

// the way from the start to the finish, inside a box. north is up.
function course(c, line, [x, y, w, h], width, colour, dots = "#ffffff") {
  const u = line.map((p) => p[0]), v = line.map((p) => p[1]);
  const [left, top] = [Math.min(...u), Math.min(...v)], scale = Math.min(w / (Math.max(...u) - left || 1), h / (Math.max(...v) - top || 1));
  const at = ([a, b]) => [x + (w - (Math.max(...u) - left) * scale) / 2 + (a - left) * scale, y + (h - (Math.max(...v) - top) * scale) / 2 + (b - top) * scale];
  c.lineWidth = width;
  c.lineJoin = c.lineCap = "round";
  c.strokeStyle = colour;
  c.beginPath();
  for (const p of line) c.lineTo(...at(p));
  c.stroke();
  for (const [p, r] of [[line[0], 1.1], [line.at(-1), 1.7]]) {
    c.fillStyle = dots;
    c.beginPath();
    c.arc(...at(p), width * r, 0, Math.PI * 2);
    c.fill();
  }
  // the finish is a target.
  c.fillStyle = "#0a0d14";
  c.beginPath();
  c.arc(...at(line.at(-1)), width * 0.85, 0, Math.PI * 2);
  c.fill();
}

// a low car from its side, a thousand units long and with its wheels on the line y.
function car(c, x, y, scale, paint) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  const shade = c.createLinearGradient(0, -285, 0, -40);
  shade.addColorStop(0, mix(paint, "#ffffff", 0.5));
  shade.addColorStop(0.42, mix(paint, "#ffffff", 0.14));
  shade.addColorStop(0.5, paint);
  shade.addColorStop(1, mix(paint, "#000000", 0.55));
  c.fillStyle = "#0009";
  c.beginPath();
  c.ellipse(500, 2, 500, 17, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = shade;
  c.beginPath();
  c.moveTo(18, -72);
  c.bezierCurveTo(4, -120, 10, -168, 34, -186);
  c.bezierCurveTo(110, -204, 180, -214, 262, -262);
  c.bezierCurveTo(330, -292, 470, -296, 556, -252);
  c.bezierCurveTo(600, -230, 640, -206, 672, -194);
  c.bezierCurveTo(780, -186, 900, -166, 962, -128);
  c.bezierCurveTo(986, -112, 992, -78, 984, -52);
  c.lineTo(886, -46);
  c.arc(800, -70, 88, 0.28, Math.PI - 0.28, true);
  c.lineTo(286, -42);
  c.arc(202, -70, 88, 0.3, Math.PI - 0.3, true);
  c.closePath();
  c.fill();
  // the windows, the shoulder and the sill.
  c.fillStyle = "#10151d";
  c.beginPath();
  c.moveTo(226, -204);
  c.bezierCurveTo(300, -262, 340, -272, 420, -272);
  c.bezierCurveTo(500, -272, 550, -246, 622, -194);
  c.closePath();
  c.fill();
  c.fillStyle = "#c7dcec55";
  c.beginPath();
  c.moveTo(300, -204);
  c.lineTo(352, -266);
  c.lineTo(392, -270);
  c.lineTo(344, -202);
  c.closePath();
  c.fill();
  c.fillStyle = shade;
  c.fillRect(424, -274, 15, 80);
  c.strokeStyle = "#ffffffa0";
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(60, -176);
  c.bezierCurveTo(260, -196, 620, -184, 930, -134);
  c.stroke();
  c.strokeStyle = "#0008";
  c.beginPath();
  c.moveTo(438, -190);
  c.lineTo(452, -54);
  c.moveTo(300, -60);
  c.lineTo(706, -62);
  c.stroke();
  c.fillStyle = "#ff3b30";
  c.beginPath();
  c.ellipse(36, -158, 24, 9, -0.2, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#f4fbff";
  c.beginPath();
  c.ellipse(934, -134, 34, 10, 0.42, 0, Math.PI * 2);
  c.fill();
  for (const at of [202, 800]) {
    for (const [r, colour] of [[74, "#0b0d11"], [55, "#cfd6dd"], [48, "#20252c"]]) {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(at, -72, r, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = "#cfd6dd";
    c.lineWidth = 10;
    for (let k = 0; k < 5; k++) {
      c.beginPath();
      c.moveTo(at, -72);
      c.lineTo(at + 50 * Math.sin(k * 1.2566), -72 - 50 * Math.cos(k * 1.2566));
      c.stroke();
    }
  }
  c.restore();
}

const facts = ({ metres, record }) => (metres / 1000).toFixed(1) + " KM  ·  " + (record ? "PERSONAL BEST" : "FINISHED");

export const designs = [
  {
    name: "Course",
    draw(c, p) {
      const ground = c.createLinearGradient(0, 0, wide, high);
      ground.addColorStop(0, "#101a35");
      ground.addColorStop(1, "#04060d");
      c.fillStyle = ground;
      c.fillRect(0, 0, wide, high);
      const line = bright(p.paint);
      c.globalAlpha = 0.22;
      course(c, p.line, [wide * 0.6, 110, wide * 0.33, 560], 74, line, "#ffffff00");
      c.globalAlpha = 1;
      course(c, p.line, [wide * 0.6, 110, wide * 0.33, 560], 26, line);
      text(c, p.name.toUpperCase(), 105, 190, 104, { most: wide * 0.5 });
      text(c, p.time, 92, 520, 330, { style: "italic bold", colour: line, most: wide * 0.55 });
      text(c, facts(p), 105, 640, 66, { colour: "#c9d6ea", most: wide * 0.5 });
      car(c, 105, 925, 0.86, p.paint);
    },
  },
  {
    name: "Stripes",
    draw(c, p) {
      const dark = light(p.paint) < 0.5, ink = dark ? "#ffffff" : "#0b0e14";
      c.fillStyle = p.paint;
      c.fillRect(0, 0, wide, high);
      for (const [x, w, share] of [[0.52, 0.1, 0.16], [0.65, 0.05, 0.3], [0.73, 0.2, 0.1]]) {
        c.fillStyle = mix(p.paint, dark ? "#ffffff" : "#000000", share);
        c.beginPath();
        c.moveTo(wide * x + 300, 0);
        c.lineTo(wide * (x + w) + 300, 0);
        c.lineTo(wide * (x + w) - 260, high);
        c.lineTo(wide * x - 260, high);
        c.fill();
      }
      text(c, p.time, wide / 2, 480, 470, { style: "italic bold", colour: ink, align: "center", most: wide - 170 });
      text(c, p.name.toUpperCase() + "  ·  " + facts(p), wide / 2, 610, 74, { colour: ink, align: "center", most: wide - 200 });
      c.fillStyle = "#0b0e14";
      c.fillRect(0, 900, wide, 100);
      car(c, wide * 0.27, 925, 0.86, mix(p.paint, dark ? "#ffffff" : "#000000", 0.12));
    },
  },
  {
    name: "Night run",
    draw(c, p) {
      c.fillStyle = "#05070c";
      c.fillRect(0, 0, wide, high);
      // the lamps of the street as long streaks behind the car.
      const line = bright(p.paint);
      for (let i = 0; i < 46; i++) {
        const y = 60 + ((i * 397) % 830), long = 300 + ((i * 631) % 1100), x = ((i * 877) % (wide + 400)) - 200;
        const streak = c.createLinearGradient(x, 0, x + long, 0);
        const colour = i % 3 ? line : "#ffffff";
        streak.addColorStop(0, colour + "00");
        streak.addColorStop(1, colour + (i % 4 ? "50" : "a8"));
        c.fillStyle = streak;
        c.fillRect(x, y, long, 3 + (i % 5) * 3);
      }
      const fade = c.createLinearGradient(0, 0, 0, high);
      fade.addColorStop(0, "#05070cd8");
      fade.addColorStop(0.6, "#05070c30");
      fade.addColorStop(1, "#05070ce0");
      c.fillStyle = fade;
      c.fillRect(0, 0, wide, high);
      text(c, p.time, wide - 100, 420, 400, { style: "bold", align: "right", most: wide - 560 });
      text(c, p.name.toUpperCase(), wide - 108, 545, 96, { colour: line, align: "right", most: wide * 0.6 });
      text(c, facts(p), wide - 108, 640, 62, { colour: "#c9d6ea", align: "right", most: wide * 0.6 });
      course(c, p.line, [90, 90, 330, 520], 17, line);
      car(c, wide - 1330, 935, 1.2, p.paint);
    },
  },
];

// what the mall shows by itself.
function advertisement(c, w, h) {
  const random = randomStream(301);
  c.fillStyle = "#102357";
  c.fillRect(0, 0, w, h);
  const panels = ["#143c88", "#0b2b69", "#0c5eb1", "#087abe", "#333177", "#1c2767", "#00589b"];
  for (let y = -1; y < 10; y++) {
    for (let x = -1; x < 16; x++) {
      c.fillStyle = panels[Math.floor(random() * panels.length)];
      c.save();
      c.translate(x * 112 + (y % 2) * 56, y * 94);
      c.transform(1, -0.32, -0.56, 1, 0, 0);
      c.fillRect(0, 0, 113, 114);
      c.restore();
    }
  }
  const shadow = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, 680);
  shadow.addColorStop(0, "#071338db");
  shadow.addColorStop(1, "#09164400");
  c.fillStyle = shadow;
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#ffffff";
  c.textAlign = "left";
  c.font = "bold 109px Georgia";
  c.fillText("CF", 347, 461);
  c.font = "82px Arial";
  c.fillText("Toronto Eaton", 539, 434);
  c.fillText("Centre", 539, 522);
}

// each part of the bend gets its true share of the flat design, so no letter is wider than another.
function paint(c, w, h, poster) {
  if (!poster) advertisement(c, w, h);
  else {
    const flat = document.createElement("canvas");
    flat.width = wide;
    flat.height = high;
    designs[poster.design].draw(flat.getContext("2d"), poster);
    let from = 0;
    parts.forEach((long, i) => {
      const share = (long / round) * wide;
      c.drawImage(flat, from, 0, share, high, (i * w) / parts.length, 0, w / parts.length, h);
      from += share;
    });
  }
  // the rows of lamps that the screen is made of.
  c.fillStyle = "#0002";
  for (let i = 0; i < h; i += 3) c.fillRect(0, i, w, 1);
}

const sound = (p) => p && designs[p.design] && /^\d+:\d\d\.\d\d$/.test(p.time) && /^#[0-9a-f]{6}$/i.test(p.paint) &&
  typeof p.name === "string" && Number.isFinite(p.metres) && Array.isArray(p.line) && p.line.length > 1 && p.line.every((q) => q.length === 2 && q.every(Number.isFinite));
function read() {
  try {
    const saved = JSON.parse(progress.getItem(store()));
    return sound(saved) ? saved : null;
  } catch {
    return null;
  }
}
let screen = null, kept, shown;
// the poster that hangs, or null.
export const hanging = () => (kept === undefined ? (kept = read()) : kept);

// the picture on the screen. it is made when the screen comes near.
export function mallScreen(canvasMap) {
  screen = canvasMap(1536, 864, (c, w, h) => paint(c, w, h, shown === undefined ? hanging() : shown));
  return screen;
}
// a draft shows on the screen for a while. only a poster that is kept stays there.
export function show(poster) {
  shown = poster;
  if (!screen) return;
  const { image } = screen;
  paint(image.getContext("2d"), image.width, image.height, poster);
  screen.needsUpdate = true;
}
export function keep(poster) {
  show((kept = poster));
  try {
    if (kept) progress.setItem(store(), JSON.stringify(kept));
    else progress.removeItem(store());
  } catch {}
}
