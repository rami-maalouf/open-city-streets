// artwork is generated once for all the toronto docks, vessels and marquees.
function signs(ctx) {
  const names = [
    ["Jack Layton Ferry Terminal", "#183451", "#fffbee"],
    ["CENTRE  ISLAND", "#076278", "#ffffff"],
    ["WARD’S  ISLAND", "#07518c", "#ffffff"],
    ["HANLAN’S  POINT", "#284670", "#ffffff"],
    ["SAM   McBRIDE", "#f5f4ec", "#142838"],
    ["THOMAS   RENNIE", "#f5f4ec", "#142838"],
    ["THE POWER PLANT", "#ce1622", "#ffffff"],
    ["Harbourfront Centre", "#102234", "#ffffff"],
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  names.forEach(([title, background, colour], i) => {
    ctx.fillStyle = background;
    ctx.fillRect(0, i * 128, 1024, 128);
    ctx.fillStyle = colour;
    ctx.font = (i === 0 ? "500 92" : "bold 91") + "px Arial, sans-serif";
    ctx.fillText(title, 512, i * 128 + 67, 968);
  });
}

function ripples(ctx, size, random) {
  // form a wind-stretched wave field at three scales. take its gradient
  // across the wrapped edges so the reflection has no visible tile seams.
  const heights = new Float32Array(size * size);
  for (const [w, h, strength] of [
    [16, 33, 12],
    [35, 74, 10],
    [67, 163, 8],
  ]) {
    const noise = Float32Array.from({ length: w * h }, () => random() - 0.5);
    for (let j = 0; j < size; j++) {
      const y = (j * h) / size,
        v = Math.floor(y),
        a = v * w,
        b = ((v + 1) % h) * w;
      for (let i = 0; i < size; i++) {
        const x = (i * w) / size,
          u = Math.floor(x),
          next = (u + 1) % w;
        const top = noise[a + u] + (noise[a + next] - noise[a + u]) * (x - u);
        const bottom = noise[b + u] + (noise[b + next] - noise[b + u]) * (x - u);
        heights[j * size + i] += strength * (top + (bottom - top) * (y - v));
      }
    }
  }
  const pixels = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = (j * size + i) * 4;
      pixels.data[k] =
        128 + (heights[j * size + ((i + 1) % size)] - heights[j * size + ((i + size - 1) % size)]) * 5;
      pixels.data[k + 1] =
        128 + (heights[((j + 1) % size) * size + i] - heights[((j + size - 1) % size) * size + i]) * 5;
      pixels.data[k + 2] = 254;
      pixels.data[k + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
}

export function waterfrontMaterials(canvasMap, randomStream) {
  const panels = canvasMap(1024, 1024, signs);
  const wave = canvasMap(256, 256, (ctx, size) => ripples(ctx, size, randomStream(3009)));
  wave.colorSpace = "";
  wave.repeat.set(0.094, 0.125);
  const grains = canvasMap(256, 256, (ctx, w, h) => {
    const pixels = ctx.createImageData(w, h);
    const rand = randomStream(4407);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const delta = rand() * 44 - 22;
      pixels.data[i] = 215 + delta;
      pixels.data[i + 1] = 187 + delta;
      pixels.data[i + 2] = 145 + delta;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
  });
  const shadow = canvasMap(128, 128, (ctx) => {
    const shade = ctx.createRadialGradient(64, 64, 4, 64, 64, 63);
    shade.addColorStop(0, "#05151be8");
    shade.addColorStop(0.62, "#05151b99");
    shade.addColorStop(1, "#05151b00");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 128, 128);
  });
  return {
    lake: {
      color: 0x1b4450,
      normalMap: wave,
      roughness: 0.22,
      metalness: 0,
      onBeforeRender() {
        const seconds = performance.now() * 0.001;
        wave.offset.set(seconds * 0.003, seconds * 0.0045);
      },
    },
    harbourPanels: {
      map: panels,
      emissiveMap: panels,
      emissive: 0xfff4d3,
      emissiveIntensity: 0.46,
    },
    beach: { map: grains, roughness: 0.98 },
    parasolPink: { color: 0xff78ad, emissive: 0xfa3376, emissiveIntensity: 0.11 },
    parasolYellow: { color: 0xffb017, emissive: 0xff7605, emissiveIntensity: 0.08 },
    boatShadow: { map: shadow, transparent: true, depthWrite: false },
  };
}
