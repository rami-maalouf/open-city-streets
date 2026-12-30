// photograph the current toronto build without changing the in-game camera.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { place } from "../deck/location.js";

// each shot has a local hour, eye and aim in world metres, and vertical field of view.
const shots = {
  bremner: [20.55, [395, 167, -240], [-204, 209, -425], 66],
  yonge: [21.28, [-1694, 2.85, -873], [-1736, 14, -874], 52],
  "city-hall": [14.2, [-1254, 2.2, -648], [-1310, 12, -644], 55],
  harbourfront: [17.65, [378, 13, -566], [208, 15, -602], 35],
  drift: [19.25, [-1086, 3, -2567], [-1042, 5, -2581], 56],
  front: [20.93, [-560, 3, -852], [-516, 10.25, -876], 39],
  kensington: [16.3, [-1561, 2.3, 849], [-1578, 1.35, 863], 41],
  "st-george": [15.6, [-2344, 2.5, 321], [-2426, 16, 324], 38],
  tmu: [15, [-1833, 2, -820], [-1874, 14, -838], 50],
};

const base = new URL(Bun.argv[2] || "http://127.0.0.1:8765/");
const folder = Bun.argv[3] || join(import.meta.dir, "public/media/starts");
const browser = await chromium.launch({ channel: "chromium" });
const photos = new Map();
try {
  const page = await browser.newPage({ viewport: { width: 672, height: 350 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  // keep the normal rig for the cars, animation and lighting. only the photographer's
  // viewpoint differs from the player's, in this browser context alone.
  await page.route("**/deck/camera.js", route => route.fulfill({
    contentType: "text/javascript",
    body: `
      import { createCameraRig as original } from "./camera.js?game";
      export function createCameraRig(scene, camera, ...args) {
        const rig = original(scene, camera, ...args);
        const update = rig.update;
        rig.update = (...frame) => {
          const moving = update(...frame);
          const [, eye, aim, lens] = window.previewShot;
          camera.position.set(...eye);
          camera.lookAt(...aim);
          camera.fov = lens;
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld();
          window.previewFramed = true;
          return moving;
        };
        return rig;
      }`,
  }));
  await page.addInitScript(({ shots, key }) => {
    const id = new URLSearchParams(location.search).get("start") || "bremner";
    window.previewShot = shots[id];
    localStorage.setItem(key + "/v1/clock", JSON.stringify({ mode: "fixed", hour: shots[id][0] }));
    localStorage.setItem(key + ":garage:1", JSON.stringify({ vehicle: "gt", paint: id === "kensington" ? { gt: "#ffca28" } : {} }));
  }, { shots, key: place.key });
  for (const { id } of place.spawns) {
    const name = id || "bremner";
    assert(shots[name], "missing camera for " + name);
    const url = new URL(base);
    if (id) url.searchParams.set("start", id);
    await page.goto(url.href);
    await page.waitForFunction(() => {
      const view = document.querySelector(".road-view");
      return view?.dataset.camera && !view.querySelector(".loading") &&
        +view.dataset.sceneryTiles > 0 && +view.dataset.sceneryPending === 0;
    }, null, { timeout: 90000 });
    assert.equal(await page.locator(".road-view").getAttribute("data-scenery-errors"), "0");
    assert(await page.evaluate(() => window.previewFramed), "camera was not positioned for " + name);
    const hide = page.getByLabel("Hide the Open in native link");
    if (await hide.isVisible()) await hide.click();
    await page.getByTestId("world").focus();
    await page.keyboard.press("h");
    await page.locator("[data-clean]").waitFor({ state: "attached" });
    // the picker credits the map once, outside the responsive image crop.
    await page.addStyleTag({ content: ".road-view > a { visibility: hidden }" });
    await page.waitForTimeout(1500);
    assert.deepEqual(errors, []);
    photos.set(name, await page.screenshot({ type: "jpeg", quality: 91, scale: "css" }));
    console.log(name, photos.get(name).length, "bytes");
  }
} finally {
  await browser.close();
}
for (const [name, photo] of photos) await Bun.write(join(folder, name + ".jpg"), photo);
