// compare a normal powered corner against the same corner with rear lock.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
const browser = await chromium.launch({ headless: process.env.HEADED !== "1", channel: "chromium" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name) => {
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 90 });
  };
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".events").waitFor();
  await page.locator(".loading").waitFor({ state: "detached" });
  // sample the view that becomes the picture, excluding mirrors: only its target keeps its depth.
  const chase = await page.evaluateHandle(async () => {
    const { Scene } = await import("/deck/three.js");
    const previous = Scene.prototype.onAfterRender;
    const view = {};
    Scene.prototype.onAfterRender = function (renderer, scene, camera, ...args) {
      if (renderer.domElement.matches(".road-view > canvas") && renderer.getRenderTarget()?.depthTexture) {
        const m = camera.matrixWorld.elements;
        view.pan = Math.atan2(-m[8], m[10]);
        view.roll = camera.rotation.z;
      }
      previous.call(this, renderer, scene, camera, ...args);
    };
    return view;
  });
  const snapshot = () =>
    page.evaluate((view) => ({
      pose: document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number),
      ticks: Number(document.querySelector("[data-testid=ticks]").textContent),
      ...view,
    }), chase);
  const tick = async (t) =>
    page.waitForFunction((t) => Number(document.querySelector("[data-testid=ticks]").textContent) >= t, t, {
      timeout: 3000,
    });
  const metrics = [];
  for (const [name, kph, lock] of [
    ["slow", 14, false],
    ["corner", 45, false],
    ["handbrake", 45, true],
  ]) {
    await page.getByTestId("restart").click();
    await page.waitForFunction(() => document.querySelector("[data-testid=speed]").textContent === "0");
    await page.waitForTimeout(350);
    await page.keyboard.down("w");
    await page.waitForFunction(
      (n) => Number(document.querySelector("[data-testid=speed]").textContent) >= n,
      kph,
    );
    const t = (await snapshot()).ticks;
    if (lock) await page.keyboard.down("Space");
    await page.keyboard.down("a");
    await tick(t + 30);
    const { pose: p, pan, roll } = await snapshot();
    await page.keyboard.up("a");
    if (lock) await page.keyboard.up("Space");
    await page.keyboard.up("w");
    await shot("turn-" + name);
    await tick(t + 64);
    const { pose: q, pan: exit } = await snapshot();
    metrics.push({
      name,
      kmh: Math.round(p[7] * 3.6),
      steer: p[8],
      throttle: p[13],
      slip: p[9],
      impact: p[10],
      recovered: q[9],
      endImpact: q[10],
      lag: pan - p[2],
      settled: exit - q[2],
      roll,
    });
    console.log(metrics.at(-1));
  }
  assert.deepEqual(errors, []);
  const [slow, corner, handbrake] = metrics;
  assert.ok(slow.slip < 0.1);
  assert.ok(corner.slip > 0.2 && corner.slip < 0.6 && corner.impact === 0);
  assert.ok(corner.recovered < 0.09);
  // on a left turn the car reaches a more negative heading first.
  assert.ok(corner.lag > 0 && corner.lag < 0.16);
  assert.ok(Math.abs(corner.settled) < 0.035);
  assert.ok(Math.abs(corner.roll) < 0.001);
  // the tyres of a fast corner at full power speak up too, and a locked wheel still says clearly more.
  assert.ok(handbrake.slip > corner.slip + 0.15);
} finally {
  await browser.close();
}
