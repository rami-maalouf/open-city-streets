// render transparent garage thumbnails with the game's loader and materials.
import { join } from "node:path";
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { characters } from "../../deck/vehicle-options.js";

if (!characters.length) process.exit(0);
const deck = join(import.meta.dir, "../../deck");
const browser = await chromium.launch({ channel: "chromium", headless: true });
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html>" });
    if (path === "/favicon.ico") return route.fulfill({ status: 204 });
    return route.fulfill({ path: join(deck, path) });
  });
  await page.goto("http://garage.test/");
  const portraits = await page.evaluate(async (cars) => {
    const T = await import("/three.js");
    const { carLoader, motor } = await import("/vector.js");
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(288, 192);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const scene = new T.Scene();
    scene.environment = await new T.HDRLoader().loadAsync("/materials/urban_street_01_hdri.hdr");
    scene.environment.mapping = T.EquirectangularReflectionMapping;
    const camera = new T.PerspectiveCamera(26, 1.5, 0.1, 40);
    const sun = new T.DirectionalLight(0xffeddf, 3.5);
    sun.position.set(3, 6, 3);
    scene.add(sun, new T.HemisphereLight(0xe9f5ff, 0x998684, 0.8));
    const result = {};
    for (const { id, paint } of cars) {
      const asset = await carLoader().loadAsync("/characters/" + id + ".glb");
      const car = motor(asset.scene);
      car.paint.color.set(paint);
      scene.add(car.body, ...car.wheels);
      let top = 0;
      car.body.traverse((part) => {
        if (!part.geometry) return;
        part.geometry.computeBoundingBox();
        top = Math.max(top, part.geometry.boundingBox.max.y);
      });
      const centre = top / 2;
      camera.position.set(4.4, centre + 1.44, 5.96);
      camera.lookAt(0, centre, 0.47);
      renderer.render(scene, camera);
      const image = renderer.domElement.toDataURL("image/webp", 0.92);
      if (!image.startsWith("data:image/webp;base64,")) throw Error("webp unavailable");
      result[id] = image.split(",")[1];
      scene.remove(car.body, ...car.wheels);
    }
    return result;
  }, characters);
  for (const [name, data] of Object.entries(portraits))
    await Bun.write(join(deck, "characters", name + ".webp"), Buffer.from(data, "base64"));
} finally {
  await browser.close();
}
