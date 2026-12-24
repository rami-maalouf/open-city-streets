// a car breaks down on the rails of the 501. call a tow for one, and leave another one to the city.
// usage: bun scene/check-callout.mjs [url of toronto]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({
  headless: process.env.HEADED !== "1",
  channel: "chromium",
  args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
});

async function city() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  const view = page.locator(".road-view"),
    // the scheduled arrival has a note of the same kind.
    chip = page.locator(".call-out:not(.inbound-card)");
  await view.locator(".events").waitFor();
  await view.locator(".loading").waitFor({ state: "detached" });
  await page.getByTestId("world").focus();
  await page.evaluate(async () => {
    const { Scene } = await import("/deck/three.js"),
      { onAfterRender } = Scene.prototype,
      view = document.querySelector(".road-view");
    const seen = (window.call = { scenes: new Set(), states: [] });
    Scene.prototype.onAfterRender = function (...args) {
      onAfterRender.apply(this, args);
      if (this.getObjectByName("player-car")) seen.scenes.add(this);
    };
    new MutationObserver(() => {
      const [state] = view.dataset.call.split(",");
      if (state && state !== seen.states.at(-1)) seen.states.push(state);
    }).observe(view, { attributeFilter: ["data-call"] });
    // the streetcar that stands or drives nearest to a place.
    seen.streetcar = (x, z) => {
      const all = [...seen.scenes].flatMap((scene) => scene.children.filter((o) => o.name === "streetcar" && o.visible)).map(({ position: p }) => [p.x, p.z]);
      return all.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))[0];
    };
  });
  const state = (name, timeout) => page.waitForFunction((name) => window.call.states.includes(name), name, { timeout });
  const go = (...a) => page.evaluate(async (a) => (await import("/deck/drive-controls.js")).journey(...a), a);
  const photo = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), type: "jpeg", quality: 90 });
    console.log(name + ":", (await chip.isVisible()) ? (await chip.innerText()).replaceAll(/\s*\n\s*/g, " / ") : "no chip");
  };
  await go("drive", -900, 60, 0);
  await state("stalled", 150000);
  await chip.filter({ hasText: /501 blocked at/ }).waitFor();
  const [x, z] = await view.evaluate((el) => el.dataset.call.split(",").slice(1).map(Number));
  return { page, view, chip, errors, state, go, photo, x, z };
}

async function help() {
  const { page, view, chip, errors, state, go, photo, x, z } = await city();
  await photo("a car broke down");
  // which way the rails go there.
  const [dx, dz] = await page.evaluate(async ([x, z]) => {
    const { services } = await (await fetch("/deck/streetcars.json")).json();
    let best = [9];
    for (const { route, points } of services)
      for (let i = 1; route === "501" && i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]],
          long = Math.hypot(b[0] - a[0], b[1] - a[1]),
          [u, v] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long],
          s = Math.max(0, Math.min(long, (x - a[0]) * u + (z - a[1]) * v)),
          off = Math.hypot(a[0] + u * s - x, a[1] + v * s - z);
        if (off < best[0]) best = [off, u, v];
      }
    return best.slice(1);
  }, [x, z]);
  const at = (along, right) => [x + dx * along - dz * right, z + dz * along + dx * right],
    heading = Math.atan2(dx, -dz);
  // first the driver stops on the rails, in the way of the tow.
  await go("drive", ...at(11, 0), heading);
  const streetcar = () => page.evaluate(([x, z]) => window.call.streetcar(x, z), [x, z]);
  const off = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
  await page.waitForFunction(([x, z]) => {
    const [a, b] = window.call.streetcar(x, z) ?? [];
    return Math.hypot(a - x, b - z) < 24;
  }, [x, z], { timeout: 90000 });
  await page.waitForTimeout(4000);
  const stop = await streetcar();
  await go("visit", ...at(11, 0), heading, ...at(2.6, 7.5), Math.atan2(-dx - 1.2 * -dz, -(-dz - 1.2 * dx)));
  const answer = page.locator(".greeting .reply");
  for (const [ask, reply] of [["Check on the driver", /just died/], ["Call a tow", /Thank you/]]) {
    await page.locator(".greeting .say-hello:visible", { hasText: ask }).waitFor({ timeout: 15000 });
    await page.keyboard.press("q");
    await answer.filter({ hasText: reply }).waitFor();
    await photo(ask.toLowerCase());
  }
  await state("coming", 20000);
  await page.waitForTimeout(6000);
  await photo("their own car is in the way");
  assert.match(await chip.innerText(), /Your car is on the tracks/);
  assert.ok(off(await streetcar(), stop) < 0.05, "the streetcar did not wait");
  await go("visit", ...at(-9, 4.1), heading, ...at(8, 7), Math.atan2(-dx, dz));
  for (const name of ["passing", "backing", "hooking", "leaving", "clear"]) {
    await state(name, 60000);
    await photo(name);
  }
  assert.match(await chip.innerText(), /The 501 is moving again/);
  await page.waitForTimeout(9000);
  const { scenes, states } = await page.evaluate(() => ({ scenes: window.call.scenes.size, states: window.call.states }));
  assert.ok(!(await streetcar()) || off(await streetcar(), stop) > 10, "the streetcar did not go on");
  assert.deepEqual(states, ["stalled", "coming", "passing", "backing", "hooking", "leaving", "clear"]);
  assert.equal(scenes, 1);
  assert.ok(Number(await view.getAttribute("data-traffic")) > 0 && Number(await view.getAttribute("data-pedestrians")) > 0);
  assert.deepEqual(errors, []);
}

async function leave() {
  const { page, chip, errors, state, photo } = await city();
  await page.getByRole("button", { name: "Leave it to the city" }).click();
  await chip.waitFor({ state: "hidden" });
  await photo("left to the city");
  await state("clear", 150000);
  assert.deepEqual(errors, []);
}

try {
  await Promise.all([help(), leave()]);
} finally {
  await browser.close();
}
