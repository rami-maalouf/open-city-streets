// drive into the rear quarter of noah's car at the start of bremner breakaway.
// only the keyboard drives. the render hook observes separation at the displayed poses.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({ headless: true, channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.waitForSelector(".road-view .events");
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.getByTestId("world").focus();
  await page.keyboard.press("m");
  await page.locator(".series-panel [data-event=bremner]").click();
  await page.locator(".play-event").click();
  await page.waitForSelector(".timing[data-phase=ready]");
  await page.evaluate(async () => {
    const { Scene } = await import("/deck/three.js");
    const original = Scene.prototype.onAfterRender;
    const rows = (window.contactFrames = []);
    const ticks = document.querySelector("[data-testid=ticks]");
    const pose = document.querySelector("[data-testid=city-pose]");
    let rival;
    Scene.prototype.onAfterRender = function (renderer, ...args) {
      original.call(this, renderer, ...args);
      if (!renderer.getRenderTarget()?.depthTexture || rows.at(-1)?.tick === Number(ticks.textContent)) return;
      rival ??= this.getObjectByName("rival-noah");
      if (!rival?.visible) return;
      const [x, z, , , , , , speed, , , impact] = pose.textContent.split(",").map(Number);
      const gap = Math.hypot(rival.position.x - x, rival.position.z - z);
      rows.push({ tick: Number(ticks.textContent), speed, impact, gap });
    };
  });
  await page.keyboard.down("w");
  await page.waitForSelector(".timing[data-phase=racing]");
  await page.waitForFunction(() => window.contactFrames.at(-1)?.speed >= 2.45);
  const start = await page.evaluate(() => window.contactFrames.at(-1).tick);
  const tick = (n) => page.waitForFunction((t) => window.contactFrames.at(-1)?.tick >= t, start + n);
  await page.keyboard.down("a");
  await tick(19);
  await page.keyboard.up("a");
  await tick(30);
  await page.keyboard.down("d");
  await tick(45);
  await page.keyboard.up("d");
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "strike.jpg"), quality: 93 });
  await tick(120);
  await page.keyboard.up("w");
  const rows = await page.evaluate(() => window.contactFrames);
  const hit = rows.findIndex((r) => r.impact > 0.04);
  const closest = Math.min(...rows.map((r) => r.gap));
  assert.ok(hit > 0 && rows[hit].gap < 5.6, "a real rival contact must register");
  const entry = Math.max(...rows.slice(0, hit).map((r) => r.speed));
  const exit = Math.min(...rows.slice(hit, hit + 4).map((r) => r.speed));
  console.log({ closest, entry, exit });
  assert.ok(exit < entry - 0.4, "continued throttle cannot hide a rear impact");
  assert.ok(closest > 4.35, "the Porsche cannot drive through the rival");
  assert.ok(rows.at(-1).speed > entry, "the driver can accelerate out of the contact");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
