import { characters } from "./vehicle-options.js";
import { characterFiles } from "./character-files.js";
import { packs } from "./character-packs.js";

const arrow = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v10M6 8l4 4 4-4M3 13v4h14v-4"/></svg>';
const bin = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M8 3h4M5 5l1 12h8l1-12M8 8v6M12 8v6"/></svg>';

export function characterPicker(panel, { signal: lifetime, select, busy }) {
  const list = panel.querySelector(".character-list");
  const notice = panel.querySelector(".pack-status");
  let pending, current, message = "";
  const rows = characters.map((car) => {
    const row = document.createElement("div");
    row.className = "pack-row";
    const src = new URL(`characters/${car.id}.webp`, import.meta.url);
    row.innerHTML = `
      <button type="button" data-character="${car.id}">
        <img alt="" width="78" height="52">
        <span><strong>${car.name}</strong><small>${car.role}</small></span>
        <span class="pack-action"></span>
      </button>
      <button type="button" data-remove="${car.id}" aria-label="Remove ${car.name}" title="Remove ${car.name}" hidden>${bin}</button>`;
    list.append(row);
    const button = row.querySelector("[data-character]");
    const remove = row.querySelector("[data-remove]");
    const action = row.querySelector(".pack-action");
    const bytes = characterFiles[car.id].size;
    const downloadSize = bytes >= 1_000_000 ? (bytes / 1_000_000).toFixed(1) + " MB" : Math.ceil(bytes / 1000) + " KB";
    let status = "available";
    function paint() {
      const active = current === car;
      const loading = pending?.car === car;
      const ready = status !== "available";
      button.setAttribute("aria-pressed", String(active));
      button.setAttribute("aria-busy", String(loading));
      remove.hidden = !ready || loading;
      remove.disabled = !!pending;
      if (loading) action.textContent = pending.label;
      else if (ready) action.textContent = active ? "Selected" : "Ready";
      else action.innerHTML = `${arrow}${downloadSize}`;
      button.setAttribute("aria-label", `${car.name}, ${car.role}, ${ready || loading ? action.textContent : "download " + downloadSize}`);
    }
    async function refresh() {
      const img = row.querySelector("img");
      if (!img.hasAttribute("src")) img.src = src.href;
      status = await packs.status(car.id);
      paint();
    }
    button.onclick = () => run(car, false);
    remove.onclick = () => run(car, true);
    return { car, paint, refresh, get status() { return status; } };
  });

  function display(active = current) {
    current = active;
    for (const row of rows) row.paint();
    const temporary = rows.some(row => row.car === active && row.status === "session");
    notice.textContent = message || (temporary ? "Ready for this session. Storage unavailable."
      : active ? active.name + " is ready to drive." : "Choose a character to download and drive.");
    busy(!!pending);
  }

  function cancel() {
    pending?.controller.abort();
    pending = undefined;
    message = "";
    busy(false);
  }
  lifetime.addEventListener("abort", cancel, { once: true });

  async function run(car, removing) {
    if (pending?.car === car) return;
    cancel();
    const controller = new AbortController();
    const { signal } = controller;
    const row = rows.find(item => item.car === car);
    pending = { car, controller, label: removing ? "Removing" : "Loading" };
    message = removing ? "Removing " + car.name + "…" : "Getting " + car.name + " ready…";
    display();
    try {
      if (removing) {
        await packs.remove(car.id);
        if (!lifetime.aborted && current === car) select(null);
      } else {
        await packs.load(car.id, { install: true, signal });
      }
      if (signal.aborted) return;
      await row.refresh();
      if (signal.aborted) return;
      message = removing ? car.name + " removed from this device." : "";
      if (!removing) select(car);
    } catch {
      if (signal.aborted) return;
      message = removing ? "Couldn’t remove " + car.name + ". Try again."
        : "Couldn’t load " + car.name + ". Select again to retry.";
    } finally {
      if (!signal.aborted) {
        pending = undefined;
        display();
      }
    }
  }
  return {
    open(active) {
      display(active);
      for (const row of rows) row.refresh();
    },
    display,
    cancel,
  };
}
