// drive from the same approaches as the gold map markers. keep a recording
// of both climbs, including the moment the vehicle clears the surface traffic.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { approaches } from "../deck/gardiner.js";

const browser = await chromium.launch({ headless: process.env.HEADED !== "1", channel: "chromium" });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 790 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".events").waitFor();
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.getByTestId("world").focus();
  const shot = async (name) => {
    if (process.env.SHOTS) {
      await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 92 });
    }
  };
  for (const [i, approach] of approaches.entries()) {
    const id = i + 1;
    await page.keyboard.press(i ? "Shift+g" : "g");
    await page.waitForFunction(
      ({ x, z }) => {
        const pose = document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
        return Math.hypot(pose[0] - x, pose[1] - z) < 0.5;
      },
      approach,
      { timeout: 6000 },
    );
    assert.equal(await page.getByTestId("highway").textContent(), "");
    assert.equal(await page.getByTestId("world").getAttribute("data-clean"), null);
    await shot("gardiner-" + id + "-approach");
    await page.keyboard.down("w");
    for (const height of [0.5, 11.3]) {
      await page.waitForFunction(
        ({ id, height }) => {
          const data = document.querySelector("[data-testid=highway]").textContent.split(",").map(Number);
          return data[0] === id && data[1] >= height;
        },
        { id, height },
        { timeout: 22000 },
      );
      await shot("gardiner-" + id + "-" + (height > 1 ? "deck" : "ramp"));
    }
    await page.keyboard.up("w");
    assert.equal(await page.locator(".atlas .street").textContent(), approach.name);
    console.log(approach.name, await page.getByTestId("speed").textContent(), "km/h");
  }
  await page.getByTestId("restart").click();
  await page.waitForFunction(() => !document.querySelector("[data-testid=highway]").textContent);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
