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
    for (const { id, paint, fixedLivery } of cars) {
      const asset = await carLoader().loadAsync("/characters/" + id + ".glb");
      const car = motor(asset.scene, null, null, fixedLivery);
      car.paint.color.set(fixedLivery ? "#ffffff" : paint);
      scene.add(car.body, ...car.wheels);
      scene.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(car.body);
      for (const wheel of car.wheels) bounds.union(new T.Box3().setFromObject(wheel));
      const centre = bounds.getCenter(new T.Vector3());
      const direction = new T.Vector3(4.4, 1.44, 5.96).normalize();
      let distance = Math.max(1, bounds.getSize(new T.Vector3()).length());
      for (let attempt = 0; attempt < 6; attempt++) {
        camera.position.copy(centre).addScaledVector(direction, distance);
        camera.lookAt(centre);
        camera.updateMatrixWorld();
        const { min, max } = bounds;
        let extent = 0;
        for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
          const point = new T.Vector3(x, y, z).project(camera);
          extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y));
        }
        distance *= extent / 0.82;
      }
      camera.position.copy(centre).addScaledVector(direction, distance);
      camera.lookAt(centre);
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
