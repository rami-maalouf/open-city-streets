import { runRecording } from "./run-recording.js";
import { clock } from "./sprint.js";

// the bar under a replay: play, change the speed, step through the time and leave. it counts
// ticks and only changes the rendered scene. it is in the page only while it is open.
export function playbar(view, { kind, label, done }, controls) {
  const ui = document.createElement("section");
  ui.className = "replay";
  ui.setAttribute("aria-label", label);
  ui.innerHTML = `<header><b>REPLAY</b><strong></strong><span></span></header>
    <input aria-label="Replay position" type="range" step="1">
    <div><button type="button" class="playback">Pause</button>
      <button type="button" class="speed-up" aria-label="Playback speed">1×</button>
      <time></time>
      <button type="button" class="end-replay">${done}</button>
    </div>`;
  const el = (s) => ui.querySelector(s);
  const scrub = el("input"),
    readout = el("time"),
    speed = el("header span"),
    play = el(".playback"),
    rate = el(".speed-up");
  const rates = [1, 2, 4, 8, 0.5];
  let start = 0,
    end = 0,
    zero = 0,
    tick = 0,
    last = 0,
    paused = false,
    index = 0;
  function pause(on) {
    paused = on;
    play.textContent = on ? "Play" : "Pause";
    last = 0;
    controls.hush?.(on);
    controls.schedule();
  }
  function seek(t) {
    tick = t;
    controls.resetCamera();
    pause(true);
  }
  scrub.oninput = () => seek(scrub.valueAsNumber);
  play.onclick = () => {
    if (tick >= end) seek(start);
    pause(!paused);
  };
  rate.onclick = () => {
    index = (index + 1) % rates.length;
    rate.textContent = rates[index] + "×";
    if (tick < end) pause(false);
  };
  el(".end-replay").onclick = close;
  function open(from, to) {
    [start, end] = [from, to];
    // a race shows the time of the run, and any other film the time since its start.
    zero = kind === "race" ? 0 : from;
    view.dataset.replay = kind;
    view.append(ui);
    index = 0;
    rate.textContent = "1×";
    scrub.min = start;
    scrub.max = end;
    seek(start);
    pause(false);
    controls.focus();
  }
  function close() {
    if (!ui.isConnected) return;
    ui.remove();
    delete view.dataset.replay;
    controls.leave?.();
    controls.resetCamera();
    controls.focus();
    controls.schedule();
  }
  // the time of this frame and the seconds since the last one, or nothing while the bar is closed.
  function advance(now) {
    if (!ui.isConnected) return;
    const elapsed = paused || !last ? 0 : Math.min(0.1, (now - last) * 0.001) * rates[index];
    last = now;
    tick = Math.min(end, tick + elapsed * 60);
    if (tick >= end && !paused) pause(true);
    return { tick, elapsed };
  }
  function show(metresPerSecond) {
    scrub.value = Math.round(tick);
    const text = clock(tick - zero) + " / " + clock(end - zero);
    if (text !== readout.textContent) readout.textContent = text;
    const kmh = Math.round(Math.abs(metresPerSecond) * 3.6) + " km/h";
    if (speed.textContent !== kmh) speed.textContent = kmh;
  }
  return {
    open,
    close,
    advance,
    show,
    // somebody works with the keyboard inside.
    get used() {
      return Boolean(ui.querySelector(":focus-visible"));
    },
    title(text) {
      el("strong").textContent = text;
    },
    get active() {
      return ui.isConnected;
    },
    get playing() {
      return ui.isConnected && !paused;
    },
    key(e) {
      if (e.key === "Escape") close();
      else if (e.code === "Space") {
        e.preventDefault();
        play.click();
      } else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        e.preventDefault();
        seek(Math.max(start, Math.min(end, tick + (e.code === "ArrowLeft" ? -300 : 300))));
      } else if (e.code === "KeyC") view.querySelector(".camera").click();
    },
  };
}

// the driver stays stopped at the finish while the race runs again.
export function createReplay(view, controls, rivals) {
  const bar = playbar(view, { kind: "race", label: "Event replay", done: "Results" }, controls);
  let tape;
  return {
    watch() {
      if (tape && tape.end > tape.start) bar.open(tape.start, tape.end);
    },
    close: bar.close,
    key: bar.key,
    frame(now) {
      const moment = bar.advance(now);
      if (!moment) return;
      const shot = tape.sample(moment.tick);
      rivals.replay(shot, moment.elapsed);
      bar.show(shot.pose.speed);
      return shot;
    },
    get active() {
      return bar.active;
    },
    get playing() {
      return bar.playing;
    },
    reset(course) {
      bar.close();
      tape = course ? runRecording() : null;
      if (course) bar.title(course.name);
    },
    record(run, pose, cars, hour, broken, parked) {
      if (run.phase === "grid") return;
      tape.capture(
        run.elapsed,
        pose,
        cars || [],
        hour,
        controls.weather(),
        broken,
        parked,
        run.phase === "complete",
      );
    },
  };
}
