import { canvasMap } from "./surfaces.js";

export function citySigns(material, rock) {
  material.limestone = { ...rock(0.42, 0.35, 0.26), roughness: 0.91 };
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
