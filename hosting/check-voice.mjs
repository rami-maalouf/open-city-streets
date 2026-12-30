// bun hosting/check-voice.mjs [file for the measured drive past, as json]
// two browsers with a microphone each talk through the real socket host, districts and webrtc. a page of
// its own plays the media relay, so this needs no account, no key and no internet.
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import { playersDatabase, playersModule } from "./players-fixture.mjs";

const root = join(import.meta.dir, "..");
const types = { js: "text/javascript", css: "text/css", html: "text/html", json: "application/json", mp3: "audio/mpeg" };

// the relay takes a microphone from one connection and hands it to others, like the service of cloudflare.
const relayPage = `<!doctype html><script type="module">
  const audio = new AudioContext(), sessions = new Map();
  const complete = pc => pc.iceGatheringState === "complete" || new Promise(done => {
    pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && done();
  });
  window.relay = {
    async publish(id, sdp) {
      const pc = new RTCPeerConnection({ bundlePolicy: "max-bundle" });
      const arrived = new Promise(done => { pc.ontrack = ({ track }) => done(track); });
      await pc.setRemoteDescription({ type: "offer", sdp });
      await pc.setLocalDescription();
      await complete(pc);
      const stream = new MediaStream([await arrived]), element = new Audio();
      Object.assign(element, { muted: true, srcObject: stream }).play();
      const copy = audio.createMediaStreamDestination();
      audio.createMediaStreamSource(stream).connect(copy);
      sessions.set(id, { pc, element, voice: copy.stream.getAudioTracks()[0] });
      return pc.localDescription.sdp;
    },
    async pull(id, from) {
      const { pc } = sessions.get(id);
      const lines = from.map(other => pc.addTransceiver(sessions.get(other).voice.clone(), { direction: "sendonly" }));
      await pc.setLocalDescription();
      await complete(pc);
      return { sdp: pc.localDescription.sdp, mids: lines.map(line => line.mid) };
    },
    answer: (id, sdp) => sessions.get(id).pc.setRemoteDescription({ type: "answer", sdp }),
    close(id, mids) {
      for (const line of sessions.get(id)?.pc.getTransceivers() ?? []) if (mids.includes(line.mid)) line.sender.replaceTrack(null);
    },
    fail(id) { sessions.get(id).pc.close(); },
  };
</script>`;

const clock = () => new Date().toISOString().slice(17, 23);

// serve the files of the game, pass the drive socket on with an identity, and answer as the relay.
export async function voiceSite({ pages = {}, find, relayOnly = false } = {}) {
  // every call to the relay with its time, for a check that fails.
  const open = new Map(), log = [], calls = [];
  let worker, drive, relay;
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0, idleTimeout: 60,
    async fetch(request, server) {
      const { pathname } = new URL(request.url);
      if (pathname === "/drive") {
        const data = Object.fromEntries(request.headers.get("Cookie").split("; ").map(pair => pair.split("=")));
        return server.upgrade(request, { data }) ? undefined : new Response(null, { status: 400 });
      }
      if (pathname.startsWith("/relay/")) {
        const path = pathname.split("/").slice(6), from = Date.now();
        const call = [clock(), ...path, "has no answer"];
        calls.push(call);
        const answer = await serve(request, path);
        call.splice(-1, 1, "took " + (Date.now() - from) + " ms");
        return Response.json(answer);
      }
      if (pathname === "/relay") return new Response(relayPage, { headers: { "Content-Type": types.html } });
      if (relayOnly) return new Response(null, { status: 404 });
      if (pages[pathname]) return new Response(pages[pathname], { headers: { "Content-Type": types.html } });
      const own = /^\/(online|voice)\.(js|css)$/.test(pathname) ? join(import.meta.dir, pathname)
        : pathname.startsWith("/deck/") ? join(root, pathname) : null;
      for (const path of [own, find?.(pathname)]) {
        const file = path && Bun.file(path);
        if (file && await file.exists()) return new Response(file, {
          headers: { "Content-Type": types[path.split(".").at(-1)] ?? file.type, "Cache-Control": "no-store" },
        });
      }
      return new Response("missing", { status: 404 });
    },
    websocket: {
      open(socket) {
        const { player, name, number } = socket.data;
        const up = socket.data.up = new WebSocket(drive, {
          headers: { "X-Player-Id": player, "X-Driver-Name": name, "X-Driver-Number": number },
        });
        socket.data.early = [];
        up.onopen = () => { for (const message of socket.data.early.splice(0)) up.send(message); };
        up.onmessage = ({ data }) => socket.send(data);
        up.onclose = ({ code, reason }) => socket.close(code === 1006 ? 1011 : code, reason);
      },
      message({ data: { up, early } }, message) {
        if (up.readyState === WebSocket.OPEN) up.send(message);
        else early.push(message);
      },
      close({ data: { up } }) { up.close(); },
    },
  });
  async function serve(request, [session, action, part]) {
    assert.equal(request.headers.get("Authorization"), "Bearer secret");
    if (session === "new") {
      const sessionId = crypto.randomUUID();
      open.set(sessionId, new Map());
      return { sessionId };
    }
    const { tracks, sessionDescription } = await request.json(), lines = open.get(session);
    if (action === "renegotiate") return await relay.evaluate(([id, sdp]) => window.relay.answer(id, sdp), [session, sessionDescription.sdp]) ?? {};
    if (part === "close") {
      for (const { mid } of tracks) lines.delete(mid);
      log.push({ close: tracks.length });
      await relay.evaluate(([id, mids]) => window.relay.close(id, mids), [session, tracks.map(t => t.mid)]);
      return { tracks };
    }
    if (sessionDescription) {
      const sdp = await relay.evaluate(([id, sdp]) => window.relay.publish(id, sdp), [session, sessionDescription.sdp]);
      return { sessionDescription: { type: "answer", sdp }, tracks };
    }
    const { sdp, mids } = await relay.evaluate(([id, from]) => window.relay.pull(id, from), [session, tracks.map(t => t.sessionId)]);
    tracks.forEach((line, i) => lines.set(line.mid = mids[i], line.sessionId));
    log.push({ open: tracks.length });
    return { requiresImmediateRenegotiation: true, sessionDescription: { type: "offer", sdp }, tracks };
  }

  const site = {
    url: server.url.origin, log, calls,
    async relay(browser) {
      relay = await (await browser.newContext()).newPage();
      await relay.goto(server.url + "relay");
      await relay.waitForFunction(() => window.relay);
      return relay;
    },
    lines: () => Array.from(open.values(), lines => lines.size),
    lose: () => relay.evaluate(id => window.relay.fail(id), [...open.keys()].at(-1)),
  };
  if (relayOnly) return { ...site, stop: () => server.stop(true) };
  const scratch = await mkdtemp(join(tmpdir(), "drive-voice-"));
  const files = ["hosting/drive-rooms.js", "hosting/drive-budget.js", "hosting/drive-routing.js", "hosting/district.js",
    "hosting/neighborhood.js", "hosting/voice-relay.js", "hosting/voice-reports.js", "deck/vehicle-options.js"];
  for (const folder of ["hosting", "deck"]) await mkdir(join(scratch, folder));
  for (const file of files) await copyFile(join(root, file), join(scratch, file));
  await Bun.write(join(scratch, "players.mjs"), await playersModule());
  await Bun.write(join(scratch, "fixture.mjs"), `
    export { DriveRooms } from "./hosting/drive-rooms.js";
    export { DriveDistrict } from "./hosting/district.js";
    import { createPlayers, enroll } from "./players.mjs";
    // every player gets a socket host of their own, so that voices have to cross from one to another.
    export default { async fetch(request, env) {
      const player = request.headers.get("X-Player-Id");
      if (!player) {
        await createPlayers(env.PLAYERS);
        return new Response("ready");
      }
      await enroll(env.PLAYERS, player, request.headers.get("X-Driver-Number"));
      return env.DRIVES.getByName(player).fetch(request);
    } };
  `);
  await Bun.write(join(scratch, "wrangler.json"), JSON.stringify({
    name: "drive-voice", main: "fixture.mjs", compatibility_date: "2026-06-01",
    durable_objects: { bindings: [{ name: "DRIVES", class_name: "DriveRooms" }, { name: "DISTRICTS", class_name: "DriveDistrict" }] },
    d1_databases: [playersDatabase],
    migrations: [{ tag: "v1", new_sqlite_classes: ["DriveRooms", "DriveDistrict"] }],
    vars: { VOICE_APP_ID: "app", VOICE_APP_SECRET: "secret", VOICE_RELAY: server.url + "relay/v1" },
  }));
  const spare = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() }), { port } = spare;
  await spare.stop(true);
  drive = "ws://127.0.0.1:" + port + "/drive";
  worker = Bun.spawn([join(import.meta.dir, "node_modules/.bin/wrangler"), "dev", "--local", "--ip", "127.0.0.1",
    "--port", String(port), "--inspector-port", "0", "--show-interactive-dev-session=false", "--log-level", "error"], {
    cwd: scratch, env: { ...process.env, WRANGLER_SEND_METRICS: "false" }, stdout: "ignore", stderr: "inherit",
  });
  async function stop() {
    worker.kill();
    await worker.exited;
    await server.stop(true);
    await rm(scratch, { recursive: true, force: true });
  }
  // the start of the local worker takes longest on a full machine.
  for (let i = 0; ; i++) {
    if (await fetch("http://127.0.0.1:" + port).then(r => r.ok, () => false)) break;
    if (i > 900 || worker.exitCode !== null) {
      await stop();
      throw Error("local worker did not start");
    }
    await Bun.sleep(100);
  }
  return { ...site, stop, scratch };
}

// the identity that the game server adds to a socket. a cookie carries it here.
export const seat = (site, name, number) => Object.entries({ player: crypto.randomUUID(), name, number: String(number) })
  .map(([name, value]) => ({ name, value, url: site.url }));

// one browser is one player with one microphone. nothing here ever reaches a loudspeaker.
export function playerBrowser(voice) {
  return chromium.launch({ channel: "chromium", args: [
    "--mute-audio", "--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream", "--use-file-for-fake-audio-capture=" + voice,
    "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--ignore-gpu-blocklist",
  ] });
}

export function wave(samples, rate = 48000) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write("RIFF", 0); data.writeUInt32LE(36 + samples.length * 2, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => data.writeInt16LE(Math.round(value * 32767), 44 + i * 2));
  return data;
}

// a player without a picture: the real sound of the game, the real voice and a camera that looks along -z.
const playerPage = `<!doctype html><link rel="stylesheet" href="/deck/city.css"><link rel="stylesheet" href="/online.css">
<div data-testid="world" tabindex="0"><div class="road-view"><button class="sound" type="button"></button></div></div>
<script type="module">
  import { createAudio } from "/deck/audio.js";
  import { driveVoice } from "/voice.js";
  import { Motion, panel } from "/online.js";
  // noise suppression would remove a steady tone.
  const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  let unplugged = false;
  navigator.mediaDevices.getUserMedia = async () => {
    if (unplugged) throw Error("no microphone");
    return capture({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  };
  const ears = [], connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      const split = this.context.createChannelSplitter(2);
      connect.call(this, split);
      for (let i = 0; i < 2; i++) {
        const ear = this.context.createAnalyser();
        Object.assign(ear, { fftSize: 16384, smoothingTimeConstant: 0 });
        connect.call(split, ear, i);
        ears.push(ear);
      }
    }
    return connect.call(this, target, ...rest);
  };
  const { signal } = new AbortController(), view = document.querySelector(".road-view");
  const sound = createAudio(view.querySelector(".sound"), signal);
  const peers = new Map();
  let socket;
  // what the player and the server said about the voice, for a check that fails.
  const trail = [];
  const note = (who, { type, players, poses, sdp, ...rest }) => trail.push(new Date().toISOString().slice(17, 23) + " " + who + " " +
    JSON.stringify(rest, (key, value) => typeof value === "string" && value.length > 50 ? "..." : value));
  const send = message => {
    if (message.type === "voice") note("player", message);
    return socket?.readyState === WebSocket.OPEN && (socket.send(JSON.stringify(message)), true);
  };
  const voice = driveVoice({ sound, send, signal, focus() {}, schedule() {} });
  const display = panel(view, signal, voice);
  const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
  let me, local = null, course = null, sent = 0, welcomes = 0;
  // as in online.js, the old socket stays until the new one has its welcome, and a busy host may refuse a seat.
  function enter(late = 0) {
    const next = new WebSocket("/drive");
    const retry = next.onclose = () => setTimeout(enter, 500);
    next.addEventListener("close", ({ code, reason }) => note("closed", { code, reason }));
    // on a slow network, the first messages of the new socket arrive late.
    const waiting = [];
    next.onmessage = event => {
      waiting.push(event);
      if (waiting.length === 1) setTimeout(() => {
        next.onmessage = hear;
        waiting.forEach(hear);
      }, late);
    };
    const hear = ({ data }) => {
      const m = JSON.parse(data), now = performance.now();
      if (m.type === "welcome") {
        if (next.onclose === retry) next.onclose = null;
        const old = socket;
        socket = next;
        old?.close();
        me = m.me;
        welcomes++;
        display.status("Connecting");
        note("welcome", { voice: m.players[0].voice });
        send({ type: "view", limit: 31 });
        voice.welcome(m.voice, Boolean(m.players[0].voice));
      }
      if (next !== socket) return;
      if (m.type === "voice") {
        note("server", m);
        return voice.packet(m);
      }
      if (m.players) {
        display.roster(m.players, me);
        for (const id of peers.keys()) if (!m.players.some(p => p.id === id)) peers.delete(id);
        for (const p of m.players) if (p.id !== me) peers.set(p.id, { motion: peers.get(p.id)?.motion ?? new Motion(), ...p });
      }
      for (const pose of m.poses ?? []) peers.get(pose.id)?.motion.push(pose, now);
    };
  }
  enter();
  setInterval(() => {
    const now = performance.now();
    if (course) {
      const t = Math.min(course.ms, now - course.start) / 1000;
      Object.assign(local, { x: course.x + course.dx * t, z: course.z + course.dz * t });
      Object.assign(local, { carX: local.x, carZ: local.z, speed: Math.hypot(course.dx, course.dz) });
      if (t * 1000 >= course.ms) course = null;
    }
    if (me && now - sent > 70) {
      sent = now;
      send(local ? { type: "pose", pose: local } : { type: "away" });
    }
    for (const peer of peers.values()) peer.pose = peer.motion.sample(now);
    voice.update(local, camera, peers);
  }, 16);
  const bins = new Float32Array(8192);
  window.player = {
    go(x, z) {
      local = x === null ? null : { x, z, heading: 0, carX: x, carZ: z, carHeading: 0, walking: false, speed: 0, steering: 0,
        slip: 0, impact: 0, rpm: 900, gear: 1, throttle: 0, brake: 0, roadY: 0, roadPitch: 0, vehicle: "gt", track: false, paint: "#dc283a" };
    },
    drive(dx, dz, ms) { course = { x: local.x, z: local.z, dx, dz, ms, start: performance.now() }; },
    // the tone of the other player at each ear, in decibels, and its pitch.
    hear(tone) {
      const heard = ears.map(ear => {
        ear.getFloatFrequencyData(bins);
        const step = ear.context.sampleRate / ear.fftSize;
        let top = Math.round(tone * 0.88 / step);
        for (let i = top; i < tone * 1.12 / step; i++) if (bins[i] > bins[top]) top = i;
        const [a, b, c] = [bins[top - 1], bins[top], bins[top + 1]];
        return { db: b, hertz: (top + (a - c) / (2 * (a - 2 * b + c))) * step };
      });
      const loud = heard[heard[0]?.db > heard[1]?.db ? 0 : 1];
      return { left: heard[0]?.db ?? -Infinity, right: heard[1]?.db ?? -Infinity, db: loud?.db ?? -Infinity, hertz: loud?.hertz };
    },
    trail,
    enter,
    lose() {
      socket.close();
      peers.clear();
    },
    unplug(value) { unplugged = value; },
    mute(value) { for (const peer of peers.values()) voice.mute(peer, value); },
    welcomes: () => welcomes,
    called: () => voice.button.hasAttribute("data-near"),
    state: () => voice.button.dataset.voice,
    others: () => [...peers.values()].map(peer => peer.voice ?? 0),
    talks: () => [...peers.keys()].some(id => voice.talk(id) > 0.1),
    where: () => { const [peer] = peers.values(); return peer?.pose && { x: peer.pose.x - local.x, z: peer.pose.z - local.z }; },
  };
</script>`;

if (import.meta.main) {
  const tone = 440;
  const voices = await mkdtemp(join(tmpdir(), "voices-"));
  // the worker and the browsers start at the same time.
  const started = await Promise.allSettled([voiceSite({ pages: { "/player": playerPage } }), ...[880, tone].map(async (hertz, i) => {
    const file = join(voices, i + ".wav");
    await Bun.write(file, wave(Array.from({ length: 96000 }, (_, n) => 0.25 * Math.sin(2 * Math.PI * hertz * n / 48000))));
    return playerBrowser(file);
  })]);
  const [site, ...browsers] = started.map(({ value }) => value);
  try {
    for (const { reason } of started) if (reason) throw reason;
    const players = await Promise.all(browsers.map(async (browser, i) => {
      const context = await browser.newContext({ viewport: { width: 420, height: 320 } });
      await context.addCookies(seat(site, ["Ana", "Bo"][i], i + 1));
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.errors = [];
      page.on("pageerror", error => page.errors.push(error.message));
      await page.goto(site.url + "/player");
      await page.waitForFunction(() => window.player);
      return page;
    }));
    await site.relay(browsers[0]);
    const [ana, bo] = players;
    const go = (page, x, z) => page.evaluate(([x, z]) => window.player.go(x, z), [x, z]);
    // a busy machine drops a piece of sound now and then. the loudest of four short looks is the real one.
    const hear = async () => {
      let best = { db: -Infinity };
      for (let i = 0; i < 4; i++) {
        const heard = await ana.evaluate(tone => window.player.hear(tone), tone);
        if (heard.db >= best.db) best = heard;
        await Bun.sleep(80);
      }
      return best;
    };
    const explain = async () => {
      for (const player of players) console.log((player === ana ? "ana " : "bo ") +
        await player.evaluate(() => [window.player.state(), "others", ...window.player.others(), JSON.stringify(window.player.where())].join(" ") +
          "\n" + window.player.trail.slice(-25).join("\n")));
      console.log("lines", site.lines(), "calls\n" + site.calls.map(call => call.join(" ")).join("\n"));
    };
    const until = (page, test, value) => page.waitForFunction(test, value, { polling: 50 }).catch(async () => {
      await explain();
      throw Error((page === ana ? "ana" : "bo") + " waited in vain for " + test);
    });
    await go(ana, 0, -500);
    await go(bo, 0, -700);
    for (const page of players) await page.locator(".voice").click();
    for (const page of players) await until(page, () => window.player.state() === "open");
    for (const page of players) await until(page, () => window.player.others()[0] === 2);
    await Bun.sleep(700);
    assert.deepEqual(site.lines(), [0, 0], "nobody may hear a voice from 200 metres");

    const measured = [];
    for (const metres of [4, 10, 20, 40, 60, 80, 100]) {
      await go(bo, 0, -500 - metres);
      await until(ana, metres => Math.abs(window.player.where()?.z + metres) < 0.2, metres);
      if (metres === 4) await until(ana, () => window.player.talks());
      await Bun.sleep(700);
      const { db } = await hear();
      measured.push({ metres, db: +(db - (measured[0]?.level ?? db)).toFixed(1), level: db });
    }
    const law = metres => 20 * Math.log10(Math.min(1, 6 / metres) * Math.max(0, Math.min(1, (90 - metres) / 30)));
    console.table(measured.map(({ metres, db }) => ({ metres, measured: db, expected: +law(metres).toFixed(1) })));
    for (const { metres, db } of measured) {
      if (metres < 90) assert(Math.abs(db - law(metres)) < 2, metres + " metres sound wrong");
      else assert(db < -60, "a voice reaches too far");
    }

    const sides = {};
    for (const [side, x] of [["right", 10], ["left", -10]]) {
      await go(bo, x, -500);
      await until(ana, x => Math.abs(window.player.where()?.x - x) < 0.2, x);
      await Bun.sleep(500);
      const { left, right } = await hear();
      sides[side] = +(right - left).toFixed(1);
    }
    console.log("right ear minus left ear, in decibels:", sides);
    assert(sides.right > 4 && sides.left < -4, "a voice does not come from its side");

    // bo drives past at 20 metres a second, from ahead to behind, four metres to the right. a machine that
    // stutters can only spoil the pitch, never get it right by accident. so there are three tries.
    const physics = [tone * (1 + 20 / 343), tone * (1 - 20 / 343)];
    for (let tries = 1; ; tries++) {
      await go(bo, 4, -565);
      await until(ana, () => Math.abs(window.player.where()?.z + 65) < 0.2);
      await Bun.sleep(600);
      await bo.evaluate(() => window.player.drive(0, 20, 6500));
      const pass = [], from = performance.now();
      while (performance.now() - from < 6800) {
        const [heard, where] = await ana.evaluate(tone => [window.player.hear(tone), window.player.where()], tone);
        if (where) pass.push({ s: +((performance.now() - from) / 1000).toFixed(2), z: +where.z.toFixed(1), ...heard });
        await Bun.sleep(60);
      }
      const pitch = [[-50, -20], [20, 50]].map(([from, to]) => {
        const part = pass.filter(p => p.z > from && p.z < to).map(p => p.hertz).sort((a, b) => a - b);
        return part[part.length >> 1];
      });
      console.log("pitch of a 440 Hz voice that drives past at 20 m/s:", ...pitch.map(hertz => hertz?.toFixed(1)),
        "Hz. physics says", ...physics.map(hertz => hertz.toFixed(1)));
      const right = pitch.every((hertz, i) => Math.abs(hertz - physics[i]) < 6);
      if (right && process.argv[2]) await Bun.write(process.argv[2], JSON.stringify({ measured, sides, pass }));
      if (right) break;
      assert(tries < 3, "wrong pitch in motion");
    }

    // a closed microphone is silent and others see it. a long press opens it only while the key is down.
    await go(bo, 0, -505);
    await until(ana, () => window.player.talks());
    await bo.locator('[data-testid="world"]').focus();
    await bo.keyboard.press("Period");
    await until(bo, () => window.player.state() === "closed");
    await until(ana, () => window.player.others()[0] === 1 && !window.player.talks());
    await bo.keyboard.down("Period");
    await until(ana, () => window.player.others()[0] === 2 && window.player.talks());
    await Bun.sleep(400);
    await bo.keyboard.up("Period");
    await until(ana, () => window.player.others()[0] === 1 && !window.player.talks());
    await bo.keyboard.press("Period");
    await until(ana, () => window.player.talks());

    // one of the two connections breaks. both hear each other again without a click.
    const broken = performance.now();
    await site.lose();
    await Promise.any(players.map(page => page.waitForFunction(() => window.player.state() === "joining")));
    for (const page of players) await until(page, () => window.player.state() === "open" && window.player.talks());
    console.log("a broken connection came back after", ((performance.now() - broken) / 1000).toFixed(1), "s");
    if (performance.now() - broken > 14000) await explain();

    // each seat takes a new socket after nine minutes. the voices do not notice.
    const changes = site.log.length;
    await ana.evaluate(() => window.player.enter());
    await Bun.sleep(900);
    assert.equal(site.log.length, changes, "a renewed socket disturbed the voices");
    for (const page of players) await until(page, () => window.player.talks());

    // ana mutes bo while her seat moves to a new socket, so no old socket can carry the words. ana does not
    // hear bo then, and bo cannot listen to ana either.
    const closed = async () => {
      for (const page of players) await until(page, () => !window.player.talks());
      for (let i = 0; i < 60 && site.lines().some(Boolean); i++) await Bun.sleep(50);
      return site.lines().every(count => count === 0);
    };
    await ana.evaluate(async () => {
      window.player.enter(1200);
      await new Promise(done => setTimeout(done, 800));
      window.player.mute(true);
    });
    assert(await closed(), "a mute left a line open");
    // bo loses the socket and comes back as somebody new. the mute still holds, and both voices are on.
    await bo.evaluate(() => window.player.lose());
    await until(ana, () => window.player.others().length === 0);
    await bo.evaluate(() => window.player.enter());
    for (const page of players) await until(page, () => window.player.state() === "open" && window.player.others()[0] === 2);
    await Bun.sleep(700);
    assert(await closed(), "a new seat undid a mute");
    await ana.locator('[aria-controls="drive-players"]').click();
    const unmute = ana.getByRole("button", { name: "Unmute Bo" });
    await unmute.click();
    for (const page of players) await until(page, () => window.player.talks());
    await ana.getByRole("button", { name: "Mute Bo", exact: true }).click();
    await ana.getByRole("button", { name: "Report", exact: true }).click();
    const reported = ana.getByRole("button", { name: "Reported" });
    await reported.waitFor();
    const welcomes = await ana.evaluate(() => window.player.welcomes());
    await ana.evaluate(() => window.player.enter());
    await until(ana, count => window.player.welcomes() > count && window.player.others()[0] === 2, welcomes);
    await reported.waitFor();
    assert(await reported.isDisabled(), "a renewed socket allowed a second report");
    assert(await reported.evaluate(button => {
      const list = button.closest("ul").getBoundingClientRect(), rect = button.getBoundingClientRect();
      return rect.top >= list.top && rect.bottom <= list.bottom;
    }), "the report confirmation was clipped after renewal");
    await unmute.click();
    for (const page of players) await until(page, () => window.player.talks());

    // a driver in a menu is nobody's neighbour, and the switch ends every line at the relay.
    await go(bo, null);
    await until(ana, () => window.player.others().length === 0 && !window.player.talks());
    await go(bo, 0, -505);
    await until(ana, () => window.player.talks());
    await ana.locator(".voice-card button").click();
    await until(ana, () => window.player.state() === "off" && window.player.called());
    await until(bo, () => window.player.others()[0] === 0);
    for (let i = 0; i < 60 && site.lines().some(Boolean); i++) await Bun.sleep(50);
    assert(site.lines().every(count => count === 0), "a line stayed open");

    // without a microphone one can still listen. the others see that, and fetch nothing from there.
    await ana.evaluate(() => window.player.unplug(true));
    await ana.locator(".voice").click();
    await until(ana, () => window.player.state() === "listening" && window.player.talks());
    await until(bo, () => window.player.others()[0] === 1);
    await Bun.sleep(500);
    assert.equal(site.lines().reduce((sum, count) => sum + count), 1, "a listener costs a line");
    await ana.evaluate(() => window.player.unplug(false));
    await ana.locator(".voice").click();
    await until(bo, () => window.player.others()[0] === 2 && window.player.talks());
    await until(ana, () => window.player.state() === "open" && window.player.talks());
    for (const page of players) assert.deepEqual(page.errors, []);
    console.log("voices open near, fade with distance, come from their side and close when people part");
  } finally {
    // the worker goes first, or it would still ask a relay that is gone.
    await site?.stop();
    for (const browser of browsers) await browser?.close();
    await rm(voices, { recursive: true, force: true });
  }
}
