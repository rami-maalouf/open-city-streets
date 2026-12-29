// bun hosting/check.mjs <site-origin> [screenshot-directory]
// public sites stop at sign-in. local wrangler checks continue with simulated email.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { expectChoices, expectGuestChoices, expectGuestGame, expectSignIn, isLocal, signInLocally } from "./check-login.mjs";

const [address, shots] = process.argv.slice(2);
const webkitRoot = process.env.WEBKIT_ROOT;

let stage = "supply a site origin";
let desktop, mobile;

async function shot(target, name, mask = []) {
  if (shots) await target.screenshot({
    path: join(shots, name + ".png"), mask, maskColor: "#102444", animations: "disabled",
  });
}

async function checkProjectLinks(page, visible) {
  for (const [selector, href] of [
    ["a.source", "https://github.com/rami-maalouf/open-city-streets"],
    ["a.support", "https://github.com/sponsors/rami-maalouf?frequency=one-time"],
  ]) {
    const link = page.locator(selector);
    if (await link.isVisible() !== visible) throw Error();
    if (visible && !await link.evaluate((a, url) =>
      a.href === url && a.target === "_blank" && a.relList.contains("noreferrer"), href
    )) throw Error();
  }
}

async function checkEntryMotion(page) {
  await page.locator(".street-scene .cars").waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map(img => img.decode()));
  });
  const controls = page.locator("#signin");
  const before = await controls.boundingBox();
  await page.mouse.move(1350, 160);
  await page.waitForFunction(() => {
    const offset = selector => new DOMMatrix(getComputedStyle(document.querySelector(selector)).transform).m41;
    return offset(".cars") < offset(".street-frame img:first-child") && offset("h1 img") > 0;
  });
  const after = await controls.boundingBox();
  if (before.x !== after.x || before.y !== after.y) throw Error();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".cars").waitFor({ state: "detached" });
  if (await page.locator("h1 img").evaluate(img => getComputedStyle(img).transform !== "none")) throw Error();
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function checkGuestDrive(page, start) {
  await page.locator("#drive").click();
  await expectGuestGame(page);
  assert.equal(new URL(page.url()).searchParams.get("start"), "yonge");
  const vehicle = page.getByTestId("vehicle-input");
  await page.locator(".vehicle-choice").click();
  await page.locator('[data-car="trail"]').click();
  await page.locator(".garage .drive").click();
  assert.match(await vehicle.inputValue(), /^trail,/);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).some(key => key.endsWith(":garage:1"))), false);
  await shot(page, "guest-drive");
  await page.reload({ waitUntil: "domcontentloaded" });
  await expectGuestGame(page);
  assert.match(await vehicle.inputValue(), /^gt,/);
  await page.goto(new URL(start, page.url()).href);
  await expectGuestChoices(page, start);
}

async function checkGuestSave(origin, start) {
  const game = await desktop.newPage();
  try {
    await game.goto(origin + start + "&online=0");
    await expectGuestGame(game);
    await game.locator(".vehicle-choice").click();
    await game.locator('[data-car="trail"]').click();
    await game.locator(".garage .drive").click();
    await game.locator(".pause-game").click();
    const save = game.locator(".pause-save");
    await save.waitFor();
    await shot(game.locator(".game-pause"), "guest-pause");

    // losing the connection after sign-in should leave the guest drive intact.
    await game.route("**/api/driver", route => route.abort(), { times: 1 });
    const popup = game.waitForEvent("popup");
    await save.click();
    const login = await popup;
    await signInLocally(login, { next: start, popup: true });
    await game.locator("#pause-save-note").filter({ hasText: "Couldn’t save" }).waitFor();
    assert.match(await game.getByTestId("vehicle-input").inputValue(), /^trail,/);
    assert.equal(await game.evaluate(() => Object.keys(localStorage).some(key => key.endsWith(":garage:1"))), false);
    await shot(game.locator(".game-pause"), "guest-retry");

    await save.click();
    const driver = game.locator('meta[name="six-driver-number"]');
    await driver.waitFor({ state: "attached" });
    const number = Number(await driver.getAttribute("content"));
    assert(number > 0);
    await game.locator(".road-view .events").waitFor({ state: "attached", timeout: 60000 });
    await game.locator(".loading").waitFor({ state: "hidden", timeout: 90000 });
    assert.equal(game.url(), origin + start + "&online=0");
    assert.match(await game.getByTestId("vehicle-input").inputValue(), /^trail,/);
    assert.equal(await save.count(), 0);
    assert(await game.evaluate(n => Object.keys(localStorage).some(key =>
      key.startsWith("six:driver:" + n + ":") && key.endsWith(":garage:1")), number));
    await shot(game, "guest-saved");
  } finally {
    await game.close();
  }
}

async function check() {
  const { origin, protocol } = new URL(address);
  const local = isLocal(address);
  if ((protocol !== "https:" && !local) || ![origin, origin + "/"].includes(address)) throw Error();
  if (shots) await mkdir(shots, { recursive: true });

  stage = "launch Chromium";
  desktop = await chromium.launch({ channel: "chromium" });
  const context = await desktop.newContext({ viewport: { width: 1440, height: 900 } });
  const game = await context.newPage();
  const failures = new Set();
  let joined = false;
  game.on("websocket", socket => {
    if (new URL(socket.url()).pathname === "/drive") joined = true;
  });
  game.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === origin && response.status() >= 400) {
      failures.add(response.status() + " " + url.pathname);
    }
  });
  game.setDefaultTimeout(15000);

  stage = "load the public landing page";
  await game.goto(origin + "/", { waitUntil: "domcontentloaded" });
  const play = game.locator("a.start").first();
  await play.waitFor();
  await game.waitForLoadState("load");
  await checkProjectLinks(game, true);
  await shot(game, "landing");

  stage = "play the public trailer and check media ranges";
  await game.locator('[data-open="cinema"]').first().click();
  await game.waitForFunction(() => {
    const video = document.querySelector("#cinema[open] video");
    return video?.currentTime > 0 && Math.abs(video.duration - 27.65) < 0.1;
  });
  await game.keyboard.press("Escape");
  await game.locator("#cinema").waitFor({ state: "hidden" });
  for (const name of ["trailer", "drift", "flight", "union", "yonge"]) {
    const media = await game.request.get(origin + "/media/" + name + ".mp4", { headers: { Range: "bytes=0-1" } });
    if (media.status() !== 206 || (await media.body()).length !== 2) throw Error();
  }

  stage = "switch multiplayer views without game access";
  await game.locator(".preview-link").click();
  await game.getByRole("radio", { name: "River" }).check();
  await game.locator(".race-stills img:first-child").waitFor({ state: "hidden" });
  await game.locator(".race-stills img:visible").evaluate(img => img.decode());
  if (await game.locator(".race-stills img:visible").getAttribute("src") !== "media/driver-river.webp") throw Error();
  await shot(game.locator("#multiplayer"), "multiplayer");
  if ((await game.request.head(origin + "/app.wasm")).status() !== 403) throw Error();
  const privacy = await game.request.get(origin + "/privacy");
  const notice = await privacy.text();
  if (!privacy.ok() || !notice.includes("Google or an email code") ||
      !notice.includes("city you chose at signup") || !notice.includes("game starts")) throw Error();
  if (local) {
    const legacy = await game.request.post(origin + "/signup", {
      form: { email: "six-smoke-test@example.invalid", next: "/play/" },
      headers: { Origin: origin }, maxRedirects: 0,
    });
    if (![403, 404].includes(legacy.status()) || legacy.headers()["set-cookie"]) throw Error();
  }

  stage = "follow Play now";
  await game.goto(origin + "/#home");
  await game.waitForFunction(() => scrollY === 0);
  await play.click();
  await expectGuestChoices(game);
  await shot(game, "guest-choices");
  stage = "require sign-in for online play";
  await game.locator("#join").click();
  await expectSignIn(game);
  assert.equal(await game.locator("#play-instead").getAttribute("href"), "/play/?online=0");
  stage = "check the sign-in artwork, motion preferences and stationary controls";
  await checkProjectLinks(game, false);
  await checkEntryMotion(game);

  stage = "choose Yonge and Dundas on the public map";
  const start = "/play/?start=yonge";
  await game.goto(origin + "/#map", { waitUntil: "domcontentloaded" });
  await game.waitForFunction(() => Math.abs(document.querySelector("#map").getBoundingClientRect().top) < 2);
  await game.locator('button[data-scene="yonge"]').click();
  const stop = game.locator("#play-stop");
  if (await stop.evaluate(el => el.href) !== origin + start) throw Error();
  await stop.click();
  await expectGuestChoices(game, start);
  if (local) {
    stage = "start solo as a guest and discard progress on reload";
    await checkGuestDrive(game, start);
    if (joined) throw Error();
    console.log("Guest solo loaded without a public drive and reset the selected car on reload.");
  }
  stage = "sign in to save at the selected start";
  await game.locator("#guest-signin").click();
  await expectSignIn(game, start);
  assert.equal(await game.locator("#play-instead").getAttribute("href"), start + "&online=0");
  await shot(game, "signin");
  console.log("Public map, multiplayer preview, trailer playback, media ranges, privacy and optional sign-in passed.");
  if (!local) return;

  stage = "save guest progress from pause and retry a failed connection";
  await checkGuestSave(origin, start);
  console.log("Guest progress survived a failed save and returned for the verified driver.");
  stage = "sign in and choose solo at Yonge and Dundas";
  await signInLocally(game, { next: start });
  await checkProjectLinks(game, true);
  await shot(game, "choices");
  stage = "choose a Toronto start for both solo and online";
  const picker = game.locator("#start-picker");
  await game.locator("#spawn").click();
  await game.waitForFunction(() => {
    const images = [...document.querySelectorAll("#start-list img")];
    return images.length === 9 && images.every(image => image.naturalWidth > 0);
  });
  await shot(game, "starting-points");
  await picker.locator('button[value="/play/?start=city-hall"]').click();
  await expectChoices(game, "/play/?start=city-hall");
  await game.locator("#spawn").click();
  await game.keyboard.press("Escape");
  await expectChoices(game, "/play/?start=city-hall");
  await game.locator("#spawn").click();
  await picker.locator('button[value="/play/?start=yonge"]').click();
  await expectChoices(game, start);
  stage = "launch solo at Yonge and Dundas";
  await game.locator("#drive").click();
  try {
    stage = "initialize the game interface";
    await game.locator(".connect-pad").waitFor({ timeout: 60000 });
    stage = "load Toronto";
    await game.locator(".loading").waitFor({ state: "hidden", timeout: 90000 });
  } catch {
    if (failures.size) console.error("Asset errors", [...failures].slice(0, 5));
    await shot(game, "loading-error", [game.locator("#address"), game.locator("#otp"), game.locator("#recipient")]);
    throw Error();
  }
  stage = "start near Yonge and Dundas";
  assert(Number(await game.locator('meta[name="six-driver-number"]').getAttribute("content")) > 0);
  assert.equal(await game.locator('meta[name="six-guest"]').count(), 0);
  await game.waitForFunction(() => {
    const [x, z] = document.querySelector('[data-testid="city-pose"]').textContent.split(",").map(Number);
    return Math.hypot(x + 1696, z + 870) < 100;
  });
  const access = (await game.context().cookies(origin)).find(c => c.name.endsWith("6ix-play"));
  if (!access?.httpOnly || access.value.includes("@")) throw Error();
  if (!(await game.request.head(origin + "/app.wasm")).ok()) throw Error();
  stage = "return to the mode chooser with the existing session";
  const returning = await context.newPage();
  await returning.goto(origin + "/play/");
  await expectChoices(returning);
  await returning.close();
  stage = "focus the game";
  await game.bringToFront();
  await game.getByTestId("world").focus();
  await shot(game, "game");

  stage = "open the phone pairing dialog";
  await game.keyboard.press("k");
  const modal = game.locator(".controller-panel");
  const qr = modal.locator(".pair-info img");
  await qr.waitFor();
  await qr.evaluate(img => img.decode());
  stage = "read and validate the rendered phone invitation";
  const png = PNG.sync.read(await qr.screenshot());
  const invite = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data;
  const controller = origin + "/controller/";
  if (!invite?.startsWith(controller + "#token=") ||
      !/^[A-Za-z0-9_-]{32}$/.test(invite.slice(invite.indexOf("=") + 1)) ||
      await modal.locator(".pair-address").textContent() !== controller) throw Error();
  await shot(modal, "modal", [qr, modal.locator(".pair-code")]);

  stage = "pair a guest WebKit phone without signing in";
  mobile = await webkit.launch(webkitRoot ? { executablePath: join(webkitRoot, "pw_run.sh") } : {});
  const phoneOptions = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
  const phone = await mobile.newPage(phoneOptions);
  phone.setDefaultTimeout(15000);
  await phone.goto(invite, { waitUntil: "commit" });
  await phone.locator("body[data-mode=drive] #panel").waitFor();
  if (phone.url() !== controller) throw Error();
  await modal.waitFor({ state: "hidden" });
  await shot(phone, "phone");

  stage = "accelerate the stationary car with the phone";
  const speed = () => Number(document.querySelector('[data-testid="city-pose"]').textContent.split(",")[7]);
  if (Math.abs(await game.evaluate(speed)) > 0.1) throw Error();
  const gas = await phone.locator("#gas").boundingBox();
  await phone.mouse.move(gas.x + gas.width / 2, gas.y + gas.height / 2);
  await phone.mouse.down();
  try {
    await game.waitForFunction(() => Number(
      document.querySelector('[data-testid="city-pose"]').textContent.split(",")[7],
    ) > 1);
  } finally {
    await phone.mouse.up();
  }
  console.log("Guest WebKit phone paired and accelerated the car in Chromium.");

  stage = "verify the phone cannot download the game";
  const wasm = await phone.request.get(origin + "/app.wasm", { maxRedirects: 0 });
  if (![401, 403, 404].includes(wasm.status())) throw Error();

  stage = "reject a second scan of the consumed invitation";
  const replay = await mobile.newPage(phoneOptions);
  replay.setDefaultTimeout(15000);
  const [claim] = await Promise.all([
    replay.waitForResponse(r => r.url() === origin + "/claim" && r.request().method() === "POST"),
    replay.goto(invite, { waitUntil: "commit" }),
  ]);
  if (![401, 403, 410].includes(claim.status())) throw Error();
  await replay.locator("#claim").filter({ hasText: /invalid or expired/ }).waitFor();
  if (replay.url() !== controller) throw Error();
  stage = "check solo sessions stay out of public drives";
  if (joined) throw Error();
  console.log("A phone pairing alone cannot download the game or reuse the invitation.");
}

try {
  await check();
} catch {
  // playwright errors can contain the full qr url, form values and page content.
  console.error("Beta check failed at stage " + stage + ".");
  process.exitCode = 1;
} finally {
  await Promise.allSettled([mobile?.close(), desktop?.close()]);
}
