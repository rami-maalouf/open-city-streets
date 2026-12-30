import { directory } from "./directory.js";
import { chartLabels, chartMarks, destinations, drawDestinations } from "./chart.js";
import { carriageways } from "../carriageways.js";
import { through } from "./through.js";
import { buildExpressways, drawExpressways } from "./expressways.js";

const places = directory.places.map(([name, x, z]) => ({ name, x, z }));
const byName = new Map(places.map((p) => [p.name, p]));
const { bounds, shortcuts, placeViews, placeNotes, overviewLabels, credit } = directory;

export const gtaMap = {
  bounds,
  lanes: [...carriageways, ...through.map((road) => road.points)],
  directions: ["Gardiner E", "Gardiner W", ...through.map((road) => road.label)],
  buildExpressways,
  drawExpressways,
  load: (options) => import("./map.js").then(({ load }) => load(options)),
  planner,
};

// the same camera and event board stay mounted while the driving survey loads.
function planner(view, { camera, signal, position, available, loadRegion, route, repaint, select, clearPin, distance }) {
  const panel = view.querySelector(".series-panel");
  panel.setAttribute("aria-label", "Greater Toronto map");
  const heading = panel.querySelector("header h2");
  const title = document.createElement("h2");
  title.className = "trip-title";
  title.innerHTML = '<button type="button" data-do="events" aria-label="Back to city events" title="Back to city events">‹</button>Destination';
  title.querySelector("button").addEventListener("click", reset, { signal });
  heading.after(title);
  const section = document.createElement("section");
  section.className = "trip-planner";
  section.innerHTML = `
    <select aria-label="Destination"><option value="">Find a destination</option></select>
    <div class="journey-shortcuts"></div>
    <div class="trip-status" role="status" hidden><span></span><button type="button" data-do="retry" hidden>Retry</button></div>
    <div class="trip-guide" hidden><span></span><button type="button" data-do="cancel">Cancel route</button></div>
    <div class="trip-destination" hidden>
      <strong></strong><small></small>
      <div class="trip-actions">
        <button type="button" data-do="route">Route</button>
        <button type="button" data-do="trial">Time trial</button>
        <button type="button" data-do="drive">Drive here</button>
      </div>
      <div class="journey-note"><b></b><p></p></div>
    </div>`;
  panel.querySelector("header").after(section);
  const el = (q) => section.querySelector(q);
  const choice = el("select"), buttons = el(".journey-shortcuts");
  const details = el(".trip-destination"), note = el(".journey-note");
  const status = el(".trip-status"), guide = el(".trip-guide");
  for (const { name } of places) choice.add(new Option(name, name));
  for (const [name, label] of shortcuts) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.dataset.place = name;
    buttons.append(button);
  }

  let selected, access, region, loading, overview, landscape, pendingZoom, hits = [], marks = [];
  function actions() {
    access = selected && region?.access(selected);
    for (const b of section.querySelectorAll(".trip-actions button"))
      b.disabled = !access || !available() || (b.dataset.do === "trial" && position().walking);
  }
  function focusPlace({ name, x, z }) {
    const area = placeViews[name];
    if (area) camera.fit(area);
    else camera.center(x, z, 0.26);
  }
  function choose(point) {
    if (point) {
      clearPin();
      select(null);
    }
    selected = point;
    pendingZoom = undefined;
    choice.value = point?.name ?? "";
    for (const b of buttons.children) b.setAttribute("aria-pressed", String(b.dataset.place === point?.name));
    panel.toggleAttribute("data-destination", !!point);
    details.hidden = !point;
    if (point) {
      const { name, x, z } = point, p = position();
      // keep the overview legible until there are streets to zoom into.
      if (region) focusPlace(point);
      else {
        camera.fit();
        pendingZoom = camera.revision;
      }
      details.querySelector("strong").textContent = name;
      details.querySelector("small").textContent = distance(Math.hypot(x - p.x, z - p.z)) + " away";
      const hint = placeNotes[name];
      note.hidden = !hint;
      if (hint) {
        note.querySelector("b").textContent = hint[0];
        note.querySelector("p").textContent = hint[1];
      }
      details.scrollTop = 0;
    }
    actions();
    repaint();
  }
  function reset() {
    if (selected) choose(null);
  }
  function showPin(card) {
    panel.toggleAttribute("data-destination", !!card || !!selected);
    if (card && card.parentElement !== section) section.append(card);
  }
  function report(text, active) {
    guide.hidden = !active;
    guide.querySelector("span").textContent = text;
  }
  function attach(map) {
    region = map;
    status.hidden = true;
    // a pan, pinch or explicit fit made during the download takes priority.
    if (selected && pendingZoom === camera.revision) focusPlace(selected);
    pendingZoom = undefined;
    actions();
    repaint();
  }
  function prepare() {
    if (landscape === false) landscape = null;
    if (!overview) {
      overview = new Image();
      overview.onload = repaint;
      overview.onerror = () => { overview = null; };
      overview.src = new URL("overview.webp", import.meta.url);
    }
    if (region) return Promise.resolve(region);
    if (loading) return loading;
    status.hidden = false;
    status.querySelector("span").textContent = "Loading regional streets…";
    el("[data-do=retry]").hidden = true;
    loading = loadRegion().catch(() => {
      if (signal.aborted) return;
      status.querySelector("span").textContent = "Regional streets unavailable";
      el("[data-do=retry]").hidden = false;
    }).finally(() => { loading = null; });
    return loading;
  }
  choice.addEventListener("change", () => {
    choose(byName.get(choice.value));
    view.querySelector(".atlas").focus({ preventScroll: true });
  }, { signal });
  section.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    const { place, do: op } = button.dataset;
    if (place) return choose(byName.get(place));
    if (op === "retry") return prepare();
    if (op === "cancel") return region.clear();
    if (!selected || !access || !available()) return;
    if (op === "drive") region.drive(selected, access);
    if (op === "route" || op === "trial") route(access, selected.name, op === "trial");
  }, { signal });

  function base(ctx, viewport, detail, covered, waypoint) {
    const { X, Y, scale } = viewport;
    const active = selected ?? byName.get(region?.route()?.name);
    const player = position(), px = X(player.z);
    const pins = [];
    // a dropped pin rises 32 pixels above its point. reserve both rows
    // for the town names, street labels and highway signs.
    if (waypoint) {
      const x = X(waypoint.z), y = Y(waypoint.x);
      for (const offset of [8, 24]) pins.push({ start: x - 15, end: x + 15, y: y - offset });
    }
    const layer = { ...viewport, pins, district: detail && region?.core };
    hits = destinations(ctx, layer, places, active, player, overviewLabels, detail);
    pins.push(...hits, { start: px - 15, end: px + 15, y: Y(player.x) });
    marks = chartMarks(ctx, layer, region?.shields);
    pins.push(...marks);
    if (!covered) {
      // optional finer outlines never hold up travel. retry on the next open.
      if (region && scale >= 0.017 && landscape == null)
        landscape = region.parks().then(repaint).catch(() => { landscape = false; });
      const opacity = region ? Math.min(1, Math.max(0, (0.018 - scale) / 0.004)) : 1;
      if (!overview?.naturalWidth || opacity < 1) region?.drawBase(ctx, layer);
      if (overview?.naturalWidth && opacity > 0) {
        const [n, e, s, w] = bounds;
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(overview, X(w), Y(n), (w - e) * scale, (s - n) * scale);
        ctx.restore();
      }
    }
    return pins;
  }
  function pick(u, v) {
    const hit = hits.find(({ start, end, y }) => start - 4 < u && u < end + 4 && Math.abs(y - v) < 13);
    if (hit) choose(hit.pin);
    return !!hit;
  }
  return {
    attach, prepare, report, base, pick, reset, showPin,
    paint(ctx, viewport) {
      chartLabels(ctx, marks);
      drawDestinations(ctx, viewport, hits, credit);
    },
    get selected() { return selected; },
  };
}
