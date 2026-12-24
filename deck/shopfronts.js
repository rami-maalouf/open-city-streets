// food and drink occupy 0-5, shops 6-11 and quiet frontages 12-15.
// each row runs left to right. keep the 68 px fascia aligned with the projecting face in the mesh.
const fronts = [
  [
    "Portage",
    "C O F F E E   R O A S T E R S",
    "italic bold 43px Georgia",
    "#1f4239",
    "#f3dfb3",
    "cafe",
    "coffee",
  ],
  ["Night Owl", "N O O D L E   B A R", "italic 42px Georgia", "#312123", "#ffa475", "cafe"],
  ["Bayberry", "F R E S H   J U I C E", "bold 41px Georgia", "#d3ded0", "#234739", "bottles", "cafe"],
  ["Elm & Rye", "B R E A D    +    P A S T R Y", "bold 39px Georgia", "#dcb46f", "#3a221d", "bread", "cafe"],
  ["Lake Effect", "W I N E    B A R", "38px Georgia", "#452838", "#e8c39b", "bottles", "cafe"],
  ["RED ROCKET", "S L I C E    S H O P", "italic 900 39px Arial Black, Arial", "#af3225", "#fff6db", "cafe"],
  ["NORTHLINE", "O U T F I T T E R S", "bold 34px Arial", "#283947", "#f8efe2", "outfit"],
  [
    "RAILCUT",
    "V I N Y L    /    S T E R E O",
    "900 40px Arial Black, Arial",
    "#962e22",
    "#ffe7bd",
    "records",
  ],
  ["H A R B O U R   &   F I E L D", "", "26px Georgia", "#e2d9c6", "#282824", "studio"],
  ["J U N C T I O N", "D E S I G N    S T U D I O", "bold 29px Arial", "#282825", "#edece6", "studio"],
  ["PAPER   FERRY", "B O O K S", "bold 31px Georgia", "#30516b", "#fff2d1", "books"],
  [
    "STREET   LEVEL",
    "P R I N T    +    P R E S S",
    "bold 32px Arial",
    "#174c4f",
    "#f1cc83",
    "gallery",
    "books",
  ],
  ["", "", "", "#454b50", "#cfb58e", "lobby"],
  ["", "", "", "#b9b1a3", "#a3462e", "gallery"],
  ["", "", "", "#30302c", "#bad1c9", "studio"],
  ["", "", "", "#5b4c3d", "#dca36f", "lobby", "gallery"],
];

export function shopfronts(canvasMap) {
  return canvasMap(3072, 1280, (ctx) => {
    fronts.forEach((front, i) => {
      ctx.save();
      ctx.translate((i % 4) * 768, Math.floor(i / 4) * 320);
      ctx.beginPath();
      ctx.rect(0, 0, 768, 320);
      ctx.clip();
      drawFront(ctx, front, i);
      ctx.restore();
    });
  });
}

function drawFront(c, [name, trade, font, paint, ink, left, right = left], index) {
  let seed = index + 721;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const pick = (items) => items[Math.floor(rand() * items.length)];
  const goods = ["#cda16a", "#65443c", "#eee0be", "#31494f", paint, "#952f22", "#b88748", "#494631"];
  function rect(color, x, y, w, h) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function oval(color, x, y, rx, ry, tilt = 0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, tilt, 0, 2 * Math.PI);
    c.fill();
  }
  function shade(x, y, dx, dy, ...colors) {
    const gradient = c.createLinearGradient(x, y, x + dx, y + dy);
    colors.forEach((s, i) => gradient.addColorStop(i / (colors.length - 1), s));
    return gradient;
  }
  function light(x, y, r, color) {
    const glow = c.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "#ffbe6800");
    rect(glow, x - r, y - r, 2 * r, 2 * r);
  }
  function label(text, x, y, face, color, width) {
    c.font = face;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = color;
    c.fillText(text, x, y, width);
  }

  // recessed ceiling, back wall, central passage and floor
  rect(shade(0, 68, 0, 216, "#121311", "#ad865d", "#493831"), 0, 68, 768, 252);
  rect(shade(0, 239, 0, 80, "#322823", "#a4937e", "#54463c"), 0, 239, 768, 81);
  rect(shade(0, 120, 0, 148, "#241f1c", "#533e2f", "#1b1918"), 321, 120, 126, 146);
  for (let j = 0; j < 4; j++) {
    rect("#e1c697", 350 + j * 7, 119 + 10 * j, 68 - 14 * j, 3);
    rect("#cdb08044", 350 + j * 7, 266 - 5 * j, 68 - 14 * j, 2);
  }

  function shelving(x, kind) {
    rect("#251e1a", x + 8, 129, 250, 120);
    for (let y = 157; y <= 247; y += 30) {
      rect(shade(0, y - 25, 0, 25, "#cd9c5e", "#583627", "#30221d"), x + 12, y - 25, 242, 25);
      for (let u = x + 16; u < x + 233;) {
        const h = 14 + rand() * 9;
        if (kind === "bread") {
          oval("#a9612c", u + 10, y - 6, 11, 6, -0.2);
          oval("#e9af60", u + 9, y - 9, 9, 3, -0.2);
          u += 24;
        } else if (kind === "bottles") {
          const glass = pick(["#38301f", "#562623", "#28372b"]);
          rect(glass, u + 2, y - h, 3, h);
          rect(glass, u, y - 14, 7, 14);
          rect(pick(goods), u, y - 11, 7, 7);
          rect("#ffe9b58a", u + 1, y - 13, 1, 11);
          u += 11;
        } else {
          const w = kind === "books" ? 3 + rand() * 4 : 22;
          rect(pick(goods), u, y - h, w, h);
          rect("#f4deb5a6", u, y - h + 3, w, 1);
          if (kind === "records") oval("#271e1b", u + 11, y - 10, 7, 7);
          u += w + 1;
        }
      }
      rect("#cdad80", x + 10, y, 246, 2);
    }
    rect("#6b4b39", x, 238, 266, 42);
    for (let j = 0; j < 266; j += 8) rect("#332921", x + j, 238, 3, 42);
    rect("#e0b884", x - 2, 235, 270, 5);
  }

  function exhibition(x, kind) {
    const wall = kind === "lobby" ? "#796653" : "#d1c8b7";
    rect(wall, x, 119, 265, 127);
    for (let j = 0; j < 264; j += kind === "lobby" ? 11 : 88) rect("#291a113f", x + j, 119, 2, 127);
    if (kind === "outfit") {
      rect("#40382e", x + 12, 145, 241, 4);
      for (let j = 0; j < 12; j++) {
        const u = x + 29 + j * 18;
        const fabric = pick(goods);
        rect("#514735", u, 148, 2, 12);
        oval(fabric, u, 165, 14, 7);
        rect(fabric, u - 13, 165, 26, 54 + rand() * 12);
        rect("#1415114d", u - 11, 166, 4, 51);
        rect("#f0e4cf", u + 2, 172, 4, 7);
      }
      rect("#342a21", x + 12, 243, 241, 9);
    } else if (kind === "studio") {
      for (let j = 0; j < 3; j++) {
        const mid = x + 53 + j * 80;
        const y = 206 + rand() * 41;
        rect("#a39c8d", mid - 33, y, 66, 274 - y);
        rect("#eee8dc", mid - 33, y, 66, 4);
        const color = pick(goods);
        oval(color, mid, y - 19, 16, 19);
        rect(color, mid - 6, y - 46, 12, 25);
        oval("#fff6de70", mid - 8, y - 24, 3, 8, 0.34);
      }
    } else {
      rect("#302722", x + 58, 136, 148, 82);
      rect("#e1d8c4", x + 62, 140, 140, 74);
      rect(paint, x + 71, 149, 122, 56);
      oval(ink, x + 118 + 23 * rand(), 173, 19, 19);
      rect("#43372e", x + 71, 184, 122, 21);
      rect("#837161", x + 71, 189, 122, 4);
      if (kind === "lobby") {
        rect("#302620", x + 16, 220, 233, 57);
        rect("#c8b293", x + 9, 217, 247, 5);
        rect("#eac393", x + 17, 224, 232, 2);
      }
    }
  }

  function cafe(x) {
    rect("#312a25", x + 16, 123, 234, 64);
    for (let j = 0; j < 3; j++) {
      rect("#f0d298", x + 29 + j * 74, 133, 31, 4);
      for (let y = 144; y < 182; y += 7) {
        rect("#e4d5bc", x + 29 + j * 74, y, 18 + rand() * 26, 1);
        rect("#e4d5bc", x + 78 + j * 74, y, 6, 1);
      }
    }
    rect("#63412d", x + 10, 209, 246, 46);
    rect("#e8b779", x + 8, 206, 250, 4);
    for (let j = 0; j < 3; j++) {
      const u = x + 49 + 84 * j;
      rect("#36251d", u - 3, 223, 6, 55);
      oval("#c4884d", u, 223, 34, 5);
      rect("#241e1a", u - 22, 236, 4, 44);
      rect("#241e1a", u + 18, 236, 4, 44);
      rect(paint, u - 25, 229, 50, 23);
      rect("#c79c72", u - 25, 229, 50, 3);
      rect("#f7dfb5", u - 5, 211, 10, 10);
    }
  }

  for (const x of [29, 473]) {
    const kind = x === 29 ? left : right;
    const pendant = kind === "cafe";
    if (pendant) cafe(x);
    else if (["studio", "lobby", "gallery", "outfit"].includes(kind)) exhibition(x, kind);
    else shelving(x, kind);
    for (const u of [x + 64, x + 202]) {
      const y = pendant ? 154 + (index % 3) * 9 : 111;
      rect("#27221d", u - 1, 76, 2, y - 76);
      light(u, y + 31, 86, "#ffd4878c");
      if (pendant) {
        if (index === 1) oval("#ff8e48", u, y - 9, 15, 23);
        else oval("#342720", u, y, 19, 10);
      }
      oval("#fff9d2", u, y + 5, 15, 3);
      light(u, y + 5, 32, "#ffe9b584");
      light(u, 241, 68, "#eea34e40");
    }
    if ((index + Number(x === 29)) % 3 === 0) continue;
    const p = x + (rand() > 0.5 ? 30 : 235);
    rect("#25241f", p - 2, 194, 4, 68);
    for (let j = 0; j < 32; j++)
      oval(
        pick(["#233928", "#465835", "#182c20"]),
        p + rand() * 40 - 20,
        189 + rand() * 61,
        5,
        14,
        rand() * 3,
      );
    rect(shade(p - 17, 0, 34, 0, "#25211c", "#817062", "#382c23"), p - 17, 249, 34, 35);
  }

  // recesses stay cool under the canopy. the street reflection comes from the glass material.
  rect(shade(0, 70, 0, 228, "#09111aa6", "#213a5138", "#13243457", "#0a181e9c"), 0, 68, 768, 248);
  for (const x of [0, 464]) rect(paint, x, 289, 304, 31);
  rect("#090e12", 0, 0, 768, 68);
  rect(paint, 4, 4, 760, 60);
  rect(shade(0, 0, 0, 65, "#0005", "#ffffff0e", "#0003"), 4, 4, 760, 60);
  if (name) {
    const dual = trade && index % 2 === 0;
    const x = dual ? 255 : 384;
    const y = dual || !trade ? 36 : 28;
    label(name, x + 1, y + 2, font, "#0006", 398);
    label(name, x, y, font, ink, 398);
    if (dual) rect(ink, 467, 21, 1, 26);
    if (trade) label(trade, dual ? 584 : 384, dual ? 35 : 54, "bold 12px Arial", ink, 197);
  } else {
    for (const x of [152, 304, 464, 616]) rect("#0004", x, 4, 2, 60);
  }
}
