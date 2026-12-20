// drive harbourfront with the player's keyboard and the same plan as the guide.
// run with bun scene/check-line.mjs [url]. set shots via the SHOTS environment variable.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { makeCourses } from "../deck/routes.js";
import { planRacingLine } from "../deck/racing-line.js";
import district from "../deck/district.json";

const { route } = makeCourses(district.roads).courses.find(c => c.id === "quay");
const file = Bun.file(new URL("../deck/bremner.glb", import.meta.url));
const size = Buffer.from(await file.slice(12, 16).arrayBuffer()).readUInt32LE();
const { nodes } = await file.slice(20, 20 + size).json();
const parking = JSON.parse(nodes.find(n => n.name === "grass").extras.parking);
const line = planRacingLine(route, district, { parking });
const browser = await chromium.launch({
  headless: false,
  args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", error => {
    errors.push(error.message);
    console.error(error.message);
  });
  async function shot(name) {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, "line-" + name + ".jpg"), quality: 90 });
  }
  await page.goto(process.argv[2] ?? "http://127.0.0.1:8765/");
  await page.locator(".road-view .events").waitFor({ timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.getByTestId("world").focus();
  await page.keyboard.press("r");
  await page.locator(".event-picker").waitFor({ timeout: 5000 });
  for (const mode of ["off", "corners", "full"]) {
    const option = page.locator('[data-line="' + mode + '"]');
    await option.click();
    assert.equal(await option.getAttribute("aria-pressed"), "true");
  }
  await shot("menu");
  await page.locator(".courses .quay").click();
  await page.locator("[data-phase=ready]").waitFor({ timeout: 6000 });
  await page.waitForTimeout(680);
  await shot("ready");

  const held = new Set();
  async function key(k, on) {
    if (on === held.has(k)) return;
    if (on) {
      await page.keyboard.down(k);
      held.add(k);
    } else {
      await page.keyboard.up(k);
      held.delete(k);
    }
  }
  let along = 0, maxSpeed = 0, hit = 0, maxOff = 0, samples = 0;
  const shots = [10, 88, 181, 227, 316];
  const start = Date.now();
  while (Date.now() - start < 60000) {
    const { pose, phase } = await page.evaluate(() => ({
      pose: document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number),
      phase: document.querySelector(".timing").dataset.phase,
    }));
    const [x, z, heading, , , , , speed, steer, , impact] = pose;
    const match = route.closest([x, z], Math.max(0, along - 12), along + 40);
    along = match.along;
    samples++;
    maxSpeed = Math.max(maxSpeed, speed * 3.6);
    maxOff = Math.max(maxOff, match.d);
    hit = Math.max(hit, impact);
    if (phase === "complete") break;
    assert.ok(match.d < 14, "left the road at " + along);
    // look through the turn. compensate for steering inertia and allow time
    // to release the accelerator before committing to the braking envelope.
    const look = Math.max(6.2, Math.min(21, speed * .59));
    const aim = line.sample(along + look);
    const delta = Math.atan2(aim.x - x, z - aim.z) - heading - steer * (.065 + Math.abs(steer) * .085);
    const error = Math.atan2(Math.sin(delta), Math.cos(delta));
    const target = Math.min(line.sample(along + 4).speed, line.limit(along + speed * .3)) * .93;
    await key("w", speed < target - .25);
    await key("s", speed > target + .7);
    await key("a", error < -.035);
    await key("d", error > .035);
    if (shots.length && along >= shots[0]) {
      console.log({ along, speed, target, maxOff, hit });
      const station = shots.shift();
      if (!held.has("a") && !held.has("d")) await shot(String(station));
    }
    await page.waitForTimeout(24);
  }
  for (const k of held) await page.keyboard.up(k);
  await shot("finish");
  assert.equal(await page.locator(".timing").getAttribute("data-phase"), "complete");
  const time = await page.locator(".timing strong").textContent();
  console.log({ time, maxSpeed, hit, maxOff, samples });
  assert.equal(hit, 0, "contact during the time trial");
  await page.locator(".solo-finish .trial-retry").click();
  await page.locator("[data-phase=ready]").waitFor({timeout:5000});
  assert.equal(await page.locator(".solo-finish").isVisible(), false);
  await page.keyboard.down("w");
  await page.locator("[data-phase=racing]").waitFor({timeout:5000});
  await page.keyboard.up("w");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
