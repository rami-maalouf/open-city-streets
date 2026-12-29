// fly through time in the real game: the slider, the wheel, the keys and the play button, and what stays after a landing.
// usage: bun scene/check-flight-past.mjs [url]     SHOTS=<folder> keeps pictures, PHONE=1 is a small touch screen
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const phone = !!process.env.PHONE;
const errors = [];
const browser = await chromium.launch({ channel: "chromium", args: ["--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
try {
  const context = await browser.newContext(phone
    ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type()) && !/404|net::|WebSocket|GPU stall|tick overload/.test(message.text())) errors.push(message.text());
  });
  const shot = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), type: "jpeg", quality: 90 });
  };
  const year = () => page.evaluate(() => +document.querySelector("[data-testid=year]").textContent);
  const settled = (from, to) => page.waitForFunction(([a, b]) => {
    const now = +document.querySelector("[data-testid=year]").textContent;
    return now >= a && now <= b;
  }, [from, to], { timeout: 9000 });
  const travel = (...where) => page.evaluate((text) => {
    const field = document.querySelector("[data-testid=journey-input]");
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, where.join());
  const switchTime = async () => {
    await page.locator(".quick-menu").click();
    await page.locator('.city-menu [data-item="past"]').click();
  };
  const slide = (to) => page.evaluate((to) => {
    const range = document.querySelector(".past-track input");
    range.value = to;
    range.dispatchEvent(new Event("input", { bubbles: true }));
  }, to);
  // from the island airport to two hundred metres, with a turn towards the city.
  async function takeOff() {
    await page.keyboard.press("y");
    await page.waitForFunction(() => document.querySelector("[data-testid=world]").dataset.flight === "true", null, { timeout: 90000 });
    await page.waitForFunction(() => document.querySelector("[data-testid=flight]").textContent && !document.querySelector("dialog[open]"), null, { timeout: 90000 });
    await page.keyboard.down("w");
    await page.waitForTimeout(6000);
    await page.keyboard.down("ArrowUp");
    await page.waitForFunction(() => +document.querySelector("[data-testid=flight]").textContent.split(",")[1] > 60, null, { timeout: 90000 });
    await page.keyboard.up("w");
    await page.waitForFunction(() => +document.querySelector("[data-testid=flight]").textContent.split(",")[1] > 200, null, { timeout: 60000 });
    await page.keyboard.up("ArrowUp");
    await page.keyboard.press("v");
  }
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".loading").waitFor({ state: "detached", timeout: 90000 });

  // the old city first and then the flight, as most players do.
  await switchTime();
  await page.locator(".past.free .past-year").waitFor({ timeout: 90000 });
  // the car stands, so it has the slider too.
  await page.locator(".past.open .past-scale").waitFor({ timeout: 3000 });
  await takeOff();
  await page.locator(".past-scale").waitFor({ timeout: 9000 });
  // look at the tower.
  await page.keyboard.press("t");
  await page.waitForTimeout(2500);
  assert.equal(await year(), 2027);
  await shot("fly-2026");
  for (const to of [1990, 1968, 1930, 1905]) {
    await slide(to);
    await settled(to - 1, to + 1.5);
    await page.waitForTimeout(700);
    await shot("fly-" + to);
  }
  // the speed of the plane changes nothing.
  await page.waitForTimeout(1500);
  assert.ok(Math.abs((await year()) - 1905.5) < 0.2);
  if (!phone) {
    await page.mouse.move(640, 400);
    await page.keyboard.down("Shift");
    await page.mouse.wheel(0, 500);
    await page.keyboard.up("Shift");
    await settled(1920, 1935);
    await page.keyboard.down("Quote");
    await page.waitForTimeout(700);
    await page.keyboard.up("Quote");
    await page.waitForTimeout(900);
    const now = await year();
    assert.ok(now > 1940 && now < 1970, "the key: " + now);
  }
  // the plane keeps its turn while the mouse pulls the year.
  if (!phone) {
    const box = await page.locator(".past-track input").boundingBox(), y = box.y + box.height / 2;
    const bank = () => page.evaluate(() => +document.querySelector("[data-testid=flight]").textContent.split(",")[5]);
    await page.keyboard.down("d");
    await page.waitForTimeout(900);
    const before = await bank();
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 4, y, { steps: 10 });
    await settled(1890, 1897);
    await page.waitForTimeout(500);
    assert.ok(before > 0.15 && (await bank()) > before - 0.02, "the plane let go of its turn: " + before + " " + (await bank()));
    await page.mouse.up();
    await page.keyboard.up("d");
    await page.keyboard.press("v");
  }
  // the years play from the start of the city to today.
  await slide(1850);
  await page.locator(".past-play").click();
  await page.evaluate(() => {
    window.beats = [];
    let last = performance.now();
    requestAnimationFrame(function beat(now) {
      window.beats.push(now - last);
      last = now;
      if (window.beats.length < 5000) requestAnimationFrame(beat);
    });
  });
  await settled(1945, 1960);
  await shot("fly-play");
  await page.waitForFunction(() => +document.querySelector("[data-testid=year]").textContent > 2026, null, { timeout: 22000 });
  const beats = (await page.evaluate(() => window.beats)).slice(2).sort((a, b) => a - b), at = (part) => beats[Math.floor((beats.length - 1) * part)].toFixed(1);
  console.log(`${beats.length} pictures while the years play, half within ${at(0.5)} ms, 99 of 100 within ${at(0.99)} ms, the longest ${at(1)} ms`);
  await shot("fly-end");
  // the year stays on the street.
  await slide(1911);
  await settled(1910, 1912);
  await travel(903, "drive", -884.12, -493.46, -1.956);
  await page.waitForFunction(() => document.querySelector("[data-testid=world]").dataset.flight !== "true", null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  assert.ok(Math.abs((await year()) - 1911.5) < 1, "after the flight: " + (await year()));
  assert.equal(await page.locator(".past-hold").getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".past.open:not(.flying) .past-scale").isVisible(), true);
  await shot("fly-street");
  await page.locator(".past-leave").click();
  await page.waitForTimeout(900);
  assert.equal(await year(), 0);
  // and a flight without it knows nothing of the old city.
  await page.keyboard.press("y");
  await page.waitForFunction(() => document.querySelector("[data-testid=world]").dataset.flight === "true", null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  assert.equal(await year(), 0);
  assert.equal(await page.locator(".past-scale").isVisible(), false);
  await shot("fly-off");
  assert.deepEqual(errors, []);
  console.log("ok");
} catch (error) {
  for (const line of new Set(errors)) console.log(line.slice(0, 900));
  if (process.env.SHOTS) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: join(process.env.SHOTS, "fly-failed.jpg"), type: "jpeg", quality: 88 }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
