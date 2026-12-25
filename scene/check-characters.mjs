// select, drive, reload and remove the crew cars. a retired character must leave the driver's
// regular car, paint and purchases intact.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { characters } from "../deck/vehicle-options.js";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ headless: true, channel: "chromium", args: ["--mute-audio"] });

async function run(mobile) {
  const label = mobile ? "touch" : "desktop";
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 880 },
    hasTouch: mobile,
  });
  const downloads = [], errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 300)));
  page.on("request", (req) => {
    if (/\/characters\/.*\.glb/.test(req.url())) downloads.push(req.url());
  });
  await page.addInitScript(() => {
    if (localStorage.getItem("toronto-drive:garage:1")) return;
    localStorage.setItem("toronto-drive:garage:1", JSON.stringify({
      vehicle: "sedan", character: "retired", paint: { sedan: "#2852db" }, owned: true,
    }));
    localStorage.setItem("toronto-drive/v1/clock", JSON.stringify({ hour: 16, mode: "fixed" }));
  });
  const selection = page.getByTestId("vehicle-input");
  const garage = page.locator(".garage");
  const press = (node) => (mobile ? node.tap() : node.click());
  const load = async () => {
    await page.goto(url);
    await page.locator(".vehicle-choice").waitFor({ state: "attached", timeout: 60000 });
    await page.locator(".loading").waitFor({ state: "detached", timeout: 60000 });
  };
  const open = async () => {
    if (mobile) {
      await page.locator(".quick-menu").tap();
      await page.locator('[data-item="garage"]').tap();
    } else {
      await page.getByTestId("world").focus();
      await page.keyboard.press("v");
    }
    await garage.waitFor();
  };
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(process.env.SHOTS, `${label}-${name}.jpg`), quality: 92 });
  };
  await load();
  assert.equal(await selection.inputValue(), "sedan,0");
  await open();
  assert.ok(await garage.locator('[data-car="sedan"][aria-pressed="true"]').isVisible());
  assert.ok(await garage.locator('[data-paint="#2852db"][aria-pressed="true"]').isVisible());
  assert.deepEqual(downloads, []);
  await press(garage.locator('[data-page="characters"]'));
  for (const { id, name } of characters) {
    await press(garage.locator(`[data-character="${id}"]`));
    await garage.locator(`[data-character="${id}"][aria-pressed="true"]`).waitFor({ timeout: 15000 });
    assert.match(await selection.inputValue(), new RegExp(`^${id},`));
    assert.equal(await garage.locator(".drive").textContent(), "Drive " + name);
    await shot(id);
  }
  assert.equal(downloads.length, characters.length);
  const last = characters.at(-1);
  await press(garage.locator(".drive"));
  await garage.waitFor({ state: "hidden" });
  if (!mobile) {
    await page.keyboard.down("w");
    await page.waitForTimeout(2500);
    await shot("driving");
    await page.keyboard.up("w");
    await page.keyboard.press("i");
    await shot("cockpit");
  }
  // the saved character comes back from this device, without another download.
  await load();
  assert.match(await selection.inputValue(), new RegExp(`^${last.id},`));
  await open();
  await garage.locator(`[data-character="${last.id}"][aria-pressed="true"]`).waitFor({ timeout: 15000 });
  assert.equal(downloads.length, characters.length);
  await press(garage.locator(`[data-remove="${last.id}"]`));
  await page.waitForFunction(() => /^(sedan|gt),/.test(document.querySelector('[data-testid="vehicle-input"]').value));
  await press(garage.locator('[data-page="cars"]'));
  await press(garage.locator('[data-car="track"]'));
  assert.match(await selection.inputValue(), /^track,/);
  assert.deepEqual(errors, []);
  console.log(label, "selected, drove, restored and removed the crew");
  await page.close();
}

try {
  const results = await Promise.allSettled([run(false), run(true)]);
  for (const { reason } of results) if (reason) throw reason;
} finally {
  await browser.close();
}
