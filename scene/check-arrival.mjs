// the scheduled service to billy bishop: select its mark in the sky, read where it goes, watch it
// land from beside the runway, and come back to the same place on the street.
// usage: bun scene/check-arrival.mjs [url of toronto]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({
  headless: process.env.HEADED !== "1",
  channel: "chromium",
  args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
});

async function arrival(name, options, press) {
  const page = await browser.newPage(options);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // the waits between two moments pass in one jump of the clock.
  await page.addInitScript(() => {
    const now = performance.now.bind(performance), frame = window.requestAnimationFrame.bind(window);
    window.later = 0;
    performance.now = () => now() + window.later;
    window.requestAnimationFrame = (draw) => frame((time) => draw(time + window.later));
  });
  const wait = (seconds) => page.evaluate((s) => void (window.later += s * 1000), seconds);
  await page.goto(url);
  const view = page.locator(".road-view"), mark = page.locator(".inbound-mark"), card = page.locator(".inbound-card"),
    ticket = page.locator(".inbound-view"), status = ticket.locator(".rail-status"), angle = ticket.locator(".rail-angle");
  await view.locator(".loading").waitFor({ state: "detached", timeout: 90000 });
  await page.getByTestId("world").focus();
  const text = (id) => page.evaluate((id) => document.querySelector(`[data-testid=${id}]`)?.textContent ?? "", id);
  const photo = async (moment) => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}-${moment}.jpg`), type: "jpeg", quality: 90 });
    console.log(`${name}, ${moment}:`, (await status.count()) ? await status.innerText() : (await card.count()) && (await card.isVisible()) ? (await card.innerText()).replaceAll(/\s*\n\s*/g, " / ") : "street");
  };
  // the small map shows the aircraft in a colour of its own.
  const onMap = (there) => page.waitForFunction((there) => {
    const canvas = document.querySelector(".atlas canvas"), { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < data.length; i += 4) if (data[i] === 139 && data[i + 1] === 216 && data[i + 2] === 255) return there;
    return !there;
  }, there, { timeout: 15000 });
  // on foot in hto park, with the harbour in front.
  await page.evaluate(async () => (await import("/deck/drive-controls.js")).journey("visit", 244.95, -241.3, 0, 344, -287, 2.67));
  await page.waitForFunction(() => document.querySelector(".road-view").dataset.camera === "follow");
  await page.waitForTimeout(1500);
  assert.equal(await mark.count(), 0, "the service has a time, and this is before it");
  await onMap(false);
  await wait(28);
  await mark.waitFor({ timeout: 30000 });
  assert.equal(await mark.innerText(), "PD2458");
  await onMap(true);
  await photo("in the sky");

  // where does it go?
  await press(page, mark, "l");
  await card.waitFor();
  assert.match(await card.innerText(), /PD2458 to Billy Bishop \(YTZ\)\s+Simulated · from Montréal · lands in 1:\d\d/);
  await mark.waitFor({ state: "hidden", timeout: 5000 });
  await photo("selected");
  const pose = await text("city-pose"), camera = await view.getAttribute("data-camera");

  // watch it arrive.
  await press(page, card.locator(".inbound-watch"), "l");
  await status.waitFor({ timeout: 20000 });
  await page.locator("dialog.aerial-loading").waitFor({ state: "detached", timeout: 60000 });
  assert.equal(await view.getAttribute("data-replay"), "arrival");
  assert.equal(await ticket.locator("strong").innerText(), "PD2458 to Billy Bishop (YTZ)");
  const [, minutes, seconds] = (await status.innerText()).match(/^Simulated · from Montréal \(YUL\) · Lands in (\d):(\d\d)$/);
  const from = (mode) => page.waitForFunction((mode) => document.querySelector(".road-view").dataset.camera === mode, mode, { timeout: 20000 });
  await from("stand");
  await page.waitForTimeout(600);
  await photo("beside the runway");
  await wait(minutes * 60 + +seconds - 4);
  const moment = (words) => status.filter({ hasText: words }).waitFor({ timeout: 20000 });
  await moment("Touchdown");
  await from("stand");
  await photo("touchdown");
  await moment("On the runway");
  assert.equal(await angle.innerText(), "View · Skyline");
  for (const next of ["Runway", "Follow", "Skyline"]) {
    await press(page, angle, "c");
    await angle.filter({ hasText: next }).waitFor();
    await from(next === "Follow" ? "chase" : "stand");
  }
  // no key of the street or of the flight deck does anything meanwhile.
  for (const key of ["w", "g", "f", "x", "z", "m"]) await page.keyboard.press(key);
  await wait(24);
  await moment("Landed");
  await from("stand");
  await photo("landed");

  // the way back leads to the same place.
  await press(page, ticket.locator(".back-street"), "Escape");
  await ticket.waitFor({ state: "detached" });
  await page.waitForTimeout(700);
  assert.equal(await text("city-pose"), pose);
  assert.equal(await text("flight"), "");
  assert.equal(await view.getAttribute("data-camera"), camera);
  assert.equal(await view.getAttribute("data-replay"), null);
  await mark.waitFor({ state: "hidden", timeout: 5000 });
  await onMap(false);
  await photo("back");

  // the next one comes five minutes after this one.
  await wait(170);
  await page.waitForTimeout(1500);
  await mark.waitFor({ state: "hidden", timeout: 5000 });
  await wait(20);
  await mark.waitFor({ timeout: 30000 });
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  await Promise.all([
    arrival("desktop", { viewport: { width: 1280, height: 720 } }, (page, _, key) => page.keyboard.press(key)),
    arrival("phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, (_, button) => button.tap()),
  ]);
} finally {
  await browser.close();
}
