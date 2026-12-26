import { mapCamera, mapGestures, drawRoadPin } from "./map-camera.js";
import { flightBounds } from "./flight-deck.js";
import { place } from "./location.js";

function distance(m) {
  return m < 1000 ? Math.round(m) + " m" : (m / 1000).toFixed(m < 10000 ? 1 : 0) + " km";
}

export function mapExplorer(
  view,
  map,
  { signal, schedule, available, bounds, localArrival, position, location, select, craft, route, teleport, courses },
) {
  const canvas = map.querySelector("canvas");
  const tools = document.createElement("div");
  tools.className = "map-tools";
  tools.hidden = true;
  tools.innerHTML = `
    <button type="button" data-map="region"><svg viewBox="0 0 24 24"><path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17"/></svg><span></span></button>
    <div class="map-zoom">
      <button type="button" data-map="in" title="Zoom in (+)" aria-label="Zoom in"><svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg></button>
      <button type="button" data-map="out" title="Zoom out (-)" aria-label="Zoom out"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
      <button type="button" data-map="fit" title="Fit map" aria-label="Fit map"><svg viewBox="0 0 24 24"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg></button>
      <button type="button" data-map="here" title="Find my position" aria-label="Find my position"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg></button>
    </div>
    <div class="map-selection" hidden>
      <div role="status"><strong></strong><small></small></div>
      <button type="button" data-map="route">Route</button>
      <button type="button" data-map="teleport">Teleport</button>
      <button type="button" data-map="close" aria-label="Clear pin"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    </div>`;
  view.append(tools);
  const action = (name) => tools.querySelector('[data-map="' + name + '"]');
  const card = tools.querySelector(".map-selection");
  const chart = mapCamera(flightBounds, schedule);
  // the map of the land around the city may come later.
  let region, pickRoad = localArrival;
  let ground = mapCamera(bounds, schedule), camera = ground,
    pin,
    airborne = false,
    revision = 0,
    asked = 0,
    labels = [];

  function resize() {
    if (tools.hidden) return;
    const rect = canvas.getBoundingClientRect(),
      parent = view.getBoundingClientRect();
    Object.assign(tools.style, {
      left: rect.left - parent.left + "px",
      top: rect.top - parent.top + "px",
      width: rect.width + "px",
      height: rect.height + "px",
    });
    camera.resize(canvas.clientWidth, canvas.clientHeight);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });

  function clear() {
    asked++;
    if (!pin) return;
    pin = null;
    card.hidden = true;
    revision++;
    schedule();
  }
  function fit() {
    clear();
    camera.fit(airborne ? flightBounds : bounds);
  }
  // the part of the city that has something to do: the player and the starts of the events, or one whole course.
  // "fit map" still shows all of the city.
  function frame(course) {
    if (tools.hidden || airborne) return;
    const player = position(), points = (course ? course.route.points : courses().map(({ grid }) => [grid.x, grid.z])).concat([[player.x, player.z]]);
    const down = points.map(([x]) => x), along = points.map(([, z]) => z);
    clear();
    camera.frame([Math.min(...down), Math.min(...along), Math.max(...down), Math.max(...along)], bounds);
  }
  function toggle(open, flying, course) {
    tools.hidden = !open;
    clear();
    if (!open) return;
    airborne = flying;
    camera = airborne ? chart : ground;
    action("region").hidden = !region && !flying;
    action("region").querySelector("span").textContent = flying
      ? "Toronto streets"
      : place.city === "Beirut"
        ? "All Lebanon"
        : "All " + place.city;
    resize();
    fit();
    frame(course);
  }
  async function choose(point, title, site) {
    const [n, e, s, w] = region?.bounds ?? bounds;
    const inside = (p) => p.x >= n && p.z >= e && p.x <= s && p.z <= w;
    const turn = ++asked, answer = inside(point) ? pickRoad(point) : null;
    // the pin does not wait for streets that are not here yet.
    if (answer instanceof Promise) show(point, null, title, site, true);
    const road = await answer;
    if (turn === asked) show(point, road && inside(road) ? road : null, title, site);
  }
  function show(point, road, title, site, looking = false) {
    const target = road ?? point;
    const player = position();
    const meters = Math.hypot(player.x - target.x, player.z - target.z);
    const enabled = available();
    pin = { target, road, site, name: title || road?.name || "Waypoint" };
    card.querySelector("strong").textContent = title || road?.name || (looking ? "Finding a road" : "No road nearby");
    card.querySelector("small").textContent = !enabled
      ? "Travel unavailable right now"
      : looking
        ? "Loading the streets here"
      : !road
        ? "Zoom in and pick a clear road"
        : (title && title !== road.name ? road.name + " · " : "") + distance(meters) + " away";
    action("route").hidden = airborne;
    action("route").disabled = !enabled || (!road && !title);
    action("teleport").disabled = !enabled || !road;
    card.hidden = false;
    // keep the arrival tip above the card when tapping near the bottom edge.
    const x = camera.X(target.z),
      y = camera.Y(target.x);
    const du = Math.max(20, Math.min(canvas.clientWidth - 20, x)) - x;
    const dv = Math.max(42, Math.min(card.offsetTop - 12, y)) - y;
    if (du || dv) camera.move(1, undefined, undefined, du, dv);
    revision++;
    schedule();
  }
  mapGestures(canvas, {
    signal,
    enabled: () => !tools.hidden,
    move: (...args) => camera.move(...args),
    pick(u, v, e) {
      const goal = airborne ? null : location(e.clientX, e.clientY);
      if (goal?.event) {
        clear();
        select(goal.event);
        return;
      }
      if (goal?.craft) {
        clear();
        craft();
        return;
      }
      if (goal && goal.name !== "Waypoint") return choose({ x: goal.point[0], z: goal.point[1] }, goal.name, goal.site);
      const town = labels.find((l) => Math.abs(l.u - u) < l.half && Math.abs(l.v - v) < 12);
      if (town) {
        clear();
        return camera.center(town.x, town.z, Math.max(0.24, camera.scale * 2));
      }
      choose(camera.point(u, v));
    },
  });
  view.addEventListener(
    "click",
    (e) => {
      if (e.target.closest(".series-panel")) clear();
      const op = e.target.closest("[data-map]")?.dataset.map;
      if (!op || tools.hidden) return;
      if (op === "close") clear();
      if (op === "fit") fit();
      if (op === "region") {
        clear();
        camera.fit(airborne ? bounds : region.bounds);
      }
      if (op === "in" || op === "out") camera.move(op === "in" ? 1.8 : 1 / 1.8);
      if (op === "here") {
        clear();
        const p = position();
        camera.center(p.x, p.z, Math.max(0.55, camera.scale));
      }
      if (op === "route" && pin) route(pin.target, pin.name);
      if (op === "teleport" && pin?.road) teleport(pin.site ? { ...pin.road, site: pin.site } : pin.road);
    },
    { signal },
  );

  function base(ctx, viewport, detail) {
    labels = [];
    if (!region) return;
    const { w, h, scale, X, Y } = viewport;
    const [n, e, s, wz] = bounds;
    if (detail && X(wz) <= 0 && X(e) >= w && Y(n) <= 0 && Y(s) >= h) return;
    region.drawBase(ctx, viewport);
    if (detail) return;
    ctx.save();
    ctx.font = "600 12px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#081523";
    ctx.lineWidth = 4;
    ctx.fillStyle = "#fff0cf";
    const player = position();
    for (const [name, x, z] of region.places) {
      const u = X(z),
        v = Y(x) - (Math.hypot(X(player.z) - u, Y(player.x) - Y(x)) < 32 ? 20 : 0);
      if (u < 0 || u > w || v < 16 || v > h - 14 || (u > w - 65 && v < 192) || (u < 150 && v < 62)) continue;
      const half = ctx.measureText(name).width / 2 + 6;
      if (
        u < half ||
        u > w - half ||
        labels.some((l) => Math.abs(l.u - u) < l.half + half && Math.abs(l.v - v) < 23)
      )
        continue;
      labels.push({ u, v, x, z, half });
      ctx.strokeText(name, u, v);
      ctx.fillText(name, u, v);
    }
    ctx.restore();
  }
  function paint(ctx) {
    if (!pin) return;
    drawRoadPin(ctx, camera.X(pin.target.z), camera.Y(pin.target.x), !!pin.road);
  }
  function key(e) {
    if (e.key === "Escape" && pin) clear();
    else if (["+", "=", "-"].includes(e.key)) camera.move(e.key === "-" ? 1 / 1.8 : 1.8);
    else return false;
    e.preventDefault();
    return true;
  }
  // the open map stays where it is, and reaches further from now on.
  function extend(land) {
    const wide = mapCamera(land.bounds, schedule), { x, z } = ground.point(canvas.clientWidth / 2, canvas.clientHeight / 2);
    region = land;
    pickRoad = land.pickRoad;
    wide.resize(canvas.clientWidth, canvas.clientHeight);
    wide.center(x, z, ground.scale);
    if (camera === ground) camera = wide;
    ground = wide;
    revision++;
    action("region").hidden = tools.hidden;
    schedule();
  }
  return {
    toggle,
    frame,
    extend,
    key,
    base,
    paint,
    get camera() {
      return camera;
    },
    get revision() {
      return revision + camera.revision;
    },
    get route() {
      return region?.route();
    },
  };
}
