// the last landing once more, from the seat of a passenger. while an aircraft comes down, the
// deck keeps what the simulation publishes. after the stop it plays that to the same cameras,
// the same moving parts and the same sounds, and the simulation stands still meanwhile.
import { setPaused } from "./drive-controls.js";
import { playbar } from "./replay.js";

// a tick is a sixtieth of a second. a film begins below 160 m, at most 80 seconds before the
// touchdown, and it shows at most 45 seconds of the roll.
const low = 160, every = 3, longest = 80 * 60, roll = 45 * 60;
const moving = ["x", "y", "z", "heading", "pitch", "bank", "speed", "throttle", "verticalSpeed", "gear", "aileron", "elevator", "rudder", "gLoad"];
const flies = ({ state }) => state === 2 || state === 3;

export function landingTape() {
  let shots = [], last = null, seen = 0, tick = 0, landed = null, over = false;
  function forget() {
    shots = [];
    landed = null;
    over = false;
  }
  // takes every published pose and the seconds of the clock, and keeps twenty poses a second.
  function capture(pose, now) {
    const before = last, waited = Math.min(0.1, Math.max(0, now - seen));
    [last, seen] = [pose, now];
    if (!pose) return forget();
    if (over && pose.state === 4 && pose.speed < 1) return;
    const air = flies(pose), way = before ? Math.hypot(pose.x - before.x, pose.y - before.y, pose.z - before.z) : 0;
    // a new flight, a crash, a climb or a second take-off ends the film.
    if (over || !before || way > 50 * Math.max(before.rate, pose.rate) || (!air && pose.state !== 4) || (air && (landed !== null || pose.y > low))) forget();
    if (!shots.length && (!air || pose.y > low || pose.verticalSpeed > 1)) return;
    // the way and the speed tell the time of the simulation, also when frames were lost.
    const passed = 60 * (pose.speed > 5 ? way / pose.speed : waited * pose.rate), turned = shots.length && before.state !== pose.state;
    if (turned && shots.at(-1).pose !== before) shots.push({ at: tick, pose: before });
    tick += passed;
    if (turned && pose.state === 4) landed = tick;
    const stopped = pose.state === 4 && pose.speed === 0, running = landed === null || tick - landed < roll;
    if (!shots.length || turned || (running && (stopped || tick - shots.at(-1).at >= every))) shots.push({ at: tick, pose });
    while (landed === null && tick - shots[0].at > longest) shots.shift();
    over = stopped;
  }
  function sample(time) {
    let lo = 0, hi = shots.length - 1;
    while (lo + 1 < hi) {
      const middle = (lo + hi) >> 1;
      if (shots[middle].at <= time) lo = middle;
      else hi = middle;
    }
    if (time >= shots[hi].at) lo = hi;
    const a = shots[lo], b = shots[Math.min(lo + 1, shots.length - 1)], share = b === a ? 0 : Math.max(0, (time - a.at) / (b.at - a.at));
    const pose = { ...a.pose, rate: 1 };
    for (const key of moving) {
      const way = b.pose[key] - a.pose[key];
      pose[key] += share * (key === "heading" ? Math.atan2(Math.sin(way), Math.cos(way)) : way);
    }
    return pose;
  }
  return {
    capture,
    sample,
    get ready() {
      return over && landed !== null && shots.length > 9;
    },
    get start() {
      return shots[0].at;
    },
    get end() {
      return shots.at(-1).at;
    },
    get touchdown() {
      return landed;
    },
  };
}

// controls: flight() and show(pose) read and set the aircraft of the picture, mode() and
// setMode() its camera, settle() ends all movement, and hush(on) stops the sound.
export function createLandingFilm(view, { flight, show, mode, setMode, settle, hush, focus, schedule }) {
  const tape = landingTape(), offer = document.createElement("button");
  const bar = playbar(view, { kind: "landing", label: "Replay of the landing", done: "Back to the aircraft" }, { focus, schedule, hush, resetCamera: settle, leave });
  offer.type = "button";
  offer.className = "watch-landing";
  offer.title = "Watch the landing from the window seat (J)";
  offer.hidden = true;
  offer.innerHTML = `<svg aria-hidden="true" viewBox="0 0 12 12"><path d="M2 1v10l9-5z"/></svg><span>Watch the landing</span><b>J</b>`;
  // the keys of the flight stay on the canvas.
  offer.addEventListener("pointerdown", (event) => event.preventDefault());
  offer.addEventListener("click", watch);
  view.append(offer);
  let parked, seat, hands, stirred = false, since = 0;
  function reflect() {
    const hidden = !tape.ready || bar.active;
    if (offer.hidden !== hidden) offer.hidden = hidden;
  }
  function watch() {
    if (!tape.ready || bar.active) return;
    [parked, seat] = [flight(), mode()];
    // held keys are let go first. then nothing reaches the parked aircraft.
    window.dispatchEvent(new Event("blur"));
    setPaused(true);
    setMode("window");
    bar.title(`${parked.airline.name} ${parked.airline.model} at ${parked.airport}`);
    bar.open(tape.start, tape.end);
    reflect();
    hands = new AbortController();
    for (const kind of ["pointermove", "pointerdown"]) view.addEventListener(kind, stir, { signal: hands.signal, passive: true });
    stir();
  }
  const stir = () => void (stirred = true);
  // like in any film the bar and the buttons go while nobody touches them.
  function rest(now) {
    if (stirred || !bar.playing || bar.used) since = now;
    stirred = false;
    const state = now - since > 2600 ? "rest" : "";
    if (view.dataset.film !== state) view.dataset.film = state;
  }
  function leave() {
    hands.abort();
    delete view.dataset.film;
    hush(false);
    show(parked);
    setMode(seat);
    setPaused(false);
    reflect();
  }
  return {
    watch,
    close: bar.close,
    key(event) {
      stir();
      bar.key(event);
    },
    capture(pose, now) {
      tape.capture(pose, now);
      reflect();
    },
    // the pose of this frame while the film runs.
    frame(now) {
      const moment = bar.advance(now);
      if (!moment) return;
      const pose = tape.sample(moment.tick);
      bar.show(pose.speed);
      rest(now);
      return { pose, elapsed: moment.elapsed };
    },
    get active() {
      return bar.active;
    },
  };
}
