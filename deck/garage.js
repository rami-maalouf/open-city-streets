import { cross } from "./cross.js";
import { selectVehicle } from "./drive-controls.js";
import { place } from "./location.js";
import { progress } from "./progress.js";
import { characterPicker } from "./character-picker.js";
import { packs } from "./character-packs.js";
import { characters, vehicles, finishes, isPaint } from "./vehicle-options.js";

export function createGarage(view, { signal, focus, schedule, clock, races, setMode, read, rig, closeMap }) {
  const storage = place.key + ":garage:1";
  let character = null,
    restore,
    vehicle = "gt",
    serial = 0,
    previous,
    owned = false;
  const price = 3000;
  const credits = () => Math.max(0, races.state.profile.stars() * 1000 - (owned ? price : 0));
  const paint = Object.fromEntries(vehicles.map(([id, , , , color]) => [id, color]));
  let useRoomPaint = true;
  try {
    const saved = JSON.parse(progress.getItem(storage));
    owned = saved?.owned === true;
    if ((owned || saved?.vehicle !== "track") && vehicles.some(([id]) => id === saved?.vehicle))
      vehicle = saved.vehicle;
    for (const id of Object.keys(paint)) {
      if (isPaint(saved?.paint?.[id])) paint[id] = saved.paint[id];
    }
    restore = characters.find((c) => c.id === saved?.character && c.vehicle === vehicle);
    useRoomPaint = !restore && !isPaint(saved?.paint?.gt);
  } catch {}
  const selection = () => ({
    vehicle: vehicle === "track" ? "gt" : vehicle,
    track: vehicle === "track",
    paint: character?.paint ?? paint[vehicle],
    character: character?.id,
  });
  const gps = document.createElement("button");
  gps.type = "button";
  gps.className = "cabin-map";
  gps.textContent = "Map";
  gps.onclick = () => view.querySelector(".atlas").click();
  view.append(gps);
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "vehicle-choice";
  trigger.ariaLabel = "Garage";
  trigger.title = "Change cars, paint or repair (V)";
  trigger.innerHTML =
    '<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="m3 10 2-5h14l2 5 1 2v6H2v-6l1-2Zm0 0h18M5 14h3m8 0h3M4 18v3m16-3v3"/></svg><span>Garage</span>';
  const panel = document.createElement("section");
  panel.ariaLabel = "Vehicle garage";
  panel.className = "garage";
  panel.hidden = true;
  const attribution = new URL("vehicle-credits.txt", import.meta.url).href;
  panel.innerHTML = `<header><h2>Garage</h2><button type="button" aria-label="Close garage" class="leave">${cross}</button></header>
    <div class="garage-pages" role="group" aria-label="Vehicle collection">
      <button type="button" data-page="cars" aria-pressed="true">Cars</button>
      <button type="button" data-page="characters" aria-pressed="false">Cars movie characters</button>
    </div>
    <div class="garage-cars">
      <div class="lineup-cars">${vehicles.map(([id, name, type]) => `<button type="button" data-car="${id}"><i></i><strong>${name}</strong><span>${type}</span></button>`).join("")}</div>
      <div class="cr-label"></div>
      <p class="car-note"></p>
      <div class="paint-label">Paint <span></span></div>
      <div class="swatches">${finishes.map(([name, color]) => `<button type="button" data-paint="${color}" aria-label="${name}" title="${name}" style="--paint:${color}"></button>`).join("")}</div>
    </div>
    <div class="garage-characters" hidden>
      <div class="character-list"></div>
      <p class="pack-status" role="status"></p>
    </div>
    <button type="button" class="repair" hidden></button>
    <div class="use-car"><button type="button" class="drive">Drive</button><button type="button" class="inside">Cockpit <kbd>I</kbd></button></div>
    <a target="_blank" rel="noopener" href="${attribution}">Vehicle credits</a>`;
  view.append(trigger, panel);
  const el = (s) => panel.querySelector(s);
  el(".garage-pages").hidden = characters.length === 0;
  const picker = characterPicker(panel, {
    signal,
    select(next) {
      if (next === character) return;
      character = next;
      if (next) vehicle = next.vehicle;
      apply(true);
      if (next) rig.showCharacter();
    },
    busy(value) {
      el(".drive").disabled = el(".inside").disabled = value;
    },
  });
  function showCollection(showCharacters) {
    picker.cancel();
    el(".garage-cars").hidden = showCharacters;
    el(".garage-characters").hidden = !showCharacters;
    for (const b of panel.querySelectorAll("[data-page]"))
      b.setAttribute("aria-pressed", String(showCharacters === (b.dataset.page === "characters")));
    if (showCharacters) {
      picker.open(character);
      rig.showCharacter();
    }
    panel.scrollTop = 0;
    schedule();
  }
  const offer = el('[data-car="track"]');
  const offerLabel = offer.querySelector("span");
  const trackType = offerLabel.textContent;
  function display() {
    offer.disabled = !owned && credits() < price;
    offerLabel.textContent = owned
      ? trackType
      : offer.disabled
        ? "3,000 CR"
        : "Buy · 3,000 CR";
    el(".cr-label").textContent = credits().toLocaleString("en-CA") + " CR   /   1,000 per city star";
    for (const b of panel.querySelectorAll("[data-car]")) {
      b.setAttribute("aria-pressed", String(!character && b.dataset.car === vehicle));
      b.style.setProperty("--paint", paint[b.dataset.car]);
    }
    for (const b of panel.querySelectorAll("[data-paint]")) {
      b.setAttribute("aria-pressed", String(b.dataset.paint === paint[vehicle]));
    }
    el(".car-note").textContent = character ? "Select a car to customize its paint." : vehicles.find(([id]) => vehicle === id)[3];
    el(".swatches").hidden = el(".paint-label").hidden = !!character;
    el(".drive").textContent = character ? "Drive " + character.name : "Drive";
    picker.display(character);
    el(".paint-label span").textContent = finishes.find(([, c]) => paint[vehicle] === c)[0];
    const loss = Math.ceil(100 * (read()?.damage || 0));
    const repair = el(".repair");
    repair.hidden = loss === 0;
    if (loss) repair.textContent = "Repair vehicle · " + loss + "% damage";
  }
  function apply(mechanical) {
    restore = undefined;
    useRoomPaint = false;
    const pose = read();
    if (mechanical) selectVehicle(vehicle + "," + ++serial);
    if (pose) Object.assign(pose, selection(), mechanical ? { damage: 0 } : {});
    try {
      progress.setItem(storage, JSON.stringify({ vehicle, paint, owned, character: character?.id }), mergeGarage);
    } catch {}
    display();
    schedule();
  }
  function close(mode) {
    if (panel.hidden) return;
    picker.cancel();
    trigger.ariaExpanded = "false";
    panel.hidden = true;
    delete view.dataset.garage;
    setMode(mode || previous);
    focus();
  }
  function toggle() {
    if (!panel.hidden) return close();
    if (
      trigger.hidden ||
      !read() ||
      races.open ||
      races.replay.active ||
      read().walking ||
      Math.abs(read().speed) > 0.45
    )
      return;
    if (view.classList.contains("event-map")) closeMap();
    clock.close();
    previous = rig.seated ? "driver" : "chase";
    trigger.ariaExpanded = "true";
    panel.hidden = false;
    view.dataset.garage = "true";
    display();
    setMode("showroom");
    showCollection(!!(character || restore));
  }
  function update(pose, disabled) {
    const hidden =
      !!disabled ||
      pose.walking ||
      Math.abs(pose.speed) > 0.45 ||
      races.open ||
      races.closedRoad ||
      !view.querySelector(".timing").hidden ||
      !view.querySelector(".event-result").hidden;
    if (trigger.hidden !== hidden) trigger.hidden = hidden;
    if (hidden && !panel.hidden) close();
    const title = pose.damage > 0 ? "Repair · " + Math.ceil(100 * pose.damage) + "%" : "Garage";
    if (trigger.lastChild.textContent !== title) trigger.lastChild.textContent = title;
  }
  trigger.onclick = toggle;
  panel.addEventListener(
    "click",
    (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.page) {
        showCollection(b.dataset.page === "characters");
      } else if (b.dataset.car && (character || restore || vehicle !== b.dataset.car)) {
        if (b.dataset.car === "track" && !owned) {
          if (credits() < price) return;
          owned = true;
        }
        character = null;
        vehicle = b.dataset.car;
        apply(true);
      } else if (b.dataset.paint) {
        paint[vehicle] = b.dataset.paint;
        apply(false);
      } else if (b.classList.contains("repair")) apply(true);
      else if (b.classList.contains("drive")) close("chase");
      else if (b.classList.contains("inside")) close("driver");
      else if (b.classList.contains("leave")) close();
      focus();
    },
    { signal },
  );
  view.parentNode.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !panel.hidden &&
        !panel.contains(e.target) &&
        !trigger.contains(e.target) &&
        e.target.closest("button,a,[data-action]")
      )
        close();
    },
    { capture: true, signal },
  );
  // the contract starts in the gt before the first model finishes loading.
  // only a different saved choice needs to change the simulation on startup.
  if (vehicle !== "gt") selectVehicle(vehicle + ",0");
  if (restore) {
    packs.load(restore.id, { signal }).then((model) => {
      if (!restore || signal.aborted) return;
      if (model) character = restore;
      restore = undefined;
      const pose = read();
      if (pose) Object.assign(pose, selection());
      if (!panel.hidden) display();
      schedule();
    }).catch(() => { restore = undefined; });
  }
  return {
    toggle,
    close,
    update,
    // a room suggests a colour only once. explicit garage choices always win.
    suggestPaint(color) {
      if (!useRoomPaint || !isPaint(color)) return;
      useRoomPaint = false;
      paint.gt = color;
      const pose = read();
      if (pose) Object.assign(pose, selection());
      if (!panel.hidden) display();
      schedule();
    },
    get open() {
      return !panel.hidden;
    },
    get selection() {
      return selection();
    },
  };
}

// keep purchased cars and any paint the guest didn't change.
export function mergeGarage(previous, guest) {
  const paint = { ...guest.paint };
  for (const [id, , , , color] of vehicles) {
    if (paint[id] === color && isPaint(previous.paint?.[id])) paint[id] = previous.paint[id];
  }
  return { ...guest, paint, owned: guest.owned || previous.owned === true };
}
