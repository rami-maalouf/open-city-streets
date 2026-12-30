import { place } from "./location.js";
import { setRoadWeather } from "./drive-controls.js";

const forecast = (latitude, longitude) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(2)}&longitude=${longitude.toFixed(2)}&current=temperature_2m,weather_code,snowfall,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timeformat=unixtime`;
const settingsKey = place.key + "/v1/conditions";
const presets = ["clear", "overcast", "rain", "snow", "live"];
const title = (s) => s[0].toUpperCase() + s.slice(1);
const icons = {
  clear: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  overcast: "M7 19a5 5 0 1 1 .5-10 6 6 0 0 1 11.6 2A4 4 0 0 1 18 19Z",
  rain: "M5 14a4 4 0 0 1 0-8 6 6 0 0 1 11-1 5 5 0 0 1 3 9M9 13l-3 7m8-7-4 10m9-10-3 7",
  snow: "M12 1v22M9 3l3 3 3-3M9 21l3-3 3 3M2 6l20 12M2 18 22 6M3 10l3-2-1-4m14 16-1-4 3-2M3 14l3 2-1 4M19 4l-1 4 3 2",
  live: "M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M7.8 7.8a6 6 0 0 0 0 8.4m8.4-8.4a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14",
};
export function streetWind(current) {
  if (!Number.isFinite(current?.wind_speed_10m) || !Number.isFinite(current?.wind_direction_10m)) return null;
  // bearings are measured from north and point into the wind. x is south, z west.
  const angle = current.wind_direction_10m * Math.PI / 180;
  const speed = Math.min(4, Math.max(0, current.wind_speed_10m) * 0.42);
  return { x: speed * Math.cos(angle), z: speed * Math.sin(angle) };
}
export function conditionsAt(current, now = Date.now()) {
  if (
    !current ||
    !Number.isFinite(current.time) ||
    Math.abs(current.time * 1000 - now) > 2700000 ||
    !Number.isFinite(current.weather_code) ||
    !Number.isFinite(current.temperature_2m)
  )
    return null;
  const code = current.weather_code;
  if (current.snowfall > 0 || [71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if (code >= 51) return "rain";
  return code >= 3 ? "overcast" : "clear";
}

export function cityConditions(view, { schedule, signal }) {
  const panel = view.querySelector(".time-panel");
  const menu = document.createElement("section");
  menu.className = "conditions";
  menu.innerHTML = `
 <header><strong>Weather</strong><span class="reading"></span></header>
 <div class="sky-presets" role="group" aria-label="Weather">${presets.map((p) =>
   `<button type="button" data-sky="${p}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[p]}"/></svg>${title(p)}</button>`
 ).join("")}</div>
 <small class="forecast" role="status"></small>
 <div class="air-toggle"><button type="button" aria-pressed="false" aria-describedby="air-status">Live aircraft</button><span id="air-status"></span></div>
 <small class="credits">Data · <a target="_blank" rel="noopener" href="https://open-meteo.com/">Open-Meteo</a> · <a target="_blank" rel="noopener" href="https://www.adsb.lol/">adsb.lol</a> · <a target="_blank" rel="noopener" href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a></small>`;
  panel.append(menu);
  if (!place.flight) {
    menu.querySelector(".air-toggle").hidden = true;
    menu.querySelector(".credits").replaceChildren("Data from ", menu.querySelector(".credits a"));
  }
  const el = (s) => menu.querySelector(s);
  const airButton = el(".air-toggle button"),
    reading = el(".reading"),
    note = el(".forecast"),
    buttons = menu.querySelectorAll("[data-sky]");
  let option = "clear",
    kind = "clear",
    wind = null,
    windSpeed = null,
    cold = false,
    planes = false,
    pending,
    timer,
    started = false,
    lastSync = 0;
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey));
    if (presets.includes(value?.option)) option = value.option;
    planes = place.flight && value?.planes === true;
  } catch {
    /* defaults */
  }
  function save() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({ option, planes }));
    } catch {
      /* session only */
    }
  }
  let raceWeather, latest;
  function apply(next, message, observation) {
    latest = { next, message, observation };
    if (!raceWeather) display(next, message, observation);
  }
  function display(next, message, observation) {
    kind = next;
    const temperature = observation?.temperature_2m;
    cold = next === "snow" || temperature <= 6;
    wind = streetWind(observation);
    windSpeed = wind && observation.wind_speed_10m;
    view.dataset.weather = kind;
    reading.textContent =
      temperature == null ? title(kind) : Math.round(temperature) + " °C · " + title(kind);
    note.textContent = message;
    note.hidden = !message;
    const badge = view.querySelector(".daylight");
    badge.title = "Time and weather · " + title(kind) + " · N for next time preset";
    if (started) setRoadWeather(kind);
    schedule();
  }
  let station = { x: 0, z: 0, name: place.city };
  async function sync() {
    clearTimeout(timer);
    if (signal.aborted || option !== "live" || document.hidden || pending) return;
    const req = (pending = new AbortController());
    const timeout = setTimeout(() => req.abort(), 8500);
    lastSync = Date.now();
    try {
      const lat = place.latitude - station.x / 111100;
      const lon = place.longitude - station.z / (111100 * Math.cos((place.latitude * Math.PI) / 180));
      const response = await fetch(forecast(lat, lon), {
        signal: req.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw Error();
      const { current } = await response.json();
      const next = conditionsAt(current);
      if (!next) throw Error();
      if (pending !== req) return;
      const time = new Date(current.time * 1000).toLocaleTimeString("en-CA", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: place.timeZone,
      });
      apply(next, station.name + " · " + time + " local · updates every 15 min", current);
    } catch {
      if (pending === req) apply(latest.next, "Feed unavailable. Using " + latest.next + " until the next update.");
    } finally {
      clearTimeout(timeout);
      if (pending === req) {
        pending = null;
        timer = setTimeout(sync, 900000);
      }
    }
  }
  function cancel() {
    clearTimeout(timer);
    pending?.abort();
    pending = null;
  }
  function choose(name) {
    cancel();
    option = name;
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.sky === option));
    if (option === "live") {
      apply(kind, "Checking " + place.city + " weather…");
      if (started) sync();
    } else
      apply(
        option,
        { snow: "Packed snow · longer braking and less grip", rain: "Wet roads · less grip in corners" }[
          option
        ],
      );
  }
  function notify(s) {
    el(".air-toggle span").textContent = s;
  }
  function air() {
    airButton.setAttribute("aria-pressed", String(planes));
    notify(!planes ? "Simulated" : place.regional ? "Fly to connect" : "Connecting");
    schedule();
  }
  for (const b of buttons)
    b.onclick = () => {
      choose(b.dataset.sky);
      save();
    };
  airButton.onclick = () => {
    planes = !planes;
    air();
    save();
  };
  signal.addEventListener("abort", cancel, { once: true });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (started && !document.hidden && option === "live" && Date.now() - lastSync >= 900000) sync();
    },
    { signal },
  );
  choose(option);
  air();
  return {
    start() {
      started = true;
      choose(option);
    },
    raceWeather(value) {
      if (value === raceWeather) return;
      raceWeather = value;
      for (const b of buttons) {
        b.disabled = !!value;
        b.setAttribute("aria-pressed", String(b.dataset.sky === (value ?? option)));
      }
      if (value) display(value, "Wet roads · less grip in corners");
      else display(latest.next, latest.message, latest.observation);
    },
    notify,
    observe(p, places) {
      if (
        option !== "live" ||
        pending ||
        Date.now() - lastSync < 60000 ||
        Math.hypot(p.x - station.x, p.z - station.z) < 12000
      )
        return;
      let distance = Infinity;
      for (const [name, x, z] of places) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d < distance) {
          distance = d;
          station = { x: p.x, z: p.z, name };
        }
      }
      sync();
    },
    get kind() {
      return kind;
    },
    get cold() {
      return cold;
    },
    get wind() {
      return wind;
    },
    // what the weather station measures, in kilometres per hour, or null.
    get windSpeed() {
      return windSpeed;
    },
    get planes() {
      return planes;
    },
  };
}
