// the actual account and race workers, two independent guests and a loopback webrtc relay.
// microphones are synthetic. no credentials, production rooms or audio devices are used.
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { voiceSite } from "../check-voice.mjs";
import { game } from "./stage.mjs";

const site = await voiceSite({ relayOnly: true });
const port = process.env.RACE_PORT || "8895";
const origin = "http://127.0.0.1:" + port;
const server = Bun.spawn(["bun", "dev.mjs", ...process.argv.slice(2)], {
  cwd: import.meta.dir, stdout: "inherit", stderr: "inherit",
  env: { ...process.env, RACE_PORT: port, RACE_AUTH_PORT: process.env.RACE_AUTH_PORT || "9294", RACE_TEST_RELAY: site.url },
});
const errors = [];
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, name + ".png") });
};
const browser = await chromium.launch({ channel: "chromium", args: [
  "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding", "--ignore-gpu-blocklist",
] });
async function open(touch) {
  const page = await browser.newPage({ hasTouch: touch, viewport: touch
    ? { width: 390, height: 844 } : { width: 1280, height: 760 } });
  page.setDefaultTimeout(25000);
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    window.tracks = [];
    window.RTCPeerConnection = class extends RTCPeerConnection {
      constructor(config) { super({ ...config, iceServers: [] }); }
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (next, ...args) {
      if (this instanceof DynamicsCompressorNode && next instanceof AudioDestinationNode) {
        window.monitor = this.context.createAnalyser();
        connect.call(this, window.monitor);
      }
      return connect.call(this, next, ...args);
    };
    navigator.mediaDevices.getUserMedia = async () => {
      if (window.denied) throw new DOMException("blocked", "NotAllowedError");
      if (window.delayPermission) await new Promise(resolve => { window.allow = resolve; });
      const audio = new AudioContext(), tone = audio.createOscillator(), dest = audio.createMediaStreamDestination();
      tone.connect(dest);
      tone.start();
      window.tracks.push(dest.stream.getAudioTracks()[0]);
      return dest.stream;
    };
    window.WebSocket = class extends WebSocket {
      constructor(...args) {
        super(...args);
        if (this.url.includes("/api/room/")) window.roomSocket = this;
      }
    };
  });
  await page.goto(origin + "/?track=spielberg#multiplayer");
  await page.waitForSelector("#multiplayer[open]");
  return page;
}
const room = (page, key) => page.click('[data-room="' + key + '"]');
const panel = (page, key) => page.click("#voice-chat " + key + ":visible");
const state = (page, value) => page.waitForSelector('#voice-chat[data-voice="' + value + '"]', { state: "attached" });
const heard = page => page.waitForFunction(() => {
  if (!window.monitor || document.querySelector(".radio-call").hidden) return false;
  const samples = new Float32Array(window.monitor.fftSize);
  window.monitor.getFloatTimeDomainData(samples);
  return samples.some(n => Math.abs(n) > 0.01);
});
const silent = page => page.waitForFunction(() => document.querySelector(".radio-call").hidden);
async function checkHud(page, name) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const overlaps = await page.locator("#hud .voice-control:visible").evaluate(button => {
    const mic = button.getBoundingClientRect();
    const conflicts = [];
    for (const other of document.querySelectorAll("#hud button")) {
      if (other === button || !other.checkVisibility({ visibilityProperty: true })) continue;
      const box = other.getBoundingClientRect();
      if (mic.left < box.right && mic.right > box.left && mic.top < box.bottom && mic.bottom > box.top) {
        conflicts.push(other.ariaLabel || other.textContent);
      }
    }
    return conflicts;
  });
  await shot(page, name);
  assert.deepEqual(overlaps, [], "buttons overlapping voice in " + name + ": " + overlaps.join(", "));
}
const lines = async count => {
  for (let i = 0; i < 150; i++) {
    if (site.lines().reduce((a, b) => a + b, 0) === count) return;
    await Bun.sleep(100);
  }
  throw Error("expected " + count + " remote tracks, got " + site.lines());
};
let a, b;
try {
  await site.relay(browser);
  // a guest request succeeds before wrangler connects the account worker. an
  // expired local session makes the readiness check use the same binding as voice.
  const headers = { Cookie: "race-session=" + "0".repeat(64) };
  for (let i = 0; ; i++) {
    if (server.exitCode !== null || i >= 900) throw Error("local workers did not start");
    if (await fetch(origin + "/api/driver", { headers }).then(r => r.ok, () => false)) break;
    await Bun.sleep(100);
  }
  [a, b] = await Promise.all([open(false), open(true)]);
  await room(a, "quick");
  await a.waitForSelector("#multiplayer .voice-control");
  await shot(a, "public");
  await a.click("#multiplayer .voice-control");
  await a.evaluate(() => { window.delayPermission = true; });
  await panel(a, ".primary");
  await state(a, "asking");
  await panel(a, ".hang-up");
  await a.evaluate(() => { window.delayPermission = false; window.allow(); });
  await a.waitForFunction(() => window.tracks[0]?.readyState === "ended");
  await a.evaluate(() => { window.tracks = []; });
  await state(a, "off");
  assert.equal(site.lines().length, 0);
  await panel(a, ".listen");
  await state(a, "listening");
  await panel(a, ".round");
  await room(a, "leave");
  await room(a, "host");
  await a.waitForSelector("#multiplayer .voice-control");
  await state(a, "off");
  await shot(a, "lobby");
  await b.fill("#race-code", await a.textContent(".invite strong"));
  await b.press("#race-code", "Enter");
  for (const page of [a, b]) {
    await page.click("#multiplayer .voice-control");
    await page.keyboard.press(".");
    assert.equal(await page.evaluate(() => window.tracks.length), 0);
  }
  await shot(b, "join");
  await panel(a, ".primary");
  await panel(b, ".listen");
  await state(a, "open");
  await state(b, "listening");
  await heard(b);
  assert.equal(await b.evaluate(() => window.tracks.length), 0);
  await lines(1);
  await shot(b, "listening");
  await b.evaluate(() => { window.denied = true; });
  await panel(b, ".primary");
  await state(b, "listening");
  await b.waitForSelector("#voice-chat p:text('unavailable')");
  await shot(b, "denied");
  await b.evaluate(() => { window.denied = false; });
  await panel(b, ".primary");
  await state(b, "open");
  await Promise.all([heard(a), heard(b)]);
  await lines(2);
  await shot(a, "speaking");
  await a.keyboard.press(".");
  await silent(b);
  await a.keyboard.down(".");
  await heard(b);
  await Bun.sleep(400);
  await a.keyboard.up(".");
  await silent(b);
  await a.keyboard.press(".");
  await heard(b);
  await panel(a, ".speakers button:text-is('Mute')");
  await lines(0);
  await Promise.all([silent(a), silent(b)]);
  await panel(a, ".speakers button:text-is('Report')");
  await a.waitForSelector(".speakers button:text-is('Reported')");
  await shot(a, "reported");
  await panel(a, ".speakers button:text-is('Unmute')");
  await Promise.all([heard(a), heard(b)]);
  await panel(a, ".round");
  await panel(b, ".round");
  await shot(b, "phone");
  await b.setViewportSize({ width: 844, height: 390 });
  await shot(b, "landscape");
  await room(a, "ready");
  await room(b, "ready");
  await a.waitForSelector("#hud .voice-control");
  await b.waitForSelector("#hud .voice-control");
  await b.tap("#hud .voice-control");
  await silent(a);
  await b.tap("#hud .voice-control");
  await heard(a);
  await a.keyboard.down("w");
  const gap = await a.evaluate(async () => {
    const { telemetry } = await import("/deck/racing.js");
    const deadline = performance.now() + 25000;
    while (performance.now() < deadline) {
      const { phase, time, cars } = telemetry();
      const metres = Math.abs(cars[0].s - cars[1].s);
      if (phase === "racing" && time > 5 && metres > 150 && cars[0].speed > 25) return metres;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error("drivers did not separate");
  });
  assert(Number.isFinite(gap) && gap > 150);
  await a.keyboard.up("w");
  await Promise.all([heard(a), heard(b)]);
  console.log("Audio received in both directions at", Math.floor(gap), "metres");
  await shot(a, "race");
  await checkHud(b, "touch");
  await b.setViewportSize({ width: 568, height: 320 });
  await checkHud(b, "compact");
  await b.setViewportSize({ width: 375, height: 812 });
  await checkHud(b, "portrait");
  await b.evaluate(() => window.roomSocket.close());
  await silent(a);
  await Promise.all([heard(a), heard(b)]);
  await lines(2);
  await a.keyboard.press("Escape");
  await a.waitForSelector("#pause .voice-control");
  await shot(a, "pause");
  await a.click("#pause .voice-control");
  await panel(a, ".hang-up");
  await lines(0);
  await silent(b);
  assert(await a.evaluate(() => window.tracks.every(t => t.readyState === "ended")));
  await b.click('[data-action="pause"]:visible');
  await b.click('#pause [data-action="menu"]');
  await b.waitForSelector("#garage");
  assert(await b.evaluate(() => window.tracks.every(t => t.readyState === "ended")));
  assert.deepEqual(errors, []);
  console.log("Room voice passed opt-in, listening, permission denial, mic controls, mute, report, separation, reconnect and teardown");
  if (process.env.FULL) {
    await a.close();
    await b.close();
    const race = Bun.spawn(["bun", "tools/multiplayer.mjs", origin + "/?track=aurelia"], {
      cwd: game, stdout: "inherit", stderr: "inherit", env: { ...process.env, VOICE: "1" },
    });
    assert.equal(await race.exited, 0);
  }
} catch (error) {
  for (const [index, page] of [a, b].entries()) if (page && !page.isClosed()) {
    await shot(page, "failure-" + index);
    console.error(await page.locator("#voice-chat").innerText({ timeout: 1000 }).catch(() => "no voice panel"));
  }
  console.error({ errors, calls: site.calls, lines: site.lines() });
  throw error;
} finally {
  server.kill();
  await server.exited;
  await site.stop();
  await browser.close();
}
