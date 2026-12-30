// bun scene/gta/check.mjs [8765] against a built toronto game. shots is optional.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { through } from "../../deck/gta/through.js";
import { readSurvey } from "../editions/world/region-survey.js";

const base = "http://127.0.0.1:" + (process.argv[2] || 8765) + "/";
const survey = await fetch(base + "deck/gta/region.bin");
assert.ok(survey.ok, "the built Toronto game must contain the regional survey");
const { rest } = readSurvey(Bun.gunzipSync(new Uint8Array(await survey.arrayBuffer())));
const data = Object.fromEntries(rest);
const places = JSON.parse(data.places),
  bounds = JSON.parse(data.bounds);
const [mac, uw, toronto] = places;
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
});

async function check(touch) {
  const page = await browser.newPage(
    touch
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
      : { viewport: { width: 1366, height: 820 } },
  );
  page.setDefaultTimeout(15000);
  const errors = [];
  let requests = 0,
    parks = 0,
    interrupt = false;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /WebGLProgram|WebGL: INVALID|shader error/i.test(message.text()))
      errors.push(message.text());
  });
  page.on("response", (r) => {
    if (r.url().endsWith("/gta/parks.bin") && r.ok()) parks++;
    if (r.url().endsWith("/gta/region.bin")) {
      requests++;
      if (r.status() === 503 && interrupt) {
        interrupt = false;
        return;
      }
    }
    if (r.url().startsWith(base) && r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  const world = page.getByTestId("world");
  const pose = async () => (await page.getByTestId("city-pose").textContent()).split(",").map(Number);
  const menu = page.locator(".series-panel");
  const minimap = page.locator(".road-view .atlas");
  const canvas = minimap.locator("canvas");
  const control = (name) => page.locator('[data-map="' + name + '"]');
  const button = (name) => menu.locator('[data-do="' + name + '"]');
  const press = (element) => (touch ? element.tap() : element.click());
  const key = async (k) => {
    await world.focus();
    await page.keyboard.press(k);
  };
  async function shot(name) {
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(process.env.SHOTS, (touch ? "mobile-" : "") + name + ".jpg"), quality: 94 });
  }
  async function load() {
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await minimap.waitFor({ timeout: 90000 });
    await page.locator(".loading").waitFor({ state: "hidden", timeout: 90000 });
    assert.equal(await world.getAttribute("data-city"), "toronto-drive");
    await world.focus();
  }
  async function arrived(x, z, radius = 2) {
    await page.waitForFunction(
      ([x, z, radius]) => {
        const [a, b] = document.querySelector('[data-testid="city-pose"]').textContent.split(",").map(Number);
        return Math.hypot(a - x, b - z) < radius;
      },
      [x, z, radius],
    );
  }
  async function open() {
    if (touch) await press(minimap);
    else await key("m");
    await menu.waitFor();
    assert.equal(await minimap.getAttribute("aria-expanded"), "true");
    assert.equal(await page.locator("dialog.journey").count(), 0);
    assert.equal(await control("region").isVisible(), false);
  }
  async function choose(n) {
    await press(menu.locator(".journey-shortcuts button").nth(n));
    assert.equal(await menu.locator(".trip-destination strong").innerText(), places[n][0]);
    await menu.locator("[data-do=drive]:enabled").waitFor({ timeout: 60000 });
  }
  async function drive(n) {
    const [name] = places[n];
    await press(button("drive"));
    await menu.waitFor({ state: "hidden" });
    const [x, z] = JSON.parse(data.driveStarts)[name];
    await arrived(x, z);
    await page.waitForTimeout(1350);
    assert.match(await minimap.locator(".street").textContent(), [/Sterling/, /Ring Road/, /Bremner/][n]);
    await shot(["mcmaster", "waterloo", "toronto"][n]);
  }
  async function move(key, until, args, timeout = 25000) {
    await world.focus();
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(until, args, { timeout });
    } finally {
      await page.keyboard.up(key);
    }
  }
  // position a car on a known piece of road through the regular drive command.
  // no simulation state or scenery responses are replaced.
  async function start(x, z, h, layer = 0) {
    await page.evaluate(
      async ([x, z, h, layer]) => {
        const { journey } = await import("/deck/drive-controls.js");
        journey("drive", x, z, h, layer);
      },
      [x, z, h, layer],
    );
    await arrived(x, z);
  }
  async function walkFrom(road, axis, sign, stops) {
    await start(...road);
    await key("e");
    await page.locator('[data-testid=world][data-walking="true"]').waitFor();
    await page.keyboard.down("Shift");
    try {
      for (const [at, photo] of stops) {
        // release the key before capturing the frame. a slow write must not carry us past the next stop.
        await move(
          "w",
          ([axis, sign, at]) => {
            const p = document.querySelector('[data-testid="city-pose"]').textContent.split(",");
            return sign * (Number(p[axis]) - at) > 0;
          },
          [axis, sign, at],
          30000,
        );
        await shot(photo);
      }
    } finally {
      await page.keyboard.up("Shift");
    }
  }

  async function tapPoint(x, z) {
    const [n, e, s, w] = bounds;
    const box = await canvas.boundingBox();
    const scale = Math.min((box.width - 20) / (w - e), (box.height - 20) / (s - n));
    const u = box.x + box.width / 2 + ((w + e) / 2 - z) * scale;
    const v = box.y + box.height / 2 + (x - (s + n) / 2) * scale;
    if (touch) await page.touchscreen.tap(u, v);
    else await page.mouse.click(u, v);
  }
  async function zoomOut() {
    const box = await canvas.boundingBox();
    const x = box.x + box.width * 0.44, y = box.y + box.height * 0.46;
    if (touch) {
      const session = await page.context().newCDPSession(page);
      const pinch = (type, gap) => session.send("Input.dispatchTouchEvent", {
        type, touchPoints: gap ? [-1, 1].map((sign, id) => ({ x: x + sign * gap, y, id })) : [],
      });
      for (let step = 0; step < 3; step++) {
        await pinch("touchStart", 100);
        await pinch("touchMove", 13);
        await pinch("touchEnd");
      }
      await session.detach();
    } else {
      await page.mouse.move(x, y);
      for (let i = 0; i < 5; i++) await page.mouse.wheel(0, 370);
    }
    await page.waitForTimeout(350);
    assert.equal(await page.locator(".map-selection").isVisible(), false);
    await shot("zoomed-out");
    // a real tap at the projected campus must hit its label without a map switch.
    await tapPoint(mac[1], mac[2]);
    await menu.locator(".trip-destination strong").filter({ hasText: mac[0] }).waitFor();
    await press(control("fit"));
    assert.equal(await menu.locator(".trip-destination strong").innerText(), mac[0]);
  }
  async function lake() {
    await press(control("fit"));
    await tapPoint(19000, -30300);
    await page.locator(".map-selection").filter({ hasText: "No road nearby" }).waitFor();
    for (const op of ["teleport", "route", "trial"]) assert.ok(await control(op).isDisabled(), op);
    const frame = await canvas.boundingBox();
    const card = await page.locator(".map-selection").boundingBox();
    const panel = await menu.boundingBox();
    assert.deepEqual(await menu.locator(".map-selection button:visible").allInnerTexts(), ["Route", "Time trial", "Teleport"]);
    assert.ok(card.x >= frame.x + frame.width || card.y >= frame.y + frame.height, "leave the whole map visible");
    assert.ok(card.y + card.height <= panel.y + panel.height, "keep the pin controls inside the planner");
    await shot("lake-pin");
    await press(button("events"));
    assert.ok(await page.locator(".map-selection").isHidden());
    assert.ok(await menu.locator(".event-rows").isVisible());
  }
  const guide = (text) => page.locator(".journey-guide").filter({ hasText: text }).waitFor();
  const moved = ([x, z]) => {
    const [a, b] = document.querySelector('[data-testid="city-pose"]').textContent.split(",").map(Number);
    return Math.hypot(a - x, b - z) > 6;
  };

  try {
    await load();
    assert.equal(requests, 0, "downtown should start without the regional survey");
    assert.equal(parks, 0, "downtown should start without detailed regional parks");
    // on a slow connection the camera, town labels and event list work first.
    const gate = Promise.withResolvers();
    if (!touch) await page.route("**/deck/gta/region.bin", async (request) => {
      await gate.promise;
      await request.continue();
    }, { times: 1 });
    const original = await canvas.elementHandle();
    await open();
    assert.equal(await menu.locator("select option").count(), places.length + 1);
    await shot("local-map");
    try {
      await zoomOut();
      if (!touch) {
        assert.equal(requests, 0);
        assert.ok(await button("drive").isDisabled());
      }
    } finally {
      gate.resolve();
    }
    await menu.locator("[data-do=drive]:enabled").waitFor({ timeout: 60000 });
    assert.equal(requests, 1);
    assert.equal(await menu.locator(".trip-destination strong").innerText(), mac[0]);
    assert.ok(await original.evaluate((node) => node === document.querySelector(".atlas canvas")));
    await press(button("events"));
    if (!touch) {
      await menu.locator("[data-event]").first().hover();
      await page.waitForTimeout(180);
    }
    await tapPoint(uw[1], uw[2]);
    await menu.locator(".trip-destination strong").filter({ hasText: uw[0] }).waitFor();
    await press(button("events"));
    await lake();
    await choose(0);
    await shot("campus-map");
    if (!touch) {
      await press(button("route"));
      await guide(/67 km/);
      await key("Shift+m");
      await menu.waitFor();
      await press(control("fit"));
      await shot("gta-map");
      await choose(0);
    }
    await drive(0);
    if (!touch) await move("w", moved, await pose());
    await open();
    await choose(1);
    if (touch) {
      await page.setViewportSize({ width: 844, height: 390 });
      await shot("landscape");
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await drive(1);
    assert.equal(parks, 1, "the map should reuse its park and river data between towns");
    if (!touch) {
      // downtown events are reachable from the same board while away.
      await open();
      await press(menu.locator("[data-event]").first());
      await press(menu.locator(".route-event"));
      await guide(/km/);
      await press(page.locator(".journey-guide"));
      await menu.waitFor();
      await shot("route-back");
      await press(button("cancel"));
      await choose(0);
      await press(button("trial"));
      await guide(/Ready/);
      await press(page.locator(".journey-stop"));
      console.log("routed to a downtown event and started a campus time trial from Waterloo");
      await key("e");
      await page.locator('[data-testid=world][data-walking="true"]').waitFor();
      await move("w", moved, await pose());
      await shot("walk");
    }
    await open();
    await choose(2);
    if (!touch) assert.ok(await button("trial").isDisabled(), "a time trial needs a car");
    await drive(2);
    console.log(touch ? "touch" : "desktop", mac[0], uw[0], toronto[0]);
    if (!touch) {
      for (const [label, x, z] of places.slice(3)) {
        await key("Shift+m");
        await menu.locator("[aria-label=Destination]").selectOption({ label });
        const photo = ["Brampton", "Kitchener", "Pearson Airport", "Mississauga"].includes(label);
        if (photo) await shot("map-" + label);
        await press(button("drive"));
        await menu.waitFor({ state: "hidden" });
        await arrived(x, z, 96).catch(() => assert.fail("arrival refused at " + label));
        if (photo) await shot("street-" + label);
      }
      console.log(places.length, "named destinations reached");
      // park on access road and run south through university hall. crossing
      // both thresholds checks the rendered doorway against its collision walls.
      await walkFrom([41810.55, 42440.8, 1.656], 0, 1, [
        [41892, "university-hall"],
        [41918, "arch"],
        [41936, "lawn"],
      ]);
      assert.ok(Math.abs((await pose())[1] - 42448.4) < 3);
      await walkFrom([19071.25, 92763.37, -0.54105], 1, -1, [
        [92726, "waterloo-green"],
        [92685, "dana-porter"],
        [92670, "library-door"],
      ]);
      assert.ok(Math.abs((await pose())[0] - 19010) < 5);
      console.log("walked through University Hall and up to Dana Porter Library");
      // enter from the regional road, then test the far end independently.
      // driving the whole crossing on a single steering input would hit a rail.
      for (const [i, { label, points }] of through.entries()) {
        const id = i + 3;
        const [[x, z], [u, v]] = points;
        await start(x + 3 * (x - u), z + 3 * (z - v), Math.atan2(u - x, z - v));
        await move("w", (lane) => document.querySelector('[data-testid="highway"]').textContent.startsWith(lane), id + ",");
        await page.waitForFunction(
          (name) => document.querySelector(".road-view .atlas .street").textContent === name,
          label,
        );
        await shot("join-" + label.toLowerCase().replace(" ", "-"));
        const [a, b] = points.at(-5), [c, d] = points.at(-4);
        await start(a, b, Math.atan2(c - a, b - d), id);
        assert.ok((await page.getByTestId("highway").textContent()).startsWith(id + ","));
        await move("w", () => !document.querySelector('[data-testid="highway"]').textContent);
        console.log("entered and left", label);
      }
      await start(33684, 35445, 2.53421);
      await open();
      await choose(0);
      await press(button("route"));
      await guide(/13 km/);
      await shot("highway-403");
      await move(
        "w",
        () => Number(document.querySelector('[data-testid="city-pose"]').textContent.split(",")[1]) > 35500,
      );
      await guide(/13 km/);
      await shot("highway-403-crossing");

      // drive over the old north edge without ever requesting the map.
      await load();
      const before = requests;
      await start(-7860, 628.6, -1.719);
      const pastX = ([x, sign]) =>
        sign * (Number(document.querySelector('[data-testid="city-pose"]').textContent.split(",")[0]) - x) > 0;
      await move("w", pastX, [-7912, -1]);
      assert.equal(requests, before + 1);
      await shot("yonge-north");
      await move("s", pastX, [-7880, 1]);
      console.log("crossed the district boundary both ways");

      // drop one survey request, then exercise the retry button on a cold map.
      await load();
      interrupt = true;
      await page.route("**/deck/gta/region.bin", (route) => route.fulfill({ status: 503, body: "offline" }), {
        times: 1,
      });
      await key("Shift+m");
      await button("retry").waitFor();
      assert.ok(await menu.locator(".event-rows").isVisible());
      await press(menu.locator(".journey-shortcuts button").first());
      assert.ok(await button("drive").isDisabled());
      await shot("retry");
      const interrupted = page.waitForEvent("requestfailed", (r) => r.url().endsWith("/gta/parks.bin"));
      await page.route("**/deck/gta/parks.bin", (route) => route.abort(), { times: 1 });
      await press(button("retry"));
      await menu.locator("[data-do=drive]:enabled").waitFor({ timeout: 60000 });
      assert.equal(await menu.locator(".trip-destination strong").innerText(), mac[0]);
      assert.equal(await page.locator('link[href*="/gta/atlas.css"]').count(), 1);
      assert.equal(interrupt, false);
      console.log("recovered after an interrupted survey download");
      // an optional map layer can fail without blocking the trip.
      await interrupted;
      await drive(0);
      const next = page.waitForResponse("**/deck/gta/parks.bin");
      await open();
      await choose(1);
      assert.ok((await next).ok());
      console.log("recovered the detailed parks on the next map open");
    }
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(await pose().catch(() => []), errors);
    await shot("failure");
    throw e;
  } finally {
    await page.close();
  }
}
try {
  await check(false);
  await check(true);
} finally {
  await browser.close();
}
