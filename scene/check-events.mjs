// verify an actual arcade event with its idle countdown, scoring, saved record and re-entry.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
const browser = await chromium.launch({
  headless: process.env.HEADED !== "1",
  channel: "chromium",
  args: [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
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
  await page.waitForTimeout(600);
  await page.getByTestId("restart").click();
  await page.waitForTimeout(600);
  await page.keyboard.down("q");
  await page.waitForTimeout(300);
  await shot("rear");
  await page.keyboard.up("q");
  await page.waitForTimeout(300);
  await shot("forward");
  await page.keyboard.press("r");
  const card = page.locator(".courses .stunt");
  await card.waitFor();
  await shot("picker");
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    await shot("picker-" + width);
    const box = await card.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= height);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await card.click();
  const phase = (name, timeout = 5000) =>
    page.locator('.timing[data-phase="' + name + '"]').waitFor({ timeout });
  await phase("ready");
  await shot("stunt-ready");
  await page.keyboard.down("w");
  await phase("racing");
  await page.waitForFunction(
    () => /[1-9]\d* pts/.test(document.querySelector(".timing .course-title").textContent),
    null,
    { timeout: 7600 },
  );
  await page.keyboard.up("w");
  await page.keyboard.down("Space");
  await shot("stunt-score");
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=speed]").textContent) === 0);
  await page.keyboard.up("Space");
  console.log("After first shunt", await page.locator(".timing").innerText());
  await phase("complete", 105000);
  await shot("stunt-finish");
  const score = await page.locator(".timing strong").textContent();
  console.log("Result", score);
  assert.match(score, /\d+ pts/);
  await page.keyboard.press("r");
  await card.waitFor();
  assert.equal(await card.locator(".best").textContent(), score);
  await page.locator(".courses .eaton").click();
  await phase("ready");
  await page.keyboard.down("w");
  await page.waitForTimeout(700);
  await page.keyboard.up("w");
  await page.waitForTimeout(1600);
  assert.match(await page.locator(".timing small").textContent(), /Pace/);
  await shot("pace");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
