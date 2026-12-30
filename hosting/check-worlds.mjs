import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { expectChoices, expectGuestChoices, expectGuestGame, expectSignIn, isLocal, signInLocally } from "./check-login.mjs";
import { regions } from "./worlds.js";
import { cityFiles } from "../deck/cell-file.js";
import { dropPin } from "../scene/check-map.mjs";

const [hub = "http://localhost:9192", game = "http://127.0.0.1:9190", shots] = process.argv.slice(2);
const local = isLocal(game) && isLocal(hub);
if (shots) await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--disable-renderer-backgrounding"] });
try {
  const page = await browser.newPage({ viewport: { width: 1376, height: 862 } });
  const snapshot = async name => {
    if (shots) await page.screenshot({ path: join(shots, name + ".jpg") });
  };
  page.setDefaultTimeout(22000);
  const failures = [];
  const shared = new Set(), validated = new Set(), scenery = new Set();
  if (local) {
    const network = await page.context().newCDPSession(page);
    const object = new Map();
    network.on("Network.requestWillBeSent", ({ requestId, request }) => {
      if (request.url.startsWith(game + "/_shared/")) object.set(requestId, request.url);
    });
    // chromium reports a cache hit to playwright as 200. use the wire status
    // to distinguish a real validator response from re-downloading the file.
    network.on("Network.responseReceivedExtraInfo", ({ requestId, statusCode }) => {
      if (object.has(requestId) && statusCode === 304) validated.add(object.get(requestId));
    });
    await network.send("Network.enable");
    page.on("request", request => {
      const url = request.url();
      if (url.startsWith(game + "/_shared/")) shared.add(url);
      if (url.includes("/deck/city/")) scenery.add(url);
    });
  }
  async function detail(city) {
    await page.waitForFunction(() => {
      const stats = document.querySelector(".road-view")?.dataset;
      return +stats?.sceneryTiles > 0 && +stats.sceneryPending === 0;
    }, null, { timeout: 60000 });
    const { sceneryTiles, sceneryErrors } = await page.locator(".road-view").evaluate(v => ({ ...v.dataset }));
    assert.equal(sceneryErrors, "0");
    const prefix = game + (city === "toronto" ? "/" : "/worlds/" + city + "/") + "deck/city/";
    assert(scenery.has(prefix + "index.json"));
    const files = cityFiles(await (await page.request.get(prefix + "index.json")).json());
    const names = new Set(files.map(({ name }) => prefix + name));
    const asked = [...scenery].filter(url => names.has(url));
    // the start needs the streets around it, not the whole city.
    assert(asked.length >= +sceneryTiles && +sceneryTiles < files.length);
    const megabytes = list => (list.reduce((total, { bytes }) => total + bytes, 0) / 1e6).toFixed(1);
    console.log(city, sceneryTiles + "/" + files.length, "files in memory,", asked.length, "asked for,",
      megabytes(files.filter(({ name }) => scenery.has(prefix + name))), "of", megabytes(files), "MB");
  }
  page.on("pageerror", e => failures.push(e.message));
  page.on("websocket", s => {
    if (new URL(s.url()).pathname === "/drive") failures.push("unexpected multiplayer socket");
  });
  page.on("response", r => {
    if (r.status() >= 400 && r.url().startsWith(game + "/")) failures.push(r.status() + " " + r.url());
  });
  const profile = async () => {
    const result = await page.request.get(hub + "/api/player");
    assert.equal(result.status(), 200);
    assert.match(result.headers()["cache-control"], /no-store/);
    return (await result.json()).player;
  };
  assert.equal(await profile(), null);
  let number;
  for (const [city, region] of Object.entries(regions)) {
    const path = "/worlds/" + city + "/";
    const locked = await browser.newContext();
    try {
      assert.equal((await locked.request.get(game + path + "app.wasm")).status(), 403);
      assert.equal((await locked.request.get(game + path + "index.html")).status(), 404);
    } finally { await locked.close(); }
    await page.goto(hub + "/" + city, { waitUntil: "domcontentloaded" });
    if (!number) {
      await expectGuestChoices(page, path);
      await snapshot(city + "-guest");
      if (local) {
        await page.locator("#drive").click();
        await expectGuestGame(page);
        assert.equal(page.url(), game + path + "?online=0");
        assert.equal(await profile(), null);
        await detail(city);
        await snapshot(city + "-guest-drive");
        await page.goto(game + path, { waitUntil: "domcontentloaded" });
        await expectGuestChoices(page, path);
      }
      await page.locator("#guest-signin").click();
      await expectSignIn(page, path);
      assert.equal(JSON.parse(await page.locator("#account-state").textContent()).city, region.name);
      await page.evaluate(() => document.fonts.ready);
      await snapshot(city + "-login");
      if (!local) continue;
      await signInLocally(page, { next: path });
    }
    const notify = page.locator("#notify");
    const undo = page.locator("#undo");
    await notify.waitFor();
    assert.equal(page.url(), game + path);
    assert.equal(await page.locator("#city-name").textContent(), region.name);
    assert.equal(await page.locator("#join").isVisible(), false);
    assert.equal(await undo.isVisible(), false);
    assert.equal(await page.locator("#drive").getAttribute("href"), path + "?online=0");
    await snapshot(city + "-ready");
    // leave new york opted in across visits to other cities. the remaining
    // cities must each start unchecked, and solo play must never require an opt-in.
    if (city === "new-york") {
      await notify.click();
      await undo.waitFor();
      await page.reload();
      await undo.waitFor();
      await snapshot(city + "-subscribed");
    }
    const started = page.waitForResponse(r => r.url() === game + "/api/world-ready", { timeout: 120000 });
    await page.locator("#drive").click();
    assert.equal((await started).status(), 204);
    assert.equal(page.url(), game + path + "?online=0");
    const driver = await profile();
    assert.deepEqual(Object.keys(driver).sort(), ["name", "number", "username"]);
    number ??= driver.number;
    assert.equal(driver.number, number);
    const world = page.locator('[data-testid="world"]');
    assert.equal(await world.getAttribute("data-city"), region.build);
    await detail(city);
    await world.focus();
    await page.keyboard.down("w");
    await page.waitForFunction(() => Number(document.querySelector('[data-testid="speed"]').textContent) > 15);
    await page.keyboard.up("w");
    await snapshot(city);
    await page.keyboard.press("f");
    await page.locator("[data-flight=true] .flight-data").waitFor();
    assert.deepEqual(failures, []);
    console.log(city, "rendered, drove, flew, shared account verified");
  }
  if (local) {
    await page.goto(hub + "/new-york");
    await page.locator("#undo").click();
    await page.getByRole("button", { name: "Notify me about multiplayer" }).waitFor();
    await page.reload();
    await page.locator("#notify").waitFor();
    assert.equal(await page.locator("#undo").isVisible(), false);
    console.log("city-specific multiplayer signup, persistence and withdrawal passed");
  }
  await page.goto(hub + "/toronto", { waitUntil: "domcontentloaded" });
  if (local) {
    await expectChoices(page);
    assert.equal(await page.locator("#notify").isVisible(), false);
    assert.equal((await profile()).number, number);
    const toronto = page.waitForResponse(r => r.url() === game + "/api/world-ready", { timeout: 120000 });
    await page.locator("#drive").click();
    assert.equal((await toronto).status(), 204);
    await detail("toronto");
    await snapshot("toronto");
    const { bounds } = await (await page.request.get(game + "/deck/district.json")).json();
    const before = scenery.size;
    const road = { name: "University Avenue", x: -1469.515, z: -274.935, bounds };
    const { open, teleport } = await dropPin(page, road, false);
    await teleport.click();
    await open.waitFor({ state: "hidden" });
    await page.waitForFunction(({ x, z }) => {
      const [a, b] = document.querySelector('[data-testid="city-pose"]').textContent.split(",").map(Number);
      return Math.hypot(x - a, z - b) < 30;
    }, road);
    await detail("toronto");
    assert(scenery.size > before, "teleport did not fetch the streets of the destination");
    await snapshot("toronto-arrival");
    assert(shared.size > 0 && validated.size > 0, "expected shared assets to revalidate across cities");
    console.log("verified cross-city 304s for", validated.size, "shared files");
    await page.goto(hub + "/account", { waitUntil: "domcontentloaded" });
    await expectChoices(page);
    await page.locator("#signout").click();
    await expectSignIn(page);
    assert.equal(await profile(), null);
    assert.equal((await page.request.get(game + "/worlds/calgary/app.wasm")).status(), 403);
    assert.equal((await page.request.get([...shared][0])).status(), 403);
    assert.equal((await page.request.get([...scenery][0])).status(), 403);
    console.log("Toronto launch, profile, sign-out and revocation passed");
  } else {
    await expectGuestChoices(page);
    await page.locator("#join").click();
    await expectSignIn(page);
    console.log("all six live destinations and anonymous access checks passed");
  }
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
