import { canvasMap } from "./surfaces.js";
import { shopfronts } from "./shopfronts.js";
import { squareScreens } from "./square-screens.js";

// one shared led atlas. artwork is original, not a snapshot of current tenants.
const posters = [
  ["#d11921", "#800419", "white", "", "TIMES", "SQUARE", "NEW YORK CITY"],
  ["#0057df", "#09093c", "#fff", "NEW YORK   /   FM", "98.7", "", "LIVE ON AIR"],
  ["#5d15dc", "#120132", "#e8fa18", "WEST 46TH", "BROAD", "WAY", "THEATRE DISTRICT"],
  ["#309ca7", "#001e57", "#fff", "NYC   /   24 HRS", "BEYOND", "", "ONE WORLD   •   ONE CITY"],
  ["#ed8748", "#e73a34", "#161316", "THE MUSICAL", "JAZZ", "CLUB", "NIGHTLY ON 44TH"],
  ["#091837", "#101722", "#fcfdff", "ON STAGE    /    NEW YORK", "MIDNIGHT", "", "A SHOW IN LIGHTS"],
  ["#ff1b48", "#41031e", "#ffeae3", "ON BROADWAY", "AFTER", "HOURS", "OPEN ALL NIGHT"],
  ["#f4c332", "#e86725", "#110d28", "NEW YORK CITY", "EXPRESS", "", "LOCAL  /  7 AV"],
  ["#0a2198", "#8819b8", "#ffdcf7", "LIVE  •  IN CONCERT", "NOVA", "", "WORLD TOUR"],
  ["#01acdb", "#067bd1", "white", "ATLANTIC", "BLUE", "SKY", "FLY NEW YORK"],
  ["#f40c28", "#850113", "#fff", "LIVE   /   MIDTOWN", "NEW YORK", "", "CITY NEWS   •   24/7"],
  ["#0c1826", "#023e44", "#8af9e0", "ON THE AVENUE", "FIFTH", "", "NEW YORK"],
  ["#fdf6ec", "#bdc0bb", "#141218", "THE JOURNAL", "SUNDAY", "", "NEW YORK EDITION"],
  ["#4007fc", "#044dbe", "white", "PRESENTS", "ON STAGE", "", "IN TIMES SQUARE"],
  ["#543526", "#271709", "#ffd88d", "", "GRAND CENTRAL TERMINAL", "", ""],
  ["#050d1b", "#060510", "#ffdf65", "", "BROADWAY    •    LIVE", "", ""],
];

function artwork(ctx, [bg, end, fg, top, line, second, base], i) {
  const gradient = ctx.createLinearGradient(0, 0, 432, 512);
  gradient.addColorStop(0, bg);
  gradient.addColorStop(1, end);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 512);
  ctx.textAlign = "center";
  if (i < 14) {
    ctx.save();
    if (i === 5 || i === 2 || i === 8) {
      // a radiating half-tone tunnel of stage lights.
      ctx.translate(i === 2 ? 368 : 254, 208);
      for (let j = 1; j <= 28; j++) {
        ctx.rotate(0.09);
        const r = 7 * j;
        for (let k = 0; k < 36; k++) {
          const a = (k * Math.PI) / 18;
          ctx.fillStyle = ["#44d8ff", "#765aff", "#ec4af7", "#ff408a"][Math.floor(j / 7) % 4];
          ctx.beginPath();
          ctx.arc(1.77 * r * Math.sin(a), r * Math.cos(a), j * 0.18, 0, 2 * Math.PI);
          ctx.fill();
        }
      }
    } else if (i === 0 || i === 10) {
      ctx.fillStyle = i === 0 ? "#ffffff52" : "#ffffff26";
      for (let n = 0; n < 21; n++) {
        const h = 60 + 100 * Math.sin(11.1 * n) ** 2;
        ctx.fillRect(n * 25, 500 - h, 23, h + 16);
      }
      ctx.fillRect(339, 284, 34, 144);
      ctx.fillRect(346, 250, 20, 70);
      ctx.fillRect(353, 196, 6, 110);
      ctx.fillRect(117, 321, 30, 93);
      ctx.fillRect(130, 256, 4, 82);
    } else if (i === 4 || i === 7 || i === 12) {
      ctx.translate(400, 168);
      ctx.rotate(0.4);
      ctx.fillStyle = "#fff585b0";
      ctx.beginPath();
      ctx.arc(0, 0, 166, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#17021933";
      for (let k = 0; k < 12; k++) ctx.fillRect(-440, k * 19, 700, 7);
    } else if (i === 11) {
      // brass pinstriping frames the art deco department store board.
      ctx.strokeStyle = "#ebab54";
      ctx.lineWidth = 3;
      for (let j = 0; j < 3; j++) {
        const m = j * 7;
        ctx.strokeRect(m + 8, m + 78, 496 - m * 2, 340 - m * 2);
      }
    } else if (i === 9 || i === 3) {
      ctx.fillStyle = "#86f8ff20";
      for (let j = 0; j < 7; j++) {
        ctx.beginPath();
        ctx.arc(i === 9 ? 385 : 144, 456 + j * 30, 335 + j * 7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.globalAlpha = 0.48;
      ctx.translate(409, 216);
      ctx.rotate(0.61);
      ctx.strokeStyle = i === 6 ? "#ffa629" : "#88faf4";
      for (let k = 0; k < 15; k++) {
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.ellipse(0, -k * 2, 20 + k * 12, 100 + k * 21, 0.021 * k, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  const serif = i === 11 || i === 12 || i === 14;
  function label(text, y, size, weight = 900, spacing = 0) {
    if (!text) return;
    ctx.save();
    ctx.font = weight + " " + size + "px " + (serif ? "Georgia" : "Arial");
    ctx.letterSpacing = spacing + "px";
    ctx.fillStyle = fg;
    ctx.shadowColor = fg.startsWith("#1") ? "transparent" : "#0b071881";
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 3;
    ctx.fillText(text, 256, y, 466);
    ctx.restore();
  }
  if (i >= 14) {
    ctx.fillStyle = fg;
    ctx.fillRect(0, 14, 512, 8);
    ctx.fillRect(0, 490, 512, 8);
    label(line, 370, 314, 700, 4);
  } else if (i === 0) {
    // the adjoining rooftop masks the lower left on the seventh avenue approach.
    ctx.save();
    ctx.scale(1, 0.69);
    label(line, 127, 146, 900, -5);
    label(second, 255, 146, 900, -5);
    ctx.restore();
    label(base, 225, 32, 700, 4);
  } else {
    label(top, 62, 32, 700, 4);
    label(line, second ? 241 : 320, second ? 146 : 192, serif ? 400 : 900, -5);
    label(second, 376, 146, 900, -5);
    label(base, 467, 32, 700, 4);
  }
  ctx.fillStyle = "#02041a27";
  for (let y = 0; y < 512; y += 4) ctx.fillRect(0, y, 512, 1);
}

// one tile per sign. the two marquees turn through 90 and 105 degrees in the mesh.
function landmarkSigns() {
  return canvasMap(2048, 2048, (c) => {
    function tile(i, draw) {
      c.save();
      c.translate(512 * (i % 4), 512 * Math.floor(i / 4));
      c.beginPath();
      c.rect(0, 0, 512, 512);
      c.clip();
      c.textAlign = "center";
      draw();
      c.restore();
    }
    function box(ink, x = 0, y = 0, w = 512, h = 512) {
      c.fillStyle = ink;
      c.fillRect(x, y, w, h);
    }
    function label(text, y, size, ink = "#fff", face = "bold", family = "Arial", width = 478) {
      c.font = face + " " + size + "px " + family;
      c.fillStyle = ink;
      c.fillText(text, 256, y, width);
    }
    function gradient(...colors) {
      const fill = c.createLinearGradient(0, 0, 0, 512);
      colors.forEach((v, j) => fill.addColorStop(j / (colors.length - 1), v));
      return fill;
    }
    function neon(text, y, size, width = 476) {
      c.font = "bold " + size + "px Arial";
      c.lineWidth = 3;
      c.shadowBlur = 12;
      c.shadowColor = "#ff1717";
      c.fillStyle = "#de260d";
      c.fillText(text, 256, y, width);
      c.strokeStyle = "#ffcd71";
      c.strokeText(text, 256, y, width);
      c.shadowBlur = 0;
    }

    // vertical fluted silver blades, chased blue edges and warm tube letters.
    tile(0, () => {
      box(gradient("#736772", "#30374b", "#56433b"));
      for (const x of [10, 27, 44, 460, 477, 494]) box("#acc1cf", x, 0, 7, 512);
      for (const x of [60, 445]) box("#3c63fe", x, 0, 8, 512);
      c.save();
      c.scale(4.15, 1);
      c.translate(256 / 4.15 - 256, 0);
      [..."RADIOCITY"].forEach((ch, i) => neon(ch, 54 + i * 42 + (i > 4 ? 21 : 0), 40, 61));
      label("Music", 453, 40, "#ffed75", "italic", "Georgia", 77);
      label("Hall", 493, 40, "#ffed75", "italic", "Georgia", 77);
      c.restore();
    });
    for (const i of [1, 2])
      tile(i, () => {
        box(gradient("#706967", "#362d27", "#1a171e"));
        for (const y of [8, 23, 38, 321, 336, 351, 473, 488, 503]) box("#3368ff", 0, y, 512, 8);
        if (i === 1) label("Music Hall", 251, 175, "#fff477", "italic", "Georgia");
        else neon("R A D I O     C I T Y", 264, 210);
        label(
          i === 1 ? "NEW YORK" : "ON STAGE    •    MUSIC    /    DANCE    /    LIVE    •    TONIGHT    8 PM",
          446,
          81,
          "#fff1b5",
          "normal",
        );
      });

    tile(3, () => {
      // transom, recessed lobby lights, double glass doors and brass handles.
      box(gradient("#17181d", "#46271c", "#28151c", "#a2633d", "#211923"));
      for (const [y, width] of [
        [46, 393],
        [102, 292],
        [139, 220],
        [168, 152],
      ]) {
        c.shadowBlur = 22;
        c.shadowColor = "#ffac41";
        box("#ffeba8", 256 - width / 2, y, width, 4);
      }
      c.shadowBlur = 0;
      for (let j = 0; j < 16; j++) box("#32191dbb", 16 + j * 31, 223 - (j % 4) * 13, 19, 147 + (j % 4) * 13);
      for (const x of [0, 246, 492]) {
        box("#211f24", x, 0, 20, 512);
        box("#bc874d", x + 3, 0, 5, 512);
      }
      for (const y of [177, 344, 470]) {
        box("#221c1f", 0, y, 512, 14);
        box("#d2af7c", 0, y + 1, 512, 3);
      }
      for (const x of [204, 296]) {
        box("#39241a", x - 3, 311, 17, 96);
        box("#fad297", x, 311, 7, 96);
      }
      box("#5d69842b", 10, 15, 489, 461);
    });

    // market tower: blue wrap, luminous price ribbon and a band of windows.
    tile(4, () => {
      box(gradient("#00badd", "#003082", "#080c31", "#022962", "#041226"));
      for (let i = 0; i < 22; i++) {
        c.beginPath();
        c.ellipse(216, 101 + i * 7, 180 + i * 8, 48 + i * 6, -0.61, 0, Math.PI * 2);
        c.lineWidth = 4;
        c.strokeStyle = "#81faff70";
        c.stroke();
      }
      for (let i = 0; i < 54; i++) {
        const y = 278 + Math.cos(i * 0.37) * 19 + Math.sin(i * 1.15) * 31 - i * 0.84;
        box(i % 3 === 0 ? "#02ceda" : "#2e6ddd", i * 10, y, 6, 370 - y);
      }
      box("#08205f", 0, 373, 512, 44);
      label("NEW YORK   /   MARKET SITE", 403, 25, "#d7f9ff");
      label("Nasdaq", 487, 77, "#56eeff");
    });
    tile(5, () => {
      box(gradient("#000313", "#090f44", "#041020"));
      c.save();
      c.translate(256, 135);
      c.scale(1, 0.42);
      const colors = ["#03a7fa", "#3efed7", "#153878", "#1591d3", "#7a4dff"];
      for (let y = -6; y <= 6; y++)
        for (let x = -7; x <= 7; x++) {
          if (x * x + y * y > 36) continue;
          const a = x * 30,
            b = y * 30;
          c.beginPath();
          c.moveTo(a - 14, b);
          c.lineTo(a, b - 14);
          c.lineTo(a + 14, b);
          c.lineTo(a, b + 14);
          c.fillStyle = colors[(x * x + 3 * y * y) % 5];
          c.fill();
        }
      c.restore();
      label("Home of", 303, 61, "#eef6ff", "normal");
      label("the New", 357, 61);
      label("Year’s Ball", 411, 61);
      label("ONE TIMES SQUARE", 482, 24, "#89e8ff");
    });
    tile(6, () => {
      box("#15171c");
      label(String(new Date().getFullYear()), 422, 446, "#fff6c4");
    });
    tile(7, () => {
      box("#fffdf0");
      for (let i = 0; i < 13; i += 2) box("#dc0027", 0, (i * 512) / 13, 512, 512 / 13);
      box("#12357a", 0, 0, 214, 276);
      for (let j = 0; j < 9; j++)
        for (let i = 0; i < 6 - (j % 2); i++) box("#fff", 13 + i * 34 + (j % 2) * 17, 10 + j * 30, 12, 13);
    });
    tile(8, () => {
      box("#1c1d21");
      label("M A D I S O N    S Q U A R E    G A R D E N", 385, 365, "#fffbe9");
    });
    tile(9, () => {
      box(gradient("#043b8a", "#050e31", "#031122"));
      c.save();
      c.translate(256, 172);
      c.scale(1, 0.65);
      c.rotate(-0.32);
      const ball = c.createRadialGradient(-88, -98, 0, -50, -61, 265);
      ball.addColorStop(0, "#fff69c");
      ball.addColorStop(0.52, "#ff7900");
      ball.addColorStop(1, "#981902");
      c.beginPath();
      c.arc(0, 0, 208, 0, 2 * Math.PI);
      c.fillStyle = ball;
      c.fill();
      c.clip();
      c.strokeStyle = "#25122a";
      c.lineWidth = 10;
      c.beginPath();
      c.moveTo(0, -214);
      c.lineTo(0, 214);
      c.moveTo(-214, 0);
      c.bezierCurveTo(-100, -77, 100, -77, 214, 0);
      for (const side of [-1, 1]) {
        c.moveTo(side * 200, -169);
        c.bezierCurveTo(side * 72, -118, side * 72, 126, side * 184, 160);
      }
      c.stroke();
      c.restore();
      label("GAME NIGHT", 399, 90);
      label("AT THE GARDEN", 460, 40, "#ffad41");
    });
    tile(10, () => {
      box(gradient("#191132", "#e52c63", "#10112b"));
      for (let k = 0; k < 54; k++) {
        const h = 80 * Math.sin(k * 0.2) ** 2 + 40 * Math.sin(k * 1.5) ** 2;
        box("#fffabda9", k * 10, 174 - h, 6, h * 2);
      }
      label("LIVE", 392, 160);
      label("AT THE GARDEN", 454, 39);
    });
    tile(11, () => {
      box("#c70024");
      label("tkts   •   TIMES SQUARE", 393, 361, "#fff");
    });
    for (let i = 0; i < 3; i++)
      tile(12 + i, () => {
        const [a, b, name, sub] = [
          ["#171126", "#af2240", "LIVE", "RADIO CITY"],
          ["#001b40", "#00acc2", "BLUE", "NIGHTS"],
          ["#8a370d", "#f89f45", "JAZZ", "NEW YORK"],
        ][i];
        box(gradient(a, b));
        for (let k = 0; k < 18; k++) {
          c.save();
          c.translate(256, 153);
          c.rotate((k * Math.PI) / 9);
          box("#fff9a888", -16, -164, 32, 109);
          c.restore();
        }
        label(name, 374, 139);
        label(sub, 451, 52, "#fffba9");
      });
    for (let y = 0; y < 2048; y += 4) box("#00000019", 0, y, 2048, 1);
  });
}

export function citySigns(settings) {
  const map = canvasMap(2048, 2048, (ctx) => {
    posters.forEach((ad, i) => {
      ctx.save();
      ctx.translate((i % 4) * 512, Math.floor(i / 4) * 512);
      ctx.beginPath();
      ctx.rect(0, 0, 512, 512);
      ctx.clip();
      artwork(ctx, ad, i);
      ctx.restore();
    });
  });
  settings.midtownled = {
    map,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: 1.24,
    roughness: 0.42,
    color: 0x484848,
    toneMapped: false,
  };
  for (const [name, texture, intensity] of [
    ["nycampaign", squareScreens(canvasMap), 1.15],
    ["nydisplay", landmarkSigns(), 1.04],
    ["shopfront", shopfronts(canvasMap), 0.63],
  ]) {
    settings[name] = {
      map: texture,
      emissiveMap: texture,
      emissive: 0xffffff,
      emissiveIntensity: intensity,
      roughness: 0.38,
      color: name === "shopfront" ? 0xc8c8c8 : 0x616161,
    };
  }
  settings.rink = {
    color: 0xc3e4ee,
    metalness: 0.22,
    roughness: 0.21,
    envMapIntensity: 1.21,
    emissive: 0x344b57,
  };
  settings.fir = { color: 0x134637, roughness: 0.97 };
  settings.nygold = {
    color: 0xf7b048,
    metalness: 0.47,
    roughness: 0.21,
    emissive: 0xff9c16,
    emissiveIntensity: 1.32,
  };
  settings.nyblue = { color: 0x0c53fb, emissive: 0x197dff, emissiveIntensity: 2 };
  settings.marblelight = {
    color: 0xebebe4,
    emissive: 0xffecce,
    emissiveIntensity: 0.78,
  };
}
