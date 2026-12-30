import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { createPace } from "./pace.js";
import { sendInBands } from "./picture-memory.js";

async function asset(name, signal) {
  const response = await fetch(new URL(name, import.meta.url), { signal });
  if (!response.ok) throw Error(name + " unavailable");
  return response;
}

// the browser unpacks it beside the page.
async function tile(index, signal) {
  const response = await asset(`region-${index}${mobile ? "-mobile" : ""}.webp`, signal);
  return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

// what the card draws of a group.
export function drawn(root) {
  const list = [];
  root.traverse((node) => node.material && list.push(node));
  return list;
}

export async function flightModels() {
  const [{ createAircraft, prepareAircraft, createTrafficAircraft }, { createLiveAir }] = await Promise.all([
    import("./aircraft.js"), import("./live-air.js"),
  ]);
  const flown = { build: createTrafficAircraft, staged: " · simulated" };
  return { createAircraft, prepareAircraft, createLiveAir: (...place) => createLiveAir(...place, flown) };
}

async function toronto(signal) {
  const json = name => asset(name, signal).then(response => response.json());
  const [airports, data, models, { createAirfield }, { createAirTraffic }] = await Promise.all([
    json("airports.json"), json("region.json"), flightModels(), import("./airfield.js"), import("./air-traffic.js"),
  ]);
  return { region: { ...data, airports }, ...models, createAirfield, createAirTraffic };
}

// the land of toronto and its two airports. a flight and the island bring them. send(bytes, run) says when
// the card takes a part of a picture, attach(models, pace) builds the airports and prepares them, and
// chart(region, pictures) draws the map of a flight.
export function torontoAir({ signal, renderer, send, attach, chart, releaseChart }) {
  const tiles = [0, 1].map(() => Object.assign(new T.Texture(), { flipY: false }));
  let region, eviction, airports, shown = false;
  function keep() {
    clearTimeout(eviction);
    eviction = null;
  }
  function release() {
    keep();
    releaseChart();
    // the airports stay for later visits. the pictures of the land leave the card, and come back in bands.
    shown = false;
    for (const map of tiles) {
      map.dispose();
      map.image = null;
      map.version = 0;
    }
  }
  // the airports go on when somebody returns to the street meanwhile. after an error the next try begins again.
  const build = (models) => (airports ??= attach(models, Object.assign(createPace(signal), { hurry: true })).catch((error) => {
    airports = undefined;
    throw error;
  }));
  return {
    patience: 20000,
    words: (why) => why === "island"
      ? ["Crossing to Centre Island", "Loading the harbour and islands…"]
      : why === "arrival" ? ["Walking to the runway", "Loading the island airport…"]
      : why === "tower" ? ["Riding up the CN Tower", "Loading the city and the lake…"]
      : ["Preparing your flight", "Loading Toronto and both airports…"],
    here() {
      keep();
      return shown;
    },
    // allow quick trips back to the runway without a second decode.
    rest() {
      if (shown && !eviction) eviction = setTimeout(release, 15000);
    },
    async load(attempt) {
      const [models, ...pictures] = await Promise.all([
        airports ? null : toronto(attempt), tile(0, attempt), tile(1, attempt),
      ]);
      attempt.throwIfAborted();
      if (models) region = { ...models.region, tiles };
      chart(region, pictures);
      await Promise.all(pictures.map((picture, i) => sendInBands(renderer, send, tiles[i], picture)));
      await build(models && { ...models, region });
      shown = true;
    },
    dispose: keep,
  };
}

function loadingDialog([heading, message]) {
  const dialog = document.createElement("dialog");
  dialog.className = "aerial-loading";
  dialog.setAttribute("aria-labelledby", "aerial-heading");
  dialog.innerHTML = `
    <h2 id="aerial-heading">${heading}</h2>
    <p role="status">${message}</p>
    <progress aria-label="Loading scenery"></progress>
    <footer><button type="button" class="aerial-back">Back to street</button>
    <button type="button" class="aerial-retry" hidden>Try again</button></footer>`;
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

// scenery that the streets do without. all inputs, including a departure link, publish the same
// flight or island state. keep the street scene intact until the entire destination is ready.
//
// scenery loads it, see torontoAir and surroundings.js.
export function aerialScenery({ signal, pause, scenery, resume, leave }) {
  let dialog, request, asked;
  let returning = false;
  const fromStreet = () => asked === "atlas" || asked === "link";

  function close() {
    request?.abort();
    request = null;
    dialog.close();
    dialog.remove();
    dialog = null;
    pause(false);
  }

  function cancel() {
    returning = !fromStreet();
    close();
    leave(asked);
  }

  async function load() {
    const attempt = new AbortController();
    request = attempt;
    const message = dialog.querySelector("p");
    const progress = dialog.querySelector("progress");
    const retry = dialog.querySelector(".aerial-retry");
    // dynamic imports and image decoding cannot themselves be aborted.
    const cancelled = new Promise((_, reject) => {
      attempt.signal.onabort = () => reject(attempt.signal.reason);
    });
    const timeout = setTimeout(() => attempt.abort(), scenery.patience);
    try {
      await Promise.race([scenery.load(attempt.signal, asked), cancelled]);
      attempt.signal.throwIfAborted();
    } catch {
      if (request !== attempt) return;
      attempt.abort();
      message.textContent = "The scenery couldn’t load. Check your connection and try again.";
      progress.hidden = true;
      retry.hidden = false;
      retry.focus();
      retry.onclick = () => {
        retry.hidden = true;
        progress.hidden = false;
        message.textContent = "Loading scenery…";
        dialog.querySelector(".aerial-back").focus();
        load();
      };
      return;
    } finally {
      clearTimeout(timeout);
    }
    close();
    resume(asked);
  }

  signal.addEventListener("abort", () => {
    scenery.dispose();
    request?.abort();
    request = null;
    dialog?.remove();
  }, { once: true });

  // why somebody needs it: "flight", "arrival" of one to watch, "island", "tower", "outside" of the district, the "atlas" or the place of a shared "link". without
  // a reason the player is on the street again, and only the last two are wanted there.
  return (why) => {
    if (!why) {
      returning = false;
      if (dialog && !fromStreet()) close();
      scenery.rest();
      return true;
    }
    if (returning || dialog) return false;
    if (scenery.here(why)) return true;
    pause(true);
    asked = why;
    dialog = loadingDialog(scenery.words(why));
    dialog.querySelector(".aerial-back").onclick = cancel;
    dialog.oncancel = event => {
      event.preventDefault();
      cancel();
    };
    load();
    return false;
  };
}
