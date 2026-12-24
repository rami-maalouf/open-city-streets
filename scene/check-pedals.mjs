// use real touch contacts and hold the throttle into both braking tests.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({ headless: true, channel: "chromium" });
const base = process.argv[2] || "http://127.0.0.1:8765/";
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const session = await page.context().newCDPSession(page);
  const send = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const centre = async (name, id) => {
    const { x, y, width, height } = await page.getByTestId(name).boundingBox();
    return { x: x + width / 2, y: y + height / 2, id };
  };
  async function stop(pedal) {
    await page.goto(base);
    await page.waitForSelector(".road-view[data-camera=chase] > canvas");
    await page.locator(".loading").waitFor({ state: "detached" });
    const drive = await centre("drive", 1);
    const button = await centre(pedal, 2);
    await page.evaluate(() => {
      const pose = document.querySelector("[data-testid=city-pose]");
      const tyres = document.querySelector("[data-testid=chassis]");
      const ticks = document.querySelector("[data-testid=ticks]");
      const rows = (window.pedalTrace = []);
      function sample() {
        const tick = Number(ticks.textContent);
        if (tick !== rows.at(-1)?.tick) {
          const [x, z, , , , , , speed, steer, slip, , , gear, gas, brake] = pose.textContent
            .split(",")
            .map(Number);
          const lock = Number(tyres.textContent.split(",")[8]);
          rows.push({ tick, x, z, speed, steer, slip, gear, gas, brake, lock });
        }
        requestAnimationFrame(sample);
      }
      sample();
    });
    await send("touchStart", drive);
    const throttle = { ...drive, y: drive.y - 49 };
    await send("touchMove", throttle);
    await page.waitForFunction(() => window.pedalTrace.at(-1).speed > 11, null, { timeout: 5000 });
    await send("touchStart", throttle, button);
    await send("touchMove", { ...throttle, x: throttle.x - 18 }, button);
    await page.waitForFunction(
      () => {
        const latest = window.pedalTrace.at(-1);
        return latest.brake === 1 && latest.speed === 0;
      },
      null,
      { timeout: 5000 },
    );
    await page.waitForTimeout(300);
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, pedal + "-stop.jpg"), quality: 94 });
    const rows = await page.evaluate(() => window.pedalTrace);
    await send("touchEnd");
    const start = rows.findIndex((row) => row.brake === 1);
    assert.ok(start > 0);
    const entry = rows[start];
    const decel = rows.slice(start);
    const exit = decel.at(-1);
    const lock = Math.max(...decel.map((r) => r.lock));
    const slip = Math.max(...decel.map((r) => r.slip));
    const distance = Math.hypot(exit.x - entry.x, exit.z - entry.z);
    assert.ok(decel.some((row) => row.steer < -0.1));
    assert.ok(decel.every((row) => row.gas === 0 && row.gear > 0 && row.brake === 1));
    // the rear lock can rotate the car through 90 degrees while it slides.
    if (pedal === "brake") assert.ok(decel.every((row) => row.speed >= 0));
    assert.ok(decel.slice(decel.findIndex((row) => row.speed === 0)).every((row) => row.speed === 0));
    assert.equal(exit.speed, 0);
    console.log(pedal, { speed: entry.speed, lock, slip, distance });
    return { lock, slip, distance };
  }
  const normal = await stop("brake");
  const slide = await stop("handbrake");
  assert.equal(normal.lock, 0);
  assert.ok(slide.lock > 0.95);
  assert.ok(slide.slip > normal.slip + 0.25);
  assert.ok(normal.distance < slide.distance * 0.8);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
