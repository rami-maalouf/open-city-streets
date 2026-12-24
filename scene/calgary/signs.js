import { canvasMap } from "./surfaces.js";
import { shopfronts } from "./shopfronts.js";

export function citySigns(settings, rock) {
  const shops = shopfronts(canvasMap);
  settings.shopfront = {
    map: shops,
    emissiveMap: shops,
    emissive: 0xfff4e8,
    emissiveIntensity: 0.52,
    roughness: 0.29,
  };
  settings.pyramidglass = { color: 0x295665, metalness: 0.64, roughness: 0.18, envMapIntensity: 1.3 };
  settings.gulfglass = { color: 0x5e8c9c, metalness: 0.64, roughness: 0.2, envMapIntensity: 1.5 };
  settings.bayglass = {
    color: 0x80888d,
    metalness: 0.54,
    roughness: 0.25,
    envMapIntensity: 1.7,
    emissive: 0x111619,
  };
  settings.foothillstone = rock(0.42, 0.29, 0.21);
  settings.sky360 = {
    color: 0xde1f17,
    metalness: 0.2,
    roughness: 0.48,
    emissive: 0xb10e08,
    emissiveIntensity: 0.35,
  };
  settings.cloudlight = { color: 0xffedc7, emissive: 0xffdba0, emissiveIntensity: 1.12 };
  settings.bowframe = { ...settings.rim, emissive: 0x393c40 };
  settings.wirework = { color: 0xf7f6ee, metalness: 0.25, emissive: 0x6e726d };
  settings.patina = { color: 0x427567, roughness: 0.62, metalness: 0.37 };
  const clock = canvasMap(256, 256, (c) => {
    c.translate(128, 128);
    for (const [radius, colour] of [
      [127, "#161d21"],
      [114, "#faedcd"],
    ]) {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(0, 0, radius, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#1e1b19";
    for (let i = 0; i < 12; i++) {
      c.fillRect(-5, -107, 10, 24);
      c.rotate(Math.PI / 6);
    }
    c.rotate(0.85);
    c.fillRect(-4, -91, 8, 110);
    c.rotate(-1.72);
    c.fillRect(-6, -64, 12, 81);
  });
  settings.parkclock = {
    map: clock,
    emissiveMap: clock,
    emissive: 0xffe6af,
    emissiveIntensity: 0.63,
    alphaTest: 0.5,
  };
  settings.busred = { color: 0xdb221e, emissive: 0x650505 };
  settings.lobby = {
    ...settings.entryglass,
    emissiveMap: settings.entryglass.map,
    emissive: 0xf8d7a2,
    emissiveIntensity: 0.86,
  };
  settings.flower = { color: 0xff9549, emissive: 0x632309 };

  function lettering(name, text, spacing, width = 1280, background) {
    const map = canvasMap(width, 128, (c, w, h) => {
      if (background) {
        c.fillStyle = background;
        c.fillRect(0, 0, w, h);
      }
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "bold 104px Arial, sans-serif";
      c.letterSpacing = spacing + "px";
      c.fillStyle = "#fff";
      c.fillText(text, w / 2, h / 2 + 5, w * 0.92);
    });
    settings[name] = {
      map,
      emissive: 0xfff7e7,
      emissiveMap: map,
      emissiveIntensity: 0.68,
      alphaTest: 0.5,
    };
  }

  lettering("towername", "CALGARY TOWER", 12);
  lettering("bowname", "THE BOW", 16, 820);
  lettering("suncor", "SUNCOR ENERGY CENTRE", 6, 1696);
  lettering("parkname", "HARMONY PARK", 8, 1060, "#145956");
  lettering("busstop", "Calgary Transit", 2, 984, "#cb1d27");
  lettering("carpark", "P", 0, 128, "#075890");
}
