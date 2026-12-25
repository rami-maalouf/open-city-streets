// drive over the edge of the city's map into the bow valley and back, then stop along the whole
// highway to canmore and back, twice. nothing may load, jump, move or grow.
// usage: CALGARY_URL=<address of the city> bun scene/calgary/check-canmore.mjs     SHOTS=<folder> keeps pictures
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";

const zipped = await Bun.file(join(import.meta.dir, "region/world.json.gz")).bytes();
const { roads, valley } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(zipped)));
const [, edge, , end] = valley.bounds;
// long straights of the two roads of the highway. a car stands in the right lane of each.
const straights = { west: [], east: [] };
const line = { west: [], east: [] };
for (const [name, , layer, , path] of roads)
  for (let k = 0; name === "Trans-Canada Highway" && !layer && k + 3 < path.length; k += 2) {
    const [x, z, u, v] = path.slice(k, k + 4),
      long = Math.hypot(u - x, v - z),
      [a, b] = [(u - x) / long, (v - z) / long];
    const way = b > 0 ? "west" : "east";
    if (long > 90 && Math.abs(b) > 0.5) straights[way].push([(x + u) / 2 - b * 1.8, (z + v) / 2 + a * 1.8, Math.atan2(a, -b)]);
    // the right lane near the edge, where the highway goes straight to the west.
    if (Math.abs(z - edge) < 3000) for (const [p, q] of [[x, z], [u, v]]) line[way].push([p - b * 1.8, q + a * 1.8]);
  }
for (const lane of Object.values(line)) lane.sort((a, b) => a[1] - b[1]);
const at = (way, place, list = straights[way]) => list.reduce((best, s) => (Math.abs(s[1] - place) < Math.abs(best[1] - place) ? s : best));

const browser = await chromium.launch({
  args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--enable-precise-memory-info"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => r.status() >= 400 && errors.push(r.url()));

async function travel([x, z, heading]) {
  await page.evaluate((go) => ride.journey("drive", ...go), [x, z, heading]);
  await page.waitForFunction(
    ([x, z]) => {
      const pose = document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
      return Math.hypot(pose[0] - x, pose[1] - z) < 5 && !document.querySelector(".loading:not([hidden])");
    },
    [x, z],
  );
  // the ground, the houses and the trees of a new place arrive in a few waves.
  await page.waitForTimeout(1600);
}
// drive like a person: look ahead on the lane, steer towards it and keep the speed.
async function drive(way, sign, until) {
  const held = new Set();
  const hold = async (key, on) => {
    if (on === held.has(key)) return;
    on ? held.add(key) : held.delete(key);
    await page.keyboard[on ? "down" : "up"](key);
  };
  for (const start = performance.now(); performance.now() - start < 60000; ) {
    const [x, z, heading, , , , , speed, steer] = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      return document.querySelector("[data-testid=city-pose]").textContent.split(",").map(Number);
    });
    if ((z - until) * sign > 0) break;
    const v = z + sign * Math.max(14, speed * 0.7),
      k = Math.max(1, line[way].findIndex((p) => p[1] > v)),
      [[a, b], [c, d]] = [line[way][k - 1], line[way][k]],
      u = a + ((c - a) * (v - b)) / (d - b || 1),
      turn = Math.atan2(u - x, z - v) - heading - steer * 0.08,
      error = Math.atan2(Math.sin(turn), Math.cos(turn));
    await hold("w", speed < 34);
    await hold("a", error < -0.02);
    await hold("d", error > 0.02);
  }
  for (const key of [...held]) await hold(key, false);
}
async function shot(name) {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".jpg"), type: "jpeg", quality: 90 });
}

try {
  await page.goto(process.env.CALGARY_URL ?? "http://127.0.0.1:8815/");
  await page.locator(".journey-open").waitFor({ timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
  await page.getByTestId("world").focus();
  await page.evaluate(async () => {
    const T = await import("/deck/three.js");
    const { journey } = await import("/deck/drive-controls.js");
    const log = (window.ride = { frames: [], marks: [], skylines: [], sign: 1, journey });
    const { onAfterRender } = T.Scene.prototype;
    let measuring = false;
    // the outline of the land against the sky, as a level camera at the eyes of a driver sees it ahead: the height of
    // the land in each column of the picture, in hundredths of a degree.
    const wide = 1200, high = 400, angle = 8, target = new T.WebGLRenderTarget(wide, high);
    function skyline(renderer, scene, { x, y, z }) {
      const others = scene.children.filter((child) => child.visible && !child.getObjectByName("land")),
        { background } = scene, { autoClear } = renderer, before = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      for (const child of others) child.visible = false;
      scene.background = null;
      renderer.autoClear = true;
      renderer.setClearAlpha(0);
      renderer.setRenderTarget(target);
      const eye = new T.PerspectiveCamera(angle, wide / high, 1, 4e5), pixels = new Uint8Array(4 * wide * high);
      eye.position.set(x, y + 1.3, z);
      eye.lookAt(x, y + 1.3, z + 1000 * log.sign);
      renderer.render(scene, eye);
      renderer.readRenderTargetPixels(target, 0, 0, wide, high, pixels);
      const outline = Array.from({ length: wide }, (_, c) => {
        let r = high - 1;
        while (r >= 0 && pixels[4 * (r * wide + c) + 3] < 128) r--;
        return (100 * angle * (r + 1 - high / 2)) / high;
      });
      for (const child of others) child.visible = true;
      scene.background = background;
      renderer.autoClear = autoClear;
      renderer.setClearAlpha(alpha);
      renderer.setRenderTarget(before);
      return outline;
    }
    // the first picture of a new camera compiles shaders, so take one before the drive.
    log.look = () => ((measuring = true), skyline(log.renderer, log.scene, log.frames.at(-1)), (measuring = false));
    T.Scene.prototype.onAfterRender = function (renderer, scene, camera, ...rest) {
      onAfterRender.call(this, renderer, scene, camera, ...rest);
      const car = !measuring && scene.getObjectByName("player-car");
      if (!car) return;
      const { x, y, z } = car.position;
      Object.assign(log, { scene, renderer });
      // the mirrors draw the scene too, with cameras of their own.
      if (Math.abs(camera.aspect * innerHeight - innerWidth) < 9) log.camera = camera;
      const last = log.frames.at(-1),
        now = performance.now();
      if (last?.x === x && last.z === z) return;
      const frame = { now, x, y, z, loading: !!document.querySelector(".loading:not([hidden])") };
      log.frames.push(frame);
      if (!log.marks.length || !last || (last.z - log.marks[0]) * (z - log.marks[0]) > 0) return;
      measuring = true;
      log.skylines.push(skyline(renderer, scene, frame));
      log.marks.shift();
      measuring = false;
      // the time of the measurement is not the time of a frame.
      frame.now = performance.now();
    };
    // everything that stands beside the road: the houses, the lamps, the crowns of the trees, and the squares with
    // the rails, the fences, the signs and the masts. the game also keeps some crowns ready beside the picture, and
    // which ones depends on the way the car came. only those in the picture count.
    log.standing = () => {
      const places = new Set(),
        { x, z } = log.frames.at(-1),
        e = log.camera.matrixWorld.elements,
        wide = Math.cos(Math.atan(1 / log.camera.projectionMatrix.elements[0]));
      const seen = (a, b) => -(a * e[8] + b * e[10]) > wide * Math.hypot(a, b) * Math.hypot(e[8], e[10]);
      scene: log.scene.traverse((mesh) => {
        if (!mesh.visible || !mesh.geometry) return;
        const { spot, position } = mesh.geometry.attributes;
        for (let k = 0; spot && k < mesh.geometry.instanceCount; k++)
          if (Math.hypot(spot.getX(k) - x, spot.getZ(k) - z) < 160 && seen(spot.getX(k) - e[12], spot.getZ(k) - e[14])) places.add(`tree ${spot.getX(k).toFixed(1)} ${spot.getZ(k).toFixed(1)}`);
        if (mesh.parent?.parent?.name === "roadside" && position.count > 4) {
          let sum = 0;
          for (let k = 0; k < position.array.length; k++) sum = (sum * 31 + Math.round(position.array[k] * 100)) | 0;
          places.add(`square ${position.count} ${sum}`);
        }
        if (!mesh.isInstancedMesh) return;
        const m = mesh.instanceMatrix.array;
        for (let k = 12; k < mesh.count * 16; k += 16)
          if (Math.hypot(m[k] - x, m[k + 2] - z) < 160) places.add(`${mesh.name || mesh.parent?.name || "thing"} ${m[k].toFixed(1)} ${m[k + 2].toFixed(1)}`);
      });
      return [...places];
    };
  });

  const marks = Array.from({ length: 20 }, (_, k) => 10 * k - 95);
  for (const [way, sign] of [["west", 1], ["east", -1]]) {
    // begin well before the first mark.
    await travel(at(way, edge - 330 * sign, straights[way].filter(([, z]) => (z - edge) * sign < -200)));
    await page.evaluate(([marks, sign]) => ((ride.sign = sign), ride.look(), Object.assign(ride, { frames: [], marks, skylines: [] })), [marks.map((m) => edge + m * sign), sign]);
    await drive(way, sign, edge + 40 * sign);
    await shot(`edge-${way}`);
    await drive(way, sign, edge + 200 * sign);
    const { frames, skylines } = await page.evaluate(() => ({ frames: ride.frames, skylines: ride.skylines }));
    if (process.env.SHOTS) await Bun.write(join(process.env.SHOTS, `edge-${way}.json`), JSON.stringify(skylines));
    assert.equal(skylines.length, marks.length);
    let steepest = [0],
      longest = [0];
    for (const [k, b] of frames.entries()) {
      const a = frames[k - 1];
      assert.ok(!b.loading, "a loading screen on the road");
      // a car settles on its wheels where it arrives.
      if (k < 20) continue;
      const step = Math.abs(b.y - a.y) - 0.09 * Math.hypot(b.x - a.x, b.z - a.z);
      if (step > steepest[0]) steepest = [step, sign * (b.z - edge)];
      if (b.now - a.now > longest[0]) longest = [b.now - a.now, sign * (b.z - edge)];
    }
    console.log(way, "over the edge:", frames.length, "frames, the longest", longest[0].toFixed(0), "ms at", longest[1].toFixed(0), "m, the largest step", steepest[0].toFixed(3), "m" + (steepest.length > 1 ? ` at ${steepest[1].toFixed(0)} m` : ""));
    assert.ok(steepest[0] < 0.03, `the road jumps by ${steepest[0]} m`);
    // near hills grow as the car comes closer. the ten metres over the edge must not change more than the ten metres
    // before them and behind them.
    const moved = skylines.slice(1).map((now, k) => {
      const steps = now.map((h, c) => Math.abs(h - skylines[k][c])).sort((a, b) => a - b);
      return [steps[steps.length >> 1], steps[Math.floor(steps.length * 0.98)]];
    });
    const [over] = moved.splice(marks.indexOf(-5), 1),
      others = [0, 1].map((k) => Math.max(...moved.map((step) => step[k])));
    console.log(`  the skyline moves by ${over.map((n) => n.toFixed(0)).join(" and ")} hundredths of a degree over the edge (middle, 98 of 100 columns), at most ${others.map((n) => n.toFixed(0)).join(" and ")} elsewhere`);
    for (const k of [0, 1]) assert.ok(over[k] <= others[k] + 4 && others[k] < 40, "the skyline jumps");
  }

  const session = await page.context().newCDPSession(page);
  const stops = [...Array(15).keys()].map((k) => 11000 + 6000 * k).filter((z) => z < end),
    seen = new Map(),
    gone = [],
    laps = [];
  let things = 0,
    kept = 0;
  for (let lap = 0; lap < 2; lap++) {
    const most = { heap: 0, geometries: 0, textures: 0 };
    for (const [way, order] of [["west", stops], ["east", stops.toReversed()]])
      for (const z of order) {
        const place = at(way, z),
          key = way + z;
        await travel(place);
        // the traffic drives on. what is still there after a moment stands.
        const standing = await page.evaluate(async () => {
          const first = ride.standing();
          await new Promise((done) => setTimeout(done, 300));
          const later = new Set(ride.standing());
          return first.filter((thing) => later.has(thing));
        });
        if (!lap) {
          seen.set(key, standing);
          things += standing.length;
          await shot(`canmore-${way}-${Math.round(place[1] / 1000)}`);
        } else {
          const now = new Set(standing),
            first = seen.get(key),
            stayed = first.filter((p) => now.has(p)).length / Math.max(1, first.length);
          kept += first.filter((p) => now.has(p)).length;
          gone.push(...first.filter((p) => !now.has(p)).map((p) => `${key}: ${p}`));
          assert.ok(stayed > 0.95, `${key}: only ${Math.round(100 * stayed)}% of ${first.length} things stand where they stood`);
        }
        await session.send("HeapProfiler.collectGarbage");
        const used = await page.evaluate(() => ({ heap: performance.memory.usedJSHeapSize / 1e6, ...ride.renderer.info.memory }));
        for (const key in most) most[key] = Math.max(most[key], used[key]);
      }
    laps.push(most);
    console.log("lap", lap + 1, "at most", most.heap.toFixed(0), "MB,", most.geometries, "geometries,", most.textures, "textures");
  }
  console.log(kept, "of", things, "things beside the road stand where they stood on the first lap");
  if (gone.length) console.log("  not there:", gone.slice(0, 12).join(", "));
  for (const key in laps[0]) assert.ok(laps[1][key] < laps[0][key] * 1.06 + 4, `${key} grows from lap to lap`);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
