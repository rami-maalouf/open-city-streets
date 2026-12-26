// switch the free drive through time on and off in the real game, and look at it on several streets.
// usage: bun scene/check-free-past.mjs [url]     SHOTS=<folder> keeps pictures, PHONE=1 is a small touch screen, STREETS=1 visits more streets
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const phone = !!process.env.PHONE;
const browser = await chromium.launch({ channel: "chromium", args: ["--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
try {
  const context = await browser.newContext(phone
    ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 720 } });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !/404|net::|WebSocket/.test(message.text())) errors.push(message.text());
  });
  const shot = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), type: "jpeg", quality: 90 });
  };
  const read = () => page.evaluate(() => {
    const text = (id) => document.querySelector(`[data-testid=${id}]`).textContent, pose = text("city-pose").split(",").map(Number);
    return { x: pose[0], z: pose[1], heading: pose[2], speed: pose[7], year: +text("year"), shown: +document.querySelector(".past-year")?.textContent };
  });
  const loaded = () => page.evaluate(() => performance.getEntriesByType("resource").filter(({ name }) => /\/past[/-]|\/past\.js/.test(name)).length);
  const menu = async () => {
    await page.locator(".quick-menu").click();
    await page.locator('.city-menu [data-item="past"]').waitFor();
  };
  // put the car on a street, as an event does.
  const place = (x, z, heading) => page.evaluate((grid) => {
    const field = document.querySelector('[data-testid="race-grid"]');
    field.value = grid;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  }, [x, z, heading].join());
  // drive until a year and hold it, then stop.
  async function back(year) {
    await page.keyboard.down("w");
    await page.waitForFunction((year) => +document.querySelector("[data-testid=year]").textContent < year, year, { timeout: 15000 });
    await page.keyboard.press("x");
    await page.keyboard.up("w");
    await page.keyboard.down("s");
    await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent < 3, null, { timeout: 12000 });
    await page.keyboard.up("s");
    await page.waitForTimeout(700);
  }

  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".loading").waitFor({ state: "detached", timeout: 90000 });
  assert.equal(await loaded(), 0, "the old city loads before somebody wants it");
  assert.equal((await read()).year, 0);
  await menu();
  await shot("free-menu");
  const began = performance.now();
  await page.locator('.city-menu [data-item="past"]').click();
  await page.locator(".past.free .past-year").waitFor({ timeout: 90000 });
  console.log("ready after", Math.round(performance.now() - began), "ms");
  await page.waitForTimeout(500);
  await shot("free-now");
  assert.equal((await read()).shown, 2026);

  // university avenue, north.
  await place(-884.12, -493.46, -1.956);
  await page.waitForTimeout(2500);
  const streets = [
    ["king", -873.83, -875.29, 2.852], ["yonge", -1119.09, -1042.33, -1.862], ["queen", -1127.69, -401.97, 2.855],
    ["dundas", -1687.81, -688.9, -0.289], ["spadina", -867.28, 373.22, -1.831], ["church", -1119.89, -1349.59, -1.864],
  ];
  await back(1960);
  await shot("free-1960");
  await page.keyboard.press("x");
  await page.waitForFunction(() => +document.querySelector("[data-testid=year]").textContent > 2025, null, { timeout: 5000 });
  await back(1912);
  let state = await read();
  assert.ok(state.year > 1890 && state.year < 1915 && Math.abs(state.speed) < 1, JSON.stringify(state));
  await shot("free-held");
  // a held year is a place to walk around in.
  await page.keyboard.press("e");
  await page.waitForTimeout(3500);
  await page.keyboard.down("w");
  await page.waitForTimeout(1500);
  await page.keyboard.up("w");
  await shot("free-walk");
  assert.ok(Math.abs((await read()).year - state.year) < 1, "the held year moved");
  await page.keyboard.press("e");
  await page.waitForTimeout(400);
  // the year is still held, so each street shows the same one.
  if (process.env.STREETS) for (const [name, x, z, heading] of streets) {
    await place(x, z, heading);
    await page.waitForTimeout(3500);
    assert.ok(Math.abs((await read()).year - state.year) < 1, name + " lost the held year");
    await shot("street-" + name);
  }

  // an event takes over, and the free drive comes back after it.
  await page.keyboard.press("r");
  await page.locator(".courses .stunt").click();
  await page.locator(".timing:not([hidden])").waitFor();
  await page.waitForTimeout(500);
  assert.equal((await read()).year, 0);
  assert.equal(await page.locator(".past-year").isVisible(), false);
  await page.keyboard.press("r");
  await page.locator(".cruise").click();
  await page.locator(".past.free .past-year").waitFor({ timeout: 5000 });

  // off means off.
  await page.locator(".past-leave").click();
  await page.waitForTimeout(1200);
  assert.equal((await read()).year, 0);
  assert.equal(await page.locator(".past-year").isVisible(), false);
  await page.keyboard.down("w");
  await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent > 50, null, { timeout: 5000 });
  state = await read();
  await page.keyboard.up("w");
  assert.equal(state.year, 0);
  await shot("free-off");
  // the second time needs no loading.
  await menu();
  const again = performance.now();
  await page.locator('.city-menu [data-item="past"]').click();
  await page.locator(".past.free .past-year").waitFor({ timeout: 3000 });
  console.log("again after", Math.round(performance.now() - again), "ms");
  await menu();
  assert.match(await page.locator('.city-menu [data-item="past"]').innerText(), /back to today/i);
  await page.locator('.city-menu [data-item="past"]').click();
  await page.locator(".past-year").waitFor({ state: "hidden", timeout: 3000 });
  assert.deepEqual(errors, []);
  console.log("ok");
} catch (error) {
  if (process.env.SHOTS) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: join(process.env.SHOTS, "free-failed.jpg"), type: "jpeg", quality: 88 }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
