// run against the web build with bun scene/check-series.mjs [url]. set shots to a directory for captures.
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tierFor, tiers } from "../deck/rival-drivers.js";
import { packedCourses } from "./packed.mjs";

const { events } = await packedCourses();
const queen = events.find((c) => c.id === "queen");
const job = events.find((c) => c.id === "gallery");
const browser = await chromium.launch({
  headless: process.env.HEADED !== "1",
  channel: "chromium",
  args: [
    "--disable-background-timer-throttling",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
  ],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
const panel = page.locator(".series-panel");
const timer = page.locator(".timing");
const result = page.locator(".event-result");

async function shot(name) {
  if (process.env.SHOTS)
    await page.screenshot({ path: join(process.env.SHOTS, "series-" + name + ".jpg"), quality: 90 });
}

async function openMap() {
  await page.locator(".road-view .events").waitFor({ timeout: 30000 });
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.getByTestId("world").focus();
  await page.keyboard.press("m");
  await panel.waitFor({ timeout: 5000 });
  assert.equal(await page.locator(".atlas").getAttribute("aria-expanded"), "true");
}

async function start(course, tier) {
  await panel.locator('[data-event="' + course.id + '"]').click();
  assert.equal(await panel.locator(".series-detail h2").textContent(), course.name);
  if (course.type === "race") assert.equal(await panel.locator(".lineup b").count(), 3);
  if (tier) await panel.locator('[data-tier="' + tier + '"]').click();
  await shot(course.id);
  await panel.locator(".play-event").click();
  await page.locator('.timing[data-phase="ready"]').waitFor({ timeout: 6500 });
  // a race names the rival tier beside the course. a job has no rivals.
  const title = course.type === "race" ? course.name + " · " + (tier ? tiers[tier] : tierFor(course)).name : course.name;
  assert.equal(await timer.locator(".course-title").textContent(), title);
  assert.equal(await panel.isVisible(), false);
}

async function drive() {
  const { route, grid } = queen;
  // hold the accelerator through the countdown. the car must wait, then launch without a second keydown.
  await page.keyboard.down("w");
  await page.locator(".lights-out").filter({ hasText: /^2$/ }).waitFor({ timeout: 2500 });
  const [x, z, , , , , , idle] = await page
    .getByTestId("city-pose")
    .evaluate((el) => el.textContent.split(",").map(Number));
  assert.ok(Math.hypot(x - grid.x, z - grid.z) < 0.3 && Math.abs(idle) < 0.15, "jumped the start");
  assert.equal(await page.locator(".standings > div").count(), 4);
  assert.equal(await page.locator(".player-row b").textContent(), "4");
  await shot("grid");
  await page.locator('.timing[data-phase="racing"]').waitFor({ timeout: 4500 });
  const started = Date.now();
  let along = 0,
    steering = "",
    peak = 0,
    offset = 0,
    lastProgress = started,
    lastShot = 0;
  for (;;) {
    const { pose, phase, objective } = await page.evaluate(() => ({
      pose: document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number),
      phase: document.querySelector(".timing").dataset.phase,
      objective: document.querySelector(".timing small").textContent,
    }));
    const [x, z, heading, , , , , speed, steer] = pose;
    const match = route.closest([x, z], Math.max(0, along - 10), along + 60);
    if (match.along > along + 0.01) lastProgress = Date.now();
    along = match.along;
    peak = Math.max(peak, speed * 3.6);
    offset = Math.max(offset, match.d);
    if (phase === "complete") break;
    assert.ok(
      Date.now() - lastProgress < 5000 && Date.now() - started < 75000 && offset < 12,
      "lost the course at " + Math.round(along) + " m (" + objective + ")",
    );
    // aim up the road and compensate for steering already applied by the physics engine.
    const [u, v] = route.at(along + Math.max(12, speed * 0.62));
    const delta = Math.atan2(u - x, z - v) - heading - steer * (0.065 + Math.abs(steer) * 0.085);
    const error = Math.atan2(Math.sin(delta), Math.cos(delta));
    const key = error < -0.035 ? "a" : error > 0.035 ? "d" : "";
    if (steering !== key) {
      if (steering) await page.keyboard.up(steering);
      if (key) await page.keyboard.down(key);
      steering = key;
    }
    if (!key && along > [45, 340, 720][lastShot]) await shot("race-" + ++lastShot);
    await page.waitForTimeout(32);
  }
  if (steering) await page.keyboard.up(steering);
  await page.keyboard.up("w");
  await result.waitFor({ timeout: 3500 });
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=speed]").textContent) === 0,
    null,
    { timeout: 1200 },
  );
  await shot("result");
  assert.ok(along >= route.length - 12);
  const place = await result.locator("h2").textContent();
  const stars = await result.locator(".medal .earned").count();
  assert.match(place, /^(1st|2nd|3rd|4th) place$/);
  assert.equal(stars, place === "1st place" ? 3 : place === "2nd place" ? 2 : 1);
  console.log({ place, stars, peak, offset, along });
  return stars;
}

async function replay(stars) {
  const panel = page.locator(".replay");
  const scrub = panel.getByRole("slider");
  const final = await page.getByTestId("city-pose").textContent();
  await result.locator(".watch-run").click();
  await panel.waitFor();
  await page.waitForFunction(() => Number(document.querySelector(".replay input").value) > 170);
  await panel.locator(".playback").click();
  await shot("replay");
  await scrub.evaluate((input) => {
    input.value = "750";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.keyboard.press("c");
  await page.locator(".road-view[data-camera=driver]").waitFor();
  await page.keyboard.press("ArrowLeft");
  await page.waitForFunction(() => document.querySelector(".replay input").value === "450");
  await shot("rewound");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.querySelector(".replay input").value === "750");
  for (const rate of ["2×", "4×", "8×"]) {
    await panel.locator(".speed-up").click();
    assert.equal(await panel.locator(".speed-up").textContent(), rate);
  }
  await page.waitForFunction(
    () => {
      const i = document.querySelector(".replay input");
      return i.value === i.max;
    },
    null,
    { timeout: 9500 },
  );
  await page.keyboard.press("Escape");
  await result.waitFor();
  assert.equal(await page.getByTestId("city-pose").textContent(), final);
  assert.equal(await result.locator(".medal .earned").count(), stars);
  await result.locator(".leave-event").click();
  await page.keyboard.down("w");
  await page.waitForFunction(
    () => Number(document.querySelector("[data-testid=speed]").textContent) > 3,
    null,
    { timeout: 1800 },
  );
  await page.keyboard.up("w");
}

try {
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await openMap();
  assert.equal(await panel.locator("[data-event]").count(), events.length);
  await shot("map");
  await panel.locator('[data-event="crown"]').click();
  assert.equal(await panel.locator(".play-event").isDisabled(), true);
  await panel.locator(".route-event").click();
  await page.locator(".guide").waitFor();
  await page.keyboard.press("m");
  await start(queen);
  const stars = await drive();
  await replay(stars);
  await page.reload();
  await openMap();
  assert.equal(await panel.locator('[data-event="queen"] .earned').count(), stars);
  assert.equal(
    await panel.locator(".career-line b").textContent(),
    stars + " / " + events.length * 3 + " stars",
  );
  await shot("saved");
  await panel.getByRole("button", { name: "Jobs", exact: true }).click();
  assert.equal(await panel.locator('[data-event="queen"]').count(), 0);
  await start(job);
  await page.locator('.timing[data-phase="racing"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator(".standings").isVisible(), false);
  assert.match(await timer.locator("small").textContent(), /Cargo 100%/);
  await shot("job");
  await page.keyboard.press("r");
  await page.locator(".event-picker .cruise").click();
  await timer.waitFor({ state: "hidden", timeout: 3000 });
  await page.locator(".daylight").click();
  const snow = page.locator('.conditions [data-sky="snow"]');
  await snow.click();
  await page.locator('.road-view[data-weather="snow"]').waitFor({ timeout: 3000 });
  assert.equal(await snow.getAttribute("aria-pressed"), "true");
  assert.equal(await page.getByTestId("road-weather").inputValue(), "snow");
  await shot("snow");
  await page.locator('.time-presets [aria-label="Day"]').click();
  await page.locator(".time-close").click();
  await openMap();
  const tower = events.find(c => c.id === "tower");
  await start(tower, "pro");
  assert.equal(await page.locator(".daylight span").textContent(), "23:00");
  assert.equal(await page.getByTestId("road-weather").inputValue(), "rain");
  await page.locator(".lights-out").filter({ hasText: /^2$/ }).waitFor({ timeout: 2500 });
  await shot("tower-grid");
  await page.locator('.timing[data-phase="racing"]').waitFor({ timeout: 4500 });
  const call = timer.locator(".turn-call");
  const { route } = tower;
  async function placeCar(m, rotation = 0) {
    const point = [...route.at(m), route.heading(m) + rotation];
    await page.getByTestId("race-grid").evaluate((el, value) => {
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, point.join(","));
    await page.waitForFunction(([x, z]) => {
      const [a, b] = document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
      return Math.hypot(a - x, b - z) < .3;
    }, point, { timeout: 3000 });
  }
  async function passGate(index) {
    // the simulation publishes the pose before the race has credited the gate.
    await placeCar(route.gates[index]);
    const count = (index + 1) + " / " + route.gates.length + " gates";
    await timer.locator("small").filter({ hasText: count }).waitFor({ timeout: 3000 });
  }
  await passGate(0);
  await passGate(1);
  await placeCar(229);
  await call.filter({ hasText: /Left\s*71 m/ }).waitFor({ timeout: 3000 });
  await shot("tower-left");
  await passGate(2);
  await placeCar(365);
  await call.filter({ hasText: /Right\s*87 m/ }).waitFor({ timeout: 3000 });
  await shot("tower-right");
  await placeCar(350, Math.PI);
  await call.filter({ hasText: "Turn around" }).waitFor({ timeout: 3000 });
  const readTime = () => timer.locator("strong").evaluate(el => {
    const [minutes, seconds] = el.textContent.split(":").map(Number);
    return minutes * 60 + seconds;
  });
  const time = await readTime();
  await page.keyboard.press("r");
  const checkpoint = route.gates[2];
  await page.waitForFunction(([x, z, h]) => {
    const [a, b, yaw] = document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
    return Math.hypot(a - x, b - z) < .3 && Math.cos(yaw - h) > .999;
  }, [...route.at(checkpoint), route.heading(checkpoint)], { timeout: 3000 });
  assert.equal(await page.locator(".event-picker").isVisible(), false);
  assert.match(await timer.locator("small").textContent(), /3 \/ 96 gates/);
  assert.ok(await readTime() >= time && time > 0);
  assert.equal(await page.locator(".standings > div").count(), 4);
  await page.keyboard.press("Shift+r");
  await page.locator('.timing[data-phase="ready"]').waitFor({ timeout: 4000 });
  assert.equal(await timer.locator("strong").textContent(), "0:00.00");
  assert.equal(await timer.locator(".course-title").textContent(), tower.name + " · Pro");
  assert.equal(await page.getByTestId("road-weather").inputValue(), "rain");
  assert.equal(await call.isVisible(), false);
  await page.locator(".road-view .events").click();
  await page.locator(".event-picker .cruise").click();
  await timer.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".daylight span").textContent(), "15:00");
  assert.equal(await page.getByTestId("road-weather").inputValue(), "snow");
  // all three grids request regional streets. a rejected grid used to put
  // the driver back on bremner, leaving the countdown stuck on the map.
  for (const course of events.filter(c => c.regional)) {
    await openMap();
    await start(course);
    const [x, z] = (await page.getByTestId("city-pose").textContent()).split(",").map(Number);
    assert.ok(Math.hypot(x - course.grid.x, z - course.grid.z) < .3);
    assert.equal(await page.getByTestId("road-weather").inputValue(), course.conditions.weather);
    await page.locator('.road-view[data-regional="true"] .guide').waitFor({ timeout: 4500 });
    assert.match(await page.locator(".guide").textContent(), new RegExp(course.name));
    await shot(course.id + "-grid");
    await page.locator(".road-view .events").click();
    await page.locator(".event-picker .cruise").click();
    await timer.waitFor({ state: "hidden" });
    assert.equal(await page.getByTestId("road-weather").inputValue(), "snow");
  }
  await page.locator(".daylight").click();
  await page.route("https://api.open-meteo.com/**", (r) =>
    r.fulfill({
      json: {
        current: { time: Math.floor(Date.now() / 1000), temperature_2m: 9, weather_code: 61, snowfall: 0 },
      },
    }),
  );
  await page.locator("[data-sky=live]").click();
  await page.locator('.road-view[data-weather="rain"]').waitFor({ timeout: 5000 });
  assert.equal(await page.getByTestId("road-weather").inputValue(), "rain");
  await page.locator("[data-sky=clear]").click();
  await page.route("https://api.open-meteo.com/**", (r) => r.fulfill({ status: 503 }));
  await page.locator("[data-sky=live]").click();
  await page.locator(".forecast").filter({ hasText: "unavailable" }).waitFor({ timeout: 5000 });
  assert.equal(await page.getByTestId("road-weather").inputValue(), "clear");
  assert.deepEqual(errors, []);
} catch (e) {
  await shot("failed");
  throw e;
} finally {
  await browser.close();
}
