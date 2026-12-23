import * as T from "./three.js";
import { canvasMap, randomStream } from "./surfaces.js";

// the limestone of the pigeon rocks: 32 metres around them, and from three metres below the water to
// their heads at 45. the waves keep the foot dark, and salt and shrubs have stained the walls.
function beds() {
  const random = randomStream(1960);
  return canvasMap(512, 1024, (ctx, w, h) => {
    const metre = h / 48, sea = h - 3 * metre;
    // all beds rise and fall together, and each line meets its own end.
    const line = (y, colour, wide) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = wide;
      ctx.beginPath();
      for (let x = -16; x <= w + 16; x += 16) {
        const turn = (x / w) * 2 * Math.PI;
        ctx.lineTo(x, y + 7 * Math.sin(turn + y / 210) + 3 * Math.sin(3 * turn + y / 90));
      }
      ctx.stroke();
    };
    ctx.fillStyle = "#d3c6ad";
    ctx.fillRect(0, 0, w, h);
    for (let y = -12; y < h + 12; ) {
      const thick = 3 + 24 * random() ** 2, tone = random();
      line(y + thick / 2, tone < 0.6 ? `rgb(128 108 84 / ${0.5 * tone})` : `rgb(246 238 222 / ${tone - 0.4})`, thick);
      line(y, `rgb(64 52 40 / ${0.25 + 0.5 * random()})`, 0.8 + 2.4 * random());
      y += thick;
    }
    const spot = (x, y, wide, high, colour) => {
      ctx.fillStyle = colour;
      // what leaves the picture on one side comes back on the other.
      for (const side of [-w, 0, w]) {
        ctx.beginPath();
        ctx.ellipse(x + side, y, wide, high, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
    };
    for (let i = 0; i < 60; i++) spot(random() * w, random() ** 1.5 * sea, 2 + 7 * random(), 30 + 90 * random(), "rgb(70 62 50 / .1)");
    for (let i = 0; i < 9; i++) {
      const x = random() * w, y = (0.08 + 0.6 * random()) * h;
      for (let k = 0; k < 26; k++)
        spot(x + 90 * (random() - 0.5), y + 110 * (random() - 0.5), 3 + 14 * random(), 2 + 7 * random(), "rgb(52 50 34 / .3)");
    }
    for (let x = 0; x < w; x += 4) {
      const high = (1.5 + 0.8 * random()) * metre;
      ctx.fillStyle = "rgb(44 40 30 / .78)";
      ctx.fillRect(x, sea - high, 4, h);
      ctx.fillStyle = "rgb(98 90 52 / .3)";
      ctx.fillRect(x, sea - high - metre * random(), 4, metre * 1.5);
    }
  });
}

export function citySigns(material) {
  const pale = new T.Color(1.55, 1.48, 1.34).multiply(material.concrete.color);
  material.limestone = { ...material.concrete, color: pale };
  let rock;
  // drawn when the first rock is in view.
  Object.defineProperty(material, "beds", { get: () => (rock ??= { map: beds(), roughness: 0.94 }) });
  material.frond = { color: 0x456232, roughness: 0.74 };
  material.balustrade = { color: 0x829797, metalness: 0.48, roughness: 0.28 };
  material.awning = { color: 0x21776e };
  material.lake = { ...material.lake, color: 0x137488, normalMap: material.concrete.normalMap };
  const names = [
    ["مقهى الروشة", "RAOUCHÉ", "#15473e"],
    ["فرن الحي", "FOURNIL", "#77372a"],
    ["على البحر", "LA MER", "#1b3954"],
    ["حلويات", "DOUCEURS", "#54434d"],
  ];
  names.forEach(([ar, fr, bg], i) => {
    const map = canvasMap(768, 108, (ctx, w, h) => {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fff6d8";
      ctx.textAlign = "center";
      ctx.font = "600 46px Georgia";
      ctx.fillText(fr, 192, 69, 330);
      ctx.fillRect(383, 22, 2, 64);
      ctx.font = "600 55px sans-serif";
      ctx.fillText(ar, 576, 70, 332);
    });
    material["shop" + i] = { map, emissive: 0x665642, emissiveMap: map };
  });
}
