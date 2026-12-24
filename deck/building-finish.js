// scene/build.py offsets each building's texture by whole repeats of 64 tiles.
// the image is unchanged, and the shader can read back a number per building.
// zero is a wall without a number: keep its authored colour.
//
// every corner of a triangle works out the same tint, so pass it on as an ordinary
// varying. a flat one looks the same but costs far more on apple's gpus: they read
// it from the other end of a triangle than webgl does, so the browser rewrites the
// indices of the whole draw to swap them.
export const lot = `
  float lot = floor((uv.x + 32.) / 64.);
  vec3 lotSeed = fract(sin(lot * vec3(12.9898, 78.233, 37.719)) * 4375.85);
`;

// the coolest and the warmest colour a wall takes. they are uniforms, so that every
// kind of glazed wall runs the same shader: each one more adds to the loading time.
const tints = {
  facade: [[0.76, 0.93, 1.12], [1.02, 0.92, 0.8]],
  sand: [[0.93, 0.97, 1.01], [1.1, 0.94, 0.76]],
};
tints.slate = tints.facade;
tints.balcony = tints.sand;
export const wallTints = (name) =>
  tints[name] && { coolTint: { value: tints[name][0] }, warmTint: { value: tints[name][1] } };
export const glazedTint =
  "lot < .5 ? vec3(1.) : mix(coolTint,warmTint,lotSeed.x*lotSeed.x) * mix(.66,1.22,lotSeed.y)";
// red and brown brick, a few yellow terraces and some painted fronts.
export const brickTint = `lot < .5 ? vec3(1.) : lotSeed.x < .62 ? mix(vec3(.62,.62,.64),vec3(.98,.98,.98),lotSeed.y)
  : lotSeed.x < .84 ? mix(vec3(.92,1.20,1.12),vec3(1.12,1.55,1.50),lotSeed.y)
  : mix(vec3(.42,.68,.84),vec3(1.05,1.72,2.10),lotSeed.y)`;

// eight bays by four floors of brick, with a sash window in each bay.
export function brickFront(canvasMap, randomStream, mobile) {
  const random = randomStream(2281);
  const scale = mobile ? 0.5 : 1;
  return canvasMap(1024 * scale, 512 * scale, (c) => {
    c.scale(scale, scale);
    c.fillStyle = "#7f5a4c";
    c.fillRect(0, 0, 1024, 512);
    for (let y = 0; y < 512; y += 5) {
      for (let x = -((y / 5) % 2) * 6; x < 1024; x += 12) {
        const shade = random();
        c.fillStyle = shade < 0.5 ? `rgb(76 38 28 / ${0.34 * shade})` : `rgb(205 142 112 / ${0.3 * (shade - 0.5)})`;
        c.fillRect(x, y, 11, 4);
      }
      c.fillStyle = "#5a3c3452";
      c.fillRect(0, y + 4, 1024, 1);
    }
    for (let y = 0; y < 512; y += 128)
      for (let x = 0; x < 1024; x += 128) {
        const left = x + 41, top = y + 27;
        // stone lintel and sill, then the shadow inside the reveal.
        c.fillStyle = "#b9b4aa";
        c.fillRect(left - 6, top - 10, 58, 10);
        c.fillRect(left - 6, top + 74, 58, 6);
        c.fillStyle = "#4b3028";
        c.fillRect(left - 6, top + 80, 58, 3);
        c.fillStyle = "#1c2226";
        c.fillRect(left, top, 46, 74);
        const pane = c.createLinearGradient(0, top, 0, top + 74);
        const grey = random() * 26;
        pane.addColorStop(0, `rgb(${28 + grey} ${42 + grey} ${53 + grey})`);
        pane.addColorStop(1, `rgb(${70 + grey} ${88 + grey} ${100 + grey})`);
        c.fillStyle = pane;
        c.fillRect(left + 4, top + 6, 38, 64);
        if (random() < 0.5) {
          c.fillStyle = "#c4c6c2b0";
          c.fillRect(left + 4, top + 6, 38, 10 + random() * 34);
        }
        c.fillStyle = "#d3d5d2";
        c.fillRect(left + 4, top + 37, 38, 4);
        c.fillRect(left + 2, top + 4, 2, 68);
        c.fillRect(left + 42, top + 4, 2, 68);
      }
  });
}

// 32 metres of flat roof: rolled membrane, gravel, patches, ponding and hatches.
export function flatRoof(canvasMap, randomStream, mobile) {
  const random = randomStream(911);
  const scale = mobile ? 0.5 : 1;
  return canvasMap(1024 * scale, 1024 * scale, (c) => {
    c.scale(scale, scale);
    c.fillStyle = "#a09e99";
    c.fillRect(0, 0, 1024, 1024);
    for (let x = 0; x < 1024; x += 64) {
      const tone = random();
      c.fillStyle = tone < 0.5 ? `rgb(60 58 56 / ${0.2 * tone})` : `rgb(232 230 224 / ${0.22 * (tone - 0.5)})`;
      c.fillRect(x, 0, 64, 1024);
      c.fillStyle = "#4a48453d";
      c.fillRect(x, 0, 2, 1024);
      const joint = random() * 1024;
      c.fillRect(x, joint, 64, 2);
    }
    for (let i = 0; i < 26; i++) {
      const x = 80 + random() * 864, y = 80 + random() * 864, r = 24 + random() * 56;
      const stain = c.createRadialGradient(x, y, r * 0.2, x, y, r);
      stain.addColorStop(0, random() < 0.6 ? "#4541393a" : "#dedbd338");
      stain.addColorStop(1, "#80808000");
      c.fillStyle = stain;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 11; i++) {
      c.fillStyle = random() < 0.5 ? "#6d6a6566" : "#c9c7c166";
      c.fillRect(random() * 900, random() * 900, 20 + random() * 90, 20 + random() * 90);
    }
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = random() < 0.5 ? "#3b393630" : "#f1eee72e";
      c.fillRect(random() * 1024, random() * 1024, 2, 2);
    }
    // drains, vent pipes and access hatches are small enough to survive a roof edge.
    for (let i = 0; i < 16; i++) {
      const x = 40 + random() * 940, y = 40 + random() * 940, hatch = random() < 0.4;
      const size = hatch ? 30 : 9;
      c.fillStyle = "#3d3b3870";
      c.fillRect(x - 3, y - 3, size + 8, size + 8);
      c.fillStyle = hatch ? "#d6d7d5" : "#6b6965";
      c.fillRect(x, y, size, size);
    }
  });
}

// membrane, gravel and tar on the blocks. houses use a second range of numbers.
export function roofTones(shader) {
  shader.vertexShader = "varying vec3 roofTone;\n" + shader.vertexShader.replace(
    "#include <uv_vertex>",
    `#include <uv_vertex>
    ${lot}
    vMapUv.x -= lot * 64.;
    roofTone = lot > 15.5 ? mix(vec3(.24,.22,.215),vec3(.52,.43,.37),lotSeed.x*lotSeed.y)
      : lotSeed.x < .26 ? mix(vec3(1.12,1.13,1.15),vec3(1.5,1.5,1.48),lotSeed.y)
      : lotSeed.x < .78 ? mix(vec3(.66,.65,.63),vec3(1.12,1.07,.98),lotSeed.y)
      : vec3(.30,.31,.33) * mix(.8,1.4,lotSeed.y);
    `,
  );
  shader.fragmentShader = "varying vec3 roofTone;\n" + shader.fragmentShader.replace(
    "#include <map_fragment>",
    "#include <map_fragment>\n diffuseColor.rgb *= roofTone;",
  );
}
