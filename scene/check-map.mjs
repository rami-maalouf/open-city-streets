// bun scene/check-map.mjs [8765 8775 8785 8795 8805 8815] against running web builds, by port or address.
// each point lies on a measured road segment, away from event and town pins.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { Roads, readSurvey } from "./editions/world/region-survey.js";
import { packedStreets } from "./packed.mjs";

const targets = {
  "calgary-drive": [
    ["4 Avenue SW", -313.7, 1102.55],
    ["Bow Trail SW", 610.5, 4625.9],
  ],
  "sf-drive": [
    ["Mission Street", 590.8, 173.65],
    ["University Avenue", -8416.7, -9766.3],
  ],
  "toronto-drive": [["University Avenue", -1469.515, -274.935]],
  "midtown-drive": [
    ["West 43rd Street", 84.485, 166.65],
    ["Furman Street", 6657, 994.1],
  ],
  "beirut-drive": [
    ["Bechara El Khoury Road", 883.66, -443.45],
    ["Rue Achie El Daya", -59584.9, -30217.45],
  ],
  "dubai-drive": [
    ["Sheikh Mohammed bin Rashid Boulevard", -257.9, -35.38],
    ["Al Sarayat Street", 14110.25, 13717.1],
  ],
};

// verify the expected road and direction from the served survey, independently
// of the game's nearest-road, lane-selection and collision code.
async function countryData(base) {
  const response = await fetch(base + "deck/region.bin");
  assert.ok(response.ok, response.url);
  const { columns, rest } = readSurvey(Bun.gunzipSync(new Uint8Array(await response.arrayBuffer())));
  const { bounds, places } = Object.fromEntries(rest);
  return { roads: new Roads(columns), bounds: JSON.parse(bounds), places: JSON.parse(places) };
}

async function survey(base, [name, x, z], regional) {
  const data = regional ? await countryData(base) : await packedStreets(x, z, base + "deck/city/");
  for (const road of data.roads) {
    if ((regional ? road[0] : road.name) !== name) continue;
    const [width, one, line] = regional
      ? [road[1], road[3], road[4]]
      : [road.width, road.one, road.points.flat()];
    for (let i = 0; i < line.length - 2; i += 2) {
      const a = line[i],
        b = line[i + 1],
        u = line[i + 2],
        v = line[i + 3];
      const length = Math.hypot(u - a, v - b);
      const [dx, dz] = [(u - a) / length, (v - b) / length];
      // a segment ends at the edge of a cell, so the point can lie anywhere on it.
      const along = (x - a) * dx + (z - b) * dz;
      if (!(along > 0 && along < length) || Math.abs((x - a) * dz - (z - b) * dx) > 0.02) continue;
      return { name, x, z, width, one, dx, dz, bounds: data.bounds };
    }
  }
  assert.fail("missing road fixture for " + name);
}

const pose = async (page) => (await page.getByTestId("city-pose").textContent()).split(",").map(Number);
const painted = (page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
  );

export async function dropPin(page, road, regional) {
  const open = page.locator(regional ? ".journey[open]" : '.atlas[aria-expanded="true"]');
  const control = (name) =>
    page.locator(regional ? '.journey [data-do="' + name + '"]' : '[data-map="' + name + '"]');
  const map = open.locator("canvas");
  await page.getByTestId("world").focus();
  await page.keyboard.press(regional ? "o" : "m");
  await map.waitFor();
  const toronto = (await page.getByTestId("world").getAttribute("data-city")) === "toronto-drive";
  await control(toronto ? "here" : "fit").click();
  const { w, h, cx, cy } = await map.evaluate((canvas) => {
    const { left, top } = canvas.getBoundingClientRect();
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    return { w, h, cx: left + w / 2, cy: top + h / 2 };
  });

  // project from the fitted north-up map. track only the actual mouse motion
  // and centre zooms so a missed drag or a stale transform fails the road check.
  const [n, e, s, wz] = road.bounds;
  const [x, z] = toronto ? await pose(page) : [(n + s) / 2, (e + wz) / 2];
  let scale = toronto ? 0.55 : Math.min((w - 20) / (wz - e), (h - 20) / (s - n));
  let u = (z - road.z) * scale, v = (road.x - x) * scale;
  async function pan(du, dv) {
    const x = Math.round(cx - du / 2),
      y = Math.round(cy - dv / 2);
    await page.mouse.move(x, y);
    await page.mouse.down();
    try {
      await page.mouse.move(x + du, y + dv, { steps: 6 });
      const [opacity, animations] = await open.evaluate((el) => [getComputedStyle(el).opacity, el.getAnimations().length]);
      assert.equal(opacity, "1", "drag dimmed map");
      assert.equal(animations, 0, "drag animated map opacity");
    } finally {
      await page.mouse.up();
    }
    u += du;
    v += dv;
    assert.ok(await open.isVisible(), "drag closed map");
    if (!regional)
      assert.equal(await page.locator(".map-selection").isVisible(), false, "drag selected a pin");
  }
  while (Math.abs(u) > w - 100 || Math.abs(v) > h - 100)
    await pan(-Math.round(u / 2), -Math.round(v / 2));
  if (Math.hypot(u, v) > 8) await pan(-Math.round(u), -Math.round(v));
  while (scale < 1.3) {
    if (Math.hypot(u, v) > 48) await pan(-Math.round(u), -Math.round(v));
    await control("in").click();
    scale *= 1.8;
    u *= 1.8;
    v *= 1.8;
  }
  await pan(68, -46);
  await painted(page);
  await page.mouse.click(cx + u, cy + v);
  const title = page.locator(regional ? ".journey-info strong" : ".map-selection strong");
  // the name of the road may come a moment after the panel.
  await title.filter({ hasText: road.name }).waitFor({ timeout: 5000 }).catch(() => {});
  assert.equal(await page.locator(".metro-near").isVisible(), false, "station prompt overlays map");
  assert.equal(await title.innerText(), road.name, "selected the wrong road");
  const teleport = control(regional ? "drive" : "teleport");
  assert.equal(await teleport.innerText(), "Teleport");
  assert.ok(await teleport.isEnabled(), "road was not selectable");
  return { open, teleport };
}

// exercise both the country map and the road preview on a touch viewport.
// the country is large enough that an unintentional tap can be kilometres off.
async function touchTripoli(page, base, shot) {
  const {
    bounds: [north, east, south, west],
    places,
  } = await countryData(base);
  const [, x, z] = places.find(([name]) => name === "Tripoli");
  const before = await pose(page);
  await page.locator(".atlas").tap();
  await page.locator('[data-map="region"]').tap();
  await painted(page);
  await shot("lebanon");
  const map = page.locator(".atlas canvas");
  const { w, h, cx, cy } = await map.evaluate((canvas) => {
    const { left, top } = canvas.getBoundingClientRect();
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    return { w, h, cx: left + w / 2, cy: top + h / 2 };
  });
  const fit = Math.min((w - 20) / (west - east), (h - 20) / (south - north));
  await page.touchscreen.tap(cx + ((west + east) / 2 - z) * fit, cy + (x - (north + south) / 2) * fit);
  await painted(page);

  // dispatch native simultaneous touches so browser capture and cancellation run.
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...points) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  await touch("touchStart", [cx - 35, cy], [cx + 35, cy]);
  for (let i = 1; i <= 7; i++)
    await touch("touchMove", [cx - 35 - i * 12, cy + i * 2], [cx + 35 + i * 12, cy + i * 2]);
  await touch("touchEnd");
  await touch("touchStart", [cx, cy]);
  for (let i = 1; i <= 6; i++) await touch("touchMove", [cx + 8 * i, cy - 4 * i]);
  await touch("touchEnd");
  await session.detach();
  await painted(page);
  assert.equal(await page.locator(".map-selection").isVisible(), false);
  assert.equal(await page.locator(".atlas").getAttribute("aria-expanded"), "true");
  await page.touchscreen.tap(cx, cy);
  const name = page.locator(".map-selection strong");
  await name.waitFor();
  assert.equal(await name.innerText(), "Riad El Solh Street");
  await shot("tripoli-pin");
  assert.deepEqual((await pose(page)).slice(0, 3), before.slice(0, 3));
  await page.locator('[data-map="teleport"]').tap();
  await page.waitForFunction(
    ([x, z]) => {
      const [u, v] = document.querySelector('[data-testid="city-pose"]').textContent.split(",").map(Number);
      return Math.hypot(x - u, z - v) < 120;
    },
    [x, z],
  );
  await shot("tripoli-arrival");
  const [events, sound] = await Promise.all([".events", ".sound"].map((s) => page.locator(s).boundingBox()));
  assert.ok(events.x + events.width <= sound.x, "events and audio buttons overlap");
  await page.locator(".atlas").tap();
  await page.locator(".journey-map canvas").tap({ position: { x: 25, y: 210 } });
  assert.ok(await page.locator('[data-do="drive"]').isDisabled());
  assert.ok(await page.locator('[data-do="route"]').isDisabled());
  await shot("invalid-pin");
  console.log("beirut-drive touch", (await pose(page)).slice(0, 3));
}

async function check(browser, port, mobile = false) {
  const base = "http://127.0.0.1:" + port + "/";
  const page = await browser.newPage(
    mobile
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1440, height: 900 } },
  );
  const errors = [];
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.url().startsWith(base) && r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  async function shot(name) {
    if (!process.env.SHOTS) return;
    await painted(page);
    await page.screenshot({
      path: join(process.env.SHOTS, "map-" + port + "-" + name + ".jpg"),
      quality: 92,
    });
  }
  try {
    await page.goto(base);
    await page.locator(".road-view .atlas").waitFor({ timeout: 90000 });
    await page.locator(".loading").waitFor({ state: "hidden", timeout: 90000 });
    const city = await page.getByTestId("world").getAttribute("data-city");
    assert.ok(targets[city], "unrecognized city at " + base);
    if (mobile) {
      await touchTripoli(page, base, shot);
      assert.deepEqual(errors, []);
      return;
    }
    for (const [i, target] of targets[city].entries()) {
      const road = await survey(base, target, i === 1);
      const before = await pose(page);
      const { open, teleport } = await dropPin(page, road, i === 1);
      await shot(i ? "atlas-pin" : "district-pin");
      assert.deepEqual((await pose(page)).slice(0, 3), before.slice(0, 3), "picking a pin moved the car");
      await teleport.click();
      await open.waitFor({ state: "hidden" });
      await page.waitForFunction(([a, b]) => {
        const [x, z] = document.querySelector('[data-testid="city-pose"]').textContent.split(",").map(Number);
        return Math.hypot(x - a, z - b) > 100;
      }, before);
      const [x, z, heading, cx, cz, , walking, speed] = await pose(page);
      assert.equal(walking, 0);
      assert.ok(
        Math.hypot(x - cx, z - cz) < 0.05 && Math.abs(speed) < 0.1,
        "player and car must arrive together at rest",
      );
      const along = (x - road.x) * road.dx + (z - road.z) * road.dz;
      const cross = (z - road.z) * road.dx - (x - road.x) * road.dz;
      const alignment = road.dx * Math.sin(heading) - road.dz * Math.cos(heading);
      assert.ok(
        Math.abs(along) < 3 && Math.abs(cross) < road.width / 2,
        road.name + " missed the clicked lane at " + [x, z],
      );
      assert.ok(
        (road.one ? alignment : Math.abs(alignment)) > 0.999,
        road.name + " wrong heading " + heading,
      );
      await shot(i ? "atlas-arrival" : "district-arrival");
      console.log(city, i ? "O" : "M", road.name, [x, z, heading]);
    }
    assert.deepEqual(errors, []);
    return city;
  } catch (error) {
    await shot("error");
    console.error(base, errors);
    throw error;
  } finally {
    await page.close();
  }
}

if (import.meta.main) {
  const ports = process.argv
    .slice(2)
    .flatMap((arg) => arg.split(","))
    .map((arg) => Number(arg.includes("/") ? new URL(arg).port : arg));
  for (const port of ports) assert.ok(Number.isInteger(port) && port > 0 && port < 65536, "invalid port");
  const browser = await chromium.launch({
    args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  });
  try {
    for (const port of ports.length ? ports : [8765, 8775, 8785, 8795, 8805, 8815]) {
      const city = await check(browser, port);
      if (city === "beirut-drive") await check(browser, port, true);
    }
  } finally {
    await browser.close();
  }
}
