const red = "#db1d35",
  green = "#007450",
  blue = "#1475b4",
  gold = "#b78b38",
  white = "#fbfcff";

function fill(c, color, path, rule = "nonzero") {
  c.fillStyle = color;
  c.fill(new Path2D(path), rule);
}

// coordinates are relative to the bottom of the cedar, including the flared trunk.
function cedar(c, x, y, size) {
  c.save();
  c.translate(x, y);
  c.scale(size / 300, size / 300);
  fill(c, green, "M-127 0 Q-23 -2 -16 -20 L-4 -265 L5 -266 L15 -21 Q20 -4 122 0 Z");
  for (let j = 0; j < 11; j++) {
    const width = 37 + 14.5 * j + 6 * Math.sin(2.3 * j);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      c.translate(0, -288 + 19.5 * j + side * 3);
      // branch fans alternate length to break up the silhouette at flying distance.
      const tip = width + 5 * Math.sin(1.3 * j + side);
      c.fillStyle = green;
      c.beginPath();
      c.moveTo(0, 0);
      for (let i = 1; i <= 9; i++) c.lineTo((tip * i) / 9, i * 3 + ((i + j) % 3) * 5);
      c.lineTo(tip + 3, 40);
      for (let i = 8; i >= 0; i--) c.lineTo((tip * i) / 9, 39 - (i % 2) * 8 + Math.sin(j + i) * 4);
      c.fill();
      c.restore();
    }
  }
  c.restore();
}

export function meaFin(c) {
  c.fillStyle = white;
  c.fillRect(0, 0, 768, 640);
  fill(c, red, "M350 48 Q588 15 780 18 L780 112 Q552 104 355 140 Z");
  fill(c, red, "M0 654 Q493 545 780 465 V654 Z");
  cedar(c, 502, 439, 288);
}

export function meaBody(c, side) {
  // the thin secondary ribbon changes colour across the two sides of the aircraft.
  const [front, rear] = side > 0 ? [green, blue] : [blue, green];
  fill(
    c,
    red,
    "M2.1 0.73 C9.2 -2.25 17.4 0.86 25 -0.11 C29 -0.59 32 -2.08 36 -3.15 L36 -1.39 C31 -1.38 27.6 0.62 20.7 0.31 C14 0.02 8.4 -1.13 2.1 0.73",
  );
  fill(c, front, "M3.4 0.7 C9 -0.82 12.9 -0.06 20.8 0.38 C14 0.32 9 -0.53 3.4 0.7");
  fill(c, rear, "M15.3 -0.41 Q23.6 0.49 29.8 -1.51 Q24.2 0.19 15.3 -0.41");
}

function meaMark(c, side, x, y, height) {
  c.save();
  c.translate(x, y);
  c.scale((-side * height) / 100, height / 100);
  c.font = "bold 144px Georgia, 'Times New Roman', serif";
  c.textAlign = "center";
  c.scale(1.87, 1);
  for (const [index, color] of [red, green, blue].entries()) {
    c.fillStyle = color;
    c.fillText("MEA"[index], (index - 1) * 111, 0);
  }
  c.restore();
}

export function meaTitles(c, side, stencil) {
  meaMark(c, side, 8.11, 1.14, 0.76);
  stencil(c, 22.96, -0.91, side, "MIDDLE EAST AIRLINES", 0.21, 5.54, "#45585d");
  stencil(c, 26.92, 0.53, side, "AIRBUS A320", 0.15, 1.51, "#203044", true);
}

// compact calligraphic mark on the nacelles and the outer faces of the wing fences.
export function emiratesCalligraphy(c, x, y, width, height, color) {
  c.save();
  c.translate(x - width / 2, y - height / 2);
  c.scale(width / 100, height / 132);
  fill(c, color, "M58 61 Q64 55 64 47 V24 Q64 12 83 1 Q74 11 74 20 V43 Q74 52 58 61");
  fill(c, color, "M55 19 L48 10 Q46 7 51 1 L59 12 Z");
  fill(
    c,
    color,
    "M13 34 C12 9 33 11 43 23 Q51 31 52 45 Q52 58 40 58 H20 Q8 58 15 42 Q23 46 37 28 L40 31 Q32 40 21 46 H49 Q41 26 28 19 Q19 17 13 34",
  );
  fill(
    c,
    color,
    "M7 31 V53 Q7 64 20 64 H57 Q61 60 76 54 Q70 58 70 64 H83 L76 75 H70 V99 Q70 113 49 119 Q59 113 59 100 V75 H21 Q4 75 4 59 Q4 43 7 31",
  );
  fill(c, color, "M77 72 Q82 54 94 55 Q107 62 92 78 Q83 82 77 72 M83 66 Q84 72 93 71 Q91 62 83 66");
  fill(c, color, "M0 69 Q4 101 23 101 H47 Q51 96 41 90 L47 79 Q60 110 42 113 H27 Q-2 113 0 69");
  fill(c, color, "M9 87 L16 79 L23 86 L16 95 Z M24 86 L30 79 L37 85 L31 94 Z");
  fill(c, color, "M79 80 Q94 103 87 118 Q79 141 40 122 Q68 127 82 106 Q85 100 74 93 Z");
  c.restore();
}

// broad, flared terminals remain legible even where the passenger windows cross the titles.
function emiratesTitle(c, x, y, side, width, height, color) {
  c.save();
  c.translate(x, y);
  c.scale((-side * width) / 496, height / 106);
  c.translate(-248, -53);
  fill(
    c,
    color,
    "M0 7 H58 Q71 7 75 22 Q71 17 57 17 H27 V42 H46 Q57 42 61 56 Q56 51 44 51 H27 V89 Q27 95 39 95 H59 Q71 95 78 86 Q76 105 61 105 H19 Q6 105 6 91 V22 Q6 12 0 7",
  );
  fill(
    c,
    color,
    "M77 28 H90 Q102 28 102 40 C114 21 139 22 144 42 C157 19 188 23 188 50 V92 Q188 101 195 105 H178 Q169 105 169 94 V53 C169 30 146 39 146 57 V91 Q146 101 152 105 H137 Q127 105 127 94 V53 C127 33 103 37 103 56 V91 Q103 101 110 105 H94 Q84 105 84 94 V41 Q84 32 77 28",
  );
  fill(
    c,
    color,
    "M196 28 H210 Q222 28 222 40 V90 Q222 101 229 105 H212 Q203 105 203 95 V41 Q203 32 196 28 M204 14 A10 10 0 1 1 224 14 A10 10 0 1 1 204 14",
  );
  fill(
    c,
    color,
    "M231 28 H245 Q257 28 257 42 Q266 19 280 29 V45 C274 38 257 41 257 60 V91 Q257 101 265 105 H248 Q238 105 238 95 V41 Q238 32 231 28",
  );
  fill(
    c,
    color,
    "M287 47 V33 C303 22 341 23 341 50 V91 Q341 101 349 105 H332 Q325 105 323 97 C300 120 259 94 288 66 C302 54 321 56 321 44 C321 30 300 30 287 47 M322 56 C313 65 300 66 300 82 C300 103 322 98 322 83 Z",
    "evenodd",
  );
  fill(
    c,
    color,
    "M343 37 Q361 28 374 14 V29 H390 V41 Q384 37 374 37 V90 Q374 101 382 105 H365 Q355 105 355 95 V37 Z",
  );
  fill(
    c,
    color,
    "M435 85 V100 C408 117 382 96 382 68 C382 42 395 26 414 26 C446 26 450 57 416 71 Q406 75 404 81 Q412 107 435 85 M402 73 C412 60 423 61 423 43 C423 25 400 30 402 73",
  );
  fill(
    c,
    color,
    "M491 48 C479 26 455 31 464 48 C470 57 495 65 495 82 C495 105 468 114 444 100 V83 C452 101 480 107 477 88 C475 75 445 70 445 48 C445 28 469 20 491 31 Z",
  );
  c.restore();
}

function emiratesArabic(c, side, color) {
  c.save();
  c.translate(34.04, -1.59);
  c.scale(-side * 0.03, 0.029);
  c.translate(-117, 0);
  fill(
    c,
    color,
    "M0 38 V21 Q0 16 10 16 L9 31 H47 V21 Q47 16 57 16 V32 Q57 38 50 38 Z M22 12 V6 H28 V12 Z M31 12 V6 H37 V12 Z M63 38 V7 Q63 2 73 1 V38 Z",
  );
  fill(c, color, "M70 49 Q83 48 83 37 V21 Q83 16 93 16 V35 Q93 55 70 49");
  fill(
    c,
    color,
    "M100 2 H111 Q109 5 109 11 V31 H145 Q143 10 160 10 C178 10 178 38 162 38 H108 Q100 38 100 32 Z M155 31 Q166 35 165 23 Q162 7 155 23 Z",
  );
  fill(
    c,
    color,
    "M178 38 V31 H184 V8 Q184 2 195 1 V31 H201 V7 Q201 2 212 1 V33 Q212 38 207 38 Z M219 38 V7 Q219 2 230 1 V38 Z M179 49 H182 Q179 41 192 40 V44 Q185 43 187 48 H193 V52 H179 Z",
  );
  c.restore();
}

// the flag runs down the fin and tapers across the back of the main cabin.
export function a380Fin(c) {
  c.fillStyle = white;
  c.fillRect(0, 0, 768, 640);
  const flag = new Path2D(
    "M2 640 Q252 352 500 211 C574 164 612 188 660 107 Q697 38 772 0 L628 470 C592 526 552 483 460 554 C406 641 300 628 254 654 H0 Z",
  );
  c.save();
  c.clip(flag);
  c.fillStyle = "#111821";
  c.fillRect(0, 0, 768, 640);
  fill(c, "#ebf1f4", "M0 0 H780 V266 Q708 331 634 342 C526 355 519 465 407 488 Q315 493 221 586 H0 Z");
  fill(c, green, "M0 0 H780 V104 Q739 172 663 191 C553 215 604 300 468 326 Q411 338 345 404 H0 Z");
  fill(c, "#d50a25", "M0 0 H645 Q463 257 163 640 H0 Z");
  // narrow reflections follow the folds even where the bands change colour.
  const fold = c.createLinearGradient(370, 141, 684, 360);
  fold.addColorStop(0, "#52051300");
  fold.addColorStop(0.27, "#530d2528");
  fold.addColorStop(0.44, "#ffffff28");
  fold.addColorStop(0.63, "#01223938");
  fold.addColorStop(0.8, "#ffffff36");
  fold.addColorStop(1, "#080b1510");
  c.fillStyle = fold;
  c.fillRect(0, 0, 768, 640);
  for (let y = -24; y < 370; y += 17) {
    c.save();
    c.translate(-y * 0.43, y);
    fill(
      c,
      "#ffffff53",
      "M401 292 Q483 242 550 230 C649 205 627 132 737 105 Q656 132 631 186 Q600 222 550 236 Q485 246 401 292",
    );
    c.restore();
  }
  c.restore();
}

export function a380Body(c, side, low, registration, stencil) {
  // both halves meet at the centre of the fairing. the letter e points toward the nose.
  c.save();
  c.translate(0, low);
  fill(c, "#d30c21", "M16.2 0 Q16.2 -2.65 19.3 -2.37 C25 -1.87 39 -1.87 43.9 -2.37 Q47.1 -2.65 47.1 0 Z");
  if (side > 0) emiratesTitle(c, 31.65, 0, -1, 23.34, -2.28, white);
  c.restore();
  const tail = c.createLinearGradient(48, 3, 57, -3);
  tail.addColorStop(0, "#bd0820");
  tail.addColorStop(0.7, "#eb172e");
  tail.addColorStop(1, "#d50a25");
  fill(c, tail, "M46.36 2.5 C49.82 1.45 55.2 -2.43 55.27 -5.61 H59.16 C59.05 -2.54 53.97 1.62 46.36 2.5");
  const metal = c.createLinearGradient(0, -2.3, 0, 1.06);
  metal.addColorStop(0, "#95662d");
  metal.addColorStop(0.44, "#c2964b");
  metal.addColorStop(1, "#a87932");
  emiratesTitle(c, 19.77, -0.88, side, 21.42, 3.48, metal);
  emiratesArabic(c, side, metal);
  stencil(c, 55.62, 0.99, side, registration, 0.31, 1.62, "#243040", true);
  stencil(c, 3.94, 0.77, side, "A380-800", 0.17, 1.52, "#334757", true);
}

// door stations from the airbus a380 airport planning manual, figure 2-7-0, sheet 2.
export function a380Cabin(c, side, door, rounded, glaze) {
  for (const x of [6.32, 16.5, 32.68, 44.74, 53.63]) door(x, 0.4, 1.9, 1.12);
  for (const x of [20.94, 40.3, 49.19]) door(x, -1.99, 2.18, 1.12);
  if (side > 0) {
    for (const [x, width] of [
      [11.73, 3.11],
      [48.07, 3.11],
      [51.09, 1.14],
    ]) {
      rounded(c, x - width / 2, 1.64, width, 1.76, 0.18, "transparent", "#738291", 0.026);
      c.fillStyle = "#8d99a4";
      c.fillRect(x - 0.14, 3.08, 0.28, 0.065);
    }
  }
  function windows(y, groups) {
    const glass = c.createLinearGradient(0, y - 0.2, 0, y + 0.18);
    glass.addColorStop(0, "#49728b");
    glass.addColorStop(0.48, "#14283a");
    glass.addColorStop(1, "#081122");
    for (const [start, count] of groups) {
      for (let i = 0; i < count; i++) {
        const x = start + 0.635 * i;
        rounded(c, x - 0.17, y - 0.223, 0.34, 0.446, 0.164, glass, "#becad3", 0.034);
        glaze(c);
      }
    }
  }
  windows(0.22, [
    [7.79, 13],
    [17.74, 22],
    [34.19, 15],
    [46.2, 11],
  ]);
  windows(-2.22, [
    [13.18, 11],
    [22.78, 26],
    [41.69, 10],
  ]);
  for (const x of [50.74, 51.38]) rounded(c, x - 0.17, -2.44, 0.34, 0.45, 0.16, white, "#b7c3cc");
}

// distances here run from the nose and the top seam of the curved visor.
export function a380Visor(c, glaze) {
  const glass = c.createLinearGradient(2.99, 0, 4.62, 3.7);
  glass.addColorStop(0, "#17202c");
  glass.addColorStop(0.25, "#07111d");
  glass.addColorStop(0.56, "#314152");
  glass.addColorStop(1, "#0b1723");
  for (const pane of [
    "M2.83 0.058 Q2.86 0.94 3.14 2.2 L3.89 2.5 Q3.54 1.46 3.43 0.058 Z",
    "M3.2 2.34 Q3.44 3.4 3.97 4.06 L4.56 3.59 Q4.3 3.1 3.97 2.63 Z",
    "M4.09 4.15 Q4.55 4.6 5.36 4.81 L5.05 4.11 L4.69 3.69 Z",
  ]) {
    const frame = new Path2D(pane);
    c.strokeStyle = "#87959e";
    c.lineWidth = 0.054;
    c.stroke(frame);
    c.fillStyle = glass;
    c.fill(frame);
    glaze(c, frame);
  }
}

export function emiratesFin(c) {
  c.fillStyle = white;
  c.fillRect(0, 0, 768, 640);
  fill(c, green, "M0 0 H788 V60 C602 53 509 201 210 298 L0 280 Z");
  fill(c, "#12171d", "M0 544 C432 489 520 221 778 195 V345 C555 337 457 610 0 650 Z");
  fill(c, "#dc122a", "M0 0 L479 0 C298 257 444 440 708 544 L768 674 H0 Z");
  const fold = c.createLinearGradient(350, 130, 742, 470);
  fold.addColorStop(0, "#00000000");
  fold.addColorStop(0.35, "#23334929");
  fold.addColorStop(0.53, "#ffffff18");
  fold.addColorStop(1, "#00000010");
  c.fillStyle = fold;
  c.fillRect(0, 0, 768, 640);
}

export function emiratesBody(c, side, low, cargo, stencil) {
  c.fillStyle = "#d91029";
  c.fillRect(8.2, 2.42, 50, low - 2.41);
  if (side > 0) {
    c.save();
    c.translate(33.2, low + 1.63);
    stencil(c, 0, 0, -1, "Emirates", 3.67, 31, white, true, "Georgia, serif");
    c.restore();
  }
  if (cargo && side < 0) {
    c.strokeStyle = "#758496";
    c.lineWidth = 0.077;
    c.beginPath();
    c.roundRect(49.7, -2.52, 4.1, 3.53, 0.24);
    c.stroke();
    c.fillStyle = "#687688";
    for (let i = 0; i < 6; i++) c.fillRect(50 + i * 0.61, -2.52, 0.3, 0.09);
  }
}

export function emiratesTitles(c, side, cargo, stencil) {
  const font = "Georgia, 'Times New Roman', serif";
  stencil(c, 16, -2.73, side, "الإمارات", 0.96, 6.2, gold, true);
  stencil(c, 16, -0.85, side, "Emirates", 1.83, 14.38, gold, true, font);
  if (cargo) stencil(c, 34.4, -0.12, side, "SkyCargo", 2.12, 16.95, "#d71933", true, font);
  stencil(c, 15.77, 0.83, side, cargo ? "emirates.com/skycargo" : "www.emirates.com", 0.34, 5.49, "#293648");
  c.fillStyle = red;
  c.fillRect(53.5, -1.53, 0.23, 0.52);
  c.fillStyle = green;
  c.fillRect(53.73, -1.53, 0.78, 0.174);
  c.fillStyle = "#12171d";
  c.fillRect(53.73, -1.18, 0.78, 0.17);
}

export function engineMark(c, side, id, stencil) {
  if (id === "mea") {
    cedar(c, 487, -1, 78);
    meaMark(c, side, 487, 33, 27);
  } else if (id === "emirates") {
    c.save();
    c.translate(426, 0);
    c.scale(-side, 1);
    emiratesCalligraphy(c, 0, 0, 320, 110, gold);
    c.restore();
  } else {
    stencil(c, 464, 21, side, "الإمارات", 77, 349, gold, true);
  }
}
