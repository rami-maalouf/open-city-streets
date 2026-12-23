// drive over one seam of seventh avenue in new york, or over the tracks of the 501 at john
// street in toronto, and compare what the wheels meet with what the loudspeaker plays.
// usage: bun scene/check-seam.mjs [url of the city]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";

// from is a place in the middle of the street, u its direction and lane the metres to the right.
const streets = {
  "midtown-drive": { name: "seventh avenue", from: [139.53, 85.07], to: [196.58, 116.54], lane: -1.8, edge: "seal" },
  "toronto-drive": { name: "john street over the 501", from: [-972.9, -48.93], to: [-1010, -37.71], lane: 2.05, edge: "rail" },
};
const browser = await chromium.launch({ headless: process.env.HEADED !== "1", channel: "chromium" });
const url = process.argv[2] || "http://127.0.0.1:8765/";

const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "no-preference" });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

async function open() {
  await page.goto(url);
  await page.locator(".events").waitFor();
  await page.locator(".loading").waitFor({ state: "detached" });
  await page.getByTestId("world").focus();
  // note each sound of a wheel with the tick that it belongs to, and each picture with its pose.
  const street = await page.evaluate(async (streets) => {
    const { Scene } = await import("/deck/three.js");
    const { place } = await import("/deck/location.js");
    const { underfoot } = await import("/deck/street-finish.js");
    const { grounds } = await import("/deck/street-surface.js");
    const read = (id) => document.querySelector(`[data-testid=${id}]`).textContent;
    const pose = () => read("city-pose").split(",").map(Number), ticks = () => Number(read("ticks"));
    const log = (window.seam = { sounds: [], frames: [] });
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
      // only the knock of a wheel lasts four tenths of a second.
      if (Math.abs(this.buffer.duration - 0.4) < 1e-3) log.sounds.push({ when, at: ticks() / 60 + when - this.context.currentTime });
      start.call(this, when, ...rest);
    };
    const { onAfterRender } = Scene.prototype;
    let wheels;
    Scene.prototype.onAfterRender = function (renderer, scene, camera, ...rest) {
      onAfterRender.call(this, renderer, scene, camera, ...rest);
      const car = scene.getObjectByName("player-car");
      if (!car || !renderer.getRenderTarget()?.depthTexture) return;
      wheels = car.children.find((model) => model.visible && model.children.length > 4).children.slice(1, 5);
      const p = pose(), [x, z, heading] = [p[3], p[4], p[5]];
      log.wheels = wheels.map(({ position }) => [position.z, -position.x]);
      log.frames.push({ at: ticks() / 60, x, z, heading, speed: p[7], hit: p[10], eye: camera.position.y, lift: wheels.map(({ position }) => position.y) });
    };
    const { from, to, ...street } = streets[place.key], long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const u = [(to[0] - from[0]) / long, (to[1] - from[1]) / long], look = underfoot();
    log.spot = (s, d) => [from[0] + u[0] * s - u[1] * d, from[1] + u[1] * s + u[0] * d];
    log.along = (x, z) => (x - from[0]) * u[0] + (z - from[1]) * u[1];
    // where a line beside the middle of the street meets another ground.
    log.edges = (d, a, b) => {
      const list = [];
      let last;
      for (let s = a; s < b; s += 0.02) {
        const { piece, ground } = look(...log.spot(s, d), {});
        if (last !== undefined && piece !== last) list.push({ s, ground: grounds[ground] });
        last = piece;
      }
      return list;
    };
    log.heading = Math.atan2(u[0], -u[1]);
    return street;
  }, streets);
  // the driver feels the road through the seat, the camera behind the car hardly.
  for (let i = 0; i < 6 && (await page.locator(".road-view").getAttribute("data-camera")) !== "driver"; i++) {
    await page.keyboard.press("c");
    await page.waitForTimeout(400);
  }
  await go(10, street.lane);
  await page.waitForTimeout(3000);
  return street;
}

const go = (s, d) => page.evaluate(async ([s, d]) => {
  const { journey } = await import("/deck/drive-controls.js");
  journey("drive", ...window.seam.spot(s, d), window.seam.heading);
}, [s, d]);
const last = () => page.evaluate(() => { const f = window.seam.frames.at(-1); return { ...f, s: window.seam.along(f.x, f.z) }; });
const held = {};
const hold = async (key, on) => {
  if (!held[key] === !on) return;
  held[key] = on;
  await page.keyboard[on ? "down" : "up"](key);
};
// drive to a place at a steady speed. pause lets the car wait with the seam between its axles.
async function drive(from, lane, to, kmh, pause, again = 0) {
  await go(from, lane);
  await page.waitForTimeout(700 + 4000 * again);
  // a car at rest draws no picture, so keep the last one.
  await page.evaluate(() => { window.seam.sounds.length = 0; window.seam.frames.splice(0, window.seam.frames.length - 1); });
  const end = Date.now() + 20000;
  for (let waited = 0; Date.now() < end; ) {
    const { s, speed } = await last(), left = pause - s;
    if (s > to) break;
    if (pause && waited < 150 && left < (speed * speed) / 9 + 0.15) {
      await hold("w", false);
      await hold("s", speed > 0.05);
      if (speed <= 0.05) waited++;
    } else {
      await hold("s", false);
      await hold("w", speed < kmh / 3.6);
    }
    await page.waitForTimeout(12);
  }
  for (const key of ["w", "s"]) await hold(key, false);
  const { sounds, frames, wheels } = await page.evaluate(() => { const { sounds, frames, wheels } = window.seam; return structuredClone({ sounds, frames, wheels }); });
  if (Date.now() < end && !frames.some((f) => f.hit > 0)) return { sounds, frames, wheels };
  // another car stood in the way. a new city has an empty road, and a later start another light.
  assert.ok(again < 5, "no free road");
  await open();
  return drive(from, lane, to, kmh, pause, again + 1);
}

// where the car stood at a time, between two pictures.
function poseAt(frames, at) {
  const i = Math.max(1, frames.findIndex((f) => f.at >= at)), a = frames[i - 1], b = frames[i];
  const t = b.at > a.at ? Math.min(1, (at - a.at) / (b.at - a.at)) : 0;
  return a.s + (b.s - a.s) * t;
}

try {
  const street = await open();
  const along = async (frames) => {
    const all = await page.evaluate((spots) => spots.map(([x, z]) => window.seam.along(x, z)), frames.map(({ x, z }) => [x, z]));
    return frames.map((f, i) => Object.assign(f, { s: all[i] }));
  };
  // the first edge of its kind that both wheels of an axle meet, with a calm road before it.
  // rails lie in a bed of concrete, which has an edge of its own.
  const edge = await page.evaluate(({ lane, edge }) => {
    const [left, right] = [-0.8, 0.8].map((side) => window.seam.edges(lane + side, 26, 90));
    const calm = (list, s) => !list.some((e) => e.s > s - 4 && e.s < s - 1.5);
    const found = left.find((e) => e.ground === edge && calm(left, e.s) && calm(right, e.s) && right.some((r) => r.ground === edge && Math.abs(r.s - e.s) < 0.6));
    return found?.s;
  }, street);
  assert.ok(edge, "no edge on " + street.name);
  const measured = {};
  for (const kmh of [20, 40]) {
    const { sounds, frames, wheels } = await drive(edge - 24, street.lane, edge + 4, kmh);
    await along(frames);
    const front = Math.max(...wheels.map(([z]) => z)), rear = Math.min(...wheels.map(([z]) => z));
    // which axle stood on the edge when each sound began.
    const met = (axle) => sounds.find(({ at }) => Math.abs(poseAt(frames, at - 0.025) + axle - edge) < 0.35);
    const [a, b] = [met(front), met(rear)];
    assert.ok(a && b, `${kmh} km/h: ${sounds.length} sounds, and not one for each axle`);
    const speed = frames.filter((f) => f.at > a.at - 0.1 && f.at < b.at).reduce((sum, f, _, all) => sum + f.speed / all.length, 0), gap = b.when - a.when;
    measured[kmh] = { gap, speed };
    console.log(street.name, kmh, "km/h:", Math.round(1000 * gap), "ms between the axles,", Math.round((1000 * (front - rear)) / speed), "ms from the wheelbase");
    assert.ok(Math.abs((gap * speed) / (front - rear) - 1) < 0.08);
    // the camera moves with the front axle, and more than on the road before it.
    const sway = (from, to) => { const h = frames.filter((f) => f.at >= from && f.at < to).map((f) => f.eye); return 1000 * (Math.max(...h) - Math.min(...h)); };
    const [before, after] = [sway(a.at - 0.35, a.at - 0.1), sway(a.at - 0.05, a.at + 0.2)];
    console.log(street.name, kmh, "km/h: the eye moves", before.toFixed(1), "mm before the edge and", after.toFixed(1), "mm after it");
    assert.ok(after > 2 * before);
  }
  const share = (measured[20].gap * measured[20].speed) / (measured[40].gap * measured[40].speed);
  assert.ok(Math.abs(share - 1) < 0.08 && measured[20].gap > 1.7 * measured[40].gap);

  const { sounds, frames } = await drive(edge - 24, street.lane, edge + 4, 20, edge);
  const first = sounds[0].at, still = frames.filter((f) => f.speed < 0.06 && f.at > first).map((f) => f.at);
  const [stop, start] = [still[0], still.at(-1)];
  console.log(street.name, "astride for", (start - stop).toFixed(1), "s,", sounds.filter(({ at }) => at > stop + 0.1 && at < start).length, "knocks while it stands");
  assert.ok(start - stop > 1 && !sounds.some(({ at }) => at > stop + 0.1 && at < start));
  assert.ok(sounds.some(({ at }) => at > start));

  // a car that misses a patch or a cover by a hand hears and feels nothing of it.
  const thing = await page.evaluate(() => {
    const lanes = Array.from({ length: 41 }, (_, i) => i / 5 - 4), { edges } = window.seam;
    for (const d of lanes) for (const { s, ground } of edges(d, 30, 80)) {
      if (!["patch", "iron", "grate", "steel"].includes(ground)) continue;
      const lane = lanes.find((lane) => [-0.8, 0.8].every((side) => !edges(lane + side, s - 4, s + 4).length));
      if (lane !== undefined) return { s, ground, lane };
    }
  });
  assert.ok(thing, "nothing to miss on " + street.name);
  {
    const { sounds, frames } = await drive(thing.s - 24, thing.lane, thing.s + 4, 40);
    const near = await along(frames.filter((f) => f.speed > 5)), beside = near.filter((f) => Math.abs(f.s - thing.s) < 2.6);
    const lifts = beside.flatMap((f) => f.lift.map((y, i) => Math.abs(y - beside[0].lift[i])));
    const heard = sounds.filter(({ at }) => at > beside[0].at && at < beside.at(-1).at).length;
    console.log(street.name, "beside the", thing.ground + ":", heard, "knocks, and the wheels move", (1000 * Math.max(...lifts)).toFixed(2), "mm");
    assert.ok(heard === 0 && Math.max(...lifts) < 5e-4);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
