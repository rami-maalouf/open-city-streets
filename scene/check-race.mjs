// drive a complete event using only the same keys as a player, watching the actual pose.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { packedCourses } from "./packed.mjs";
const { courses } = await packedCourses();
const course = courses.find((c) => c.id === (process.argv[2] ?? "eaton"));
const browser = await chromium.launch({
  headless: process.env.HEADED !== "1",
  channel: "chromium",
  args: [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  async function shot(name) {
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, course.id + "-" + name + ".jpg"), quality: 90 });
  }
  await page.goto(process.argv[3] || "http://127.0.0.1:8765/");
  await page.locator(".road-view .events").waitFor({ timeout: 30000 });
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.waitForFunction(
    () => document.querySelector("[data-testid=city-pose]")?.textContent.split(",").length === 15,
  );
  await page.waitForTimeout(650);
  await page.getByTestId("world").focus();
  await page.keyboard.press("r");
  await page.locator(".event-picker").waitFor({ timeout: 4500 });
  await shot("menu");
  await page.locator(".courses ." + course.id).click();
  await page.locator("[data-phase=ready]").waitFor({ timeout: 6000 });
  await page.waitForTimeout(650);
  await shot("ready");
  const route = course.route;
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
  let along = 0,
    maxSpeed = 0,
    hit = 0,
    maxOff = 0,
    logPoint = -1,
    frameCount = 0,
    lastProgress = Date.now(),
    minProgress = 0;
  const started = Date.now();
  const shots = {
    eaton: [145, 470, 900, 1660, 2010, 2345],
    circuit: [2610, 3330, 4210, 4800, 5000, 5220],
    quay: [37, 112, 250, 347],
  }[course.id];
  while (Date.now() - started < route.length * 130 + 12000) {
    const { p, complete, gate } = await page.evaluate(() => ({
      p: document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number),
      complete: document.querySelector(".timing").dataset.phase === "complete",
      gate: document.querySelector(".timing small").textContent,
    }));
    if (complete) break;
    const [x, z, h, , , , , speed, steer, , impact] = p;
    const match = route.closest([x, z], Math.max(0, along - 12), along + 40);
    along = match.along;
    frameCount++;
    maxSpeed = Math.max(maxSpeed, speed * 3.6);
    maxOff = Math.max(maxOff, match.d);
    hit = Math.max(impact, hit);
    if (along > minProgress + 4) {
      minProgress = along;
      lastProgress = Date.now();
    }
    if (Date.now() - lastProgress > 4000 || match.d > 30) {
      console.error("lost", p, along, match, gate);
      await shot("lost");
      throw new Error("stopped making progress");
    }
    const bend = route.turns.find((t) => t.m > along - 6);
    const until = bend ? bend.m - along : 9999;
    const ahead = until < 20 ? 6.6 : Math.max(7, Math.min(20, speed * 0.56));
    const [u, v] = route.at(along + ahead);
    const direction = Math.atan2(u - x, z - v);
    const compensation = steer * (0.065 + Math.abs(steer) * 0.085);
    const delta = direction - h - compensation;
    const error = Math.atan2(Math.sin(delta), Math.cos(delta));
    const cap = along < 365 ? 22 : 31;
    const target = Math.min(
      cap,
      Math.sqrt(7.4 ** 2 + 20 * Math.max(0, until - 13)),
      Math.sqrt(9 ** 2 + 19 * Math.max(0, route.length - along - 13)),
    );
    await key("w", speed < target - 0.35);
    await key("s", speed > target + 1.1);
    await key("a", error < -0.039);
    await key("d", error > 0.039);
    if (Math.floor(along / 150) !== logPoint) {
      logPoint = Math.floor(along / 150);
      console.log(
        "m",
        along.toFixed(1),
        "offset",
        match.d.toFixed(1),
        "speed",
        (speed * 3.6).toFixed(1),
        "gate",
        gate,
      );
    }
    if (shots.length && along > shots[0]) {
      const name = shots.shift();
      if (!held.has("a") && !held.has("d")) await shot(String(name));
    }
    await page.waitForTimeout(32);
  }
  for (const k of held) await page.keyboard.up(k);
  await page.keyboard.down("Space");
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=speed]").textContent) === 0,
    null,
    { timeout: 5000 },
  );
  await page.keyboard.up("Space");
  await shot("finished");
  const finish = await page.locator(".timing").getAttribute("data-phase");
  console.log({ finish, along, maxSpeed, hit, maxOff, frameCount, time: (Date.now() - started) / 1000 });
  assert.equal(finish, "complete");
  assert.equal(await page.locator(".timing small").textContent(), "Personal best · Races to retry");
  const replay = await page.evaluate(() =>
    Object.keys(localStorage).find((key) => key.startsWith("toronto-drive/v1/")),
  );
  assert.ok(replay);
  if (process.env.RECORDS) {
    assert.equal(hit, 0, "the pace ghost must finish cleanly");
    const record = await page.evaluate((key) => localStorage.getItem(key), replay);
    await Bun.write(join(process.env.RECORDS, course.id + ".json"), record);
  }
  assert.equal(await page.locator(".solo-finish tbody tr").count(),route.gates.length);
  const poster = page.locator(".poster-choice"), hung = () => page.evaluate(() => JSON.parse(localStorage.getItem("toronto-drive/poster/v1")));
  // this trial ends below the big screen of the mall, and a poster of the run can hang there.
  if (course.id === "eaton") {
    await page.evaluate(() => (window.sameCity = true));
    const offer = page.locator(".solo-finish .trial-poster"), driven = await page.locator(".solo-finish h2").textContent();
    // a look at the designs leaves nothing behind.
    await offer.click();
    await poster.waitFor();
    await page.waitForTimeout(2500);
    await shot("poster");
    await page.keyboard.press("ArrowRight");
    assert.equal(await poster.locator("[aria-pressed=true]").textContent(), "Stripes");
    await page.keyboard.press("Escape");
    await poster.waitFor({ state: "hidden" });
    assert.equal(await hung(), null);
    // the poster that goes up has the time of the run.
    await offer.click();
    await poster.getByRole("button", { name: "Stripes" }).click();
    await poster.getByRole("button", { name: "Put it up" }).click();
    assert.equal((await hung()).time, driven);
  } else assert.equal(await page.locator(".solo-finish .trial-poster").isVisible(), false);
  await page.locator(".solo-finish .trial-actions button").first().click();
  if (course.id === "eaton") {
    // the car, the whole poster and no display in one picture, from the curb lane of dundas street.
    await page.evaluate(async () => (await import("/deck/drive-controls.js")).journey("drive", -1736, -962, 2.753));
    await page.waitForTimeout(3000);
    await page.getByTestId("world").focus();
    await page.keyboard.press("h");
    await page.waitForTimeout(400);
    await shot("poster-street");
    await page.keyboard.press("h");
    // the picture of the mall comes back in the same city.
    await page.keyboard.press("r");
    await page.getByRole("button", { name: "Take down my poster" }).click();
    await page.waitForTimeout(400);
    await shot("poster-down");
    assert.equal(await hung(), null);
    assert.equal(await page.evaluate(() => window.sameCity), true);
  }
  await page.keyboard.press("e");
  await page.waitForFunction(() => document.querySelector("[data-testid=world]").dataset.walking === "true");
  await page.waitForTimeout(420);
  await shot("onfoot");
  await page.keyboard.press("r");
  await page.locator(".courses ." + course.id).click();
  await page.waitForFunction(
    () => document.querySelector("[data-testid=world]").dataset.walking === "false",
    null,
    { timeout: 3500 },
  );
  await page.keyboard.down("w");
  await page.waitForTimeout(650);
  await page.keyboard.up("w");
  await page.waitForTimeout(1250);
  await shot("ghost");
  assert.match(await page.locator(".timing small").textContent(), /Best/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
