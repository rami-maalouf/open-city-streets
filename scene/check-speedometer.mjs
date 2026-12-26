// drive, brake and reverse: the gauge must show what the car does, and stay clear of the controls.
import assert from "node:assert/strict";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ channel: "chromium" });

async function open(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => { throw error; });
  await page.goto(url);
  await page.locator(".loading").waitFor({ state: "detached", timeout: 60000 });
  await page.locator(".vehicle-choice").waitFor();
  return page;
}

// the number stands in the middle, and nothing else lies on the gauge.
async function clear(page, size) {
  const { dial, speed, on } = await page.evaluate(() => {
    const box = (e) => { const { x, y, width, height } = e.getBoundingClientRect(); return { x, y, width, height }; };
    const dial = box(document.querySelector(".tach"));
    const on = [...document.querySelectorAll('[data-testid="world"] button, .guide, .atlas, .timing')].filter((e) => {
      const b = box(e);
      return b.width && getComputedStyle(e).visibility === "visible" && b.x < dial.x + dial.width && b.x + b.width > dial.x &&
        b.y < dial.y + dial.height && b.y + b.height > dial.y;
    }).map((e) => e.dataset.testid || e.className);
    return { dial, speed: box(document.querySelector('[data-testid="speed"]')), on };
  });
  assert.deepEqual(on, [], size + ": covered gauge");
  assert(dial.x >= 0 && dial.y >= 0 && dial.x + dial.width <= page.viewportSize().width &&
    dial.y + dial.height <= page.viewportSize().height, size + ": gauge off screen");
  assert(Math.abs(speed.x + speed.width / 2 - dial.x - dial.width / 2) < 2, size + ": speed off centre");
}

async function drive() {
  const page = await open(1440, 900, false);
  const read = () => page.evaluate(() => {
    const pick = (name) => document.querySelector(".tach ." + name);
    const part = (name) => 1 - Number(pick(name).style.strokeDashoffset);
    return { revs: part("revs"), brake: part("brake"), throttle: part("throttle"), gear: pick("gear").textContent,
      lit: document.querySelectorAll(".tach .mark.lit").length, hot: document.querySelector(".tach").classList.contains("redline") };
  });
  await clear(page, "desktop");
  const idle = await read();
  assert(idle.revs > 0.05 && idle.revs < 0.2, "the engine must idle: " + idle.revs);
  assert.equal(idle.gear, "1");
  await page.getByTestId("world").focus();
  await page.keyboard.down("w");
  await page.waitForFunction(() => document.querySelector(".tach.redline"));
  const high = await read();
  assert(high.revs > 0.75 && high.throttle > 0.9 && high.brake === 0 && high.lit > idle.lit, JSON.stringify(high));
  await page.keyboard.up("w");
  await page.keyboard.down("s");
  await page.waitForFunction(() => Number(document.querySelector(".tach .brake").style.strokeDashoffset) < 0.2);
  await page.waitForFunction(() => document.querySelector(".tach .gear").textContent === "R");
  await page.keyboard.up("s");
  assert.equal((await read()).hot, false);
  assert.match(await page.getByTestId("speed").textContent(), /^\d+$/);
  await page.close();
}

// the gauge follows the window a little, and stays between its limits.
async function sizes() {
  const page = await open(1280, 720, false);
  const wide = [];
  for (const [width, height] of [[1280, 600], [1280, 720], [1920, 1080], [3840, 2160]]) {
    await page.setViewportSize({ width, height });
    await clear(page, width + "x" + height);
    wide.push((await page.locator(".tach").boundingBox()).width);
  }
  assert(wide[0] >= 116 && wide[1] < wide[2] && wide[2] < wide[3] && wide[3] <= 172, "gauge sizes " + wide);
  await page.close();
}

async function phone(width, height) {
  const page = await open(width, height, true);
  await clear(page, width + "x" + height);
  await page.close();
}

try {
  await Promise.all([drive(), sizes(), phone(844, 390), phone(390, 844), phone(667, 375), phone(568, 320)]);
  console.log("speedometer: revs, redline, pedals, gears and all screen sizes passed");
} finally {
  await browser.close();
}
