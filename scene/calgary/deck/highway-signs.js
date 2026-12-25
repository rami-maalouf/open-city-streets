// the boards beside the highway, as alberta paints them: green with white letters for the way, white for the
// limit. each kind gives its picture and its size in metres.
const green = "#0b6b46", white = "#f4f6f1", black = "#17191a";

function sheet(wide, high, scale, draw) {
  const canvas = new OffscreenCanvas(Math.round(wide * scale), Math.round(high * scale)), c = canvas.getContext("2d");
  c.scale(scale, scale);
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  draw(c, wide, high);
  return { canvas, wide, high };
}
function plate(c, x, y, wide, high, fill, line, round = 0.12) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, wide, high, round);
  c.fill();
  c.strokeStyle = line;
  c.lineWidth = 0.035;
  c.beginPath();
  c.roundRect(x + 0.05, y + 0.05, wide - 0.1, high - 0.1, round * 0.75);
  c.stroke();
}
function write(c, text, x, y, size, { align = "left", most = 9, fill = white, weight = 700 } = {}) {
  c.font = `${weight} ${size}px "Helvetica Neue", Arial, sans-serif`;
  c.fillStyle = fill;
  c.textAlign = align;
  c.fillText(text, x, y, most);
}

// the number of a highway of the province stands on a white shield, the one of the trans-canada on a maple leaf.
function shield(c, x, y, size, number) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.beginPath();
  c.moveTo(0.06, 0.04);
  c.quadraticCurveTo(0.5, 0.12, 0.94, 0.04);
  c.quadraticCurveTo(1.08, 0.5, 0.86, 0.8);
  c.quadraticCurveTo(0.7, 0.93, 0.5, 1);
  c.quadraticCurveTo(0.3, 0.93, 0.14, 0.8);
  c.quadraticCurveTo(-0.08, 0.5, 0.06, 0.04);
  c.fillStyle = white;
  c.fill();
  c.strokeStyle = black;
  c.lineWidth = 0.035;
  c.stroke();
  write(c, number, 0.5, 0.66, number.length > 2 ? 0.4 : 0.52, { align: "center", most: 0.84, fill: black });
  c.restore();
}
const half = [[0, -1], [0.17, -0.68], [0.4, -0.8], [0.33, -0.36], [0.58, -0.58], [0.66, -0.42], [0.98, -0.46], [0.86, -0.16], [1, -0.04], [0.55, 0.32], [0.6, 0.52], [0.05, 0.44], [0.05, 0.98]];
function leaf(c, x, y, size) {
  c.beginPath();
  for (const [a, b] of [...half, ...half.toReversed().map(([a, b]) => [-a, b])]) c.lineTo(x + a * size, y + b * size);
  c.closePath();
  c.fill();
}
function transCanada(c, x, y, size) {
  plate(c, x, y, size, size * 1.12, green, white, 0.1 * size);
  c.fillStyle = white;
  leaf(c, x + size / 2, y + size * 0.6, size * 0.4);
  write(c, "TRANS-CANADA", x + size / 2, y + size * 0.19, size * 0.105, { align: "center" });
  write(c, "1", x + size / 2, y + size * 0.78, size * 0.42, { align: "center", fill: green });
}

// one line for the road with its shield, and one for each name. an exit in the national park has no number.
const numbered = (ref) => ref !== "-";
function guide(ref, route, names, foot) {
  const [number, side] = route.split(" "), rows = [route && "", ...names].filter((row) => row != null);
  const wide = Math.max(3.6, ...names.map((name) => 0.9 + name.length * 0.235)), tab = numbered(ref) ? 0.62 : 0, high = tab + 0.45 + rows.length * 0.62 + (foot ? 0.62 : 0.1);
  return sheet(wide, high, 100, (c) => {
    const label = "EXIT " + ref, across = 0.5 + label.length * 0.24;
    if (tab) {
      plate(c, wide - across, 0, across, tab + 0.06, green, white);
      write(c, label, wide - across / 2, 0.47, 0.36, { align: "center" });
    }
    plate(c, 0, tab, wide, high - tab, green, white);
    let y = tab + 0.36;
    if (route) {
      shield(c, 0.35, tab + 0.2, 0.62, number);
      if (side) write(c, side.toUpperCase(), 1.15, tab + 0.66, 0.36);
      y += 0.62;
    }
    for (const name of names) {
      write(c, name, 0.35, y + 0.2, 0.42, { most: wide - 0.7 });
      y += 0.62;
    }
    foot?.(c, wide, high);
  });
}

// from the way of the driver: what a sign says, and how high its lower edge stands.
const kinds = {
  ahead: (ref, route, ...names) => {
    const far = names.pop();
    return { base: 2.1, ...guide(ref, route, names, (c, wide, high) => write(c, far + " km", 0.35, high - 0.27, 0.42)) };
  },
  exit: (ref, route, ...names) => ({
    base: 2.1,
    ...guide(ref, route, names, (c, wide, high) => {
      c.strokeStyle = c.fillStyle = white;
      c.lineWidth = 0.11;
      c.beginPath();
      c.moveTo(wide - 1.05, high - 0.24);
      c.lineTo(wide - 0.55, high - 0.74);
      c.stroke();
      c.beginPath();
      c.moveTo(wide - 0.36, high - 0.92);
      c.lineTo(wide - 0.45, high - 0.5);
      c.lineTo(wide - 0.78, high - 0.83);
      c.fill();
    }),
  }),
  gore: (ref) => ({
    base: 1.5,
    ...sheet(1.5, 1.25, 110, (c) => {
      plate(c, 0, 0, 1.5, 1.25, green, white);
      write(c, "EXIT", 0.75, 0.48, 0.34, { align: "center" });
      if (numbered(ref)) write(c, ref, 0.62, 0.98, 0.42, { align: "center", most: 0.85 });
      c.strokeStyle = c.fillStyle = white;
      c.lineWidth = 0.08;
      c.beginPath();
      c.moveTo(1.08, 1.02);
      c.lineTo(1.27, 0.83);
      c.stroke();
      c.beginPath();
      c.moveTo(1.38, 0.72);
      c.lineTo(1.34, 0.97);
      c.lineTo(1.13, 0.77);
      c.fill();
    }),
  }),
  speed: (limit) => ({
    base: 1.9,
    ...sheet(1.05, 1.4, 130, (c) => {
      plate(c, 0, 0, 1.05, 1.4, white, black, 0.08);
      write(c, "MAXIMUM", 0.525, 0.32, 0.17, { align: "center", most: 0.86, fill: black });
      write(c, String(limit), 0.525, 0.95, 0.6, { align: "center", most: 0.86, fill: black });
      write(c, "km/h", 0.525, 1.23, 0.19, { align: "center", fill: black });
    }),
  }),
  route: (side) => ({
    base: 1.7,
    ...sheet(0.9, 1.42, 130, (c) => {
      plate(c, 0.06, 0, 0.78, 0.36, green, white, 0.06);
      write(c, side.toUpperCase(), 0.45, 0.255, 0.2, { align: "center", most: 0.64 });
      transCanada(c, 0, 0.4, 0.9);
    }),
  }),
  far: (...rows) => {
    const count = rows.length / 2, wide = 4.4, high = 0.34 + count * 0.62;
    return {
      base: 2,
      ...sheet(wide, high, 100, (c) => {
        plate(c, 0, 0, wide, high, green, white);
        for (let k = 0; k < count; k++) {
          write(c, rows[2 * k], 0.32, 0.6 + k * 0.62, 0.42, { most: 2.9 });
          write(c, String(rows[2 * k + 1]), wide - 0.32, 0.6 + k * 0.62, 0.42, { align: "right" });
        }
      }),
    };
  },
  water: (name) => {
    const wide = Math.max(1.8, 0.4 + name.length * 0.165);
    return { base: 1.6, ...sheet(wide, 0.52, 120, (c) => {
      plate(c, 0, 0, wide, 0.52, green, white, 0.08);
      write(c, name, wide / 2, 0.35, 0.27, { align: "center", most: wide - 0.3 });
    }) };
  },
};
export const board = (kind, ...words) => kinds[kind](...words);
