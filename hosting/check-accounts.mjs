// run against an isolated wrangler dev --local server with simulated mail.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { expectChoices, expectGuestChoices, expectGuestGame, expectSignIn, isLocal, signInLocally } from "./check-login.mjs";

const [site, shots] = process.argv.slice(2);
const { origin } = new URL(site);
assert(isLocal(origin), "account checks require a local worker");
if (shots) await mkdir(shots, { recursive: true });
const capture = async (page, name) => {
  if (shots) await page.screenshot({ path: join(shots, name + ".jpg"), animations: "disabled", scale: "css", quality: 92 });
};
const browsers = [];
let step = "starting browsers";
const failures = [];
const suffix = crypto.randomUUID().slice(0, 7);
const names = ["Bay_" + suffix, "Queen_" + suffix];
const number = page => page.locator("#founder-number").textContent();
const saveName = async (page, name) => {
  await page.fill("#username", name);
  await page.locator("#username-save").click();
  await page.locator("#driver").waitFor();
  assert.equal(await page.locator("#driver").textContent(), name);
};
const usernameRequest = (page, action, username) => page.evaluate(async ({ action, username }) => {
  const response = await fetch("/api/username/" + action, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }),
  });
  return { status: response.status, body: response.ok ? await response.json() : null };
}, { action, username });
try {
  browsers.push(await chromium.launch({ channel: "chromium" }));
  const kit = process.env.WEBKIT_ROOT;
  browsers.push(await webkit.launch(kit ? { executablePath: join(kit, "pw_run.sh") } : {}));
  const desktop = await browsers[0].newContext({ viewport: { width: 1366, height: 810 } });
  const phone = await browsers[1].newContext({ viewport: { width: 874, height: 402 }, isMobile: true, hasTouch: true });
  const pages = [await desktop.newPage(), await phone.newPage()];
  const frames = [[], []];
  const driverNumbers = [];
  for (const [i, page] of pages.entries()) {
    page.setDefaultTimeout(12000);
    page.on("pageerror", () => failures.push("page exception"));
    page.on("crash", () => failures.push("browser crashed"));
    page.on("websocket", socket => {
      if (new URL(socket.url()).pathname !== "/drive") return;
      socket.on("framereceived", ({ payload }) => {
        if (typeof payload !== "string") return;
        const packet = JSON.parse(payload);
        frames[i].push(packet);
        if (packet.type === "frame") {
          for (const move of packet.poses) frames[i].push({ type: "pose", ...move });
        }
      });
    });
    step = "open sign-in " + i;
    if (i === 0) {
      await page.goto(origin + "/");
      assert.equal((await usernameRequest(page, "claim", names[i])).status, 401);
      await page.locator('.hero [data-open="username"]').click();
      await page.fill("#handle", "@" + names[i]);
      await page.locator("#username form button").click();
      await page.locator('#username [data-state="available"]').waitFor();
      await capture(page, "username-available");
      await page.locator("#username form button").click();
      await page.locator("#candidate").waitFor();
      assert.equal(await page.locator("#candidate").textContent(), "@" + names[i]);
      await page.reload();
      await page.locator("#candidate").waitFor();
    } else await page.goto(origin + "/account/?online=1");
    await expectSignIn(page);
    await capture(page, "signin-" + i);
    step = "verify a simulated code and choose a mode " + i;
    await signInLocally(page, { checkWrongCode: true });
    step = "confirm a username " + i;
    assert.match(await page.locator("#driver").textContent(), /^Driver [0-9A-F]{8}$/);
    const founder = await number(page);
    assert.match(founder, /^#\d{4,}$/);
    driverNumbers.push(Number(founder.slice(1)));
    if (i === 0) {
      assert.equal(await page.locator("#username").inputValue(), names[i]);
      assert((await usernameRequest(page, "check", names[i])).body.available);
    } else {
      assert.notEqual(founder, await number(pages[0]));
      await page.locator("#username-edit").click();
      await page.fill("#username", names[0].toUpperCase());
      await page.locator("#username-save").click();
      await page.locator('#username[aria-invalid="true"]').waitFor();
      await capture(page, "username-taken");
    }
    await saveName(page, names[i]);
    await capture(page, "welcome-" + i);
    step = "open a collectible licence " + i;
    await page.locator("#licence-open").click();
    await page.locator("#licence-save:enabled").waitFor();
    const label = await page.locator("#licence-card").getAttribute("aria-label");
    assert(label.includes("@" + names[i]) && label.includes(founder) && label.includes("Member since "));
    await capture(page, "licence-" + i);
    if (i === 0) {
      const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#licence-save").click()]);
      assert.equal(download.suggestedFilename(), "The-6ix-" + founder.slice(1) + ".png");
      const image = Buffer.from(await Bun.file(await download.path()).arrayBuffer());
      assert.equal(image.toString("ascii", 1, 4), "PNG");
      assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1600, 960]);
      if (shots) await download.saveAs(join(shots, "licence.png"));
    }
    await page.locator("#licence-close").click();
    await page.reload();
    await expectChoices(page);
    assert.equal(await page.locator("#driver").textContent(), names[i]);
    assert.equal(await number(page), founder);
    await capture(page, "verified-" + i);
    console.log("verified account and restored session", i);
  }
  step = "race two claims for the same name";
  const contested = "Dundas_" + suffix;
  const claims = await Promise.all(pages.map((page, i) => usernameRequest(page, "claim",
    i ? contested.toLowerCase() : contested)));
  assert.deepEqual(claims.map(c => c.status).sort(), [200, 409]);
  const winner = claims.findIndex(c => c.status === 200);
  const released = names[winner];
  names[winner] = claims[winner].body.player.name;
  assert.equal(names[winner].toLowerCase(), contested.toLowerCase());
  assert((await usernameRequest(pages[0], "check", released)).body.available);
  assert.equal((await usernameRequest(pages[1], "check", contested.toUpperCase())).body.available, false);
  step = "join the public drive";
  await Promise.all(pages.map(async page => {
    await page.locator("#join").click();
    await page.locator(".online-drive[data-connected]").waitFor({ timeout: 90000 });
    await page.locator(".loading").waitFor({ state: "hidden", timeout: 90000 });
    await page.waitForFunction(() => document.querySelectorAll("#drive-players li").length === 2);
  }));
  const [car, mobile] = pages;
  step = "change a parked driver's username in another tab";
  const edit = await desktop.newPage();
  await edit.goto(origin + "/account/");
  const founder = await number(edit);
  assert.equal(await edit.locator("#driver").textContent(), names[0]);
  await edit.locator("#username-edit").click();
  names[0] = "King_" + suffix;
  await saveName(edit, names[0]);
  assert.equal(await number(edit), founder);
  await edit.close();
  for (const page of pages) {
    await page.waitForFunction(expected => expected.every(name =>
      document.querySelector("#drive-players").textContent.includes(name)), names);
  }
  console.log("simultaneous claims had one winner and a parked rename reached both rosters");
  step = "check starting colours and repaint both cars while stationary";
  const greetings = frames.map(batch => batch.find(m => m.type === "welcome"));
  for (const [i, page] of pages.entries()) {
    assert.equal(Number(await page.locator('meta[name="six-driver-number"]').getAttribute("content")), driverNumbers[i]);
    assert.equal(greetings[i].players.find(p => p.id === greetings[i].me).number, driverNumbers[i]);
    assert(frames[i].some(packet => packet.type === "state" && packet.players.some(
      driver => driver.id === greetings[1 - i].me && driver.number === driverNumbers[1 - i],
    )));
  }
  const received = async (index, vehicle, paint) => {
    const id = greetings[1 - index].me;
    const initial = greetings[index].poses.find(m => m.id === id);
    for (let i = 0; i < 100; i++) {
      const pose = (frames[index].findLast(m => m.type === "pose" && m.id === id) ?? initial)?.pose;
      if (pose?.vehicle === vehicle && pose.paint === paint && pose.track === false) return;
      await Bun.sleep(50);
    }
    assert.fail("the other player did not receive the selected car and paint");
  };
  const defaults = greetings.map(hello => hello.players.find(p => p.id === hello.me).color);
  assert.deepEqual(defaults.toSorted(), ["#2852db", "#dc283a"]);
  await Promise.all(defaults.map((color, i) => received(1 - i, "gt", color)));
  for (const [i, paint] of ["#ffca28", "#158577"].entries()) {
    const page = pages[i];
    await page.locator(".vehicle-choice").click();
    await page.locator(`[data-paint="${paint}"]`).click();
    await received(1 - i, "gt", paint);
    await capture(page, "garage-" + i);
    if (i === 0) {
      await page.locator('[data-car="trail"]').click();
      await received(1, "trail", "#f6fbfc");
      await page.locator('[data-car="gt"]').click();
      await received(1, "gt", paint);
    }
    await page.locator(".garage .drive").click();
  }
  for (const page of pages) {
    const colors = await page.locator("#drive-players li").evaluateAll(rows =>
      rows.map(row => row.style.getPropertyValue("--paint")).sort());
    assert.deepEqual(colors, ["#158577", "#ffca28"]);
  }
  step = "exchange driving positions";
  await car.getByTestId("world").focus();
  await car.keyboard.down("w");
  await car.waitForFunction(() => Number(document.querySelector("[data-testid=city-pose]").textContent.split(",")[7]) > 5);
  await car.keyboard.up("w");
  await mobile.locator('.online-drive [aria-controls="drive-players"]').click();
  await capture(mobile, "multiplayer-phone");
  await capture(car, "multiplayer-desktop");
  for (const batch of frames) {
    assert(!JSON.stringify(batch).includes("@example.invalid"));
    assert(batch.some(m => m.type === "welcome"));
  }
  for (let i = 0; i < 50 && !frames[1].some(m => m.type === "pose" && m.pose.speed > 0); i++) await Bun.sleep(50);
  assert(frames[1].some(m => m.type === "pose" && m.pose.speed > 0));
  assert(frames.every(batch => batch.some(m => m.type === "frame")));
  step = "pause and return to the same public drive";
  await car.keyboard.press("Escape");
  await car.locator(".game-pause[open] .pause-online").waitFor();
  const stopped = await car.getByTestId("city-pose").textContent();
  await mobile.waitForFunction(() => document.querySelectorAll("#drive-players li").length === 1);
  const away = frames[1].findLastIndex(m => m.type === "state" && m.players.length === 1);
  assert(away >= 0);
  await car.waitForTimeout(250);
  assert.equal(await car.getByTestId("city-pose").textContent(), stopped);
  const returned = () => frames[1].slice(away + 1).some(m => m.type === "pose");
  assert(!returned());
  await car.keyboard.press("Escape");
  for (let i = 0; i < 50 && !returned(); i++) await car.waitForTimeout(100);
  assert(returned());
  assert.equal(frames[0].filter(m => m.type === "welcome").length, 1);
  step = "sign-out and immediate disconnect";
  const account = await mobile.context().newPage();
  await account.goto(origin + "/account/");
  await account.locator("#signout").click({ timeout: 10000 });
  await expectSignIn(account);
  await car.waitForFunction(() => document.querySelectorAll("#drive-players li").length === 1);
  await expectGuestChoices(mobile);
  await mobile.close();
  await account.goto(origin + "/play/?online=1");
  await expectSignIn(account);
  assert.equal((await account.request.head(origin + "/app.wasm")).status(), 403);
  step = "drive solo after sign-out without the previous driver's paint";
  await account.goto(origin + "/play/?online=0", { waitUntil: "domcontentloaded" });
  await expectGuestGame(account);
  await account.locator(".vehicle-choice").click();
  assert.equal(await account.locator('[data-paint="#158577"]').getAttribute("aria-pressed"), "false");
  await capture(account, "guest-garage");
  assert.deepEqual(failures, []);
  console.log("two verified players exchanged live poses, then sign-out removed the seat and kept guest solo available");
} catch (error) {
  console.error("Failed at", step, error.name);
  process.exitCode = 1;
} finally {
  await Promise.all(browsers.map(b => b.close()));
}
