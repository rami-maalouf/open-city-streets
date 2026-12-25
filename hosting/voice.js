// the voices of the people near you. one connection to the media relay takes your microphone out and
// brings the others in. the socket host chooses whom you hear, see voice-relay.js. this file opens
// the microphone and lets each voice come from the place where its speaker stands.
import { mobile } from "/deck/mobile.js";

const reach = 90;
const soundSpeed = 343;
// somebody who just spoke can drive off quickly. they stay in the list for this long.
const recentMs = 120_000;
const mostMutes = 200;
const news = {
  open: "People within 90 m can hear you.",
  listening: "No microphone. You can hear others, but they cannot hear you.",
  busy: "Voice is not available. Try again in a few minutes.",
  paused: "Several players reported you, so your voice is paused. You can talk again within a week.",
};
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// full voice within six metres, then weaker as in the open air, and nothing from ninety metres on.
export const loudness = metres => Math.min(1, 6 / metres) * clamp((reach - metres) / 30, 0, 1);

const icon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0m-7 7v3"/><path class="closed" d="m4 4 16 16"/></svg>`;
// the name of the button, and the sentence in the panel. a phone hides the part about the key.
const states = {
  off: ["Talk to people near you", "People within 90 m can talk to each other. The game records nothing."],
  asking: ["Waiting for your microphone", "Allow the microphone in your browser."],
  joining: ["Connecting your voice", "Connecting."],
  open: ["Close your microphone (.)", "Your microphone is open. <span><kbd>.</kbd> closes it.</span>"],
  closed: ["Open your microphone (.)", "Your microphone is closed. <span>Hold <kbd>.</kbd> to talk.</span>"],
  listening: ["Use your microphone", "No microphone. You can hear others, and they see that you listen."],
};

// a mute has to last when its person reconnects or takes a new name. the plate number never changes.
const mutedKey = "voice-muted";
const plate = player => String(player.number || player.id);
function savedMutes() {
  try {
    return new Set(JSON.parse(localStorage.getItem(mutedKey)));
  } catch {
    return new Set();
  }
}

// one person: the way of the sound through the air, and where it ends at your ears.
function speaker({ audio, voices }, track) {
  const stream = new MediaStream([track]);
  // chrome gives web audio no sound from a connection that no element plays.
  const element = new Audio();
  element.muted = true;
  element.srcObject = stream;
  element.play().catch(() => {});
  const source = audio.createMediaStreamSource(stream);
  const meter = audio.createAnalyser();
  meter.fftSize = 512;
  // sound needs time to travel. so a voice that drives past also changes its pitch, like a siren.
  const travel = audio.createDelay(0.5);
  const air = audio.createBiquadFilter();
  air.type = "lowpass";
  air.Q.value = -3;
  const direction = new PannerNode(audio, { panningModel: mobile ? "equalpower" : "HRTF", rolloffFactor: 0, positionZ: -1 });
  const level = audio.createGain();
  level.gain.value = 0;
  source.connect(meter);
  source.connect(travel).connect(air).connect(direction).connect(level).connect(voices);
  return {
    meter, talk: 0, gain: 0,
    // the camera looks along its own negative z axis, and so does a listener that nobody turned.
    place(x, y, z, metres, first) {
      const now = audio.currentTime;
      const move = (param, value, ease) => first ? param.setValueAtTime(value, now) : param.setTargetAtTime(value, now, ease);
      this.gain = loudness(metres);
      move(direction.positionX, x, 0.05);
      move(direction.positionY, y, 0.05);
      // a phone only shares a voice between the two ears. somebody beside you would speak into one of them.
      const ahead = mobile ? -Math.abs(z) - 0.6 * Math.abs(x) : z;
      // somebody who stands where you stand is in front of you, not at a random side.
      move(direction.positionZ, ahead - Math.max(0, 2 - metres), 0.05);
      move(travel.delayTime, Math.min(metres, reach) / soundSpeed, 0.2);
      move(air.frequency, clamp(14000 - 130 * metres, 2500, 14000), 0.1);
      level.gain.setTargetAtTime(this.muted ? 0 : this.gain, now, 0.06);
    },
    leave() {
      this.gain = 0;
      level.gain.setTargetAtTime(0, audio.currentTime, 0.04);
    },
    close() {
      element.srcObject = null;
      for (const node of [source, travel, air, direction, level]) node.disconnect();
    },
  };
}

// the size of a sound between 0 and 1. it rises at once and falls slowly between two words.
const samples = new Float32Array(512);
function loud(meter, before) {
  meter.getFloatTimeDomainData(samples);
  let sum = 0;
  for (const value of samples) sum += value * value;
  return Math.max(clamp((Math.sqrt(sum / samples.length) - 0.008) * 9, 0, 1), before * 0.78);
}

// opus stops sending while nobody speaks, when the other side asks for it.
function frugal(sdp) {
  const type = /^a=rtpmap:(\d+) opus/im.exec(sdp)?.[1];
  return type ? sdp.replace(RegExp("^(a=fmtp:" + type + " [^\\r\\n]*)", "m"), "$1;usedtx=1") : sdp;
}

// the network paths of this browser belong in the description. the last useful one is the address that
// the outside world sees. a network without it does not hold up the voice for more than a second.
const gathered = pc => new Promise(resolve => {
  setTimeout(resolve, 1000);
  pc.addEventListener("icecandidate", ({ candidate }) => {
    if (!candidate || candidate.type === "srflx") resolve();
  });
});

export function driveVoice({ sound, send, focus, schedule, signal }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "voice";
  button.hidden = true;
  button.innerHTML = icon;
  const card = document.createElement("div");
  card.className = "voice-card";
  card.hidden = true;
  card.innerHTML = `<button type="button"></button><p role="status"></p>`;
  const [power, note] = card.children;
  // the same for somebody who only presses the button and does not have the list open.
  const bubble = document.createElement("p");
  bubble.className = "voice-news";
  bubble.role = "status";
  bubble.hidden = true;

  const people = new Map(), muted = savedMutes(), lines = new Map();
  // pending reports use seat ids. confirmed reports follow the plate across socket renewals.
  const met = new Set(), spoke = new Map(), reports = new Map(), reported = new Set();
  let state = "off", open = true, present = false, turn = 0, failures = 0;
  let output, pc, mic, own, silence, retry, deadline, steady, broken, meters, problem, held, greeted, quiet;

  const view = () => state !== "on" ? state : !mic ? "listening" : open ? "open" : "closed";
  function show() {
    const now = view(), [title, text] = states[now];
    button.dataset.voice = now;
    button.title = button.ariaLabel = title;
    power.textContent = state === "off" ? "Turn on voice" : "Turn off voice";
    note.innerHTML = state === "off" && problem || text;
    // nobody hears you while you are in a menu, in the air or in another tab.
    if (mic) mic.enabled = open && present && !document.hidden;
    schedule();
  }

  function tellPlayer(text) {
    bubble.textContent = text;
    bubble.hidden = false;
    clearTimeout(quiet);
    quiet = setTimeout(() => { bubble.hidden = true; }, 6000);
  }

  function drop(id) {
    people.get(id)?.close();
    people.delete(id);
  }
  function hangUp() {
    for (const timer of [retry, deadline, steady, broken]) clearTimeout(timer);
    for (const id of people.keys()) drop(id);
    lines.clear();
    const old = pc;
    pc = null;
    old?.close();
  }
  function stop(reason) {
    if (state === "off") return;
    hangUp();
    send({ type: "voice", off: true });
    clearInterval(meters);
    mic?.stop();
    own?.source.disconnect();
    output?.game.setTargetAtTime(1, output.audio.currentTime, 0.2);
    sound.recording(false);
    mic = own = null;
    state = "off";
    problem = reason;
    failures = 0;
    if (reason) tellPlayer(reason);
    else bubble.hidden = true;
    show();
  }
  function renew(wait = 0) {
    hangUp();
    state = "joining";
    show();
    retry = setTimeout(() => connect().catch(again), wait);
  }
  // a connection can break in a tunnel or when a phone changes its network. five tries in a row are enough.
  function again() {
    if (state === "off") return;
    if (++failures > 5) return stop(news.busy);
    renew(300 * 2 ** failures);
  }

  async function microphone() {
    sound.recording(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      return stream.getAudioTracks()[0];
    } catch {
      // no microphone, or no permission. listening still works.
      sound.recording(false);
      return null;
    }
  }
  function use(track) {
    mic = track;
    if (!mic) return;
    const source = output.audio.createMediaStreamSource(new MediaStream([mic]));
    const meter = output.audio.createAnalyser();
    meter.fftSize = 512;
    source.connect(meter);
    own = { source, meter, talk: 0 };
    mic.onended = () => {
      if (mic !== track) return;
      own.source.disconnect();
      mic = own = null;
      tell();
    };
  }
  // true and false stand for an open and a closed microphone, null for none.
  function tell() {
    if (state === "on") send({ type: "voice", open: mic && (open && !document.hidden), turn });
    show();
  }

  async function join() {
    if (state !== "off") return;
    output = sound.voices();
    if (!output) return;
    silence ??= output.audio.createMediaStreamDestination().stream.getAudioTracks()[0];
    [state, open, problem, greeted] = ["asking", true, null, false];
    show();
    const track = await microphone();
    if (state !== "asking") return track?.stop();
    use(track);
    meters = setInterval(measure, 90);
    renew();
  }

  async function connect() {
    const here = pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }], bundlePolicy: "max-bundle",
    });
    const mine = ++turn;
    deadline = setTimeout(again, 12000);
    // the relay opens a connection only for a track. somebody without a microphone brings silence.
    here.addTransceiver(mic ?? silence, { direction: "sendonly", sendEncodings: [{ maxBitrate: 24000 }] });
    here.ontrack = ({ track, transceiver }) => {
      const id = lines.get(transceiver.mid);
      if (!id) return;
      drop(id);
      people.set(id, speaker(output, track));
      met.add(id);
      schedule();
    };
    here.onconnectionstatechange = () => {
      if (here !== pc) return;
      clearTimeout(broken);
      // a browser waits half a minute before it gives up. a new connection takes one second.
      if (["disconnected", "failed"].includes(here.connectionState)) broken = setTimeout(again, 3000);
      if (here.connectionState !== "connected" || state === "on") return;
      clearTimeout(deadline);
      steady = setTimeout(() => { failures = 0; }, 15000);
      state = "on";
      tell();
      if (!greeted) tellPlayer(mic ? news.open : news.listening);
      greeted = true;
    };
    await Promise.all([gathered(here), here.setLocalDescription()]);
    if (here === pc) send({ type: "voice", offer: here.localDescription.sdp, mutes: mutes(), turn: mine });
  }

  async function packet({ answer, offer, hears, gone, lost, off, paused, reported: id, turn: theirs }) {
    if (id) return reports.get(id)?.resolve(true);
    if (off) return stop(paused ? news.paused : news.busy);
    // another tab left a voice on this seat.
    if (state === "off") return send({ type: "voice", off: true });
    if (theirs !== undefined && theirs !== turn) return;
    if (lost) return again();
    for (const id of gone ?? []) drop(id);
    const here = pc;
    if (!here) return;
    if (answer) await here.setRemoteDescription({ type: "answer", sdp: frugal(answer) });
    if (!offer) return;
    for (const [mid, id] of Object.entries(hears)) lines.set(mid, id);
    await here.setRemoteDescription({ type: "offer", sdp: offer });
    await here.setLocalDescription();
    if (here === pc) send({ type: "voice", answer: here.localDescription.sdp, turn });
  }

  // the server closes both directions for these plates. the newest mutes count, if somebody has very many.
  const mutes = () => [...muted].map(Number).filter(Number.isSafeInteger).slice(-mostMutes);
  const tellMutes = () => send({ type: "voice", mutes: mutes() });

  function setOpen(value) {
    open = value;
    tell();
  }
  async function press() {
    if (state === "off") return join();
    if (state !== "on") return stop();
    if (mic) return setOpen(!open);
    const track = await microphone();
    if (state !== "on") return track?.stop();
    if (!track) return tellPlayer(news.listening);
    use(track);
    [open, greeted] = [true, false];
    renew();
  }
  button.addEventListener("click", () => { void press(); focus(); }, { signal });
  power.addEventListener("click", () => {
    if (state === "off") void join();
    else stop();
    focus();
  }, { signal });

  // tap the key to open or close the microphone, or hold it to talk. only the button turns the voice on,
  // so that nobody opens a microphone with a key by accident.
  window.addEventListener("keydown", e => {
    if (e.code !== "Period" || e.repeat || e.altKey || e.ctrlKey || e.metaKey || state !== "on" || !mic || !present ||
        e.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (!open) held = performance.now();
    setOpen(!open);
  }, { signal });
  const letGo = e => {
    if (e.type === "keyup" && e.code !== "Period") return;
    const long = held && (e.type === "blur" || performance.now() - held > 350);
    held = null;
    if (long) setOpen(false);
  };
  window.addEventListener("keyup", letGo, { signal });
  window.addEventListener("blur", letGo, { signal });
  document.addEventListener("visibilitychange", tell, { signal });
  signal.addEventListener("abort", () => stop());

  function measure() {
    let front = 0, moving = false;
    for (const person of people.values()) {
      const before = person.talk;
      person.talk = person.gain && !person.muted ? loud(person.meter, before) : 0;
      if (person.talk < 0.02) person.talk = 0;
      if (person.talk) spoke.set(person.plate, performance.now());
      moving ||= person.talk > 0 || before > 0;
      front = Math.max(front, person.talk * Math.sqrt(person.gain));
    }
    // the city steps back while somebody near you speaks.
    output.game.setTargetAtTime(1 - 0.55 * Math.min(1, front * 1.6), output.audio.currentTime, front > 0.05 ? 0.08 : 0.5);
    if (own) {
      own.talk = mic.enabled ? loud(own.meter, own.talk) : 0;
      button.style.setProperty("--level", own.talk.toFixed(2));
    }
    if (moving) schedule();
  }
  show();

  return {
    button, card, bubble,
    packet: m => packet(m).catch(again),
    // a new seat knows nothing of a running voice, and an old seat may remember one of another tab.
    welcome(offered, known) {
      button.hidden = card.hidden = !offered;
      if (!offered) stop();
      else if (known && state === "off") send({ type: "voice", off: true });
      else if (!known && ["on", "joining"].includes(state)) again();
      else if (state === "on") {
        // what this page said while the socket changed can be lost. a lost mute would let somebody listen on.
        tell();
        tellMutes();
      }
    },
    stop,
    mute(player, value) {
      if (value) muted.add(plate(player));
      else muted.delete(plate(player));
      try {
        localStorage.setItem(mutedKey, JSON.stringify([...muted].filter(Number)));
      } catch {}
      if (state !== "off") tellMutes();
    },
    // without a relay there is nothing to mute.
    muted: player => !button.hidden && muted.has(plate(player)),
    met: id => met.has(id),
    recent: player => performance.now() - spoke.get(plate(player)) < recentMs,
    reported: player => reported.has(plate(player)),
    // true as soon as the server has it.
    async report(player) {
      const { id } = player;
      if (reported.has(plate(player))) return true;
      if (reports.has(id)) return reports.get(id).promise;
      const pending = Promise.withResolvers();
      reports.set(id, pending);
      const timer = setTimeout(pending.resolve, 5000, false);
      if (!send({ type: "voice", report: id })) pending.resolve(false);
      const done = await pending.promise;
      clearTimeout(timer);
      reports.delete(id);
      if (done) {
        reported.add(plate(player));
        schedule();
      }
      return done;
    },
    talk: id => people.get(id)?.talk ?? 0,
    // positions come from the picture of this moment, the direction from the camera.
    update(local, camera, peers) {
      if (present !== Boolean(local)) {
        present = Boolean(local);
        show();
      }
      // a dot on the button says that somebody near can talk, while the own voice is still off.
      let calls = false;
      if (state === "off" && local) for (const { voice, pose } of peers.values()) {
        calls ||= voice === 2 && Boolean(pose) && Math.hypot(pose.x - local.x, pose.z - local.z) < reach;
      }
      button.toggleAttribute("data-near", calls);
      if (!people.size) return;
      const e = camera.matrixWorld.elements;
      for (const [id, person] of people) {
        const peer = peers.get(id), pose = local && peer?.pose;
        if (!pose) {
          person.leave();
          continue;
        }
        person.plate = plate(peer);
        person.muted = muted.has(person.plate);
        const x = pose.x - local.x, y = (pose.roadY || 0) - (local.roadY || 0), z = pose.z - local.z;
        person.place(x * e[0] + y * e[1] + z * e[2], x * e[4] + y * e[5] + z * e[6], x * e[8] + y * e[9] + z * e[10],
          Math.hypot(x, z), !person.placed);
        person.placed = true;
      }
    },
  };
}
