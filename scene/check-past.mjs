// drive the time run in the real game with keys: launch it from the board, find both photographs and stop at old city hall.
// usage: bun scene/check-past.mjs [url]     SHOTS=<folder> keeps pictures, ENGINE=webkit or PHONE=1 changes the screen, CRASH=1 leaves the road
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { packedCourses } from "./packed.mjs";

const safari = process.env.ENGINE === "webkit", phone = !!process.env.PHONE, crash = !!process.env.CRASH;
const browser = await (safari ? webkit.launch() : chromium.launch({ channel: "chromium", args: ["--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] }));
const course = (await packedCourses()).events.find(({ id }) => id === "bay"), { route } = course;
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
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".loading").waitFor({ state: "detached", timeout: 90000 });
  // nobody pays for the old city before a run.
  const before = await page.evaluate(() => performance.getEntriesByType("resource").filter(({ name }) => /\/past[/-]|\/past\.js/.test(name)).length);
  assert.equal(before, 0, "the old city loads before somebody wants it");
  await page.locator(".atlas").click();
  await page.locator('[data-event="bay"]').click();
  await shot("board");
  const began = performance.now();
  await page.locator(".play-event").click();
  await page.locator("dialog[open]").waitFor({ timeout: 4000 });
  await shot("dialog");
  await page.locator('.timing[data-phase="ready"], .timing[data-phase="racing"]').first().waitFor({ timeout: 90000 });
  const waited = performance.now() - began;
  await page.waitForTimeout(700);
  await shot("grid");
  await page.locator('.timing[data-phase="racing"]').waitFor({ timeout: 9000 });
  await page.evaluate(() => {
    window.beats = [];
    let last = performance.now();
    requestAnimationFrame(function beat(now) {
      window.beats.push(now - last);
      last = now;
      if (window.beats.length < 6000) requestAnimationFrame(beat);
    });
  });
  const read = () => page.evaluate(() => {
    const text = (id) => document.querySelector(`[data-testid=${id}]`).textContent, [x, z, heading, , , , , speed, , , impact] = text("city-pose").split(",").map(Number);
    return { x, z, heading, speed, impact, year: +text("year"), shown: document.querySelector(".past-year").textContent, print: document.querySelector(".past-print.shown b")?.textContent ?? "", phase: document.querySelector(".timing").dataset.phase, objective: document.querySelector(".timing small").textContent };
  });
  const held = new Set();
  async function key(code, on) {
    if (held.has(code) === on) return;
    on ? held.add(code) : held.delete(code);
    await page.keyboard[on ? "down" : "up"](code);
  }
  const marks = [1990, 1960, 1940, 1915], near = [220, 110, 45], rows = [], prints = new Set();
  let brake = false, state, after = 0;
  for (const end = performance.now() + 70000; performance.now() < end;) {
    state = await read();
    if (state.phase === "complete") break;
    const { x, z, heading, speed, year } = state, { along } = route.closest([x, z]), ahead = Math.min(route.length - 0.5, along + 9 + speed * 0.45);
    const [u, v] = route.at(ahead), side = Math.PI / 2 + route.heading(ahead), lane = along > 330 ? 2.2 : 0;
    const want = Math.atan2(u + Math.sin(side) * lane - x, z - (v - Math.cos(side) * lane)), turn = Math.atan2(Math.sin(want - heading), Math.cos(want - heading));
    const off = crash && along > 520 ? 0.5 : 0, left = route.length - along;
    // stop within the last gate, as a person does: brake for the rest of the way.
    brake ||= speed ** 2 / 11 > left - 3;
    // the year of the next photograph is a speed, and the car holds it.
    const next = course.photos.find((photo) => photo.along + 20 > along), goal = next ? (2026.5 - next.year) / 3.6 : 60;
    await key("w", brake ? speed < Math.min(4, left / 3) : speed < goal);
    await key("s", brake ? speed > Math.max(1, left / 2) || (left < 5 && speed > 0.4) : speed > goal + 0.8);
    await key("d", turn + off > 0.012);
    await key("a", turn + off < -0.012);
    if (marks.length && year < marks[0]) await shot("year-" + marks.shift());
    if (state.print && !prints.has(state.print)) {
      prints.add(state.print);
      await page.waitForTimeout(420);
      await shot("print-" + prints.size);
    }
    if (!after && prints.size === 2 && along > 470) after = await shot("old-street") ?? 1;
    if (near.length && left < near[0]) await shot("hall-" + near.shift());
    if (!rows.length || along - rows.at(-1)[0] > 30) rows.push([Math.round(along), Math.round(speed * 3.6), Math.round(year), +state.impact.toFixed(2), state.objective]);
    await page.waitForTimeout(12);
  }
  for (const code of [...held]) await key(code, false);
  await page.waitForTimeout(900);
  await shot("result");
  console.log("metre km/h year impact\n" + rows.map((row) => row.join(" ")).join("\n"));
  const beats = (await page.evaluate(() => window.beats)).slice(2).sort((a, b) => a - b), at = (part) => +beats[Math.floor((beats.length - 1) * part)].toFixed(1);
  console.log(`the old city was ready after ${Math.round(waited)} ms. ${beats.length} pictures, half within ${at(0.5)} ms, 99 of 100 within ${at(0.99)} ms, the longest ${at(1)} ms`);
  const result = await page.locator(".event-result").innerText();
  console.log(result.replace(/\n+/g, " | "));
  if (!crash) {
    assert.equal(state.phase, "complete");
    assert.equal(prints.size, 2, "both photographs must show");
    assert.match(result, /back in the present/i);
    assert.equal(await page.locator(".event-result .earned").count(), 3);
  }
  // a replay drives through the same years, although the car stands at the finish.
  if (!crash) {
    await page.locator(".watch-run").click();
    await page.waitForFunction(() => +document.querySelector(".past-year").textContent < 1910, null, { timeout: 20000 });
    await page.waitForTimeout(1500);
    await shot("replay");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => +document.querySelector(".past-year").textContent > 2020, null, { timeout: 5000 });
  }
  // the present comes back, also after the run.
  await page.locator(".leave-event").click();
  await page.waitForTimeout(1500);
  assert.equal((await read()).year, 0);
  assert.equal(await page.locator(".past-year").isVisible(), false);
  await shot("present");
  assert.deepEqual(errors, []);
  console.log("ok");
} catch (error) {
  const page = browser.contexts()[0]?.pages()[0];
  if (process.env.SHOTS) await page?.screenshot({ path: join(process.env.SHOTS, "failed.jpg"), type: "jpeg", quality: 88 }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
