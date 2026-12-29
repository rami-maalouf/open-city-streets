import { board } from "./shared.js";

// the region shares its exit panels with the western highways. the route
// marker has an ontario crest, a number and the direction of travel.
export function highwaySign(kind, ...words) {
  if (kind !== "marker") return board(kind, ...words);
  const [number, direction, type] = words;
  const named = number === "Gardiner" || number === "Conestoga";
  const divided = type === "Express" || type === "Collector";
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 400;
  const c = canvas.getContext("2d");
  const white = "#fffef6",
    ink = "#102139";
  c.fillStyle = type === "Collector" ? "#1455a2" : "#006345";
  c.beginPath();
  c.roundRect(0, 0, 768, 400, 20);
  c.fill();
  c.strokeStyle = white;
  c.lineWidth = 9;
  c.beginPath();
  c.roundRect(13, 13, 742, 374, 13);
  c.stroke();
  c.textAlign = "center";
  function line(text, size, x, y, max, color = white) {
    c.fillStyle = color;
    c.font = "bold " + size + "px Helvetica Neue,Arial,sans-serif";
    c.fillText(text, x, y, max);
  }
  if (named) {
    line(number, 122, 384, 188, 678);
    line(type, 88, 384, 307, 672);
  } else {
    c.save();
    c.translate(193, 200);
    c.fillStyle = number === "QEW" ? "#ffdc57" : white;
    c.beginPath();
    c.moveTo(-140, -75);
    c.lineTo(-140, -151);
    for (let j = 0; j < 8; j++) c.lineTo(-105 + j * 35, j % 2 ? -151 : -113);
    c.lineTo(140, -75);
    c.quadraticCurveTo(204, 108, 0, 162);
    c.quadraticCurveTo(-204, 108, -140, -75);
    c.fill();
    line("ONTARIO", 44, 0, -37, 231, ink);
    c.fillStyle = ink;
    c.fillRect(-133, -25, 266, 5);
    line(number, 126, 0, 83, 250, ink);
    c.restore();
    line(direction.toUpperCase(), 98, 542, divided ? 185 : 233, 355);
    if (divided) line(type === "Collector" ? "Collectors" : type, 71, 542, 282, 340);
  }
  return { canvas, wide: 4.32, high: 2.25, base: 2 };
}
