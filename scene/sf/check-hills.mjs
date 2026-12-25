// drive the packaged hill or east bay starts via the atlas and sample game state.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";

const walk = process.argv.includes("--campus-walk");
const eastBay = walk || process.argv.includes("--east-bay");
const descent = process.argv.includes("--descent");
assert.ok(!eastBay || !descent, "--descent is only available for Lombard Street");
const starts = eastBay
  ? [
      "Oakland",
      "Fox Theater",
      "Lake Merritt",
      "Jack London Square",
      "Berkeley",
      "Telegraph Avenue",
      "UC Berkeley",
      "Campanile View",
      "Sather Tower",
    ]
  : ["Filbert Street", "Hyde Street", "Pacific Heights", "Potrero Hill", "Painted Ladies", "Lombard Street"];
const touchStarts = eastBay ? ["Oakland", "Fox Theater", "Lake Merritt", "UC Berkeley"] : ["Hyde Street"];
// the starts of the drives, and the brick bends of the crooked street.
const world = JSON.parse(
  new TextDecoder().decode(Bun.gunzipSync(await Bun.file(join(import.meta.dir, "region/world.json.gz")).bytes())),
);
function survey(descent) {
  const { driveStarts, roads } = world;
  if (!descent) return { driveStarts };
  const start = driveStarts["Lombard Street"].slice(0, 2);
  const [, width, , , line] = roads.find(
    ([name, , , one, p]) =>
      name === "Lombard Street" && one && p.length > 40 && Math.hypot(start[0] - p[0], start[1] - p[1]) < 35,
  );
  return { driveStarts, bends: { start, line, width } };
}
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
});
const base = process.env.SF_URL || "http://127.0.0.1:8805/";
const errors = [];

// follow the surveyed bends with keyboard input. the car stays under normal
// driving physics for the entire descent, including the approach from hyde.
async function descend(world, { start, line, width }) {
  const pins = [];
  for (let i = 0; i < line.length; i += 2) pins.push(line.slice(i, i + 2));
  const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const track = [start];
  // round the corners with a quadratic arc through the midpoint of each link.
  function arc(a, b, c) {
    const n = Math.ceil((distance(a, b) + distance(b, c)) / 0.35);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      track.push(lerp(lerp(a, b, t), lerp(b, c, t), t));
    }
  }
  arc(start, lerp(start, pins[0], 0.5), pins[0]);
  for (let j = 1; j < pins.length - 1; j++) {
    const end = j === pins.length - 2 ? pins.at(-1) : lerp(pins[j], pins[j + 1], 0.5);
    arc(track.at(-1), pins[j], end);
  }
  const pose = document.querySelector('[data-testid="city-pose"]');
  const held = new Set();
  function press(code, on) {
    if (held.has(code) === on) return;
    world.dispatchEvent(
      new KeyboardEvent(on ? "keydown" : "keyup", {
        code,
        key: code.at(-1).toLowerCase(),
        bubbles: true,
        cancelable: true,
      }),
    );
    if (on) held.add(code);
    else held.delete(code);
  }
  const began = performance.now();
  let nearest = 0,
    worst = 0;
  try {
    while (true) {
      await new Promise(requestAnimationFrame);
      const [x, z, heading, , , , , speed] = pose.textContent.split(",").map(Number);
      const range = (i) => Math.hypot(track[i][0] - x, track[i][1] - z);
      while (nearest + 1 < track.length && range(nearest + 1) < range(nearest)) nearest++;
      worst = Math.max(worst, range(nearest));
      const elapsed = (performance.now() - began) / 1000;
      if (worst > width / 2 || elapsed > 110) throw Error("off course or stuck at " + x + ", " + z);
      if (nearest >= track.length - 3) return { elapsed, worst };
      let target = nearest;
      while (target < track.length - 1 && range(target) < 4.5) target++;
      const delta = Math.atan2(track[target][0] - x, z - track[target][1]) - heading;
      const yaw = Math.atan2(Math.sin(delta), Math.cos(delta));
      press("KeyA", yaw < -0.042);
      press("KeyD", yaw > 0.042);
      press("KeyW", speed < 3.22);
      press("KeyS", speed > 3.59);
    }
  } finally {
    for (const code of held) press(code, false);
  }
}
async function drive(mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 880 },
    isMobile: mobile,
    hasTouch: mobile,
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("/deck/")) errors.push(r.url());
  });
  const world = page.getByTestId("world");
  const pose = async () => (await page.getByTestId("city-pose").textContent()).split(",").map(Number);
  const shot = async (id) => {
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, "sf-" + id + ".jpg"), quality: 95 });
  };
  await page.addInitScript(
    (hour) => localStorage.setItem("sf-drive/v1/clock", JSON.stringify({ mode: "fixed", hour })),
    mobile ? 21.5 : 15,
  );
  await page.goto(base);
  await page.locator(".events").waitFor({ timeout: 90000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
  const { driveStarts, bends } = survey(descent);
  if (!mobile) {
    await world.focus();
    await page.keyboard.press("h");
  }
  for (const name of mobile ? touchStarts : starts) {
    if (descent && name !== "Lombard Street") continue;
    if (walk && name !== "UC Berkeley") continue;
    assert.ok(driveStarts[name], "packaged survey is missing " + name);
    const [x, z, heading] = driveStarts[name];
    const id = eastBay
      ? (mobile ? "touch-east-bay-" : "east-bay-") + name.toLowerCase().replaceAll(" ", "-")
      : mobile
        ? "touch-hill"
        : name.split(" ")[0].toLowerCase();
    if (mobile) {
      await page.locator(".quick-menu").tap();
      await page.locator('.city-menu [data-item="atlas"]').tap();
    } else {
      await world.focus();
      await page.keyboard.press("o");
    }
    await page.locator(".journey-pick select").selectOption({ label: name });
    await page.locator('.journey [data-do="drive"]')[mobile ? "tap" : "click"]();
    await page.waitForTimeout(1700);
    const [a, b, h] = await pose();
    assert.ok(
      Math.hypot(a - x, b - z) < 0.15 && Math.cos(h - heading) > 0.999,
      name + " failed to settle on the street",
    );
    await shot(id);
    if (mobile) continue;
    await world.focus();
    if (walk) {
      await page.keyboard.press("e");
      await page.keyboard.down("w");
      try {
        // walk the full plaza in one straight line from the driver’s door.
        for (const [target, key] of [
          [-8375, "sproul"],
          [-8440, "gate"],
          [-8475, "through"],
        ]) {
          await page.waitForFunction(
            (target) => {
              const [x, , , , , , walking] = document
                .querySelector('[data-testid="city-pose"]')
                .textContent.split(",")
                .map(Number);
              return walking === 1 && x < target;
            },
            target,
            { timeout: 55000 },
          );
          const [x, z] = await pose();
          assert.ok(Math.abs(z + 12110.2 + (x + 8462.7) * 0.1667) < 4, "off the plaza at " + key);
          await shot("campus-" + key);
          console.log(key, x, z);
        }
      } finally {
        await page.keyboard.up("w");
      }
      continue;
    }
    if (descent) {
      const { elapsed, worst } = await world.evaluate(descend, bends);
      await shot("lombard-finish");
      console.log(
        "Lombard descent",
        elapsed.toFixed(1),
        "s, maximum centreline error",
        worst.toFixed(2),
        "m",
      );
      continue;
    }
    await page.keyboard.down("w");
    try {
      await page.waitForFunction(
        ({ x, z, d }) => {
          const [a, b] = document
            .querySelector('[data-testid="city-pose"]')
            .textContent.split(",")
            .map(Number);
          return Math.hypot(a - x, b - z) > d;
        },
        { x, z, d: name === "Lombard Street" ? 10 : name === "UC Berkeley" ? 18 : 38 },
        { timeout: 12000 },
      );
    } finally {
      await page.keyboard.up("w");
    }
    const [u, v] = await pose();
    assert.ok((u - x) * Math.sin(h) - (v - z) * Math.cos(h) > 8, name + " moved in the wrong direction");
    await shot(id + "-drive");
    console.log(name, Math.round(Math.hypot(u - x, v - z)), "m");
  }
  await page.close();
}
try {
  await drive(false);
  if (!descent && !walk) await drive(true);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
