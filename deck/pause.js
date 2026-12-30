import { hosted, worldBase } from "./hosted.js";
import { place } from "./location.js";
import { guest, saveGuestProgress } from "./progress.js";

// layer one local landmark over the shared sunset.
const landmarks = {
  "toronto-drive": `<path fill="#0c192b" d="M24 130q8-20 40-20 24 0 35 14l8-60-9-4v-4l9-3 1-8h1l1-21h2l1 21h1l1 8 9 3v4l-9 4 6 66z"/>
    <path stroke="#fb7464" stroke-width="2" d="M111 24v-8M99 57h24"/>
    <path stroke="#b0caea" d="M108 46h6M106 65l-3 32M26 124q16-20 50-13" opacity=".7"/>`,
  "midtown-drive": `<path fill="#0c192b" d="M98 126V74h5V55h5V44h4V24h1V13h1v11h1v20h4v11h5v19h5v52z"/>
    <path stroke="#a5d7ed" stroke-width="2" d="M109 55h9m-12 6h15m-20 16h25m-19 5v21m13-21v21"/>`,
  "dubai-drive": `<path fill="#0c192b" d="M100 128V99h4V78h3V53h3V37h3V21h1V7h1v23h2v19h3v18h4v17h3v24h5v20z"/>
    <path stroke="#99c4e7" d="M112 48v57m4-45v54m5-32v31"/>`,
  "beirut-drive": `<path fill="#0c192b" d="M78 126V91h4V62l-3-6h3l2-17 2 17h3l-3 6v31h7Q92 77 110 68l2-7 2 7q18 9 17 25h6V62l-3-6h3l2-17 2 17h3l-3 6v29h4v35z"/>
    <path stroke="#adcede" d="M93 91q0-13 17-22m-27-15h3m51 0h4"/>`,
  "sf-drive": `<path stroke="#a8443a" stroke-width="3" d="M48 112h168M94 128V46m13 82V46M94 54h13M94 80h13M94 102h13m69 26V46m13 82V46m-13 8h13m-13 26h13m-13 22h13"/>
    <path stroke="#a8443a" stroke-width="2" d="M38 110q33-4 56-62m13 0q33 90 69 0m13 0q18 38 27 42"/>
    <path stroke="#e97d60" d="M116 68v42m8-29v29m8-20v20m8-17v17m8-19v19m8-25v25m8-36v36M94 46v64m82 0V46"/>`,
  "calgary-drive": `<path fill="#0c192b" d="M105 128l4-59-10-5v-7l4-2v-5h3l3-8h1V28h1v14h2l3 8h3v5l4 2v7l-10 5 4 59z"/>
    <path stroke="#fd916d" stroke-width="2" d="M100 60h22M111 29V24"/>`,
};
const skyline = `<svg class="pause-skyline" aria-hidden="true" viewBox="0 0 216 140" fill="none">
  <defs>
    <linearGradient id="pause-sun" x2="0" y2="1">
      <stop stop-color="#ffdf9d"/><stop offset="1" stop-color="#ff795d"/>
    </linearGradient>
    <pattern id="pause-windows" width="7" height="6" patternUnits="userSpaceOnUse">
      <path stroke="#82b6d9" d="M0 0h3"/>
    </pattern>
  </defs>
  <circle cx="130" cy="87" r="47" fill="url(#pause-sun)"/>
  <path fill="#354968" d="M0 118h31V95h12V83h8V65h11v7h4v38h10V88h14v8h7v-9h24v9h8V76h14v8h7V59h12v30h19V46h11v19h13V54h11v86H0z"/>
  <path fill="#1c314d" d="M0 123h47V90h9v15h19V79h11v21h20V91h14v20h16V83h9V68h16V45h3v-5h8v5h3v57h14V73h15V61h12v79H0z"/>
  <path fill="url(#pause-windows)" d="M76 82h8v20h-8zm72-11h10v35h-10zm16-23h10v56h-10zm28 28h10v38h-10z"/>
  <path fill="#0c192b" d="M0 126h51v-13h15v11h62V97h12v19h10V99h10v-9h16v25h20V92h18v48H0z"/>
  ${landmarks[place.key] || ""}
  <path fill="#99c4e7" d="m156 22 4-.5 4-5h1l-1 5 5-.5 2-2-1 4-7 1-3 4h-1l1-4-4-.5z"/>
</svg>`;

function guide(world, flight) {
  const { transit, walking, room, watercraft, tower } = world.dataset;
  if (tower !== undefined) return ["Tower walk", [
    ["Walk around", "A D", "Hold an arrow"],
    ["Walk faster", "Shift", "Keep holding"],
    ["Lean over the edge", "Space", "Lean out"],
    ["Look around", "Drag", "Drag"],
    ["Zoom", "+ -", "Pinch"],
    ["Switch camera", "C", "Camera"],
    ["Take a photo", "P", "Photo button"],
    ["Place names", "L", "Names button"],
    ["Return to street", "J", "Street"],
  ]];
  if (watercraft) return [watercraft === "ski" ? "Jet ski" : "Island ferry", [
    ["Power / reverse", "W S", "Stick up / down"],
    ["Steer", "A D", "Stick left / right"],
    ["Stop", "Space", "Stop"],
    ["Hold power", "R", "Cruise"],
    ["Switch camera", "C", "Camera"],
    ["Reset at dock", "X", "Reset"],
    ["Return to street", "U", "Street"],
  ]];
  if (transit) {
    const metro = transit === "metro";
    return [metro ? "Subway" : "Streetcar", [
      [metro ? "Choose station" : "Choose line", "Ticket", "Tap ticket"],
      [metro ? "Board or exit" : "Switch camera", "C", metro ? "Train / Platform" : "View"],
      ["Look around", "Drag", "Drag"],
      ["Return to street", "Esc", "Street"],
    ]];
  }
  if (flight) return ["Flight", [
    ["Throttle", "W S", "Fly up / down"],
    ["Bank", "A D", "Fly left / right"],
    ["Pitch", "↑ ↓", "Climb / Descend"],
    ["Rudder", ", .", "Coordinated turns"],
    ["Level wings", "V", "Auto-level"],
    ["Brake / glide", "Space", "Brake"],
    ["Practice landing", "L", "Land"],
    ["Flight speed", "[ ]", "Tap multiplier"],
    ["Switch camera", "C", "Camera"],
    ["Open chart", "M", "Tap map"],
    ["Return to street", "F", "Street"],
  ]];
  const foot = walking === "true";
  const stick = foot ? "Walk" : "Drive";
  const menu = world.querySelector(".quick-menu")?.offsetWidth;
  const viaMenu = menu ? "Menu › " : "";
  const placeAction = world.querySelector(".place-go:not([hidden]):enabled span")?.textContent;
  const rows = [
    [foot ? "Move" : "Gas / reverse", "W S", stick + " up / down"],
    [foot ? "Turn" : "Steer", "A D", stick + " left / right"],
  ];
  if (!foot) rows.push(
    ["Slow / stop", "S", "Brake"],
    ["Handbrake", "Space", "Slide"],
    ["Switch camera", "C", viaMenu + "Camera"],
  );
  else {
    rows.push(["Run forward", "Shift + W", "Hold Run + walk"], ["Switch camera", "C", "Camera"]);
    if (!room) rows.push(["Greet someone nearby", "Q", "Say hello"]);
  }
  if (foot || !menu) rows.push(["Look around", "Drag", "Drag"]);
  if (!room || room === "garage") {
    rows.push([foot ? "Enter nearby car" : "Exit when stopped", "E", viaMenu + (foot ? "Get in" : "Get out")]);
  }
  if (foot && placeAction) rows.push([placeAction, "J", "Tap prompt"]);
  if (room) rows.push(["Return to street", "Esc", room === "island" ? "Return ferry" : "Street"]);
  else rows.push(["Open map", "M", "Tap map"]);
  if (world.querySelector('.voice:is([data-voice="open"], [data-voice="closed"])')) {
    rows.push(["Microphone", ".", "Tap microphone"]);
  }
  if (menu) rows.push(["Open menu", "/", "Tap top left"]);
  return [foot ? "Walking" : "Driving", rows];
}

function showGuide(dialog, world, flight) {
  const [mode, rows] = guide(world, flight);
  const touch = matchMedia("(pointer: coarse)").matches;
  dialog.querySelector(".pause-guide h3").textContent = mode + " controls";
  const list = dialog.querySelector(".pause-guide dl");
  list.replaceChildren();
  for (const [action, keys, gesture] of rows) {
    const title = document.createElement("dt");
    title.textContent = action;
    const value = document.createElement("dd");
    if (touch || keys === "Drag" || keys === "Ticket") value.textContent = touch ? gesture : keys;
    else for (const text of keys.split(" ")) {
      const key = document.createElement("kbd");
      key.textContent = text;
      value.append(key);
    }
    list.append(title, value);
  }
}

// keep the drive alive while the account window handles email or google sign-in.
function offerSave(dialog, signal) {
  const exit = dialog.querySelector(".pause-exit");
  exit.insertAdjacentHTML("beforebegin", `
    <button type="button" class="pause-save" aria-describedby="pause-save-note">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v6h8V3M7 21v-7h10v7"/></svg>
      Sign in to save progress
    </button>
    <p id="pause-save-note" role="status"></p>`);
  const save = dialog.querySelector(".pause-save");
  const note = dialog.querySelector("#pause-save-note");
  const start = new URLSearchParams(location.search).get("start");
  const next = location.pathname + (start && !worldBase ? "?start=" + encodeURIComponent(start) : "");
  const url = "/account/?next=" + encodeURIComponent(next) + "&signin=1&resume=1";
  let login;
  function reset() {
    login = null;
    note.textContent = "Saving on this device restarts your drive. Leaving without saving clears guest progress.";
  }
  reset();
  dialog.addEventListener("close", reset);
  save.onclick = () => {
    if (login && !login.closed) return login.focus();
    login = window.open(url, "_blank", "popup,width=640,height=780");
    note.textContent = login ? "Finish signing in, then return here to save." : "Allow pop-ups to sign in. Your drive is still here.";
  };
  window.addEventListener("message", async event => {
    if (!login || event.origin !== location.origin || event.source !== login || event.data !== "six-signed-in") return;
    const account = login;
    account.close();
    note.textContent = "Saving progress…";
    try {
      // the window signals completion. only the server identifies the driver.
      const response = await fetch("/api/driver", { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error();
      const { number } = await response.json();
      if (login !== account || !dialog.open) return;
      saveGuestProgress(number);
      location.reload();
    } catch {
      if (login !== account) return;
      login = null;
      note.textContent = "Couldn’t save. Check your connection and browser storage, then try again before leaving.";
    }
  }, { signal });
}

export function pauseMenu(world, view, { signal, focus, ready, info, change, handling }) {
  const button = document.createElement("button");
  button.className = "pause-game";
  button.type = "button";
  button.title = "Pause (Esc or Shift+P)";
  button.setAttribute("aria-label", "Pause game");
  // exact dispatches aria-keyshortcuts globally. escape must reach open panels first.
  button.setAttribute("aria-keyshortcuts", "Shift+P");
  button.setAttribute("aria-haspopup", "dialog");
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14m8-14v14" stroke-width="4"/></svg>';
  view.querySelector(".tools").append(button);

  const dialog = document.createElement("dialog");
  dialog.className = "game-pause";
  dialog.setAttribute("aria-labelledby", "pause-heading");
  dialog.innerHTML = `
    <header>
      ${skyline}
      <div class="pause-city"></div>
      <h2 id="pause-heading">Paused</h2>
      <p class="pause-location"></p>
    </header>
    <div class="pause-actions">
      <p class="pause-online" hidden>Other drivers keep playing. You’re hidden until you resume.</p>
      <button type="button" class="pause-resume" autofocus>
        <svg viewBox="0 0 24 24"><path fill="currentColor" d="M7 4.5v15l12-7.5z"/></svg>
        Resume <kbd>Esc</kbd>
      </button>
      <button type="button" class="pause-restart">
        <svg viewBox="0 0 24 24"><path d="M4 4v6h6M4 10a8 8 0 1 1 1 7"/></svg>
        <span></span>
      </button>
      <a class="pause-exit" href="${worldBase ? "https://opencitystreets.com/" : hosted ? "/" : "https://playthe6ix.com/"}">
        <svg viewBox="0 0 24 24"><path d="M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5"/></svg>
        Exit to main menu
      </a>
      <section class="pause-handling" hidden aria-label="Flight handling">
        <h3>Flight handling</h3>
        <div class="handling-row">
          <span>Response</span>
          <div class="handling-group" role="group" aria-label="Turn response">
            <button type="button" data-response="gentle">Gentle</button>
            <button type="button" data-response="standard">Standard</button>
            <button type="button" data-response="quick">Quick</button>
          </div>
        </div>
        <div class="handling-row">
          <span>Auto-level<small></small></span>
          <button type="button" class="handling-toggle" aria-pressed="true"></button>
        </div>
      </section>
    </div>
    <section class="pause-guide">
      <h3></h3>
      <dl></dl>
    </section>
    <section class="pause-confirm" hidden aria-labelledby="pause-question">
      <h3 id="pause-question"></h3>
      <p id="pause-consequence"></p>
      <button type="button" class="pause-cancel" aria-describedby="pause-question pause-consequence">Cancel <kbd>Esc</kbd></button>
      <button type="button" class="pause-accept"></button>
    </section>`;
  const find = selector => dialog.querySelector(selector);
  const restart = find(".pause-restart");
  const actions = find(".pause-actions");
  const handlingBox = find(".pause-handling");
  const responseButtons = [...dialog.querySelectorAll("[data-response]")];
  const levelToggle = find(".handling-toggle");
  const levelHint = handlingBox.querySelector("small");
  const confirmation = find(".pause-confirm");
  const accept = find(".pause-accept");
  const cancel = find(".pause-cancel");
  find(".pause-city").textContent = place.city;
  if (guest) offerSave(dialog, signal);
  document.body.append(dialog);
  function syncHandling() {
    if (!handling) return;
    const current = handling.read();
    for (const choice of responseButtons) {
      choice.setAttribute("aria-pressed", String(choice.dataset.response === current.response));
    }
    levelToggle.setAttribute("aria-pressed", String(current.autoLevel));
    levelToggle.textContent = current.autoLevel ? "On" : "Hold";
    levelHint.textContent = current.autoLevel ? "Release levels wings" : "Holds bank · V levels";
  }
  for (const choice of responseButtons) {
    choice.onclick = () => {
      handling?.write({ response: choice.dataset.response });
      syncHandling();
    };
  }
  levelToggle.onclick = () => {
    const current = handling?.read();
    if (!current) return;
    handling.write({ autoLevel: !current.autoLevel });
    syncHandling();
  };
  view.addEventListener("drive-solo", () => {
    find(".pause-online").hidden = true;
  }, { signal });

  function open() {
    if (!ready() || document.querySelector("dialog[open]")) return;
    const state = info();
    showGuide(dialog, world, state.flight);
    actions.hidden = false;
    confirmation.hidden = true;
    find(".pause-location").textContent = state.location || place.district;
    find(".pause-online").hidden = !state.online;
    handlingBox.hidden = !state.flight || !handling;
    if (!handlingBox.hidden) syncHandling();
    restart.hidden = !state.canRestart;
    restart.querySelector("span").textContent = state.flight ? "Reset flight" : "Restart drive";
    find("#pause-question").textContent = state.flight ? "Reset flight?" : "Restart drive?";
    find("#pause-consequence").textContent = state.flight
      ? "Return to the runway and start this flight over."
      : "Return to the starting point and end your current run.";
    accept.textContent = state.flight ? "Reset flight" : "Restart drive";
    change(true);
    dialog.showModal();
  }
  function resume() {
    if (!dialog.open) return;
    dialog.close();
    change(false);
    focus();
  }
  button.onclick = open;
  // browsers skip click on a second finger while the driving stick is held.
  button.onpointerdown = event => {
    if (event.pointerType === "touch" && !event.isPrimary) {
      event.preventDefault();
      open();
    }
  };
  find(".pause-resume").onclick = resume;
  restart.onclick = () => {
    actions.hidden = true;
    confirmation.hidden = false;
    cancel.focus();
  };
  cancel.onclick = () => {
    confirmation.hidden = true;
    actions.hidden = false;
    restart.focus();
  };
  accept.onclick = () => {
    if (!info().canRestart) return cancel.click();
    const control = info().flight ? "relaunch" : "restart";
    resume();
    world.querySelector('[data-testid="' + control + '"]').click();
  };
  function back() {
    if (!confirmation.hidden) cancel.click();
    else resume();
  }
  dialog.oncancel = event => {
    event.preventDefault();
    back();
  };
  dialog.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const panel = confirmation.hidden ? actions : confirmation;
    const choices = [...panel.querySelectorAll("button, a")].filter(el => !el.closest("[hidden]"));
    const current = choices.indexOf(document.activeElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    choices[(current + step + choices.length) % choices.length].focus();
  };
  // capture shift+p before exact can interpret p as a flight to pearson.
  window.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const shortcut = event.code === "Pause" || (event.shiftKey && event.code === "KeyP");
    if (!shortcut && !(dialog.open && event.key === "Escape")) return;
    if (!dialog.open && !world.contains(event.target) && event.target !== document.body) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) {
      if (!dialog.open) open();
      else if (shortcut) resume();
      else back();
    }
  }, { signal, capture: true });
  signal.addEventListener("abort", () => dialog.remove(), { once: true });
  return open;
}
