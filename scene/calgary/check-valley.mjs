// use the valley as a player does: go there, fly over it, look at the chart, ask for the way home and beat a time.
// usage: CALGARY_URL=<address of the city> bun scene/calgary/check-valley.mjs [--phone]     SHOTS=<folder> keeps pictures
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const zipped = await Bun.file(join(import.meta.dir, "region/world.json.gz")).bytes();
const { roads, driveStarts } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(zipped)));
// a run on the highway to the west, in its right lane, as near as possible to a place. a route ends at a point of the
// map, so the run does too. it is straight, because nobody steers.
function course(place, length) {
  let best;
  for (const [name, , layer, , path] of roads)
    for (let k = 0; name === "Trans-Canada Highway" && !layer && k + 3 < path.length; k += 2) {
      const [x, z, u, v] = path.slice(k, k + 4),
        long = Math.hypot(u - x, v - z),
        miss = Math.abs(z - place);
      if (v < z || long < 40 || miss > (best?.miss ?? Infinity)) continue;
      let i = k + 2, left = length, aside = 0;
      for (; left > 0 && i + 3 < path.length; i += 2) {
        left -= Math.hypot(path[i + 2] - path[i], path[i + 3] - path[i + 1]);
        aside = Math.max(aside, Math.abs((path[i + 2] - x) * (v - z) - (path[i + 3] - z) * (u - x)) / long);
      }
      if (left <= 0 && left > -200 && aside < 2.5)
        best = { miss, from: [x - (1.8 * (v - z)) / long, z + (1.8 * (u - x)) / long, Math.atan2(u - x, z - v)], to: [path[i], path[i + 1]] };
    }
  return best;
}

const mobile = process.argv.includes("--phone");
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
});
const page = await browser.newPage(
  mobile ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 1600, height: 900 } },
);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("response", (r) => r.status() >= 400 && errors.push(r.url()));

const press = (target) => (typeof target === "string" ? page.locator(target) : target)[mobile ? "tap" : "click"]();
const act = (name) => press(`.journey [data-do="${name}"]`);
const guide = page.locator(".journey-guide");
const read = (id) => page.getByTestId(id).evaluate((el) => el.textContent.split(",").map(Number));
async function shot(name) {
  await page.waitForTimeout(900);
  assert.deepEqual(errors, []);
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `valley-${mobile ? "phone-" : ""}${name}.jpg`), type: "jpeg", quality: 90 });
}
async function start() {
  await page.goto(process.env.CALGARY_URL ?? "http://127.0.0.1:8815/");
  await page.locator(".journey-open").waitFor({ state: "attached", timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
}
async function atlas(name) {
  if (await page.locator(".journey-open").isVisible()) await press(".journey-open");
  else {
    await press(".quick-menu");
    await press('.city-menu [data-item="atlas"]');
  }
  if (!name) return;
  const choices = page.locator(".journey-pick select");
  await choices.selectOption({ label: name });
}
// the car stands at a place when the pose says so and nothing covers the view.
const there = (z, near) =>
  page.waitForFunction(
    ([z, near]) =>
      Math.abs(document.querySelector("[data-testid=city-pose]").textContent.split(",")[1] - z) < near &&
      !document.querySelector("[data-testid=flight]").textContent &&
      !document.querySelector(".loading:not([hidden])"),
    [z, near],
    { timeout: 20000 },
  );

const run = course(77500, 300);
console.log("a run of", Math.round(Math.hypot(run.to[0] - run.from[0], run.to[1] - run.from[1])), "m at", run.from.map((n) => n.toFixed(1)).join(", "));
async function trial(name) {
  await page.evaluate(async (go) => (await import("/deck/drive-controls.js")).journey("drive", ...go), run.from);
  await there(run.from[1], 5);
  await atlas();
  // begin with the whole region, so that the scale of the map is known. then come as near as the end of the run allows.
  const map = page.locator(".journey-map canvas"),
    { width, height } = await map.boundingBox(),
    [x, z] = await read("city-pose"),
    closer = Math.floor(Math.log((0.38 * width) / (0.075 * Math.hypot(run.to[0] - x, run.to[1] - z))) / Math.log(1.8)),
    scale = 0.075 * 1.8 ** closer;
  for (const op of ["fit", "here", ...Array(closer).fill("in")]) await act(op);
  await map[mobile ? "tap" : "click"]({ position: { x: width / 2 + (z - run.to[1]) * scale, y: height / 2 + (run.to[0] - x) * scale } });
  await page.locator(".journey-info strong").filter({ hasText: "Trans-Canada Highway" }).waitFor({ state: "attached" });
  await act("trial");
  await guide.filter({ hasText: "Ready" }).waitFor();
  await page.getByTestId("world").focus();
  await page.keyboard.down("w");
  await guide.filter({ hasText: "Finish" }).waitFor({ timeout: 40000 });
  await page.keyboard.up("w");
  await shot(name);
  const result = (await guide.innerText()).replace("\n", ", "),
    times = await page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.includes("trial/v1")));
  assert.equal(times.length, 1, "one course has one best time");
  console.log(name, result, times[0].join(" = "));
  return times[0];
}

try {
  await start();
  await atlas("Canmore");
  await act("drive");
  await there(90609, 1500);
  await shot("canmore");

  // in banff the car stands on the main street and looks at cascade mountain. at the hotel its model comes.
  for (const [name, street] of [["Banff", "Banff Avenue"], ["Banff Springs Hotel", "Spray Avenue"], ["Surprise Corner", ""]]) {
    const [x, z, heading] = driveStarts[name];
    await atlas(name);
    await act("drive");
    await there(z, 4);
    const pose = await read("city-pose");
    assert.ok(Math.hypot(pose[0] - x, pose[1] - z) < 4 && Math.cos(pose[2] - heading) > 0.99, `the car at ${name} stands at ${pose.slice(0, 3)}`);
    if (street) await page.getByText(street, { exact: false }).first().waitFor({ state: "attached" });
    await page.waitForTimeout(2500);
    await shot(name.toLowerCase().replaceAll(" ", "-"));
  }

  for (const [name, west] of [["Canmore", 80000], ["Banff", 95000]]) {
    await atlas(name);
    await act("cruise");
    const flying = () => read("flight").then((v) => v.length > 9 && v[2] > west && v[9] === 2);
    for (let k = 0; k < 60 && !(await flying()); k++) await page.waitForTimeout(250);
    await page.waitForTimeout(4000);
    assert.ok(await flying(), `a flight over ${name} goes on`);
    const [x, y, z] = await read("flight"),
      ground = await page.evaluate(async ([x, z]) => (await import("/deck/terrain.js")).terrainHeight(x, z), [x, z]);
    assert.ok(y - ground > 150, `the aircraft is ${Math.round(y - ground)} m above the ground`);
    console.log("over", name, "at", Math.round(y), "m,", Math.round(y - ground), "m above the ground");
    await shot("air-" + name.toLowerCase());
  }

  await atlas("Lac des Arcs");
  await act("drive");
  await there(76569, 1500);
  await atlas("Calgary Tower");
  const asked = performance.now();
  await act("route");
  await guide.filter({ hasText: /\d km/ }).waitFor({ timeout: 40000 });
  const text = (await guide.innerText()).replace("\n", ", "),
    far = Number(text.match(/(\d+) km/)[1]);
  console.log("the way home:", text, "after", Math.round(performance.now() - asked), "ms");
  assert.ok(far > 76 && far < 100, "the way home is as long as the highway");
  await atlas();
  await shot("route");
  await act("cancel");
  await act("close");

  await trial("time");
  // a new visit has only the strips around this place. its best time is still the same one.
  await start();
  const [key] = await trial("time-again");
  assert.match(key, /^calgary-drive\/trial\/v1\//);
  assert.deepEqual(errors, []);
} catch (error) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `valley-${mobile ? "phone-" : ""}stopped.jpg`), type: "jpeg", quality: 80 });
  throw error;
} finally {
  await browser.close();
}
