import { airlineFor } from "./airlines.js";
import { mapCamera, mapGestures, drawRoadPin } from "./map-camera.js";
import { startTrial } from "./trial.js";
import { progress as records } from "./progress.js";
import { say } from "./words.js";

// road vertices are decimetre coordinates. matching the full pair keeps crossings
// separate unless a shared point actually exists on both carriageways.
const metres = (n) => (n >= 1000 ? (n / 1000).toFixed(n < 10000 ? 1 : 0) + " km" : Math.round(n) + " m");
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const yieldTask = () => globalThis.scheduler?.yield?.() ?? new Promise((resolve) => setTimeout(resolve, 0));

export async function roadNetwork(roads, signal, nearest) {
  let vertices = 0,
    arcs = 0;
  for (const r of roads) {
    // the country beyond the city has holes where nobody has been yet.
    if (!r) continue;
    vertices += r[4].length / 2;
    arcs += (r[4].length / 2 - 1) * (r[3] ? 1 : 2);
  }
  // compact adjacency lists allow a country to fit without a javascript object per edge.
  const head = new Uint32Array(vertices),
    x = new Float64Array(vertices),
    z = new Float64Array(vertices);
  const to = new Uint32Array(arcs + 1),
    link = new Uint32Array(arcs + 1),
    way = new Uint32Array(arcs + 1);
  const widths = new Float32Array(roads.length);
  // carry the lift of the chosen road through the search. the nearest
  // deck at a crossing might be the one a driver is passing underneath.
  let lifts;
  const ids = new Map();
  let count = 0,
    edge = 0,
    deadline = 0;
  function connect(a, b, r) {
    edge++;
    to[edge] = b;
    way[edge] = r;
    link[edge] = head[a];
    head[a] = edge;
  }
  for (const [r, road] of roads.entries()) {
    if (r % 512 === 0 && performance.now() >= deadline) {
      await yieldTask();
      if (signal.aborted) return;
      deadline = performance.now() + 5;
    }
    // the country beyond the city has holes where nobody has been yet.
    if (!road) continue;
    widths[r] = road[1];
    const [, , , one, p] = road;
    let prev;
    for (let j = 0; j < p.length; j += 2) {
      const key = Math.round(p[j] * 10) * 1e7 + Math.round(p[j + 1] * 10);
      let id = ids.get(key);
      if (id === undefined) {
        id = count++;
        ids.set(key, id);
        x[id] = p[j];
        z[id] = p[j + 1];
      }
      if (road[5]) {
        lifts ??= new Int16Array(vertices);
        lifts[id] = road[5][j / 2];
      }
      if (j && id !== prev) {
        connect(prev, id, r);
        if (!one) connect(id, prev, r);
      }
      prev = id;
    }
  }
  ids.clear();
  function closest(point) {
    let best = Infinity,
      node;
    for (let i = 0; i < count; i++) {
      const d = (x[i] - point.x) ** 2 + (z[i] - point.z) ** 2;
      if (d === 0) return i;
      if (d < best) {
        best = d;
        node = i;
      }
    }
    return node;
  }
  const distance = (a, b) => Math.sqrt((x[a] - x[b]) ** 2 + (z[a] - z[b]) ** 2);
  // the nearest vertex might be on the ramp overhead. split the actual
  // segment at the car and the pin, leaving the shared graph untouched.
  function anchor(point, departing) {
    const hit = nearest?.(point.x, point.z, point.heading);
    if (hit?.r == null) {
      const id = closest(point);
      return { nodes: [id], x: x[id], z: z[id] };
    }
    const { r, k, t } = hit;
    const [, , , one, p] = roads.at(r);
    const at = (j) => closest({ x: p[j], z: p[j + 1] });
    if (t <= 0 || t >= 1) {
      const id = at(t <= 0 ? k : k + 2);
      return { nodes: [id], x: x[id], z: z[id] };
    }
    const nodes = one ? [at(departing ? k + 2 : k)] : [at(k), at(k + 2)];
    return { ...hit, nodes, one };
  }
  const weight = (r) => (r == null ? 1 : 1 + Math.max(0, 9 - widths[r]) * 0.085);
  const gap = (id, p) => Math.hypot(x[id] - p.x, z[id] - p.z);
  function describe(points, rises, streets) {
    if (points.length < 2) return null;
    const remaining = new Float64Array(points.length);
    const turns = [];
    for (let i = points.length - 2; i >= 0; i--) {
      const [x, z] = points[i], [u, v] = points[i + 1];
      remaining[i] = remaining[i + 1] + Math.hypot(u - x, v - z);
      if (!i || streets[i - 1] === streets[i]) continue;
      const [a, b] = points[i - 1];
      const angle = Math.atan2(u - x, z - v) - Math.atan2(x - a, b - z);
      const delta = Math.atan2(Math.sin(angle), Math.cos(angle));
      if (Math.abs(delta) > 0.58) turns.push({ i, right: delta > 0, name: roads.at(streets[i])[0] });
    }
    return { points, rises, remaining, turns: turns.reverse(), index: 0, off: 0 };
  }
  // a* with a distance lower bound and a small preference for arterial roads.
  return async function route(start, end, cancelled) {
    if (!count) return null;
    const from = anchor(start, true), finish = anchor(end, false);
    if (from.x === finish.x && from.z === finish.z) return null;
    if (from.r != null && from.r === finish.r && from.k === finish.k && (!from.one || from.t < finish.t))
      return describe([[from.x, from.z], [finish.x, finish.z]], lifts && [from.rise, finish.rise], [from.r]);
    const cost = new Float64Array(count).fill(Infinity);
    const previous = new Uint32Array(count),
      street = new Uint32Array(count);
    const heap = [];
    function push(id, score) {
      let i = heap.length;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent].score <= score) break;
        heap[i] = heap[parent];
        i = parent;
      }
      heap[i] = { id, score };
    }
    function pop() {
      const node = heap[0],
        last = heap.pop();
      if (heap.length) {
        let i = 0;
        while (i * 2 + 1 < heap.length) {
          let child = i * 2 + 1;
          if (child + 1 < heap.length && heap[child + 1].score < heap[child].score) child++;
          if (heap[child].score >= last.score) break;
          heap[i] = heap[child];
          i = child;
        }
        heap[i] = last;
      }
      return node;
    }
    for (const id of from.nodes) {
      cost[id] = gap(id, from) * weight(from.r);
      previous[id] = count;
      push(id, cost[id] + gap(id, finish));
    }
    let goal, best = Infinity;
    let iteration = 0;
    while (heap.length) {
      if (!(iteration++ % 2048) && performance.now() >= deadline) {
        await yieldTask();
        if (cancelled()) return null;
        deadline = performance.now() + 5;
      }
      const { id, score } = pop();
      if (score >= best) break;
      if (score > cost[id] + gap(id, finish)) continue;
      if (finish.nodes.includes(id)) {
        const total = cost[id] + gap(id, finish) * weight(finish.r);
        if (total < best) {
          best = total;
          goal = id;
        }
      }
      for (let e = head[id]; e; e = link[e]) {
        const next = to[e];
        const value = cost[id] + distance(id, next) * weight(way[e]);
        if (value >= cost[next]) continue;
        cost[next] = value;
        previous[next] = id;
        street[next] = way[e];
        push(next, value + gap(next, finish));
      }
    }
    if (goal === undefined) return null;
    const nodes = [];
    for (let id = goal; id !== count; id = previous[id]) nodes.push(id);
    nodes.reverse();
    const points = nodes.map((n) => [x[n], z[n]]);
    const rises = lifts && nodes.map((id) => lifts[id] / 100);
    const streets = nodes.slice(1).map((id) => street[id]);
    if (from.r != null) {
      points.unshift([from.x, from.z]);
      rises?.unshift(from.rise);
      streets.unshift(from.r);
    }
    if (finish.r != null) {
      points.push([finish.x, finish.z]);
      rises?.push(finish.rise);
      streets.push(finish.r);
    }
    return describe(points, rises, streets);
  };
}

function progress(route, pose) {
  const { points, remaining } = route;
  let best = Infinity,
    left = remaining[route.index];
  const finish = Math.min(points.length - 1, route.index + 80);
  for (let i = Math.max(0, route.index - 12); i < finish; i++) {
    const [x, z] = points[i],
      dx = points[i + 1][0] - x,
      dz = points[i + 1][1] - z;
    const t = clamp(((pose.x - x) * dx + (pose.z - z) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = (pose.x - x - t * dx) ** 2 + (pose.z - z - t * dz) ** 2;
    if (d < best) {
      best = d;
      route.index = i;
      left = remaining[i] + t * (remaining[i + 1] - remaining[i]);
    }
  }
  return { left, error: Math.sqrt(best) };
}

// the map and the driving hud share one route, even while the map is closed.
export function createGuidance({
  roads, signal, read, nearest, along, known, cityKey, onRoute, dock, openMap, report, paint,
}) {
  const guide = dock.querySelector(".journey-guide"), stop = dock.querySelector(".journey-stop");
  let route, network, joined, serial = 0, loading = false;
  guide.addEventListener("click", openMap, { signal });
  stop.addEventListener("click", clear, { signal });

  function clear() {
    serial++;
    loading = false;
    if (route) onRoute([]);
    route = null;
    guide.hidden = stop.hidden = true;
    report("", false);
    paint();
  }
  function showGuide(primary, secondary) {
    if (guide.hidden) {
      report(primary, true);
      guide.hidden = stop.hidden = false;
    }
    const [a, b] = guide.children;
    say(a, primary);
    say(b, secondary);
  }
  async function navigate(target, destination, timed = false) {
    const ticket = ++serial;
    const cancelled = () => signal.aborted || serial !== ticket;
    loading = true;
    showGuide("Finding route", target.name);
    report("Finding a route to " + target.name, true);
    try {
      const from = read().pose;
      if (from) await along?.(from, destination);
      if (cancelled()) return;
      if (joined !== known()) [network, joined] = [roadNetwork(roads, signal, nearest), known()];
      const search = await network;
      if (cancelled()) return;
      const { pose, flight } = read();
      if (flight || !pose) return clear();
      const next = await search(pose, destination, cancelled);
      if (cancelled()) return;
      if (!next) {
        clear();
        const close = Math.hypot(pose.x - destination.x, pose.z - destination.z) < 45;
        const message = close ? "Already nearby" : "No connected route";
        report(message, true);
        showGuide(message, target.name);
        return;
      }
      if (timed && next.remaining[0] < 100) {
        clear();
        showGuide("Choose a longer run", "At least 100 m");
        return;
      }
      route = { ...next, name: target.name, target, destination };
      if (timed) route.trial = startTrial(cityKey, route, pose, records);
      onRoute(route.points, route.rises);
      showGuide(target.name, metres(route.remaining[0]) + " to go");
      report("Route to " + target.name, true);
      paint();
    } catch (error) {
      if (cancelled()) return;
      clear();
      joined = null;
      showGuide("No route available", target.name);
      console.error("Regional route", error);
    } finally {
      if (!cancelled()) loading = false;
    }
  }

  function update(pose, dt, flight, enabled) {
    if (dock.hidden === enabled) dock.hidden = !enabled;
    if (!route || loading || !enabled) return;
    if (flight) return clear();
    const { left, error } = progress(route, pose);
    const run = route.trial?.(pose, left, error, performance.now());
    if (run?.title) {
      clear();
      return showGuide(run.title, run.detail);
    }
    if (error > 60) {
      route.off += dt;
      if (run) {
        if (route.off <= 2) return showGuide("Off course", "Rejoin the route");
        clear();
        return showGuide("Run ended", "Off course");
      }
      if (route.off > 2) navigate(route.target, route.destination);
      return;
    }
    route.off = 0;
    if (!run && left < 24) return clear();
    const prefix = run ? run.timer + " · " : "";
    const turn = route.turns.find((t) => t.i > route.index);
    const distance = turn ? left - route.remaining[turn.i] : Infinity;
    if (distance < 800) {
      showGuide(
        prefix + (turn.right ? "Right" : "Left") + " in " + metres(distance),
        turn.name + " · " + metres(left),
      );
    } else showGuide(prefix + route.name, metres(left) + " to go");
  }
  return { clear, navigate, route: () => route, update };
}

export function createAtlas({
  data,
  view,
  dock,
  signal,
  travel,
  nearest,
  along,
  known,
  read,
  drawBase,
  pickRoad,
  onOpen,
  onRoute,
  available,
  cityKey,
  arrival = (p) => p,
}) {
  const { roads, airports, places, bounds } = data;
  const drivingOnly = !airports.length;
  const [north, east, south, west] = bounds;
  const airportsList = [];
  let strip = 0;
  for (const airport of airports) {
    const [x, z] = airport.access;
    airportsList.push({ x, z, name: airport.id, airport, strip });
    strip += airport.runways.length;
  }
  const towns = places
    .filter(
      ([name, x, z]) =>
        !airportsList.some(
          (pin) => pin.name === name || pin.airport.name === name || (x === pin.x && z === pin.z),
        ),
    )
    .map(([name, x, z]) => ({ name, x, z }));
  const islands = (data.flyovers ?? []).map(([name, x, z]) => ({ name, x, z, flyOnly: true }));
  const pins = [...airportsList, ...towns, ...islands];
  const panel = document.createElement("dialog");
  panel.className = "journey";
  panel.setAttribute("aria-label", "Regional map");
  panel.innerHTML = `
    <header><strong>Regional atlas</strong><span class="journey-help">Drag to explore · Select a place or drop a pin</span>
      <button type="button" data-do="close" aria-label="Close regional map">×</button></header>
    <div class="journey-map">
      <canvas aria-label="Regional map, north up"></canvas>
      <div class="journey-zoom">
        <button type="button" data-do="in" aria-label="Zoom in">+</button>
        <button type="button" data-do="out" aria-label="Zoom out">−</button>
        <button type="button" data-do="fit" aria-label="Fit region" title="Fit region"><svg viewBox="0 0 24 24"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg></button>
        <button type="button" data-do="here" aria-label="Find my position" title="Find my position"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg></button>
      </div>
      <div class="journey-credit">© OpenStreetMap · ESA WorldCover</div>
    </div>
    <section>
      <label class="journey-pick">Destination<select aria-label="Destination"></select></label>
      <div class="journey-info"><strong></strong><span></span></div>
      <div class="journey-road">
        <button type="button" data-do="route">Route</button>
        <button type="button" data-do="trial">Time trial</button>
        <button type="button" data-do="drive">Drive here</button>
        <button type="button" data-do="cruise">Fly over</button>
      </div>
      <div class="journey-air">
        <label>Runway<select aria-label="Runway"></select></label>
        <label><span class="journey-carrier">Aircraft</span><select aria-label="Aircraft"><option value="1">Jet</option><option value="0">Prop</option></select></label>
        <button type="button" data-do="fly">Fly</button>
        <button type="button" data-do="approach">Approach</button>
      </div>
      <div class="journey-status" role="status"></div>
      <button type="button" data-do="cancel" hidden>Clear route</button>
    </section>`;
  view.append(panel);
  const $ = (selector) => panel.querySelector(selector);
  const canvas = $("canvas"),
    ctx = canvas.getContext("2d");
  const [choice, runway, aircraft] = panel.querySelectorAll("select");
  const open = dock.querySelector(".journey-open");
  const action = (name) => $('[data-do="' + name + '"]');
  const air = $(".journey-air"),
    status = $(".journey-status");
  const world = view.parentElement;
  if (data.title) $("header strong").textContent = data.title;
  if (data.credit) $(".journey-credit").textContent = data.credit;
  action("cruise").hidden = drivingOnly;
  const shortcuts = new Map();
  if (data.shortcuts) {
    const row = document.createElement("nav");
    row.className = "journey-shortcuts";
    row.setAttribute("aria-label", "Quick destinations");
    for (const [name, label] of data.shortcuts) {
      const pin = pins.find((p) => p.name === name);
      if (!pin) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => select(pin, true), { signal });
      shortcuts.set(pin, button);
      row.append(button);
    }
    $(".journey-pick").after(row);
  }
  let note;
  if (data.placeNotes) {
    note = document.createElement("aside");
    note.className = "journey-note";
    note.append(document.createElement("strong"), document.createElement("p"));
    $("section").append(note);
  }
  const position = () => {
    const { pose, flight } = read();
    return flight || pose;
  };
  const dropped = new Option("Dropped pin", "");
  dropped.hidden = true;
  choice.add(dropped);
  for (const [title, entries] of [
    ["Airports", airportsList],
    ["Islands", islands],
    ["Places", [...towns].sort((a, b) => a.name.localeCompare(b.name))],
  ]) {
    if (!entries.length) continue;
    const group = document.createElement("optgroup");
    group.label = title;
    for (const item of entries) {
      const option = new Option(
        item.airport ? item.name + " · Airport" : item.flyOnly ? item.name + " · Fly over" : item.name,
        String(pins.indexOf(item)),
      );
      if (item.airport) option.title = item.airport.name;
      group.append(option);
    }
    choice.append(group);
  }

  let selected = pins[0], access, asked = 0;
  const guidance = createGuidance({
    roads, signal, read, nearest: drivingOnly ? nearest : null, along, known, cityKey, onRoute, dock, paint,
    openMap: () => toggle(true),
    report(text, active) {
      status.textContent = text;
      action("cancel").hidden = !active;
    },
  });
  const { clear, navigate } = guidance;
  const camera = mapCamera(bounds, paint);
  const { X, Y } = camera;
  let hits = [],
    frame = 0;
  const inBounds = ({ x, z }) => x >= north && x < south && z >= east && z < west;
  function paint() {
    if (!frame && panel.open) frame = requestAnimationFrame(draw);
  }
  function resizeCamera() {
    if (panel.open) camera.resize(canvas.clientWidth, canvas.clientHeight);
  }
  function draw() {
    frame = 0;
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      { scale } = camera;
    if (!panel.open || !w || !h) return;
    const ratio = Math.min(devicePixelRatio, 2);
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    hits = [];
    ctx.font = "600 12px system-ui";
    ctx.textBaseline = "middle";
    for (const pin of selected?.custom ? pins : [selected, ...pins]) {
      if (!pin || (pin === selected && hits.length)) continue;
      const x = X(pin.z),
        y = Y(pin.x);
      const limit = y < 205 ? w - 62 : w - 6;
      if (x < 6 || x > limit || y < 12 || y > h - 32) continue;
      const short = scale < 0.012 && data.overviewLabels?.[pin.name];
      const label = short || pin.name;
      const length = ctx.measureText(label).width;
      const sides = [x + 12, x - 12 - length];
      if (short) sides.reverse();
      const tx = sides.find((left) => {
        if (left < 4 || left + length > limit) return false;
        const start = Math.min(x - 6, left - 4);
        const end = Math.max(x + 6, left + length + 4);
        return !hits.some((mark) => Math.abs(y - mark.y) < 23 && start < mark.end && end > mark.start);
      });
      if (tx == null) continue;
      const start = Math.min(x - 6, tx - 4),
        end = Math.max(x + 6, tx + length + 4);
      hits.push({ pin, label, start, end, x, y, tx });
    }
    drawBase(ctx, { w, h, scale, X, Y, pins: hits });
    ctx.lineCap = ctx.lineJoin = "round";
    for (const airport of airports) {
      for (const [, , x, z, u, v, width] of airport.runways) {
        if (Math.hypot(x - u, z - v) * scale < 8) continue;
        ctx.beginPath();
        ctx.moveTo(X(z), Y(x));
        ctx.lineTo(X(v), Y(u));
        ctx.strokeStyle = "#0e2031";
        ctx.lineWidth = Math.max(4, width * scale + 2);
        ctx.stroke();
        ctx.strokeStyle = "#ffcd80";
        ctx.lineWidth = Math.max(2, width * scale);
        ctx.stroke();
      }
    }
    const route = guidance.route();
    if (route) {
      ctx.beginPath();
      for (const [x, z] of route.points) ctx.lineTo(X(z), Y(x));
      ctx.strokeStyle = "#071a2c";
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = "#6affd5";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    for (const { pin, label, x, y, tx } of hits) {
      const active = pin === selected;
      ctx.fillStyle = active ? "#75ffdc" : pin.airport ? "#ffc875" : "#faefd1";
      ctx.strokeStyle = "#07131f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, active ? 6 : pin.airport ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeText(label, tx, y);
      ctx.fillText(label, tx, y);
    }
    const p = position();
    if (p) {
      ctx.save();
      ctx.translate(X(p.z), Y(p.x));
      ctx.rotate(p.heading || 0);
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-9, -8);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-9, 8);
      ctx.closePath();
      ctx.strokeStyle = "#0b1a28";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#74eaff";
      ctx.fill();
      ctx.restore();
    }
    if (selected?.custom) {
      const marker = access || selected;
      drawRoadPin(ctx, X(marker.z), Y(marker.x), !!access);
    }
    const step = 10 ** Math.floor(Math.log10(87 / scale));
    const units = step * (5 * step * scale < 87 ? 5 : 2 * step * scale < 87 ? 2 : 1);
    ctx.strokeStyle = "#102332";
    ctx.lineWidth = 3;
    ctx.fillStyle = "#fff";
    ctx.strokeText(metres(units), 15, h - 21);
    ctx.fillText(metres(units), 15, h - 21);
    ctx.fillRect(15, h - 12, units * scale, 2);
    ctx.strokeText("N", 17, 20);
    ctx.fillText("N", 17, 20);
  }

  function selectedRunways() {
    if (runway.value === "auto") return data.runwayPairs[selected.airport.id];
    return [Number(runway.value), Number(runway.value)];
  }
  function runwayDetails() {
    const [outbound, inbound] = selectedRunways();
    const strip = (id) => selected.airport.runways[id - selected.strip];
    const lengthOf = ([, , x, z, u, v]) => Math.hypot(u - x, v - z);
    const length = Math.min(lengthOf(strip(outbound)), lengthOf(strip(inbound)));
    const auto = runway.value === "auto";
    action("fly").textContent = auto ? "Fly · " + strip(outbound)[0] : "Fly";
    action("approach").textContent = auto ? "Approach · " + strip(inbound)[0] : "Approach";
    const jet = airlineFor(selected.airport.id, true);
    aircraft.options[0].text = jet.model;
    aircraft.options[1].text = "Dash 8-400";
    aircraft.options[0].disabled = length < 1700;
    if (length < 1700) aircraft.value = "0";
    $(".journey-carrier").textContent = aircraft.value === "1" ? jet.short : "Free flight";
    action("fly").disabled = action("approach").disabled = length < 1000;
  }
  function select(pin, reveal = false) {
    const turn = ++asked;
    const road = inBounds(pin) && !pin.flyOnly ? (pin.custom ? pickRoad(pin) : nearest(pin.x, pin.z)) : null;
    const looking = road instanceof Promise;
    describe(pin, looking ? null : road, reveal, looking);
    // the streets of the centre may have to load first.
    if (looking) road.then((road) => turn === asked && !signal.aborted && describe(pin, road));
  }
  function describe(pin, road, reveal = false, looking = false) {
    const inside = inBounds(pin);
    access = road;
    // the road index returns the starting position with infinite distance when it misses.
    if (access && (access.distance === Infinity || !inBounds(access) || !Number.isFinite(access.heading)))
      access = null;
    selected = pin.custom ? { ...pin, name: access?.name || "Dropped pin" } : pin;
    const i = pins.indexOf(pin);
    dropped.text = pin.custom ? selected.name : "Dropped pin";
    choice.value = i < 0 ? "" : String(i);
    for (const [item, button] of shortcuts) button.setAttribute("aria-pressed", String(item === pin));
    if (note) {
      const info = !pin.custom && data.placeNotes[pin.name];
      note.hidden = !info;
      if (info) {
        note.firstChild.textContent = info[0];
        note.lastChild.textContent = info[1];
      }
    }
    const marker = pin.custom && access ? access : pin;
    const p = position(),
      dist = p ? Math.hypot(marker.x - p.x, marker.z - p.z) : 0;
    const gap = access ? Math.hypot(pin.x - access.x, pin.z - access.z) : 0;
    $(".journey-info strong").textContent = pin.airport?.name || selected.name;
    $(".journey-info span").textContent =
      metres(dist) + " direct" + (gap > (pin.custom ? 1 : 150) ? " · Road " + metres(gap) + " from pin" : "");
    action("drive").textContent = pin.custom ? "Teleport" : pin.airport ? "Drive to terminal" : "Drive here";
    action("drive").disabled = !access;
    action("route").disabled = !access || !!read().flight;
    action("trial").disabled = action("route").disabled || !!read().pose?.walking;
    action("route").title = read().flight ? "Land or drive first" : "Get driving directions";
    action("cruise").disabled = !inside;
    air.hidden = !pin.airport;
    const route = guidance.route();
    status.textContent = route
      ? "Route to " + route.name + " · " + metres(route.remaining[route.index]) + " by road"
      : "";
    if (!inside) status.textContent = "Choose a point inside the region.";
    else if (looking) status.textContent = "Finding a road";
    else if (!access) status.textContent = drivingOnly
      ? "No road nearby. Drop a pin closer to a street."
      : "No road nearby. Choose a different point or fly over.";
    if (pin.airport) {
      runway.replaceChildren();
      if (data.runwayPairs?.[pin.airport.id]) runway.add(new Option("Auto", "auto"));
      pin.airport.runways.forEach(([a, b, x, z, u, v], j) => {
        const length = Math.hypot(u - x, v - z);
        const option = new Option(a + " / " + b, String(pin.strip + j));
        option.title = metres(length);
        runway.add(option);
      });
      runwayDetails();
    }
    resizeCamera();
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (reveal && data.placeViews?.[pin.name]) camera.fit(data.placeViews[pin.name]);
    else if (reveal && (X(pin.z) < 90 || X(pin.z) > w - 90 || Y(pin.x) < 40 || Y(pin.x) > h - 40))
      camera.center(pin.x, pin.z, camera.scale);
    paint();
  }
  function toggle(show = !panel.open) {
    if (show === panel.open) return;
    if (show) {
      if (!available()) return;
      onOpen?.();
      panel.showModal();
      document.exitPointerLock?.();
      select(selected || { ...position(), name: "Current position", custom: true });
      camera.fit();
      action("close").focus({ preventScroll: true });
    } else {
      panel.close();
      world.focus({ preventScroll: true });
    }
  }

  function depart(mode, ...args) {
    toggle(false);
    if (!available()) return;
    clear();
    travel(mode, ...args);
  }
  panel.addEventListener(
    "click",
    (event) => {
      const op = event.target.closest("[data-do]")?.dataset.do;
      const p = position();
      if (op === "close" || event.target === panel) toggle(false);
      if (op === "fit") camera.fit();
      if (op === "in" || op === "out") camera.move(op === "in" ? 1.8 : 1 / 1.8);
      if (op === "here" && p) camera.center(p.x, p.z, Math.max(0.075, camera.scale));
      if (op === "cancel") clear();
      if (op === "fly" || op === "approach") {
        const [outbound, inbound] = selectedRunways();
        depart(op, op === "fly" ? outbound : inbound, Number(aircraft.value));
      }
      if (!drivingOnly && op === "cruise" && inBounds(selected)) {
        const bearing = selected.custom ? null : data.flyoverHeadings?.[selected.name];
        const heading = bearing ?? p?.heading ?? 0;
        // give small landmarks room to appear beyond the nose of the plane.
        const lead = selected.custom ? 0 : (data.flyoverLead?.[selected.name] ?? 0);
        depart(
          "cruise",
          selected.x - lead * Math.sin(heading),
          selected.z + lead * Math.cos(heading),
          heading,
          1400,
        );
      }
      if (op === "drive" && access) {
        const start = !selected.custom && data.driveStarts?.[selected.name];
        if (start) return depart("drive", ...start);
        const road = selected.airport || selected.custom ? access : arrival(access);
        depart("drive", road.x, road.z, road.heading, ...(road.highway ? [road.highway] : []));
      }
      if ((op === "route" || op === "trial") && access) {
        toggle(false);
        if (available()) navigate(selected, access, op === "trial");
      }
    },
    { signal },
  );
  aircraft.addEventListener("change", runwayDetails, { signal });
  choice.addEventListener("change", () => select(pins[Number(choice.value)], true), { signal });
  runway.addEventListener("change", runwayDetails, { signal });
  open.addEventListener("click", () => toggle(true), { signal });
  panel.addEventListener(
    "cancel",
    (event) => {
      event.preventDefault();
      toggle(false);
    },
    { signal },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (
        ((!drivingOnly && event.code === "KeyO" && !event.shiftKey) || (event.code === "KeyM" && panel.open)) &&
        (panel.open || world.contains(event.target) || event.target === document.body)
      ) {
        if (!event.repeat) toggle();
        event.preventDefault();
        event.stopImmediatePropagation();
      } else if (panel.open) {
        if (event.key === "Escape") {
          event.preventDefault();
          toggle(false);
        }
        if (event.key === "+" || event.key === "=") camera.move(1.8);
        if (event.key === "-") camera.move(1 / 1.8);
        event.stopImmediatePropagation();
      }
    },
    { signal, capture: true },
  );

  // keep gestures in the top layer away from the game's camera and drive controls.
  for (const type of ["click", "dblclick", "pointerdown", "pointermove", "pointerup", "wheel"]) {
    panel.addEventListener(type, (event) => event.stopPropagation(), { signal });
  }
  mapGestures(canvas, {
    signal,
    enabled: () => panel.open,
    move: camera.move,
    pick(u, v) {
      const hit = hits.find((mark) => Math.abs(v - mark.y) < 13 && u >= mark.start - 6 && u <= mark.end + 5);
      select(hit?.pin || { ...camera.point(u, v), custom: true });
    },
  });
  const resize = new ResizeObserver(resizeCamera);
  resize.observe(canvas);
  signal.addEventListener(
    "abort",
    () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
      dock.remove();
      panel.remove();
    },
    { once: true },
  );

  let lastX = 0,
    lastZ = 0;
  function update(pose, dt, hour, flight) {
    // the host gates controls whenever any modal is open, including this one.
    const enabled = panel.open || available();
    if (panel.open) {
      const p = flight || pose;
      if (Math.hypot(p.x - lastX, p.z - lastZ) * camera.scale > 2) {
        lastX = p.x;
        lastZ = p.z;
        paint();
      }
    }
    guidance.update(pose, dt, flight, enabled);
  }
  update.clear = clear;
  update.paint = paint;
  update.navigate = navigate;
  update.route = guidance.route;
  update.toggle = toggle;
  update.isOpen = () => panel.open;
  return update;
}
