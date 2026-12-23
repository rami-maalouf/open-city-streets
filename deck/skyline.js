// dimensions are in the 16 by 24 pixel cells of the night lighting atlas.
// share the openings so the lights never spill onto opaque cladding.
export const offices = {
  firstCanadian: { frame: "#faf9f3", glass: "#283344", side: 0.25, top: 7, end: 17, metalness: 0.12 },
  scotiaPlaza: { frame: "#96392f", glass: "#381d2a", side: 2.8, top: 4, end: 19, metalness: 0.16, light: 0xffdec4 },
  tdCentre: { frame: "#101317", glass: "#25303c", side: 0.9, top: 4, end: 22, metalness: 0.44 },
  commerceWest: { frame: "#c5c6be", glass: "#344556", side: 0.55, top: 6, end: 20, metalness: 0.38 },
  royalBank: { frame: "#664324", glass: "#6a4a20", side: 0.45, top: 1, end: 23, metalness: 0.67, light: 0xffc666 },
  brookfield: { frame: "#aba298", glass: "#315566", side: 1.6, top: 4, end: 20, metalness: 0.28 },
};

function curtain(ctx, style, random) {
  const { frame, glass, side, top, end } = style;
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, 128, 192);
  for (let x = 0; x < 128; x += 16) {
    for (let y = 0; y < 192; y += 24) {
      const left = x + side, width = 16 - 2 * side, height = end - top;
      ctx.fillStyle = "#17142127";
      ctx.fillRect(x, y, 16, 0.35);
      ctx.fillRect(x, y, 0.25, 24);
      ctx.fillStyle = glass;
      ctx.fillRect(left, y + top, width, height);
      // neighbouring panes catch slightly different reflections and blinds.
      ctx.fillStyle = random() < 0.5 ? "#040e2260" : "#dfedff50";
      ctx.globalAlpha = 0.12 + random() * 0.54;
      ctx.fillRect(left, y + top, width, height);
      if (random() < 0.28) {
        ctx.fillStyle = "#efe4c288";
        ctx.fillRect(left, y + top, width, height * random() * 0.76);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#16151b8c";
      ctx.fillRect(left, y + top, width, 0.65);
      ctx.fillRect(x + 7.85, y + top, 0.3, height);
      ctx.fillStyle = "#ffffff42";
      ctx.fillRect(left, y + end - 0.35, width, 0.35);
    }
  }
}

function lettering(ctx) {
  // plain lettering on the four crown panels from scene/skyline.py.
  for (const [i, [text, background, ink]] of [
    ["BMO", "#f6f6f2", "#005198"],
    ["TD", "#008946", "#ffffff"],
    ["CIBC", "#9b1534", "#ffffff"],
    ["Scotia", "#ac1821", "#ffffff"],
  ].entries()) {
    ctx.fillStyle = background;
    ctx.fillRect(0, i * 128, 384, 128);
    ctx.fillStyle = ink;
    ctx.font = "bold 108px Arial";
    ctx.textAlign = "center";
    ctx.fillText(text, 192, i * 128 + 101, 344);
  }
}

export function skylineMaterials(canvasMap, randomStream) {
  const signs = canvasMap(384, 512, lettering);
  const result = {
    blackSteel: { color: 0x10141a, metalness: 0.48, roughness: 0.37 },
    stainless: { color: 0xcacac4, metalness: 0.48, roughness: 0.3 },
    redGranite: { color: 0x872f29, roughness: 0.42, emissive: 0x380b04 },
    gilt: { color: 0xeaa637, metalness: 0.73, roughness: 0.25, emissive: 0x3c2306 },
    officeSigns: { map: signs, emissiveMap: signs, emissive: 0xffffff, emissiveIntensity: 0.22 },
  };
  for (const [name, style] of Object.entries(offices)) {
    const map = canvasMap(384, 576, (ctx) => {
      ctx.scale(3, 3);
      curtain(ctx, style, randomStream(118 + name.charCodeAt(0)));
    });
    result[name] = { map, metalness: style.metalness, roughness: 0.23, envMapIntensity: 1.14 };
  }
  return result;
}
