import { bearing, compass, metres, zoom } from "./tower-walk-path.js";

const svg = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const art = {
  back: "M21 12H3m8-8-8 8 8 8",
  left: "M15 4 7 12l8 8",
  right: "m9 4 8 8-8 8",
  lean: "M5 21h7M8 21l3-7 5-4M11 14l5 3 2 4M19.500 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  photo: "M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z",
  names: "M12 22s7-7.500 7-13A7 7 0 1 0 5 9c0 5.500 7 13 7 13ZM14.500 9a2.500 2.500 0 1 1-5 0 2.500 2.500 0 1 1 5 0Z",
};
const label = (el, text) => {
  if (el.textContent !== text) el.textContent = text;
};
const walking = { KeyA: -1, ArrowLeft: -1, KeyD: 1, ArrowRight: 1 };
const leans = new Set(["Space", "KeyW", "ArrowUp"]);
// a finger that stays on an arrow for so many seconds is in a hurry.
const patience = 1.4;

// the bearings slide behind a window. three turns of them leave no end in sight.
const tick = 3.2;
const ribbon = () => {
  let marks = "";
  for (let degrees = -360; degrees < 720; degrees += 15) {
    const name = degrees % 45 ? "" : compass(((degrees - 90) * Math.PI) / 180);
    marks += `<i style="left:${(degrees * tick).toFixed(1)}px"${name.length === 1 ? ' class="main"' : ""}>${name}</i>`;
  }
  return marks;
};

export function towerControls({ view, world, focus, clock, sound, pause, leave, touch }, p, actions) {
  const events = new AbortController(), { signal } = events;
  const root = document.createElement("section");
  root.className = "rim";
  root.setAttribute("aria-label", "Tower walk controls");
  root.innerHTML = `
    <button class="rim-back" title="Return to street (J)">${svg(art.back)}Street</button>
    <div class="rim-compass" role="img"><div>${ribbon()}</div></div>
    <div class="rim-height"><b>356</b> m<small></small></div>
    <div class="rim-walk">
      <button class="rim-left" aria-label="Walk left" title="Walk left (A)">${svg(art.left)}</button>
      <button class="rim-lean" aria-pressed="false" title="Lean over the edge (Space)">${svg(art.lean)}<span>Lean out</span></button>
      <button class="rim-right" aria-label="Walk right" title="Walk right (D)">${svg(art.right)}</button>
    </div>
    <div class="rim-extra">
      <button class="rim-names" aria-label="Place names" aria-pressed="true" title="Place names (L)">${svg(art.names)}</button>
      <button class="rim-photo" aria-label="Take a photo" title="Take a photo (P)">${svg(art.photo)}</button>
    </div>
    <div class="rim-sight" hidden><span></span><div><strong></strong><small></small></div></div>
    <p class="rim-hint" role="status"></p>
    <div class="rim-flash"></div>`;
  view.append(root);
  const find = (selector) => root.querySelector(selector);
  const strip = find(".rim-compass"), slide = strip.firstElementChild, height = find(".rim-height b"), wind = find(".rim-height small");
  const lean = find(".rim-lean"), names = find(".rim-names"), sight = find(".rim-sight"), hint = find(".rim-hint"), flash = find(".rim-flash");
  const pressed = new Set(), held = new Map();
  let stick = 0, push = false, locked = false, hintTimer, shown = null;

  function tell(text, seconds = 3) {
    clearTimeout(hintTimer);
    label(hint, text);
    root.toggleAttribute("data-told", !!text);
    if (text) hintTimer = setTimeout(() => root.removeAttribute("data-told"), seconds * 1000);
  }
  function setLean(next) {
    locked = next;
    actions.act();
  }
  function setNames(next) {
    names.ariaPressed = String(next);
    tell(next ? "Place names on" : "Place names off", 1.4);
  }
  // a walk button works for as long as a finger holds it, and one press of a key on it takes a step.
  for (const [selector, way] of [[".rim-left", -1], [".rim-right", 1]]) {
    const button = find(selector);
    button.onpointerdown = (e) => {
      held.set(e.pointerId, { way, since: p.time });
      button.setPointerCapture(e.pointerId);
      locked = false;
      actions.act();
    };
    button.onlostpointercapture = (e) => held.delete(e.pointerId);
    button.oncontextmenu = (e) => e.preventDefault();
    button.onclick = (e) => {
      if (e.detail) return focus();
      held.set(selector, { way, since: p.time });
      setTimeout(() => held.delete(selector), 600);
    };
  }
  lean.onclick = () => {
    setLean(!locked);
    focus();
  };
  names.onclick = () => {
    setNames(names.ariaPressed !== "true");
    focus();
  };
  find(".rim-photo").onclick = () => {
    actions.photo();
    focus();
  };
  find(".rim-back").onclick = () => leave(false);
  function clear() {
    pressed.clear();
    held.clear();
    fingers.clear();
    stick = 0;
    push = false;
  }
  window.addEventListener("blur", clear, { signal });
  document.addEventListener("visibilitychange", clear, { signal });
  window.addEventListener("keyup", (e) => pressed.delete(e.code), { signal });

  view.addEventListener("wheel", (e) => {
    if (e.target.closest("dialog,.time-panel")) return;
    e.preventDefault();
    actions.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004));
  }, { signal, passive: false });
  // two fingers pull the city closer. the game itself turns the head with the first one.
  const fingers = new Map();
  let spread = 0;
  const apart = () => {
    const [a, b] = fingers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  world.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || e.target.closest("button,.time-panel")) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) spread = apart();
  }, { signal });
  world.addEventListener("pointermove", (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size !== 2) return;
    const now = apart();
    actions.zoom(spread / Math.max(20, now));
    spread = now;
  }, { signal });
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (e) => fingers.delete(e.pointerId), { signal });

  function key(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.code !== "Escape" && e.target.matches("input, select")) return;
    if (e.code === "Space" && e.target.closest("button")) return;
    if (e.code in walking || leans.has(e.code) || e.code === "ArrowDown" || e.code === "KeyS") {
      e.preventDefault();
      if (e.repeat) return;
      clock.close();
      sound.activate(p);
      actions.act();
      pressed.add(e.code);
      locked = false;
      return;
    }
    if (e.code.startsWith("Shift")) return void pressed.add(e.code);
    if (e.repeat) return;
    const does = {
      KeyJ: () => leave(false), KeyU: () => leave(false), KeyN: () => clock.next(), KeyC: actions.camera, KeyP: actions.photo,
      KeyL: () => setNames(names.ariaPressed !== "true"),
      Equal: () => actions.zoom(0.8), Minus: () => actions.zoom(1.25),
      Escape() {
        if (!view.querySelector(".time-panel").hidden) clock.close();
        else if (world.hasAttribute("data-clean")) world.removeAttribute("data-clean");
        else pause();
      },
    }[e.code];
    if (!does) return;
    // the city below has its own use for some of these letters.
    e.preventDefault();
    e.stopPropagation();
    does();
  }

  return {
    key, clear, tell,
    // a stick only walks. up must not tip somebody over the edge who wants to go to the side.
    pad(x, y, brake) {
      stick = Math.abs(x) > 0.12 ? x : 0;
      push = brake;
    },
    read() {
      let walk = stick;
      for (const code of pressed) walk += walking[code] || 0;
      let fast = pressed.has("ShiftLeft") || pressed.has("ShiftRight") || Math.abs(stick) > 0.95;
      for (const { way, since } of held.values()) {
        walk += way;
        fast ||= p.time - since > patience;
      }
      return {
        walk, fast,
        lean: locked || push || [...leans].some((code) => pressed.has(code)),
      };
    },
    get names() {
      return names.ariaPressed === "true";
    },
    flash() {
      flash.getAnimations().forEach((animation) => animation.cancel());
      flash.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 420, easing: "ease-out" });
    },
    // the speed of the wind comes in metres per second.
    // place is where the sight stands on the screen, from nought to one.
    update(heading, high, speed, seen, place, far) {
      const degrees = bearing(heading);
      slide.style.transform = `translateX(${(-degrees * tick).toFixed(1)}px)`;
      const said = compass(heading) + ", " + Math.round(degrees / 5) * 5 + "°";
      if (strip.ariaLabel !== said) strip.ariaLabel = said;
      label(height, String(high));
      label(wind, speed == null ? "above the city" : "Wind " + Math.round(speed * 3.6) + " km/h");
      const out = String(p.lean > 0.5);
      if (lean.ariaPressed !== out) {
        lean.ariaPressed = out;
        label(lean.lastElementChild, p.lean > 0.5 ? "Step back" : "Lean out");
      }
      if (sight.hidden !== !seen) sight.hidden = !seen;
      if (!seen) return void (shown = null);
      if (shown !== seen) {
        shown = seen;
        label(sight.querySelector("strong"), seen.name);
        // a new name starts its small movement again.
        sight.classList.remove("rim-new");
        void sight.offsetWidth;
        sight.classList.add("rim-new");
      }
      label(sight.querySelector("small"), metres(far) + " · " + seen.note);
      const { clientWidth: w, clientHeight: h } = view, x = place.x * w, y = place.y * h;
      const card = sight.lastElementChild, half = card.offsetWidth / 2, tall = card.offsetHeight, top = strip.offsetTop + strip.offsetHeight + 10;
      const middle = Math.min(w - half - 12, Math.max(half + 12, x));
      // the card stands above its place. close to the top it hangs below.
      // a low screen has room for a short line only.
      const line = h < 450 ? 30 : 64, above = y - line - tall > top;
      const cardY = above ? y - line - tall : y + line - 6;
      if (sight.dataset.line !== String(line)) {
        sight.dataset.line = String(line);
        sight.style.setProperty("--line", line - 8 + "px");
      }
      sight.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      card.style.transform = `translate(${(middle - x - half).toFixed(1)}px, ${(cardY - y).toFixed(1)}px)`;
      sight.classList.toggle("rim-below", !above);
    },
    dispose() {
      clearTimeout(hintTimer);
      events.abort();
      root.remove();
    },
  };
}
