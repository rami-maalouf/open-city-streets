// let a page load like a city and read what it tells the counter. this needs no worker and no built game.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const kit = process.env.WEBKIT_ROOT;
const browser = process.argv.includes("--webkit")
  ? await webkit.launch(kit ? { executablePath: join(kit, "pw_run.sh") } : {})
  : await chromium.launch({ channel: "chromium" });
async function open(person) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const sent = [];
  await page.route("**/*", route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === "/play-time.js") return route.fulfill({ path: join(import.meta.dir, path) });
    if (path !== "/api/activity") return route.fulfill({ contentType: "text/html", body: `<!doctype html>
      <script src="/play-time.js" defer></script><div class="road-view"><p class="loading">Loading</p></div>` });
    sent.push([request.method(), request.headers()["content-type"], request.postData()].join(" "));
    return route.fulfill({ status: 204 });
  });
  await page.addInitScript(person => {
    Object.defineProperty(document, "hidden", { get: () => !!window.away });
    Object.defineProperty(navigator, "webdriver", { get: () => !person });
  }, person);
  await page.clock.install();
  await page.goto("https://game.test/worlds/dubai/?online=0");
  return { page, sent };
}
// the last request of a step arrives behind all that the page has sent before.
const minutes = async (page, count) => {
  await page.clock.runFor(count * 60000);
  await page.evaluate(async () => { await fetch("/behind"); });
};
const draw = page => page.evaluate(() => {
  document.querySelector(".loading").remove();
  document.querySelector(".road-view").insertAdjacentHTML("beforeend", '<div class="events"></div>');
});
const told = steps => steps.map(step => "POST text/plain /worlds/dubai/ " + step);

try {
  const { page, sent } = await open(true);
  await minutes(page, 2);
  assert.deepEqual(sent, [], "a city that still loads is not a visit");
  await draw(page);
  await minutes(page, 1.5);
  assert.deepEqual(sent, told([0, 1]));
  await page.evaluate(() => window.away = true);
  await minutes(page, 30);
  assert.deepEqual(sent, told([0, 1]), "a hidden tab adds no time");
  await page.evaluate(() => window.away = false);
  await minutes(page, 0.5);
  assert.deepEqual(sent, told([0, 1, 2]));
  await minutes(page, 100);
  assert.deepEqual(sent, told([0, 1, 2, 5, 10, 20, 30, 60]), "nothing follows the last step");

  const check = await open(false);
  await draw(check.page);
  await minutes(check.page, 5);
  assert.deepEqual(check.sent, [], "an automated browser is not a visit");
  console.log("Starts, minutes on screen, hidden tabs and automated browsers passed");
} finally {
  await browser.close();
}
