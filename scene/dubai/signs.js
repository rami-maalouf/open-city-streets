import { burjGlass } from "./burj.js";
import { canvasMap } from "./surfaces.js";

export function citySigns(settings) {
  const glass = canvasMap(512, 512, (ctx) => {
    for (let x = 0; x < 512; x += 64) {
      const strip = ctx.createLinearGradient(x, 0, x + 64, 0);
      strip.addColorStop(0, "#a7b6be");
      strip.addColorStop(0.68, "#6f818b");
      strip.addColorStop(0.95, "#8799a3");
      strip.addColorStop(1, "#dce2e1");
      ctx.fillStyle = strip;
      ctx.fillRect(x, 0, 64, 512);
      for (let y = 0; y < 512; y += 128) {
        ctx.fillStyle = "#2b3841";
        ctx.fillRect(x, y, 64, 12);
        ctx.fillStyle = "#dadfdc";
        ctx.fillRect(x, y + 12, 64, 4);
        ctx.fillRect(x + 1, y, 4, 128);
      }
    }
  });
  settings.gulfglass = {
    map: glass,
    metalness: 0.6,
    roughness: 0.19,
    envMapIntensity: 1.65,
  };
  settings.burjglass = burjGlass;
  settings.datepalm = { color: 0x598545, roughness: 0.82 };
  settings.goldlight = { color: 0xffedc7, emissive: 0xffdba0, emissiveIntensity: 1.12 };
  const lettering = canvasMap(1536, 192, (ctx, w, h) => {
    ctx.fillStyle = "#312e2a";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffdea1";
    ctx.fillRect(0, 4, w, 3);
    ctx.fillRect(0, h - 7, w, 3);
    ctx.font = "500 122px Georgia";
    ctx.textAlign = "center";
    ctx.letterSpacing = "19px";
    ctx.fillText("DUBAI MALL", w / 2, 140, w - 100);
  });
  settings.mallgold = { map: lettering, emissive: 0xffeedb, emissiveIntensity: 1.4, emissiveMap: lettering };
  // the static nozzle mesh is in world coordinates. animate only its upward
  // travel on the gpu so a complete fountain performance stays one draw call.
  const clock = { value: 0 };
  settings.waterjet = {
    color: 0xc6f5ff,
    emissive: 0x75d8ff,
    emissiveIntensity: 0.88,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    onBeforeCompile(shader) {
      shader.uniforms.jetTime = clock;
      shader.vertexShader =
        "uniform float jetTime;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        float beat = 0.5 + 0.5 * sin(jetTime * 1.84 + position.z * 0.058 + position.x * 0.029);
        float pulse = 0.66 + 0.34 * cos(jetTime * 1.2 + position.z * 0.025);
        transformed.y *= 0.08 + 0.92 * beat * pulse;
      `,
        );
    },
    onBeforeRender() {
      clock.value = (performance.now() % 600000) / 1000;
    },
  };
}
