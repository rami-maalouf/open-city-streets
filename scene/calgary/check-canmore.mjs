// drive over the edge of the city's map into the bow valley and back, then stop along the whole
// highway to canmore and back, twice. nothing may load, jump, move or grow.
// usage: bun scene/calgary/check-canmore.mjs [url of the city]     SHOTS=<folder> keeps pictures
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import sharp from "sharp";

const zipped = await Bun.file(join(import.meta.dir, "region/world.json.gz")).bytes();
const { roads, valley } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(zipped)));
const [, edge, , end] = valley.bounds;
// long straights of the two roads of the highway. a car stands in the right lane of each.
const straights = { west: [], east: [] };
for (const [name, , layer, , path] of roads)
  for (let k = 0; name === "Trans-Canada Highway" && !layer && k + 3 < path.length; k += 2) {
    const [x, z, u, v] = path.slice(k, k + 4),
      long = Math.hypot(u - x, v - z),
      [a, b] = [(u - x) / long, (v - z) / long];
    if (long > 90 && Math.abs(b) > 0.5)
      straights[b > 0 ? "west" : "east"].push([(x + u) / 2 - b * 1.8, (z + v) / 2 + a * 1.8, Math.atan2(a, -b)]);
  }
const at = (way, place) => straights[way].reduce((best, s) => (Math.abs(s[1] - place) < Math.abs(best[1] - place) ? s : best));

const browser = await chromium.launch({
  args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--enable-precise-memory-info"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => r.status() >= 400 && errors.push(r.url()));

async function travel([x, z, heading]) {
  await page.evaluate((go) => drive.journey("drive", ...go), [x, z, heading]);
  await page.waitForFunction(
    ([x, z]) => {
      const pose = document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
      return Math.hypot(pose[0] - x, pose[1] - z) < 5 && !document.querySelector(".loading:not([hidden])");
    },
    [x, z],
  );
  // the ground, the houses and the trees of a new place arrive in a few waves.
  await page.waitForTimeout(1600);
}
async function shot(name) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), type: "jpeg", quality: 90 });
}

try {
  await page.goto(process.argv[2] || "http://127.0.0.1:8815/");
  await page.locator(".journey-open").waitFor({ timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
  await page.getByTestId("world").focus();
  await page.evaluate(async () => {
    const { Scene } = await import("/deck/three.js");
    const { journey } = await import("/deck/drive-controls.js");
    const log = (window.drive = { frames: [], journey });
    const { onAfterRender } = Scene.prototype;
    Scene.prototype.onAfterRender = function (renderer, scene, camera, ...rest) {
      onAfterRender.call(this, renderer, scene, camera, ...rest);
      const car = scene.getObjectByName("player-car");
      if (!car) return;
      const { x, y, z } = car.position;
      Object.assign(log, { scene, renderer });
      const last = log.frames.at(-1),
        now = performance.now();
      if (last?.x === x && last.z === z) return;
      log.frames.push({ now, x, y, z, loading: !!document.querySelector(".loading:not([hidden])") });
    };
    // everything that stands beside the road: the houses, the lamps, the trees and the stones.
    log.standing = () => {
      const places = new Set(),
        { x, z } = log.frames.at(-1);
      scene: log.scene.traverse((mesh) => {
        if (!mesh.isInstancedMesh || !mesh.visible) return;
        const m = mesh.instanceMatrix.array;
        for (let k = 12; k < mesh.count * 16; k += 16)
          if (Math.hypot(m[k] - x, m[k + 2] - z) < 160) places.add(`${m[k].toFixed(1)} ${m[k + 2].toFixed(1)}`);
      });
      return [...places];
    };
  });

  for (const [way, sign] of [["west", 1], ["east", -1]]) {
    const start = at(way, edge - 330 * sign);
    await travel(start);
    await page.evaluate(() => (drive.frames.length = 0));
    await page.keyboard.down("w");
    const near = (z) => page.waitForFunction(([z, sign]) => (drive.frames.at(-1)?.z - z) * sign > 0, [z, sign], { timeout: 60000, polling: "raf" });
    await near(edge - 40 * sign);
    const before = await page.screenshot();
    await near(edge + 40 * sign);
    const after = await page.screenshot();
    if (process.env.SHOTS) for (const [name, picture] of [["before", before], ["after", after]]) await Bun.write(join(process.env.SHOTS, `edge-${way}-${name}.png`), picture);
    await near(edge + 200 * sign);
    await page.keyboard.up("w");
    const frames = await page.evaluate(() => drive.frames);
    let steepest = 0,
      longest = 0;
    for (const [k, b] of frames.entries()) {
      const a = frames[k - 1];
      assert.ok(!b.loading, "a loading screen on the road");
      if (!a) continue;
      steepest = Math.max(steepest, Math.abs(b.y - a.y) - 0.09 * Math.hypot(b.x - a.x, b.z - a.z));
      longest = Math.max(longest, b.now - a.now);
    }
    assert.ok(steepest < 0.03, `the road jumps by ${steepest} m`);
    // the mountains stand above the road in the middle of the picture. eighty metres change them by less than a pixel.
    const strip = (picture) => sharp(picture).extract({ left: 240, top: 250, width: 800, height: 70 }).greyscale().raw().toBuffer();
    const [a, b] = await Promise.all([before, after].map(strip));
    const changed = a.reduce((sum, v, k) => sum + (Math.abs(v - b[k]) > 24), 0) / a.length;
    console.log(way, "over the edge:", frames.length, "frames, the longest", longest.toFixed(0), "ms, the largest step", steepest.toFixed(3), "m, skyline changed", (100 * changed).toFixed(1), "%");
    assert.ok(changed < 0.06, "the skyline changes at the edge");
  }

  const session = await page.context().newCDPSession(page);
  const stops = [...Array(15).keys()].map((k) => 11000 + 6000 * k).filter((z) => z < end),
    seen = new Map(),
    laps = [];
  for (let lap = 0; lap < 2; lap++) {
    const most = { heap: 0, geometries: 0, textures: 0 };
    for (const [way, order] of [["west", stops], ["east", stops.toReversed()]])
      for (const z of order) {
        const place = at(way, z),
          key = way + z;
        await travel(place);
        const standing = await page.evaluate(() => drive.standing());
        if (!lap) {
          seen.set(key, standing);
          await shot(`canmore-${way}-${Math.round(place[1] / 1000)}`);
        } else {
          const now = new Set(standing),
            first = seen.get(key),
            stayed = first.filter((p) => now.has(p)).length / Math.max(1, first.length);
          assert.ok(stayed > 0.85, `${key}: only ${Math.round(100 * stayed)}% of ${first.length} things stand where they stood`);
        }
        await session.send("HeapProfiler.collectGarbage");
        const used = await page.evaluate(() => ({ heap: performance.memory.usedJSHeapSize / 1e6, ...drive.renderer.info.memory }));
        for (const key in most) most[key] = Math.max(most[key], used[key]);
      }
    laps.push(most);
    console.log("lap", lap + 1, "at most", most.heap.toFixed(0), "MB,", most.geometries, "geometries,", most.textures, "textures");
  }
  for (const key in laps[0]) assert.ok(laps[1][key] < laps[0][key] * 1.06 + 4, `${key} grows from lap to lap`);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
