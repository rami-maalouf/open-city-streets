// check both kinds of transit against the packaged game, including the return to the same car.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const read = (name) => Bun.file(new URL(`../deck/${name}.json`, import.meta.url)).json();
const [{ services }, { stations }] = await Promise.all(["streetcars", "subway"].map(read));
const url = process.argv[2] || "http://127.0.0.1:8765/";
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  await page.goto(url);
  const world = page.getByTestId("world"),
    view = page.locator(".road-view"),
    status = page.locator(".rail-status"),
    route = page.locator(".rail-info select"),
    change = page.locator(".rail-angle"),
    position = () => page.getByTestId("city-pose").evaluate((el) => el.textContent.split(",").slice(0, 3));
  const wait = (text, timeout = 20000) => status.filter({ hasText: text }).waitFor({ timeout });
  async function photo(name) {
    await page.waitForTimeout(330);
    if (process.env.SHOTS) {
      await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 94 });
    }
    console.log(name, await page.locator(".rail-info strong").textContent(), await status.textContent());
  }
  await view.locator(".events").waitFor();
  await view.locator(".loading").waitFor({ state: "detached" });
  const hide = page.getByLabel("Hide the Open in native link");
  if (await hide.isVisible()) await hide.click();
  await world.focus();
  const parked = await position();
  assert.ok(Number(await view.getAttribute("data-traffic")) > 0);
  await page.locator(".transit").click();
  await wait(/^Doors open ·/);
  await page.locator('.rail-view[data-doors="open"] .rail-ticket').waitFor();
  assert.equal(await world.getAttribute("data-transit"), "tram");
  assert.equal(await page.locator(".rail-badge").textContent(), "501");
  assert.equal(await route.locator("option").count(), services.length);
  assert.ok(Number(await view.getAttribute("data-streetcars")) > 0);
  await page.waitForTimeout(1200);
  await photo("queen");
  await page.keyboard.down("w");
  await page.waitForTimeout(650);
  await page.keyboard.up("w");
  assert.deepEqual(await position(), parked);
  await page.keyboard.press("c");
  assert.match(await change.textContent(), /Follow/);
  await photo("follow");
  await change.click();
  assert.match(await change.textContent(), /Front/);
  await photo("front");
  await change.click();
  await wait("Next");
  await page.waitForTimeout(3100);
  await photo("departure");
  for (let i = 1; i < services.length; i++) {
    await route.selectOption(String(i));
    await page.locator('.rail-view[data-doors="open"] .rail-ticket').waitFor({ timeout: 5000 });
    assert.equal(await route.inputValue(), String(i));
    await photo("line" + i);
  }
  await page.keyboard.press("n");
  await photo("sunset");
  assert.equal(await view.locator(".daylight span").textContent(), "20:45");
  await page.keyboard.press("n");
  await photo("night");
  assert.equal(await view.locator(".daylight span").textContent(), "23:00");
  await page.locator(".metro-tab").tap();
  await wait("Arriving");
  assert.equal(await route.inputValue(), "Union");
  assert.equal(await route.locator("option").count(), stations.length);
  assert.equal(await world.getAttribute("data-transit"), "metro");
  await page.waitForTimeout(3650);
  await photo("platform");
  await wait(/^Doors open$/);
  await photo("door");
  const sound = view.locator(".sound");
  await sound.click();
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  await sound.click();
  assert.equal(await sound.getAttribute("aria-pressed"), "true");
  await change.click();
  assert.equal(await change.textContent(), "Platform");
  await photo("onboard");
  await wait("Next stop · King");
  await wait(/^Doors open$/, 65000);
  assert.equal(await route.inputValue(), "King");
  await photo("king");
  await page.setViewportSize({ width: 390, height: 844 });
  await change.tap();
  await route.selectOption("Spadina");
  await photo("phone-metro");
  await page.locator(".tram-tab").tap();
  await wait(/^Doors open ·/);
  await photo("phone-tram");
  const panel = view.locator(".time-panel");
  for (const [width, height] of [[320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height });
    await view.locator(".daylight").tap();
    await panel.getByRole("button", { name: "Snow", exact: true }).tap();
    await panel.getByRole("button", { name: "Dawn", exact: true }).press("Space");
    await panel.getByRole("slider").press("ArrowRight");
    assert.equal(await panel.locator("time").textContent(), "05:46");
    assert.equal(await view.getAttribute("data-weather"), "snow");
    assert.ok(await panel.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth));
    await photo("tram-weather-" + width);
    await panel.getByRole("button", { name: "Clear", exact: true }).tap();
    await page.keyboard.press("Escape");
    assert.ok(await panel.isHidden());
    assert.equal(await world.getAttribute("data-transit"), "tram");
    assert.ok(await page.locator(".metro-tab").isVisible());
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.mouse.move(180, 400);
  await page.mouse.down();
  await page.mouse.move(220, 370, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel(0, -120);
  await photo("phone-orbit");
  await page.locator(".back-street").tap();
  await page.locator(".quick-menu").waitFor();
  assert.equal(await world.getAttribute("data-transit"), null);
  assert.deepEqual(await position(), parked);
  await photo("phone-driver");
  await page.locator(".quick-menu").tap();
  await page.locator('.city-menu [data-item="transit"]').tap();
  await wait(/^Doors open ·/);
  await page.locator(".back-street").tap();
  await world.focus();
  await page.keyboard.press("b");
  await wait(/^Doors open ·/);
  await page.keyboard.press("Escape");
  assert.equal(await world.getAttribute("data-transit"), null);
  assert.deepEqual(errors, []);
  console.log("both transit modes returned to the parked car", parked);
} finally {
  await browser.close();
}
