// a retired character must leave the driver's regular car, paint and purchases intact.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ headless: true, channel: "chromium", args: ["--mute-audio"] });
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 880 },
      hasTouch: mobile,
    });
    const downloads = [], errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (req) => {
      if (new URL(req.url()).pathname.includes("/characters/")) downloads.push(req.url());
    });
    await page.addInitScript(() => {
      localStorage.setItem("toronto-drive:garage:1", JSON.stringify({
        vehicle: "sedan", character: "pip", paint: { sedan: "#2852db" }, owned: true,
      }));
      localStorage.setItem("toronto-drive/v1/clock", JSON.stringify({ hour: 16, mode: "fixed" }));
    });
    await page.goto(url);
    await page.locator(".vehicle-choice").waitFor({ state: "attached", timeout: 60000 });
    await page.locator(".loading").waitFor({ state: "detached", timeout: 60000 });
    const selection = page.getByTestId("vehicle-input");
    assert.equal(await selection.inputValue(), "sedan,0");
    if (mobile) {
      await page.locator(".quick-menu").tap();
      await page.locator('[data-item="garage"]').tap();
    } else {
      await page.getByTestId("world").focus();
      await page.keyboard.press("v");
    }
    const garage = page.locator(".garage");
    await garage.waitFor();
    assert.equal(await garage.locator("[data-page]:visible").count(), 2);
    assert.equal(await garage.locator("[data-character]:visible").count(), 0);
    assert.ok(await garage.locator('[data-car="sedan"][aria-pressed="true"]').isVisible());
    assert.ok(await garage.locator('[data-paint="#2852db"][aria-pressed="true"]').isVisible());
    assert.equal(await garage.locator(".drive").textContent(), "Drive");
    if (process.env.SHOTS) {
      await page.waitForTimeout(450);
      const name = mobile ? "mobile-restored.jpg" : "restored.jpg";
      await page.screenshot({ path: join(process.env.SHOTS, name), quality: 94 });
    }
    const track = garage.locator('[data-car="track"]');
    assert.ok(await track.isEnabled());
    if (mobile) await track.tap();
    else await track.click();
    assert.match(await selection.inputValue(), /^track,/);
    assert.deepEqual(downloads, []);
    assert.deepEqual(errors, []);
    console.log(mobile ? "touch" : "desktop", "restored the saved car without character assets");
    await page.close();
  }
} finally {
  await browser.close();
}
