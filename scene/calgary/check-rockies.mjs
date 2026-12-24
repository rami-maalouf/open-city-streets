// exercise the west-facing destinations on the packaged calgary build.
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({
  args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
});
const mobile = process.argv.includes("--phone");
const page = await browser.newPage(
  mobile
    ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 1600, height: 900 } },
);
const failures = [];
// the land around the city comes after the first picture.
const land = page.waitForResponse((r) => r.url().endsWith("/land/far.bin") && r.ok(), { timeout: 90000 });
land.catch(() => {});
page.on("response", (r) => {
  if (r.status() >= 400) failures.push(r.url());
});
page.on("pageerror", (e) => failures.push(e.message));
page.on("console", (m) => {
  if (m.type() === "error") failures.push(m.text());
});

async function shot(name) {
  await page.waitForTimeout(850);
  assert.deepEqual(failures, []);
  if (process.env.SHOTS) {
    const file = "calgary-" + (mobile ? "phone-" : "") + name + ".png";
    await page.screenshot({ path: join(process.env.SHOTS, file) });
  }
}
async function travel(name, flight) {
  const atlas = page.locator(".journey-open");
  if (await atlas.isVisible()) await atlas[mobile ? "tap" : "click"]();
  else {
    // on the road a phone keeps the atlas in its menu.
    await page.locator(".quick-menu").tap();
    await page.locator('.city-menu [data-item="atlas"]').tap();
  }
  const choices = page.locator(".journey-pick select");
  await choices.waitFor({ timeout: 60000 });
  const value = await choices
    .locator("option")
    .evaluateAll((items, text) => items.find((option) => option.textContent.includes(text))?.value, name);
  assert.ok(value, "missing destination: " + name);
  await choices.selectOption(value);
  await page.locator(flight ? '.journey [data-do="cruise"]' : '.journey [data-do="drive"]')[mobile ? "tap" : "click"]();
  await page.waitForFunction((air) => {
    const id = air ? "flight" : "city-pose";
    const values = document
      .querySelector('[data-testid="' + id + '"]')
      ?.textContent.split(",")
      .map(Number);
    return (
      values &&
      values[air ? 2 : 1] > 15000 &&
      (air ? values[9] === 2 : !document.querySelector('[data-testid="flight"]').textContent)
    );
  }, flight);
  const pose = await page.getByTestId(flight ? "flight" : "city-pose").textContent();
  const bearing = Number(pose.split(",")[flight ? 3 : 2]);
  assert.ok(Math.cos(bearing) < -0.9, name + " should face west");
  console.log(name, flight ? "flight" : "road", pose.slice(0, 58));
}
try {
  await page.goto(process.env.CALGARY_URL ?? "http://127.0.0.1:8815/");
  await page.locator(".journey-open").waitFor({ state: "attached", timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
  await land;
  await shot("centre");
  for (const name of ["Rockies", "Foothills"]) {
    await travel(name, false);
    await shot(name.toLowerCase());
    await travel(name, true);
    await shot(name.toLowerCase() + "-air");
  }
} finally {
  await browser.close();
}
