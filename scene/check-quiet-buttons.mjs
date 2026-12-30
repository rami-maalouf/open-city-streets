// drive off and see the buttons step back, then come forward for a hand, a key and a stop.
import assert from "node:assert/strict";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ channel: "chromium" });

async function check(touch) {
  const page = await browser.newPage(touch
    ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(9000);
  await page.goto(url);
  await page.locator(".loading").waitFor({ state: "detached", timeout: 60000 });
  const world = page.getByTestId("world");
  const quiet = page.locator('[data-testid="world"][data-quiet]');
  const loud = page.locator('[data-testid="world"]:not([data-quiet])');
  const strength = (selector, value) => page.waitForFunction(([selector, value]) =>
    Math.abs(getComputedStyle(document.querySelector(selector)).opacity - value) < 0.01, [selector, value]);
  await loud.waitFor();
  await strength(".quick-menu", 1);

  let release, press = () => page.locator(".quick-menu").click();
  if (touch) {
    const cdp = await page.context().newCDPSession(page);
    const box = await page.getByTestId("drive").boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 0 }] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 45, id: 0 }] });
    release = () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    // the thumb stays on the pedal while the other one taps.
    press = async () => {
      const menu = await page.locator(".quick-menu").boundingBox();
      const thumb = { x, y: y - 45, id: 0 };
      const tap = { x: menu.x + menu.width / 2, y: menu.y + menu.height / 2, id: 1 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb, tap] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [thumb] });
    };
  } else {
    await world.focus();
    await page.keyboard.down("w");
    release = () => page.keyboard.up("w");
  }
  await quiet.waitFor();
  for (const selector of [".quick-menu", ".tools", ".car-radio"]) await strength(selector, 0.66);
  for (const selector of [".atlas", ".tach", ".guide"]) await strength(selector, 1);

  if (!touch) {
    await page.keyboard.press("c");
    await loud.waitFor();
    await quiet.waitFor();
    await page.mouse.move(700, 400);
    await page.mouse.move(705, 405);
    await loud.waitFor();
    await strength(".tools", 1);
    await quiet.waitFor();
  }
  // a quiet button does its work at the first press.
  await press();
  await page.locator(".city-menu").waitFor();
  await release();
  await page.close();
  console.log((touch ? "phone" : "desktop") + " buttons step back, come forward and work");
}

try {
  await Promise.all([check(false), check(true)]);
} finally {
  await browser.close();
}
