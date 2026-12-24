import * as T from "./three.js";
import { mobile } from "./mobile.js";

async function asset(name, signal) {
  const response = await fetch(new URL(name, import.meta.url), { signal });
  if (!response.ok) throw Error(name + " unavailable");
  return response;
}

async function tile(index, signal) {
  const response = await asset(`region-${index}${mobile ? "-mobile" : ""}.webp`, signal);
  const url = URL.createObjectURL(await response.blob());
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function flightModels() {
  const [{ createAircraft }, { createLiveAir }] = await Promise.all([
    import("./aircraft.js"), import("./live-air.js"),
  ]);
  return { createAircraft, createLiveAir };
}

async function toronto(signal) {
  const json = name => asset(name, signal).then(response => response.json());
  const [airports, data, models, { createAirfield }, { createAirTraffic }] = await Promise.all([
    json("airports.json"), json("region.json"), flightModels(), import("./airfield.js"), import("./air-traffic.js"),
  ]);
  return { region: { ...data, airports }, ...models, createAirfield, createAirTraffic };
}

// the land of toronto and its two airports. a flight and the island bring them.
export function torontoAir({ attach, releaseChart }) {
  let region, eviction;
  const shown = () => Boolean(region?.tiles[0].image);
  function keep() {
    clearTimeout(eviction);
    eviction = null;
  }
  function release() {
    keep();
    releaseChart();
    // keep the airport layout and hidden meshes for later visits, but drop
    // both gpu copies and the decoded images that back the map.
    for (const map of region.tiles) {
      map.dispose();
      map.image = null;
    }
  }
  return {
    patience: 20000,
    words: (why) => why === "island"
      ? ["Crossing to Centre Island", "Loading the harbour and islands…"]
      : ["Preparing your flight", "Loading Toronto and both airports…"],
    here() {
      keep();
      return shown();
    },
    // allow quick trips back to the runway without a second decode.
    rest() {
      if (shown() && !eviction) eviction = setTimeout(release, 15000);
    },
    async load(signal) {
      const [first, west, east] = await Promise.all([region ? null : toronto(signal), tile(0, signal), tile(1, signal)]);
      signal.throwIfAborted();
      if (first) {
        first.region.tiles = [new T.CanvasTexture(west), new T.CanvasTexture(east)];
        attach(first);
        region = first.region;
      } else {
        for (const [index, image] of [west, east].entries()) {
          region.tiles[index].image = image;
          region.tiles[index].needsUpdate = true;
        }
      }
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

  function close() {
    request?.abort();
    request = null;
    dialog.close();
    dialog.remove();
    dialog = null;
    pause(false);
  }

  function cancel() {
    returning = asked !== "atlas";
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
      await Promise.race([scenery.load(attempt.signal), cancelled]);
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

  // why somebody needs it: "flight", "island", "outside" of the district or the "atlas". without a reason the
  // player is on the street again, and only the atlas is wanted there.
  return (why) => {
    if (!why) {
      returning = false;
      if (dialog && asked !== "atlas") close();
      scenery.rest();
      return true;
    }
    if (returning || dialog) return false;
    if (scenery.here()) return true;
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
