// exercise the production loader and cache in isolated browser profiles.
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
      const match = new URL(req.url()).pathname.match(/\/characters\/(\w+)\.glb$/);
      if (match) downloads.push(match[1]);
    });
    await page.addInitScript((mobile) => {
      if (mobile) Object.defineProperty(window, "caches", { value: undefined });
      localStorage.setItem("toronto-drive/v1/clock", JSON.stringify({ hour: 16, mode: "fixed" }));
    }, mobile);
    const shot = async (name) => {
      if (!process.env.SHOTS) return;
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(process.env.SHOTS, (mobile ? "mobile-" : "") + name + ".jpg"), quality: 94 });
    };
    const el = (selector) => page.locator(selector);
    const pick = id => el(`[data-character="${id}"]`);
    const chosen = id => el(`[data-character="${id}"][aria-pressed="true"]`).waitFor({ timeout: 10000 });
    const open = async () => {
      await page.goto(url);
      await el(".vehicle-choice").waitFor({ state: "attached", timeout: 60000 });
      await el(".loading").waitFor({ state: "detached", timeout: 60000 });
      await page.getByTestId("world").focus();
      await page.keyboard.press("v");
      await el(".garage").waitFor();
    };

    await open();
    assert.deepEqual(downloads, []);
    await shot("cars");
    await el('[data-page="characters"]').click();
    await page.waitForFunction(() => [...document.querySelectorAll(".pack-row img")].every(img => img.naturalWidth));
    assert.deepEqual(downloads, []);
    await shot("collection");
    await pick("pip").click();
    await chosen("pip");
    assert.deepEqual(downloads, ["pip"]);
    await shot("pip");
    if (mobile) {
      assert.match(await el(".pack-status").textContent(), /session/);
      await page.setViewportSize({ width: 568, height: 320 });
      await shot("landscape");
      const drive = await el(".garage .drive").boundingBox();
      assert.ok(drive.y + drive.height <= 320, "drive stays in reach in landscape");
      await page.setViewportSize({ width: 390, height: 844 });
    } else {
      // a late response must never replace the car the player chose next.
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      await page.route("**/characters/tide.glb*", async route => {
        await gate;
        await route.fallback().catch(() => {});
      }, { times: 1 });
      await pick("tide").click();
      await el('[data-character="tide"][aria-busy="true"]').waitFor();
      await shot("loading");
      await pick("pip").click();
      release();
      await chosen("pip");
      await page.route("**/characters/fern.glb*", route => route.fulfill({ status: 503 }), { times: 1 });
      await pick("fern").click();
      await page.waitForFunction(() => document.querySelector(".pack-status").textContent.includes("retry"));
      await chosen("pip");
      await shot("retry");
    }
    await pick("fern").click();
    await chosen("fern");
    await shot("fern");
    await pick("tide").click();
    await chosen("tide");
    await shot("tide");
    await pick("pip").click();
    await chosen("pip");
    assert.equal(downloads.filter(id => id === "pip").length, 1);
    await el(".garage .inside").click();
    await el("[data-cabin]").waitFor();
    await shot("cockpit");
    await page.keyboard.press("i");
    await el("[data-cabin]").waitFor({ state: "detached" });
    await page.keyboard.down("w");
    await page.waitForFunction(() => Number(document.querySelector('[data-testid="speed"]').textContent) > 10);
    await page.keyboard.up("w");
    await shot("drive");
    const count = downloads.length;
    await open();
    if (mobile) {
      await el('[data-page="characters"]').click();
      await pick("pip").waitFor();
      assert.equal(await pick("pip").getAttribute("aria-pressed"), "false");
    } else {
      await chosen("pip");
      await pick("tide").click();
      await chosen("tide");
      assert.equal(downloads.length, count);
      await el('[data-remove="tide"]').click();
      await el('[data-remove="tide"]').waitFor({ state: "hidden" });
      await shot("removed");
      await pick("tide").click();
      await chosen("tide");
      assert.equal(downloads.length, count + 1);
    }
    await el('[data-page="cars"]').click();
    await el('[data-car="gt"]').click();
    assert.equal(await el('[data-car="gt"]').getAttribute("aria-pressed"), "true");
    assert.equal(await el('[data-paint="#dc283a"]').getAttribute("aria-pressed"), "true");
    assert.ok(await el('[data-car="track"]').isDisabled());
    assert.deepEqual(errors, []);
    console.log(mobile ? "session" : "persistent", "passed", downloads);
    await page.close();
  }
} finally {
  await browser.close();
}
