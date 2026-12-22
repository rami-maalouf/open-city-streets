// verify the browser controls, real contract inputs, local ownership and repair flow.
import assert from "node:assert/strict";
import { join } from "node:path";
import { vehicleFiles } from "../deck/vehicle-options.js";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({
  headless: process.env.HEADLESS === "1",
  channel: "chromium",
  args: ["--disable-backgrounding-occluded-windows", "--mute-audio"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 880 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 180));
  });
  const key = (k) => page.keyboard.press(k);
  const button = (s) => page.locator(s);
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), quality: 93 });
  };
  const load = async () => {
    await page.goto(url);
    await button(".vehicle-choice").waitFor({ timeout: 60000 });
    await button(".loading").waitFor({ state: "detached" });
    await page.getByTestId("world").focus();
  };
  // hold back the first glb until we can read which car the world started in.
  const selection = page.getByTestId("vehicle-input");
  let beforeLoad;
  await page.route("**/deck/" + vehicleFiles.gt, async (route) => {
    try {
      beforeLoad = await selection.inputValue();
    } finally {
      await route.continue();
    }
  }, { times: 1 });
  await load();
  assert.equal(beforeLoad, "gt,0");
  assert.equal(await selection.inputValue(), beforeLoad);
  await key("v");
  const track = button('[data-car="track"]');
  assert.ok(await track.isDisabled());
  assert.deepEqual(await button(".lineup-cars strong").allTextContents(), [
    "Porsche 911 GT3 Touring", "BMW M3 Competition", "Mercedes-AMG G 63", "Porsche 911 GT3",
  ]);
  await shot("garage");
  for (const id of ["trail", "sedan", "gt"]) {
    await button('[data-car="' + id + '"]').click();
    await shot(id);
    assert.ok((await page.getByTestId("vehicle-input").inputValue()).startsWith(id + ","));
  }
  await button('[data-paint="#2852db"]').click();
  await button(".garage .inside").click();
  await button("[data-cabin]").waitFor();
  await shot("cockpit");
  await button(".cabin-map").click();
  await button('.atlas[aria-expanded="true"]').waitFor();
  await key("Escape");
  await button(".daylight").click();
  await button('[data-sky="rain"]').click();
  await key("Escape");
  await button('[data-weather="rain"]').waitFor();
  await key("n");
  await shot("rain");
  await page.keyboard.down("w");
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=speed]").textContent) > 43);
  await page.keyboard.up("w");
  // send a reproducible oncoming traffic contact through the same boundary as the lane simulation.
  await page.evaluate(async () => {
    const { trafficImpact } = await import("/deck/drive-controls.js");
    const [x, z, h] = document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
    trafficImpact([1, x + Math.sin(h) * 3, z - Math.cos(h) * 3, Math.sin(h), -Math.cos(h), 0, 7].join(","));
  });
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=damage]").textContent) > 0);
  await page.keyboard.down("Space");
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=speed]").textContent) === 0);
  await page.keyboard.up("Space");
  await key("v");
  await button(".repair").waitFor();
  await shot("repair");
  await button(".repair").click();
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=damage]").textContent) === 0);
  await button(".garage .drive").click();
  await shot("chase");
  // seed a completed event in this isolated browser only.
  await page.evaluate(() =>
    localStorage.setItem(
      "toronto-drive/v1/city-events",
      JSON.stringify({ queen: { stars: 3, ticks: 3115 } }),
    ),
  );
  await load();
  await key("v");
  assert.equal(await button('[data-paint="#2852db"]').getAttribute("aria-pressed"), "true");
  assert.ok(await track.isEnabled());
  await page.setViewportSize({ width: 568, height: 320 });
  const fits = await button(".lineup-cars button").evaluateAll((buttons) =>
    buttons.every((b) => b.scrollWidth <= b.clientWidth && b.querySelector("strong").offsetHeight <= b.clientHeight),
  );
  assert.ok(fits, "production model names and the available purchase fit short landscape screens");
  await shot("landscape-offer");
  await page.setViewportSize({ width: 1440, height: 880 });
  await track.click();
  assert.ok((await page.getByTestId("vehicle-input").inputValue()).startsWith("track,"));
  assert.match(await button(".cr-label").textContent(), /^0 CR/);
  await shot("track");
  await load();
  assert.equal(await selection.inputValue(), "track,0");
  await key("v");
  assert.equal(await track.getAttribute("aria-pressed"), "true");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("portrait-garage");
  await button(".garage .inside").click();
  await button("[data-cabin]").waitFor();
  await shot("portrait-seat");
  await key("q");
  await key("i");
  await button("[data-cabin]").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log("Garage, paint, cockpit, weather, impact, repair and ownership passed");
} finally {
  await browser.close();
}
