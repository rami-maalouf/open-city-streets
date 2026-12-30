// exercise lighting, walking crowds, routing and responsive controls on the served game.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { strict as assert } from "node:assert";
import { join } from "node:path";
import { torontoHour, timeText } from "../deck/clock.js";
import { place } from "../deck/location.js";
const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ headless: process.env.HEADED !== "1", channel: "chromium" });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  const clock = page.locator(".daylight"),
    panel = page.locator(".time-panel"),
    view = page.locator(".road-view");
  const time = () => clock.locator("span").textContent();
  async function ready() {
    await page.locator(".events").waitFor();
    await page.locator(".loading").waitFor({ state: "detached" });
    const hide = page.getByLabel("Hide the Open in native link");
    if (await hide.isVisible()) await hide.click();
    await page.getByTestId("world").focus();
  }
  async function snapshot(label) {
    await page.waitForTimeout(380);
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, "world-" + label + ".jpg"), quality: 94 });
    const crowd = Number(await view.getAttribute("data-pedestrians"));
    console.log(label, await time(), crowd);
    return crowd;
  }
  const choose = async (name) => panel.getByRole("button", { name, exact: true }).click();
  async function checkLayout(width, height) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(280);
    const overlap = await page.evaluate(() => {
      const buttons = [
        ...document.querySelectorAll(
          ".tools button,.events,.transit,.flight-bearing,[data-testid=plane],[data-testid=approach],[data-testid=bishop],[data-testid=pearson],[data-testid=relaunch],[data-testid=restart],[data-testid=interact]",
        ),
      ].filter((x) => x.offsetWidth && getComputedStyle(x).visibility === "visible");
      const issues = [];
      for (const [i, a] of buttons.entries()) {
        const r = a.getBoundingClientRect();
        if (r.left < 0 || r.right > innerWidth) issues.push(a.outerHTML.slice(0, 70));
        for (const b of buttons.slice(i + 1)) {
          const s = b.getBoundingClientRect();
          if (
            Math.min(r.right, s.right) > Math.max(r.left, s.left) + 1 &&
            Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top) + 1
          )
            issues.push([a.title || a.innerText, b.title || b.innerText]);
        }
      }
      return issues;
    });
    assert.deepEqual(overlap, [], `overlap at ${width}x${height}: ${JSON.stringify(overlap)}`);
  }
  await page.goto(url);
  await ready();
  await clock.click();
  await choose("Day");
  await page.keyboard.press("Escape");
  const day = await snapshot("day");
  assert.ok(day > 0);
  await page.keyboard.press("n");
  assert.equal(await time(), "20:45");
  await snapshot("dusk");
  await page.keyboard.press("n");
  assert.equal(await time(), "23:00");
  const night = await snapshot("night");
  assert.ok(night < day);
  await clock.click();
  await choose("Toronto");
  const local = await time();
  assert.ok([Date.now(), Date.now() - 1500].some((t) => timeText(torontoHour(t)) === local));
  await choose("Cycle");
  const initial = await time();
  await page.waitForFunction(
    (start) => document.querySelector(".daylight span").textContent !== start,
    initial,
    { timeout: 3500 },
  );
  await choose("Dawn");
  await panel.getByRole("slider").press("ArrowRight");
  assert.equal(await time(), "05:46");
  await snapshot("panel");
  await page.reload();
  await ready();
  assert.equal(await time(), "05:46");
  await clock.click();
  await choose("Day");
  await page.keyboard.press("Escape");
  await page.keyboard.press("m");
  const atlas = page.locator(".atlas canvas");
  await snapshot("map");
  const { road, label } = place.sights.find(site => site.id === "drift");
  // the map opens on the player. three steps back from there it shows the middle of the city.
  await page.locator('[data-map="here"]').click();
  for (let i = 0; i < 3; i++) await page.locator('[data-map="out"]').click();
  const scale = 0.55 / 1.8 ** 3, [x, z] = (await page.getByTestId("city-pose").textContent()).split(",").map(Number);
  const { width: w, height: h } = await atlas.boundingBox();
  await atlas.click({ position: { x: w / 2 + (z - road.z) * scale, y: h / 2 + (road.x - x) * scale } });
  assert.equal(await page.locator(".map-selection strong").textContent(), label);
  await page.locator('[data-map="route"]').click();
  await page.waitForFunction(() => document.querySelector(".guide").innerText.includes("Distillery"), null, {
    timeout: 5000,
  });
  await page.keyboard.press("e");
  await page.locator('[data-walking="true"]').waitFor();
  await page.keyboard.press("n");
  await snapshot("walking");
  await page.keyboard.press("e");
  await page.locator('[data-walking="false"]').waitFor();
  const sizes = [
    [1024, 768],
    [804, 568],
    [750, 560],
    [844, 390],
    [561, 630],
    [390, 844],
    [375, 812],
    [360, 780],
    [320, 700],
  ];
  for (const [w, h] of sizes) await checkLayout(w, h);
  await checkLayout(390, 844);
  await clock.click();
  await choose("Night");
  await snapshot("phone");
  await page.keyboard.press("Escape");
  await checkLayout(1440, 900);
  await page.keyboard.press("f");
  await page.locator('[data-flight="true"]').waitFor();
  await snapshot("runway");
  await page.keyboard.press("n");
  assert.equal(await time(), "05:45");
  await page.keyboard.press("m");
  await snapshot("air-chart");
  await page.keyboard.press("Escape");
  for (const [w, h] of sizes) await checkLayout(w, h);
  await snapshot("flight-phone");
  await checkLayout(390, 844);
  await page.locator(".camera").click();
  await page.locator('.road-view[data-camera="driver"]').waitFor({ timeout: 3500 });
  await snapshot("flight-cockpit");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
