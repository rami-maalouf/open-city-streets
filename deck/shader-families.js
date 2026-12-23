// one shader for many surfaces.
//
// three.js writes another shader for every set of pictures that a material has, and each new one
// costs about 50 ms before its first draw. materials with the same code form a family. when one of
// them has a picture, the others get a white one. that changes nothing, but now they share their
// shader. a family without a picture gets none, because reading one costs time in every frame.
import * as T from "./three.js";

const white = new T.DataTexture(new Uint8Array(4).fill(255), 1, 1);
white.colorSpace = T.SRGBColorSpace;
white.needsUpdate = true;
const slots = ["map", "emissiveMap"];

// whatever else gives a material another shader.
const layers = ["alphaTest", "clearcoat", "transmission", "sheen", "iridescence", "anisotropy"];
const maps = ["normalMap", "roughnessMap", "metalnessMap", "bumpMap", "aoMap", "alphaMap"];
const familyOf = (material) =>
  [
    material.type, material.customProgramCacheKey(), JSON.stringify(material.defines), material.transparent,
    material.side === T.BackSide, material.vertexColors, material.flatShading,
    ...layers.map((name) => material[name] > 0), ...maps.map((name) => !!material[name]),
  ].join();
const seen = new WeakSet(), pictures = new Map();

// call it with all materials of a kind together, before anything is drawn with one of them.
export function share(materials) {
  const list = materials.filter((material) => (material.isMeshStandardMaterial || material.isMeshBasicMaterial) && !seen.has(material));
  const families = list.map((material) => {
    seen.add(material);
    const name = familyOf(material);
    if (!pictures.has(name)) pictures.set(name, new Set());
    for (const slot of slots) if (material[slot]) pictures.get(name).add(slot);
    return pictures.get(name);
  });
  list.forEach((material, i) => {
    for (const slot of families[i]) material[slot] ??= white;
    // the front of a surface looks the same with the code for both sides.
    if (material.isMeshStandardMaterial && material.side === T.FrontSide) material.defines = { ...material.defines, DOUBLE_SIDED: "" };
  });
}
