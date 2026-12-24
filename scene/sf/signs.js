import * as T from "./three.js";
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
  settings.quartz = rock(0.62, 0.61, 0.58);
  settings.ferrystone = rock(0.46, 0.43, 0.37);
  settings.ferrylight = { color: 0xffdeac, emissive: 0xffbf65 };
  settings.copper = { color: 0x42776e, metalness: 0.51, roughness: 0.46 };
  settings.pyramidglass = { color: 0x253842, metalness: 0.7, roughness: 0.18 };
  settings.bayglass = { ...settings.entryglass, color: 0x89b5ca, roughness: 0.15, envMapIntensity: 1.62 };
  settings.crown = { ...settings.bayglass, emissive: 0x478eb3, emissiveIntensity: 0.9 };
  // red letters on the roof that greet the ships, so the street sees them from behind.
  const name = canvasMap(1536, 128, (c, w, h) => {
    c.textAlign = "center";
    c.font = "bold 124px Arial";
    c.fillStyle = "#d8301f";
    c.fillText("PORT OF", w / 6, h * 0.86, w * 0.32);
    c.fillText("SAN FRANCISCO", w * 2 / 3, h * 0.86, w * 0.64);
  });
  const clock = canvasMap(512, 512, (c) => {
    c.translate(256, 256);
    function disc(radius, tone) {
      c.fillStyle = tone;
      c.beginPath();
      c.arc(0, 0, radius, 0, 2 * Math.PI);
      c.fill();
    }
    disc(253, "#504432");
    disc(240, "#c5b790");
    disc(232, "#232322");
    disc(219, "#fff6d9");
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = "#1f2122";
    c.font = "bold 45px Georgia";
    for (let i = 0; i < 60; i++) {
      if (i % 5 === 0)
        c.fillText(
          ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"][i / 5],
          0,
          -169,
        );
      c.fillRect(-2, -216, 4, i % 5 ? 9 : 18);
      c.rotate(Math.PI / 30);
    }
    c.rotate(-1.03);
    c.fillRect(-10, -143, 20, 166);
    c.rotate(2.12);
    c.fillRect(-6, -177, 12, 198);
    disc(18, "#1f2122");
  });
  settings.portclock = { map: clock, emissive: 0xffefc4, emissiveMap: clock, emissiveIntensity: 0.5, alphaTest: 0.5 };
  settings.portname = { map: name, emissive: 0xffffff, emissiveMap: name, alphaTest: 0.5, side: T.DoubleSide };
}
