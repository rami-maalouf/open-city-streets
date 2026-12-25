// walk around the cn tower in the packaged game, with a mouse and keys, and again with fingers.
// SHOTS=<folder> keeps pictures. ONLY=desktop or ONLY=touch runs one of the two.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const browser = await chromium.launch({ channel: "chromium" });

async function check(touch) {
  const name = touch ? "touch" : "desktop", errors = [], files = new Set();
  const context = await browser.newContext(touch
    ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
    : { viewport: { width: 1440, height: 900 } });
  const page = await context.newPage(), key = page.keyboard, el = (selector) => page.locator(selector);
  const press = (selector) => (touch ? el(selector).tap() : el(selector).click());
  page.setDefaultTimeout(20000);
  if (touch) await page.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files }) => { window.shared = files[0]; };
  });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (line) => { if (/Shader Error|WebGLProgram/.test(line.text())) errors.push(line.text()); });
  page.on("request", (request) => {
    const file = new URL(request.url()).pathname.split("/").pop();
    if (/^tower-(walk|sights)/.test(file)) files.add(file);
  });
  const shot = async (label) => {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(process.env.SHOTS, name + "-" + label + ".jpg"), type: "jpeg", quality: 90, scale: "css" });
  };
  const road = () => page.getByTestId("city-pose").textContent();
  const heading = async () => +(await el(".rim-compass").getAttribute("aria-label")).match(/(\d+)°/)[1];
  const outside = () => el('[data-tower=""]').waitFor();
  const lean = (state) => el(`.rim-lean[aria-pressed="${state}"]`).waitFor();
  const gone = async () => {
    await el("[data-tower]").waitFor({ state: "detached" });
    assert.equal(await el(".rim").count(), 0);
    await el(".quick-menu").waitFor();
  };

  await page.goto(url, { timeout: 60000 });
  await el(".loading").waitFor({ state: "detached", timeout: 60000 });
  await el(".quick-menu").waitFor();
  const start = await road();
  // a drive does not pay for the tower.
  assert.deepEqual([...files], []);

  await press(".quick-menu");
  await press('[data-item="tower"]');
  await el("[data-tower] .rim-back").waitFor();
  assert(files.has("tower-walk.js") && files.has("tower-walk.css"));
  // the first touch shortens the ride up.
  await key.press("s");
  await outside();
  for (const hidden of [".quick-menu", ".atlas", ".vehicle-choice"]) assert(await el(hidden).isHidden(), hidden);
  assert(await page.getByTestId("plane").isHidden());
  await el(".rim-sight strong").filter({ hasText: "First Canadian Place" }).waitFor();
  await shot("start");

  // names go away and come back.
  await press(".rim-names");
  await el(".rim-sight strong").waitFor({ state: "hidden" });
  await press(".rim-names");
  await el(".rim-sight strong").waitFor();

  // look around, then walk a few steps to the right.
  const { width, height } = page.viewportSize();
  const first = await heading();
  if (touch) {
    const session = await context.newCDPSession(page);
    const send = (type, points) => session.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    await send("touchStart", [[200, 400]]);
    for (let x = 200; x < 330; x += 13) await send("touchMove", [[x, 400]]);
    await send("touchEnd", []);
    await page.waitForFunction((old) => !document.querySelector(".rim-compass").ariaLabel.includes(old + "°"), first);
    // two fingers that move apart are a lens. the middle of the view stays about where it is.
    await send("touchStart", [[180, 420]]);
    await send("touchStart", [[180, 420], [220, 420]]);
    for (let d = 0; d < 110; d += 10) await send("touchMove", [[180 - d, 420], [220 + d, 420]]);
    await send("touchEnd", []);
    await shot("zoom");
    const right = await el(".rim-right").boundingBox(), before = await heading();
    await send("touchStart", [[right.x + 20, right.y + 20]]);
    await page.waitForFunction((old) => {
      const now = +document.querySelector(".rim-compass").ariaLabel.match(/(\d+)°/)[1];
      return (now - old + 360) % 360 >= 10 && (now - old + 360) % 360 < 60;
    }, before, { timeout: 25000 });
    await send("touchEnd", []);
  } else {
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    await page.mouse.move(width / 2 + 160, height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction((old) => !document.querySelector(".rim-compass").ariaLabel.includes(old + "°"), first);
    await page.mouse.wheel(0, -500);
    await shot("zoom");
    await page.mouse.wheel(0, 900);
    const before = await heading();
    await key.down("Shift");
    await key.down("d");
    await page.waitForFunction((old) => {
      const now = +document.querySelector(".rim-compass").ariaLabel.match(/(\d+)°/)[1];
      return (now - old + 360) % 360 >= 10 && (now - old + 360) % 360 < 60;
    }, before, { timeout: 25000 });
    await key.up("d");
    await key.up("Shift");
  }

  // over the edge and back. a key counts only while a finger holds it, the button stays down.
  if (!touch) {
    await key.down("Space");
    await lean(true);
    await key.up("Space");
    await lean(false);
  }
  await press(".rim-lean");
  await lean(true);
  await shot("lean");
  await press(".camera");
  await el('.road-view[data-camera="outside"]').waitFor();
  await shot("outside");
  await press(".rim-lean");
  await lean(false);
  await press(".camera");
  await el('.road-view[data-camera="eyes"]').waitFor();

  // a photo is a real picture of the city, without the controls.
  if (touch) {
    // a phone opens its own sheet for that.
    await press(".rim-photo");
    await page.waitForFunction(() => window.shared);
    assert.deepEqual(await page.evaluate(() => [shared.name, shared.type, shared.size > 60000]), ["toronto-356-metres.jpg", "image/jpeg", true]);
  } else {
    const [photo] = await Promise.all([page.waitForEvent("download"), press(".rim-photo")]);
    assert.equal(photo.suggestedFilename(), "toronto-356-metres.jpg");
    const chunks = [];
    for await (const chunk of await photo.createReadStream()) chunks.push(chunk);
    assert(Buffer.concat(chunks).length > 60000, "photo size");
  }

  // the keys of the street are asleep.
  for (const code of ["f", "e", "m", "r", "b", "g"]) await key.press(code);
  await page.waitForTimeout(400);
  assert.equal(await page.getByTestId("flight").textContent(), "");
  assert.equal(await road(), start);
  await el('[data-tower=""] .rim').waitFor();
  await key.press("n");

  // pause knows where the player is, and escape goes on.
  await press(".pause-game");
  await el(".pause-guide h3").filter({ hasText: "Tower walk" }).waitFor();
  assert.match(await el(".pause-location").textContent(), /CN Tower/);
  assert(await el(".pause-restart").isHidden());
  await shot("pause");
  await key.press("Escape");
  await el(".game-pause[open]").waitFor({ state: "detached" });

  // the street is where the player left it, and the car drives.
  await press(".rim-back");
  await gone();
  assert.equal(await road(), start);
  await shot("street");
  if (!touch) {
    await key.down("w");
    await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent > 10);
    await key.up("w");
    await key.down("s");
    await page.waitForFunction(() => +document.querySelector("[data-testid=speed]").textContent < 3);
    await key.up("s");
    // a second visit, and j brings the player down.
    await press(".quick-menu");
    await press('[data-item="tower"]');
    await outside();
    await key.press("j");
    await gone();
  }
  assert.deepEqual(errors, []);
  await context.close();
  console.log(name, "passed");
}

const runs = process.env.ONLY ? [process.env.ONLY === "touch"] : [false, true];
try {
  await Promise.all(runs.map(check));
} finally {
  await browser.close();
}
