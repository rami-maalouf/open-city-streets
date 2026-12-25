// run against the local exact web game. set webkit_root to also test touch in webkit.
// a second argument runs one part alone: desktop, hits, blocked, files or touch.
// the hits part plays real videos, so it needs the internet.
import assert from "node:assert/strict";
import { chromium, webkit } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { dials } from "../deck/radio-dial.js";

const url = process.argv[2] || "http://127.0.0.1:8765/";
const part = process.argv[3];
const errors = [];
// the dial of the city that the server offers.
const location = await (await fetch(new URL("deck/location.js", url))).text();
const { stations, hits } = dials[location.match(/key: "([\w-]+)"/)[1]];
const youtube = (address) => /(^|\.)(youtube|youtube-nocookie|ytimg|googlevideo|google|doubleclick)\.com$/.test(new URL(address).hostname);
const song = (station, track = 0) => stations[station].tracks[track].file;

async function openGame(browser, touch = false, saved, prepare) {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 820 };
  const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    // youtube's own page may complain in the shared console. a blocked address of theirs does too.
    if (m.type() === "error" && !(m.location().url && youtube(m.location().url))) errors.push(m.text());
  });
  const requests = [];
  page.on("request", (req) => {
    if (new URL(req.url()).pathname.endsWith(".mp3")) requests.push(req.url());
  });
  page.asked = [];
  page.on("request", (req) => {
    if (!req.url().startsWith("blob:") && youtube(req.url())) page.asked.push(req);
  });
  if (prepare) await prepare(page);
  await page.addInitScript(() => {
    // the live synth loops two seconds of noise. count the longer field recordings separately.
    window.streetLoops = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      if (this.loop && this.buffer?.duration > 5) window.streetLoops++;
      return result;
    };
    // tap the game's final mix in parallel, leaving the real speaker path intact.
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser();
        meter.fftSize = 4096;
        connect.call(this, meter);
        const samples = new Float32Array(meter.fftSize);
        window.rms = () => {
          if (meter.context.state !== "running") return 0;
          meter.getFloatTimeDomainData(samples);
          return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
        };
      }
      return connect.call(this, destination, ...args);
    };
  });
  if (saved) await page.addInitScript((value) => localStorage.setItem("6ix.audio.v1", value), JSON.stringify(saved));
  await page.goto(url);
  await ready(page);
  assert.deepEqual(requests, [], "no music downloads before player input");
  return page;
}

async function ready(page) {
  await page.locator(".fm-toggle").waitFor({ timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "hidden", timeout: 60000 });
}

function playing(page, track) {
  return page.waitForFunction(
    (file) => {
      const audio = document.querySelector(".car-radio.on-air audio");
      return (
        audio?.currentSrc.endsWith(file) && !audio.paused && audio.currentTime > 0.25 && window.rms() > 0.001
      );
    },
    "/radio/" + track,
  );
}

// the links stand with the song. a page-wide style once moved them onto the buttons below.
async function credited(page) {
  const song = await page.locator(".fm-current").boundingBox();
  for (const link of await page.locator(".fm-credit a:visible").all()) {
    const { x, y, width, height } = await link.boundingBox();
    assert(x >= song.x && x + width <= song.x + song.width, "a credit leaves the panel");
    assert(y >= song.y && y + height <= song.y + song.height, "a credit covers another control");
  }
}

function quiet(page) {
  return page.waitForFunction(
    () => document.querySelector(".car-radio audio").paused && window.rms() < 0.0001,
  );
}

async function resumeDrive(page) {
  // headless tabs stay visible. exercise the same visibility handlers as a tab switch.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await quiet(page);
  const ticks = Number(await page.getByTestId("ticks").textContent());
  await page.evaluate(() => {
    delete document.hidden;
    delete document.visibilityState;
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await playing(page, song(0));
  // a stationary vehicle can sleep until the next input.
  await drive(page);
  await page.waitForFunction(
    before => Number(document.querySelector("[data-testid=ticks]").textContent) > before,
    ticks,
    { timeout: 5000 },
  );
}

async function drive(page) {
  await page.getByTestId("world").focus();
  await page.keyboard.down("w");
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=speed]").textContent) > 8);
  await page.keyboard.up("w");
}

async function streetAmbience(page) {
  const sound = page.locator(".tools .sound");
  const player = page.locator(".car-radio audio");
  const position = await player.evaluate((audio) => audio.currentTime);
  await page.keyboard.press("e");
  await page.locator('[data-walking="true"]').waitFor();
  await page.waitForFunction(() => window.streetLoops === 1);
  // let the door and engine decay, then sample separate windows while standing still.
  for (const delay of [800, 250, 250]) {
    await page.waitForTimeout(delay);
    assert.equal(await page.getByTestId("speed").textContent(), "0");
    assert((await page.evaluate(() => window.rms())) > 0.0003, "expected sustained street ambience");
  }
  await sound.click();
  await quiet(page);
  await sound.click();
  await page.waitForFunction(() => window.rms() > 0.0003);
  const evening = page.waitForResponse("**/ambience/night.mp3");
  await page.keyboard.press("n");
  assert((await evening).ok());
  await page.waitForFunction(() => window.streetLoops === 2);
  await page.keyboard.press("n");
  await page.locator(".daylight span").filter({ hasText: "23:00" }).waitFor();
  await page.keyboard.press("e");
  await page.locator(".fm-toggle").waitFor();
  assert(await player.evaluate((audio, time) => audio.paused && audio.currentTime === time, position));
  console.log("stationary street ambience, mute and unmute with the radio off passed");
}

async function desktop(browser) {
  const page = await openGame(browser);
  const sound = page.locator(".tools .sound");
  const effects = page.locator('.fm-panel input[name="effects"]');
  const music = page.locator('.fm-panel input[name="music"]');
  await drive(page);
  await playing(page, song(0));
  await resumeDrive(page);
  await page.locator(".fm-toggle").click();
  await effects.press("Home");
  await music.press("Home");
  await quiet(page);
  await music.press("End");
  await playing(page, song(0));
  await page.locator('.fm-stations [data-station="1"]').click();
  await playing(page, song(1));
  await page.locator(".fm-skip").click();
  await playing(page, song(1, 1));
  // let the browser reach the end and dispatch its own ended event.
  await page.locator(".car-radio audio").evaluate((audio) => {
    audio.currentTime = audio.duration - 0.5;
  });
  await playing(page, song(1));
  await music.press("Home");
  await quiet(page);
  await effects.press("End");
  await page.waitForFunction(() => document.querySelector(".car-radio audio").paused && window.rms() > 0.001);
  await effects.press("Home");
  await music.press("End");
  await page.locator(".fm-close").click();
  await playing(page, song(1));
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Paused" }).waitFor();
  await quiet(page);
  await page.keyboard.press("Escape");
  await playing(page, song(1));
  await sound.click();
  await quiet(page);
  await page.reload();
  await ready(page);
  await drive(page);
  assert.equal(await page.locator(".car-radio audio").getAttribute("src"), null);
  assert.equal(await sound.getAttribute("aria-pressed"), "false");
  assert.equal(await effects.inputValue(), "0");
  assert.equal(await music.inputValue(), "100");
  await sound.click();
  await playing(page, song(1));
  await page.close();
  console.log(
    "driving, isolated music and effects, tuning, skip, natural advance, pause, mute and saved preferences passed",
  );

  const fresh = await openGame(browser);
  await fresh.locator(".tools .sound").click();
  await playing(fresh, song(0));
  await fresh.keyboard.press("[");
  await playing(fresh, song(stations.length - 1));
  await fresh.keyboard.press("]");
  await playing(fresh, song(0));
  await fresh.locator(".fm-toggle").click();
  // every station plays, and the panel credits what it plays.
  for (const [index, { tracks }] of stations.entries()) {
    await fresh.locator(`.fm-stations [data-station="${index}"]`).click();
    for (const [track, { title, native, artist, home, source, licence }] of tracks.entries()) {
      if (track) await fresh.locator(".fm-skip").click();
      await playing(fresh, song(index, track));
      const shown = fresh.locator(".fm-current");
      assert.equal(await shown.locator("strong").textContent(), native ? `${title} ${native}` : title);
      assert.equal(await shown.locator("span").textContent(), `${artist} · ${home}`);
      assert.equal(await fresh.getByRole("link", { name: `Song page of ${title} by ${artist}` }).getAttribute("href"), source);
      assert.equal(
        await fresh.getByRole("link", { name: "licence" }).getAttribute("href"),
        `https://creativecommons.org/licenses/${licence}/`,
      );
      await credited(fresh);
    }
    await fresh.locator(".fm-skip").click();
    await playing(fresh, song(index));
  }
  await fresh.locator(".fm-toggle").click();
  const regional = await fresh.locator(".journey-open").count() > 0;
  const shortcut = regional ? "Shift+O" : "O";
  assert.equal(await fresh.locator(".fm-toggle").getAttribute("aria-keyshortcuts"), shortcut);
  if (regional) {
    await fresh.keyboard.press("o");
    await fresh.locator(".journey[open]").waitFor();
    assert.equal(await fresh.locator(".fm-panel").isVisible(), false);
    await fresh.keyboard.press("Escape");
    await fresh.locator(".journey").waitFor({ state: "hidden" });
  }
  await fresh.keyboard.press(regional ? "Shift+o" : "o");
  await fresh.locator(".fm-panel").waitFor();
  await fresh.locator(".fm-power").click();
  await fresh.waitForFunction(
    () => document.querySelector(".car-radio audio").paused && window.rms() > 0.001,
  );
  await fresh.keyboard.press("Escape");
  await streetAmbience(fresh);
  await fresh.keyboard.press("]");
  await playing(fresh, song(0));
  const player = fresh.locator(".car-radio audio");
  const dial = fresh.locator(".fm-toggle");
  for (const key of ["e", "f"]) {
    const position = await player.evaluate((audio) => audio.currentTime);
    await fresh.keyboard.press(key);
    await dial.waitFor({ state: "hidden" });
    await fresh.waitForFunction(() => document.querySelector(".car-radio audio").paused);
    // the first flight opens a loading dialog, which takes the keyboard until it closes.
    if (key === "f") await fresh.locator('[data-flight="true"]:not([data-preparing])').waitFor();
    await fresh.keyboard.press(key);
    await dial.waitFor();
    await playing(fresh, song(0));
    assert((await player.evaluate((audio) => audio.currentTime)) >= position);
  }
  await fresh.close();
  console.log("first sound click, every song and credit, station keys, radio power and returning from walking and flight passed");

  // a player who last heard a station of the old dial keeps the mix and starts at the first station.
  const old = await openGame(browser, false, { radio: true, music: 0.3, effects: 0.5, station: "afterhours", track: "Last Ferry" });
  await drive(old);
  await playing(old, song(0));
  assert.equal(await old.locator('.fm-panel input[name="music"]').inputValue(), "30");
  await old.close();
  console.log("settings saved with a retired station passed");
}

// what the real video in youtube's frame does, whatever the radio believes.
async function video(page) {
  const frame = page.frames().find((frame) => frame.url().includes("youtube-nocookie.com/embed/"));
  return frame
    ?.evaluate(() => {
      const { paused, currentTime, volume } = document.querySelector("video");
      return { paused, currentTime, volume };
    })
    .catch(() => undefined);
}
async function until(what, test, time = 25000) {
  const end = Date.now() + time;
  while (Date.now() < end) {
    if (await test()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail("expected " + what);
}
// a video plays, its screen is large enough, and nothing covers it.
async function watching(page) {
  await page.locator(".car-radio.on-air").waitFor({ timeout: 25000 });
  await until("a playing video", async () => {
    const now = await video(page);
    return now && !now.paused && now.currentTime > 0.2;
  });
  assert(await page.locator(".car-radio audio").evaluate((audio) => audio.paused), "one source of music at a time");
  const seen = await page.locator(".screen-frame iframe").evaluate((iframe) => {
    const { left, top, width, height } = iframe.getBoundingClientRect();
    const covered = [];
    for (let x = 2; x < width; x += 12)
      for (let y = 2; y < height; y += 12) {
        const top_ = document.elementFromPoint(left + x, top + y);
        if (top_ !== iframe) covered.push(top_?.className || "outside");
      }
    return { width, height, covered };
  });
  assert(seen.width >= 200 && seen.height >= 200, "youtube asks for a player of at least 200 by 200");
  assert.deepEqual(seen.covered, []);
}
const stopped = (page) =>
  until("a stopped video", async () => {
    const now = await video(page);
    return !now || now.paused;
  });

async function hitsStation(browser) {
  // the car stays at rest, because nobody gets out of a rolling one.
  const page = await openGame(browser);
  await page.locator(".tools .sound").click();
  await playing(page, song(0));
  await page.locator(".fm-toggle").click();
  await page.waitForTimeout(500);
  assert.equal(page.asked.length, 0, "youtube is not asked for anything before its station is chosen");
  await page.locator(".fm-hits").click();
  await watching(page);
  const embed = page.asked.find((req) => req.url().includes("/embed/"));
  assert.equal(new URL(embed.url()).host, "www.youtube-nocookie.com");
  assert.equal((await embed.allHeaders()).referer, new URL(url).origin + "/");
  const shown = page.locator(".fm-current");
  assert.equal(await shown.locator("strong").textContent(), [hits[0].title, hits[0].native].filter(Boolean).join(" "));
  assert.equal(await shown.locator(".fm-source").getAttribute("href"), "https://www.youtube.com/watch?v=" + hits[0].video);
  await credited(page);

  const music = page.locator('.fm-panel input[name="music"]');
  await music.press("End");
  await until("a loud video", async () => (await video(page)).volume > 0);
  const loud = (await video(page)).volume;
  for (let i = 0; i < 6; i++) await music.press("PageDown");
  await until("a quieter video", async () => (await video(page)).volume < loud / 2);
  await music.press("Home");
  await stopped(page);
  await music.press("End");
  await watching(page);

  const power = page.locator(".fm-power");
  await power.click();
  await stopped(page);
  assert.equal(await page.locator(".radio-screen").isVisible(), false);
  await power.click();
  await watching(page);
  const sound = page.locator(".tools .sound");
  await sound.click();
  await stopped(page);
  await sound.click();
  await watching(page);
  // a press outside the panel has closed it.
  assert.equal(await page.locator(".fm-panel").isVisible(), false);

  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Paused" }).waitFor();
  await stopped(page);
  await page.keyboard.press("Escape");
  await watching(page);
  await page.keyboard.press("e");
  await page.locator('[data-walking="true"]').waitFor();
  await stopped(page);
  assert.equal(await page.locator(".radio-screen").isVisible(), false);
  await page.keyboard.press("e");
  await watching(page);
  const hide = (value) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, value: hidden });
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    }, value);
  await hide(true);
  await stopped(page);
  await hide(false);
  await watching(page);
  // the map takes the whole window, and any other cover stops the player too.
  await page.keyboard.press("m");
  await stopped(page);
  await page.keyboard.press("m");
  await watching(page);
  await page.evaluate(() => {
    const cover = document.createElement("div");
    cover.id = "cover";
    cover.style = "position:fixed;right:0;top:0;width:80px;height:200px;z-index:99";
    document.body.append(cover);
  });
  await stopped(page);
  await page.evaluate(() => document.querySelector("#cover").remove());
  await watching(page);

  // the driving keys work again when the pointer leaves the video.
  const box = await page.locator(".screen-frame iframe").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 60);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(box.x - 80, box.y + 60);
  await until("the world to have the keyboard", () =>
    page.getByTestId("world").evaluate((world) => world.contains(document.activeElement) || world === document.activeElement),
  );
  await page.locator(".screen-next").click();
  await page.waitForFunction((title) => document.querySelector(".fm-title").textContent === title, hits[1].title);
  await watching(page);
  await page.keyboard.press("]");
  await playing(page, song(0));
  assert.equal(await page.locator(".radio-screen iframe").count(), 0);
  await page.keyboard.press("[");
  await watching(page);
  await page.locator(".screen-close").click();
  await playing(page, song(0));
  assert.equal(await page.locator(".radio-screen").isVisible(), false);
  await page.keyboard.press("[");
  await watching(page);
  // a new visit starts on the dial and leaves youtube alone.
  await page.reload();
  await ready(page);
  page.asked.length = 0;
  await drive(page);
  await playing(page, song(0));
  assert.equal(page.asked.length, 0);
  await page.close();
  console.log("hits: privacy, size, cover, volume, power, mute, pause, walking, hidden tab, map, next, close and reload passed");
}

async function blocked(browser) {
  // the first video does not exist, so youtube itself refuses it.
  const broken = await openGame(browser, false, undefined, (page) =>
    page.route("**/deck/radio-dial.js", async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(hits[0].video, "aaaaaaaaaaa") });
    }),
  );
  await broken.locator(".fm-toggle").click();
  await broken.locator(".fm-hits").click();
  await broken.locator(".screen-bar").getByText("Video not available. Skipping").waitFor({ timeout: 25000 });
  await broken.waitForFunction((title) => document.querySelector(".fm-title").textContent === title, hits[1].title, { timeout: 25000 });
  await watching(broken);
  await broken.close();
  console.log("hits: a refused video is skipped with a message");

  // no connection to youtube at all, then a script that loads but a player that never answers.
  for (const [closed, reason] of [
    ["**://www.youtube.com/**", "YouTube is not available"],
    ["**://www.youtube-nocookie.com/**", "YouTube is not responding"],
  ]) {
    const page = await openGame(browser, false, undefined, (page) => page.route(closed, (route) => route.abort()));
    await page.locator(".fm-toggle").click();
    await page.locator('.fm-stations [data-station="1"]').click();
    await playing(page, song(1));
    await page.locator(".fm-hits").click();
    // a driver who mutes the game while youtube is silent stays in control.
    const sound = page.locator(".tools .sound");
    const muted = reason.endsWith("responding");
    if (muted) await sound.click();
    await page.locator(".radio-screen").getByText(`${reason}. Back to ${stations[1].name}`).waitFor({ timeout: 25000 });
    if (muted) {
      assert.equal(await sound.getAttribute("aria-pressed"), "false");
      await quiet(page);
      await sound.click();
    }
    await playing(page, song(1));
    assert.equal(await page.locator(".radio-screen iframe").count(), 0);
    await page.locator(".radio-screen").waitFor({ state: "hidden", timeout: 8000 });
    await page.close();
  }
  console.log("hits: without youtube the radio says so and returns to its station");
}

async function ownFiles(browser) {
  const page = await openGame(browser);
  const sent = [];
  page.on("request", (req) => {
    if (req.method() !== "GET" && req.postData()?.length > 1000) sent.push(req.url());
  });
  const [first, second] = await Promise.all(
    [song(0), song(1)].map(async (file) => Buffer.from(await (await fetch(new URL("deck/radio/" + file, url))).arrayBuffer())),
  );
  const heard = (title) =>
    page.waitForFunction((title) => {
      const audio = document.querySelector(".car-radio.on-air audio");
      return (
        audio?.src.startsWith("blob:") &&
        audio.currentTime > 0.25 &&
        window.rms() > 0.001 &&
        document.querySelector(".fm-title").textContent === title
      );
    }, title);
  await page.locator(".fm-toggle").click();
  const choose = async (files) => {
    const chooser = page.waitForEvent("filechooser");
    await page.locator(".fm-own").click();
    await (await chooser).setFiles(files);
  };
  const file = (name, buffer) => ({ name, mimeType: "audio/mpeg", buffer });
  await choose([file("night drive.mp3", first), file("<b>أغنية</b>.mp3", second)]);
  await heard("night drive");
  assert.equal(await page.locator(".fm-credit").isVisible(), false);
  await page.locator(".fm-skip").click();
  await heard("<b>أغنية</b>");
  await page.locator('.fm-stations [data-station="0"]').click();
  await playing(page, song(0));
  await page.locator(".fm-own").click();
  await heard("<b>أغنية</b>");
  await page.keyboard.press("]");
  await playing(page, song(0));
  await page.keyboard.press("[");
  await heard("<b>أغنية</b>");
  // other files replace the first ones at once, while those still play.
  await choose([file("morning drive.mp3", first)]);
  await heard("morning drive");
  // a file that is no music says so, and the dial still works.
  await choose([file("broken.mp3", Buffer.from("not music"))]);
  await page.locator(".fm-status").getByText("Unavailable").waitFor();
  await page.locator('.fm-stations [data-station="1"]').click();
  await playing(page, song(1));
  assert.deepEqual(sent, []);
  await page.close();
  console.log("my music: local files play, change, fail safely and stay on the device");
}

async function touch(browser, name) {
  const page = await openGame(browser, true);
  const { x, y, width } = await page.getByTestId("drive").boundingBox();
  await page.touchscreen.tap(x + width / 2, y + 10);
  await playing(page, song(0));
  await resumeDrive(page);
  await page.waitForFunction(() => window.streetLoops === 1);
  await page.locator(".fm-toggle").tap();
  await page.locator('.fm-stations [data-station="2"]').tap();
  await playing(page, song(2));
  await credited(page);
  const panel = await page.locator(".fm-panel").boundingBox();
  const speed = await page.getByTestId("speed").boundingBox();
  assert(panel.y + panel.height < speed.y, "radio must clear the speedometer");
  console.log(name, "touch driving, station change and tuner layout passed");
  if (name !== "chromium") return;
  // the panel makes room for the screen, and the video waits while the panel is open again.
  await page.locator(".fm-hits").tap();
  await page.locator(".fm-panel").waitFor({ state: "hidden" });
  await watching(page);
  await page.locator(".fm-toggle").tap();
  await stopped(page);
  await page.locator(".fm-close").tap();
  await watching(page);
  console.log("hits: the phone panel and the screen take turns");
}

const run = (name) => !part || part === name;
for (const engine of process.env.WEBKIT_ROOT ? [chromium, webkit] : [chromium]) {
  const browser = await engine.launch(
    engine === chromium
      ? { channel: "chromium" }
      : { executablePath: process.env.WEBKIT_ROOT + "/pw_run.sh" },
  );
  try {
    if (engine === chromium) {
      if (run("desktop")) await desktop(browser);
      if (run("hits")) await hitsStation(browser);
      if (run("blocked")) await blocked(browser);
      if (run("files")) await ownFiles(browser);
    }
    if (run("touch")) await touch(browser, engine.name());
  } finally {
    await browser.close();
  }
  assert.deepEqual(errors, []);
}
