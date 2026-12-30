import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { join } from "node:path";
import sharp from "sharp";

// draw the game's canvas textures in a blank, offline page. no scene, network or gpu required.
export async function materials(names) {
  const bundle = await Bun.build({
    entrypoints: [join(import.meta.dir, "../../deck/surfaces.js")],
    target: "browser",
  });
  if (!bundle.success) throw new AggregateError(bundle.logs);
  const browser = await chromium.launch({ channel: "chromium" });
  try {
    const page = await browser.newPage({ offline: true });
    return await page.evaluate(async ({ source, names }) => {
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      const { citySurfaces, canvasMap } = await import(url);
      const surface = citySurfaces({});
      // daytime linear colours from deck/cn-tower.js. bake the two patterns that
      // would otherwise disappear when the viewer has no tower shader.
      const tower = {
        leg: [0.74, 0.72, 0.68], shaft: [0.74, 0.72, 0.68],
        trim: [0.034, 0.044, 0.058], elevator: [0.036, 0.084, 0.118],
        radome: [0.84, 0.84, 0.82], gantry: [0.35, 0.34, 0.32],
        flood: [1, 0.87, 0.7], glazing: [0.03, 0.055, 0.082], mast: [1, 1, 1],
      };
      const patterns = {
        mast: canvasMap(8, 128, (c) => {
          c.fillStyle = "#f1ede7";
          c.fillRect(0, 0, 8, 64);
          c.fillStyle = "#cd3e31";
          c.fillRect(0, 64, 8, 64);
        }),
        glazing: canvasMap(64, 8, (c) => {
          c.fillStyle = "#ffffff";
          c.fillRect(0, 0, 64, 8);
          c.fillStyle = "#656565";
          c.fillRect(0, 0, 6, 8);
          c.fillRect(58, 0, 6, 8);
        }),
      };
      return Object.fromEntries(names.map((name) => {
        if (tower[name]) return [name, {
          color: tower[name], roughness: { glazing: 0.16, elevator: 0.22 }[name] ?? 0.81,
          png: patterns[name]?.image.toDataURL(),
        }];
        const m = surface(name);
        // the city normalizes these colours by its concrete scan's mean.
        // restore the mean instead of shipping a third-party image.
        const color = m.color.toArray();
        if (["stone", "concrete", "limestone"].includes(name)) {
          [0.181, 0.171, 0.126].forEach((mean, i) => color[i] *= mean);
        }
        return [name, {
          color, metalness: m.metalness, roughness: m.roughness,
          alpha: m.alphaTest, png: m.map?.image.toDataURL(),
          emissive: m.emissive.multiplyScalar(m.emissiveIntensity).toArray(),
          lit: !!m.emissiveMap,
        }];
      }));
    }, { source: await bundle.outputs[0].text(), names });
  } finally {
    await browser.close();
  }
}

export async function applyMaterials(doc, styles) {
  const root = doc.getRoot();
  const textures = new Map();
  for (const mat of root.listMaterials()) {
    const name = mat.getName();
    const style = styles[name];
    mat.setDoubleSided(true).setBaseColorFactor([...style.color, 1])
      .setRoughnessFactor(style.roughness).setMetallicFactor(style.metalness ?? 0)
      .setEmissiveFactor(style.emissive ?? [0, 0, 0]);
    if (style.alpha) mat.setAlphaMode("MASK").setAlphaCutoff(style.alpha);
    if (style.png) {
      let image = textures.get(style.png);
      if (!image) {
        const pixels = sharp(Buffer.from(style.png.split(",")[1], "base64"));
        // only the first row of the four-bank atlas belongs to this building.
        if (name === "officeSigns") pixels.extract({ left: 0, top: 0, width: 384, height: 128 });
        const data = await pixels.png({ compressionLevel: 9 }).toBuffer();
        image = doc.createTexture(name).setImage(data).setMimeType("image/png");
        textures.set(style.png, image);
      }
      mat.setBaseColorTexture(image);
      if (style.lit) mat.setEmissiveTexture(image);
    }
  }
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const uv = prim.getAttribute("TEXCOORD_0");
      if (mat.getName() === "officeSigns") {
        const values = uv.getArray();
        for (let i = 1; i < values.length; i += 2) values[i] *= 4;
      }
      if (!mat.getBaseColorTexture()) prim.setAttribute("TEXCOORD_0", null);
    }
  }
  for (const accessor of root.listAccessors()) {
    if (accessor.listParents().every(p => p === root)) accessor.dispose();
  }
}
