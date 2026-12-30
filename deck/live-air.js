import { place } from "./location.js";
import { hosted, worldBase } from "./hosted.js";

const paths = new Map([
  ["toronto-drive", "/flights"],
  ["midtown-drive", "/flights/nyc"],
  ["beirut-drive", "/flights/beirut"],
  ["sf-drive", "/flights/sf"],
  ["calgary-drive", "/flights/calgary"],
  ["dubai-drive", "/flights/dubai"],
]);
const endpoint = worldBase ? worldBase + "flights"
  : paths.has(place.key) ? (hosted ? "" : "http://127.0.0.1:8766") + paths.get(place.key) : null;
const interval = 45000;
const timestamp = new Intl.DateTimeFormat("en-CA", {
  timeZone: place.timeZone,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});

function fresh(feed, now) {
  return (
    Number.isFinite(feed?.at) && now - feed.at >= -5000 && now - feed.at < 65000 && Array.isArray(feed.planes)
  );
}

export function nearbyFlights(feed, flight, now) {
  if (!flight || !fresh(feed, now)) return [];
  const list = [];
  for (const p of feed.planes) {
    if (
      !p ||
      typeof p.id !== "string" ||
      typeof p.jet !== "boolean" ||
      ![p.time, p.x, p.y, p.z, p.vx, p.vy, p.vz].every(Number.isFinite)
    )
      continue;
    const age = (now - p.time) / 1000;
    if (age < -5 || age > 65) continue;
    const y = p.y + p.vy * age;
    const distance = Math.hypot(p.x + p.vx * age - flight.x, y - flight.y, p.z + p.vz * age - flight.z);
    if (y > 15 && y < 4800 && distance > 250 && distance < 9500) list.push({ p, distance });
  }
  return list
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 4)
    .map((f) => f.p);
}

function move({ plane, gear, track: p }, now, dt) {
  const t = (now - p.time) / 1000,
    pos = plane.position;
  const x = p.x + p.vx * t,
    y = p.y + p.vy * t,
    z = p.z + p.vz * t;
  // follow the measured velocity between reports. ease small corrections after
  // a new fix, but avoid animating a fictitious flight across the entire city.
  const snap = dt === 0 || Math.hypot(x - pos.x, y - pos.y, z - pos.z) > 1200;
  const ease = snap ? 1 : 1 - Math.exp(-dt * 1.5);
  pos.x += p.vx * dt;
  pos.y += p.vy * dt;
  pos.z += p.vz * dt;
  pos.x += (x - pos.x) * ease;
  pos.y += (y - pos.y) * ease;
  pos.z += (z - pos.z) * ease;
  const yaw = -Math.atan2(p.vx, -p.vz) - plane.rotation.y;
  const pitch = Math.max(-0.06, Math.min(0.2, Math.atan2(p.vy, Math.hypot(p.vx, p.vz))));
  plane.rotation.set(pitch, plane.rotation.y + ease * Math.atan2(Math.sin(yaw), Math.cos(yaw)), 0, "YXZ");
  if (gear) gear.visible = pos.y < 145;
}

// build makes an aircraft of a kind, and show hears of every step of it. staged is what the label adds while
// other aircraft fly in place of the live ones, and away what it says while nobody looks for them.
export function createLiveAir(scene, signal, notify, { build, show, staged = "", away = "Fly to connect" }) {
  let pending,
    feed,
    next = 0,
    selectAt = 0,
    label,
    retry = 0;
  let fallback = "Connecting" + staged;
  const visible = new Map();
  function status(text) {
    if (label === text) return;
    label = text;
    notify(text);
  }
  function removePlanes() {
    for (const { plane } of visible.values()) scene.remove(plane);
    visible.clear();
  }
  function stop() {
    pending?.abort();
    pending = null;
    next = retry;
    feed = null;
    removePlanes();
  }
  signal.addEventListener("abort", stop, { once: true });
  async function refresh() {
    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    fallback = "Connecting" + staged;
    try {
      const response = await fetch(endpoint, {
        signal: controller.signal,
        redirect: "error",
        credentials: hosted ? "same-origin" : "omit",
        referrerPolicy: "no-referrer",
      });
      if (controller !== pending) return;
      if (response.status === 429) {
        const seconds = Number(response.headers.get("Retry-After"));
        retry = Date.now() + Math.max(interval, seconds > 0 ? seconds * 1000 : 300000);
        fallback = "Limit" + staged;
        feed = null;
        return;
      }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (controller !== pending) return;
      if (!fresh(data, Date.now())) throw Error();
      feed = data;
      fallback = "No nearby flights" + staged;
    } catch {
      if (controller !== pending) return;
      fallback = "Unavailable" + staged;
      feed = null;
    } finally {
      clearTimeout(timeout);
      if (controller === pending) {
        pending = null;
        selectAt = 0;
        // a second tab can receive a nearly expired cached response.
        const now = Date.now();
        next = Math.max(retry, now + interval);
        if (Number.isFinite(feed?.refreshAt)) next = Math.min(next, Math.max(now + 1000, feed.refreshAt));
      }
    }
  }
  // the viewer is a flight or an eye.
  return (viewer, dt, enabled) => {
    if (signal.aborted) return false;
    if (!enabled || !viewer || document.hidden || !endpoint) {
      if (pending || feed || visible.size) stop();
      status(enabled ? away : "Simulated");
      return false;
    }
    const now = Date.now();
    if (!pending && now >= next) void refresh();
    if (!feed) {
      if (visible.size) removePlanes();
      status(fallback);
      return false;
    }
    if (now >= selectAt) {
      selectAt = now + 500;
      const nearest = nearbyFlights(feed, viewer, now);
      for (const [id, { plane }] of visible) {
        if (nearest.some((p) => p.id === id)) continue;
        scene.remove(plane);
        visible.delete(id);
      }
      for (const p of nearest) {
        if (visible.has(p.id)) visible.get(p.id).track = p;
        else {
          const plane = build(p.jet);
          const entry = { plane, gear: plane.getObjectByName("gear"), track: p };
          move(entry, now, 0);
          scene.add(plane);
          visible.set(p.id, entry);
        }
      }
      const count = visible.size;
      status(
        count
          ? count + " flight" + (count === 1 ? "" : "s") + " · last seen " + timestamp.format(feed.at)
          : fresh(feed, now)
            ? fallback
            : "Stale" + staged,
      );
    }
    for (const entry of visible.values()) {
      move(entry, now, dt);
      show?.(entry.plane);
    }
    return visible.size > 0;
  };
}
