// select and drive every film car through the real garage on desktop and mcqueen on touch.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { characters } from "../deck/vehicle-options.js";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({
  headless: process.env.HEADED !== "1",
  channel: "chromium",
  args: ["--disable-backgrounding-occluded-windows", "--mute-audio"],
});
try {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 880 },
      hasTouch: mobile,
    });
    const errors = [], downloads = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text().slice(0, 240));
    });
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/deck/characters/") && path.endsWith(".glb")) downloads.push(path);
    });
    await page.addInitScript(() => {
      localStorage.setItem("toronto-drive/v1/clock", JSON.stringify({ hour: 16, mode: "fixed" }));
    });
    await page.goto(url);
    await page.locator(".vehicle-choice").waitFor({ timeout: 60000 });
    await page.locator(".loading").waitFor({ state: "detached", timeout: 60000 });
    const garage = page.locator(".garage");
    async function open() {
      if (mobile) {
        await page.locator(".quick-menu").tap();
        await page.locator('[data-item="garage"]').tap();
      } else {
        await page.getByTestId("world").focus();
        await page.keyboard.press("v");
      }
      await garage.waitFor();
      const tab = garage.getByRole("button", { name: "Cars movie characters", exact: true });
      if (await tab.getAttribute("aria-pressed") !== "true") {
        if (mobile) await tab.tap();
        else await tab.click();
      }
    }
    async function choose(selector) {
      const button = garage.locator(selector);
      await button.scrollIntoViewIfNeeded();
      if (mobile) await button.tap();
      else await button.click();
    }
    async function shot(name) {
      if (!process.env.SHOTS) return;
      await page.waitForTimeout(350);
      await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 94 });
    }
    await open();
    assert.equal(await garage.locator("[data-character]").count(), characters.length);
    assert.deepEqual(downloads, []);
    await page.waitForFunction(() =>
      [...document.querySelectorAll(".character-list img")].every((img) => img.complete && img.naturalWidth > 0),
    );
    const selected = mobile ? characters.slice(0, 1) : characters;
    for (const { id, name, vehicle } of selected) {
      await choose(`[data-character="${id}"]`);
      await page.locator(`[data-character="${id}"][aria-pressed="true"]`).waitFor({ timeout: 60000 });
      assert.equal(await garage.locator(".drive").textContent(), "Drive " + name);
      assert.ok((await page.getByTestId("vehicle-input").inputValue()).startsWith(vehicle + ","));
      assert.ok(await garage.locator(".swatches").isHidden());
      if (["mcqueen", "tow-mater", "guido", "larry-rv"].includes(id)) {
        await shot(`${mobile ? "mobile" : "desktop"}-${id}-garage`);
      }
      await choose(".drive");
      await garage.waitFor({ state: "hidden" });
      if (["mcqueen", "tow-mater", "guido", "larry-rv"].includes(id)) {
        await shot(`${mobile ? "mobile" : "desktop"}-${id}-drive`);
      }
      if (id !== selected.at(-1).id) await open();
    }
    if (!mobile) {
      const last = selected.at(-1);
      assert.equal(new Set(downloads).size, characters.length);
      await open();
      await choose(`[data-remove="${last.id}"]`);
      await page.locator(`[data-character="${last.id}"][aria-pressed="false"]`).waitFor();
      assert.equal(await garage.locator(".drive").textContent(), "Drive");
      await choose(".drive");
      await garage.waitFor({ state: "hidden" });
      await shot("desktop-fallback-drive");
    }
    assert.deepEqual(errors, []);
    console.log(mobile ? "touch: McQueen garage and driving passed" : `desktop: ${characters.length} film cars and removal fallback passed`);
    await page.close();
  }
} finally {
  await browser.close();
}
