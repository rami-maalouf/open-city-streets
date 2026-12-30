// hold q in the car, the plane and the boat. the view back is the same from every camera, also after
// a drag, and the camera that was there before comes back with the release. somebody who turns their
// head in the seat of the driver or the pilot still sits there.
// usage: bun scene/check-rear-view.mjs [url of toronto]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ headless: process.env.HEADED !== "1", channel: "chromium" });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const faults = [];

async function city(name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(45000);
  page.on("pageerror", (e) => faults.push(name + ": " + e.message));
  await page.goto(url);
  await page.locator(".quick-menu").waitFor();
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.evaluate(async () => {
    const { Scene, Vector3 } = await import("/deck/three.js"), { onAfterRender } = Scene.prototype, ahead = new Vector3();
    Scene.prototype.onAfterRender = function (renderer, scene, camera, ...rest) {
      onAfterRender.call(this, renderer, scene, camera, ...rest);
      // the mirrors, the sky and the warm-up draw smaller pictures of their own.
      if (!camera.isPerspectiveCamera || renderer.getRenderTarget()?.width < 600 || !this.getObjectByName("player-car")) return;
      camera.getWorldDirection(ahead);
      window.eye = { yaw: Math.atan2(ahead.x, -ahead.z), pitch: Math.asin(ahead.y) };
    };
  });
  const { keyboard, mouse } = page, wait = (ms) => page.waitForTimeout(ms);
  // the camera once it rests. frames count here and not time, so a busy machine changes nothing.
  const look = () => page.evaluate(async () => {
    let last, calm = 0;
    for (let i = 0; i < 150 && (i < 24 || calm < 12); i++) {
      await new Promise(requestAnimationFrame);
      const { yaw, pitch } = window.eye ?? {};
      calm = yaw !== undefined && Math.abs(yaw - last?.yaw) + Math.abs(pitch - last?.pitch) < 0.0005 ? calm + 1 : 0;
      last = window.eye;
    }
    return window.eye;
  });
  const camera = (mode) => page.locator(`.road-view[data-camera="${mode}"]`).waitFor({ timeout: 5000 });
  const drag = async (dx, dy) => {
    await mouse.move(480, 260);
    await mouse.down();
    await mouse.move(480 + dx, 260 + dy, { steps: 4 });
    await mouse.up();
  };
  let back;
  const same = (label, now, then, room = 0.06) => {
    const yaw = Math.abs(wrap(now.yaw - then.yaw)), pitch = Math.abs(now.pitch - then.pitch);
    const good = yaw < room && pitch < room;
    console.log((good ? "ok    " : "FAULT ") + `${name}, ${label}: ${yaw.toFixed(2)} / ${pitch.toFixed(2)} rad off`);
    if (!good) faults.push(`${name}, ${label}`);
  };
  // the first camera sets the view back that all the others must show.
  async function glance(label, { still = true, during } = {}) {
    const before = await look();
    await keyboard.down("q");
    const now = await look();
    if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${name}-${label}.jpg`.replaceAll(" ", "-")), type: "jpeg", quality: 80 });
    if (!back) {
      back = now;
      assert.ok(Math.abs(wrap(now.yaw - before.yaw)) > 2, name + " never looks back");
    }
    same(label, now, back);
    if (during) {
      await during();
      same(label + ", dragged while held", await look(), back);
    }
    await keyboard.up("q");
    if (still) same(label + ", released", await look(), before);
  }
  await page.getByTestId("world").focus();
  return { page, keyboard, camera, drag, look, glance, wait };
}

async function car() {
  const { page, keyboard, camera, drag, look, glance, wait } = await city("car");
  await camera("chase");
  await glance("chase");
  await drag(260, 30);
  await camera("free");
  await glance("moved from chase", { during: () => drag(-120, 0) });
  await keyboard.press("Escape");
  await camera("chase");
  await glance("chase", { during: () => drag(200, 0) });
  await keyboard.press("t");
  await camera("tower");
  await glance("tower");
  await keyboard.press("t");
  await keyboard.press("i");
  await camera("driver");
  await glance("driver");
  await drag(200, 0);
  await camera("free");
  await glance("moved from driver");
  await keyboard.press("v");
  await camera("showroom");
  await keyboard.press("v");
  // the garage gives back the seat.
  await camera("driver");
  await keyboard.press("c");
  await camera("cinematic");
  await glance("cinematic", { still: false });
  await page.evaluate(async () => (await import("/deck/drive-controls.js")).visitRoom("garage"));
  await page.locator('[data-room="garage"]').waitFor();
  await wait(700);
  await drag(200, 0);
  await camera("free");
  // the car stands in another direction here.
  const before = await look();
  await keyboard.down("q");
  const after = await look();
  await keyboard.up("q");
  if (Math.abs(wrap(after.yaw - before.yaw)) < 1) faults.push("car, moved in the parking garage");
}

async function plane() {
  const { page, keyboard, camera, drag, glance, wait } = await city("plane");
  await keyboard.press("f");
  await page.locator('[data-flight="true"]').waitFor();
  await wait(1500);
  await glance("chase");
  await drag(260, 40);
  await camera("free");
  await glance("moved from chase", { during: () => drag(-120, 0) });
  for (const mode of ["driver", "window"]) {
    // c first gives back the camera from before the drag.
    await keyboard.press("Escape");
    for (let i = 0; i < 4 && (await page.locator(".road-view").getAttribute("data-camera")) !== mode; i++) {
      await keyboard.press("c");
      await wait(150);
    }
    await camera(mode);
    await glance(mode);
    await drag(120, 0);
    await camera("free");
    await glance("moved from " + mode);
    // the help would cover the instruments.
    if (mode === "driver" && (await page.locator(".flight-help").isVisible())) faults.push("plane, help over the instruments");
  }
  await keyboard.press("t");
  await camera("tower");
  await glance("tower", { still: false });
}

async function boat() {
  const { page, keyboard, camera, drag, glance, wait } = await city("boat");
  await keyboard.press("u");
  await page.locator("[data-watercraft]").waitFor();
  await wait(1200);
  await glance("chase");
  await drag(200, 220);
  await camera("free");
  await glance("moved from chase", { during: () => drag(-120, 0) });
  await keyboard.press("c");
  await camera("chase");
  await glance("chase", { during: () => drag(200, 0) });
  for (const mode of ["helm", "side"]) {
    await keyboard.press("c");
    if ((await page.locator(".road-view").getAttribute("data-camera")) !== mode) await keyboard.press("c");
    await camera(mode);
    await glance(mode);
  }
}

const only = process.argv[3];
const runs = Object.entries({ car, plane, boat }).filter(([name]) => !only || name === only);
for (const [i, run] of (await Promise.allSettled(runs.map(([, run]) => run()))).entries())
  if (run.reason) faults.push(runs[i][0] + ": " + run.reason.message);
await browser.close();
assert.deepEqual(faults, []);
console.log("the view back works from every camera");
