// choose a year by hand: drag, scroll, use the keys, or let the years run by themselves.
//
// a plane always flies in the year of this slider, because at its speed every flight would be in the first
// years of the city. on the street it shows for everybody who stands still, because then the speed says nothing.
import { present } from "./past-look.js";
import { say } from "./words.js";

export const first = 1850, last = present - 1;
// seconds from the first year to the last one, and years for each step of the wheel and each second of a key.
const whole = 14, notch = 0.04, hurry = 34;
// pixels of the round handle, see past.css.
const thumb = 16;
const icons = { play: "M8 5v14l11-7z", pause: "M8 5h3v14H8zM14 5h3v14h-3z" };
const marks = [1900, 1950, 2000];
const part = (year) => (year - first) / (last - first);

// the simulation counts the present to its end, so that the newest tower stands in it.
export const toSimulation = (year) => (year >= last ? present : year + 0.5);
export const fromSimulation = (year) => Math.min(last, Math.max(first, year - 0.5));

export function yearSlider(root, { choose, world, signal }) {
  root.innerHTML = `<button type="button" class="past-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path/></svg></button>
    <div class="past-track"><input type="range" min="${first}" max="${last}" step="1" aria-label="Year">
      <div aria-hidden="true">${marks.map((year) => `<i style="left:${part(year) * 100}%"></i>`).join("")}</div></div>`;
  const play = root.querySelector("button"), range = root.querySelector("input"), shape = root.querySelector("path");
  let running = 0, at = last, pressed = 0, open = false, used = false;
  function draw() {
    range.valueAsNumber = at;
    range.setAttribute("aria-valuetext", String(Math.round(at)));
    root.style.setProperty("--part", part(at));
  }
  function run(on) {
    running = on ? 1 : 0;
    shape.setAttribute("d", icons[on ? "pause" : "play"]);
    play.ariaLabel = on ? "Stop the years" : "Play the years";
    play.title = play.ariaLabel;
  }
  function go(year) {
    at = Math.min(last, Math.max(first, year));
    used = true;
    draw();
    choose(toSimulation(at));
  }
  // the panel is there and nothing covers it, also while the track is folded away.
  const shown = () => root.parentElement.offsetWidth > 0;
  play.onclick = () => {
    // at the end it begins again.
    if (!running && at >= last) go(first);
    run(!running);
    world.focus({ preventScroll: true });
  };
  range.oninput = () => {
    run(false);
    go(range.valueAsNumber);
  };
  // a thumb that lets go gives the keys back to the car. somebody who uses the arrows stays on the slider.
  range.onpointerup = range.onpointercancel = () => world.focus({ preventScroll: true });
  // one hand pulls the year while the other one steers. the browser would give the keys to the slider then, and
  // the plane would let go of its turn, so a mouse moves the slider here.
  function pull(event) {
    const { left, width } = range.getBoundingClientRect(), edge = (thumb / 2) * (width / range.offsetWidth);
    run(false);
    go(Math.round(first + ((event.clientX - left - edge) / (width - 2 * edge)) * (last - first)));
  }
  range.onmousedown = (event) => event.preventDefault();
  range.onpointerdown = (event) => {
    if (event.pointerType !== "mouse" || event.button) return;
    range.setPointerCapture(event.pointerId);
    pull(event);
  };
  range.onpointermove = (event) => {
    if (event.pointerType === "mouse" && range.hasPointerCapture(event.pointerId)) pull(event);
  };
  // the arrows on the slider do not steer. every other key still belongs to the car.
  range.onkeydown = (event) => {
    if (/^(Arrow|Page|Home|End)/.test(event.key)) event.stopPropagation();
  };
  root.addEventListener("pointerdown", (event) => event.stopPropagation());
  // the wheel over the slider, or anywhere with shift. without shift it moves the camera of the plane.
  world.addEventListener("wheel", (event) => {
    if (!shown() || !(event.shiftKey ? open : root.parentElement.contains(event.target))) return;
    event.preventDefault();
    event.stopPropagation();
    run(false);
    go(at + (event.deltaY || event.deltaX) * notch);
  }, { capture: true, passive: false, signal });
  const keys = { Semicolon: -1, Quote: 1 };
  world.addEventListener("keydown", (event) => {
    if (!keys[event.code] || !shown() || event.altKey || event.ctrlKey || event.metaKey) return;
    run(false);
    pressed = keys[event.code];
  }, { signal });
  window.addEventListener("keyup", (event) => {
    if (keys[event.code] === pressed) pressed = 0;
  }, { signal });
  window.addEventListener("blur", () => (pressed = 0), { signal });
  run(false);
  draw();
  root.inert = true;
  return {
    // the years go on by themselves while they play or a key is down.
    play(dt) {
      if (!running && !pressed) return;
      if (!shown()) return run(false);
      go(at + dt * (running ? (last - first) / whole : pressed * hurry));
      if (running && at >= last) run(false);
    },
    // the track folds away while somebody drives.
    set open(on) {
      if (open === on) return;
      open = on;
      if (!on) run(false);
      root.toggleAttribute("inert", !on);
    },
    // whether somebody has chosen a year by hand yet.
    get used() {
      return used;
    },
    get playing() {
      return !!running || !!pressed;
    },
    show(year) {
      const next = fromSimulation(year);
      if (Math.abs(next - at) < 0.5) return;
      at = next;
      draw();
    },
    dispose: () => run(false),
  };
}
