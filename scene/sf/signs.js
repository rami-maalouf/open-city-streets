import { ferryBuilding } from "./ferry-building.js";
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
  Object.assign(settings, ferryBuilding(rock));
  settings.quartz = rock(0.62, 0.61, 0.58);
  settings.copper = { color: 0x42776e, metalness: 0.51, roughness: 0.46 };
  settings.pyramidglass = { color: 0x253842, metalness: 0.7, roughness: 0.18 };
  settings.bayglass = { ...settings.entryglass, color: 0x89b5ca, roughness: 0.15, envMapIntensity: 1.62 };
  settings.crown = { ...settings.bayglass, emissive: 0x478eb3, emissiveIntensity: 0.9 };
}
