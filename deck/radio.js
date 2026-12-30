import { place } from "./location.js";
import { dials } from "./radio-dial.js";
import { createScreen } from "./radio-screen.js";

const { brand, skyline, stations, hits } = dials[place.key];
const key = "6ix.audio.v1";
const find = (list, match) => Math.max(0, list.findIndex(match));

export function audioSettings() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {}
  const volume = (n, fallback) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback);
  // the cities share one mix, and each keeps its own place on the dial. a station or song that
  // has left the dial falls back to the first one.
  const tuned = saved?.tuned?.[place.key];
  const station = find(stations, ({ id }) => id === tuned?.station);
  return {
    enabled: saved?.enabled !== false,
    radio: saved?.radio !== false,
    music: volume(saved?.music, 0.6),
    effects: volume(saved?.effects, 0.8),
    station,
    track: find(stations[station].tracks, ({ file }) => file === tuned?.track),
    save() {
      const { enabled, radio, music, effects } = this;
      const current = stations[this.station];
      const dial = { station: current.id, track: current.tracks[this.track].file };
      try {
        localStorage.setItem(
          key,
          JSON.stringify({ enabled, radio, music, effects, tuned: { ...saved?.tuned, [place.key]: dial } }),
        );
      } catch {}
    },
  };
}

const icon = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
const cover = `<svg class="fm-art" aria-hidden="true" viewBox="0 0 72 72">
  <circle cx="43" cy="30" r="21" fill="var(--sun)"/>
  <path fill="var(--ink)" fill-rule="evenodd" d="${skyline}"/>
  <path stroke="var(--sky)" stroke-width="1.4" d="M0 51h72M28 55h27M17 59h8m14 0h20m-28 4h12M9 55h13M57 65h15"/>
</svg>`;

export function createRadio(view, signal, settings, enable, horn) {
  const world = view.parentElement;
  const shortcut = place.regional ? "Shift+O" : "O";
  // two stations that the dial does not hold: youtube's player, and files from the player's device.
  const video = { fm: "Hits", genre: "Music videos", colors: ["#ff9d9d", "#d9545f", "#ffe0b0", "#3a1420"] };
  const own = { fm: "My music", genre: "Your files", colors: ["#a9d6ff", "#4b8fd0", "#fff0b8", "#122c48"], tracks: [] };
  const root = document.createElement("div");
  root.className = "car-radio";
  root.innerHTML = `
    <button class="fm-toggle" type="button" aria-label="Car radio" title="Car radio (${shortcut})" aria-keyshortcuts="${shortcut}" aria-expanded="false">
      <span class="fm-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
      <span class="fm-name">Radio</span><span class="fm-title"></span>
    </button>
    <section class="fm-panel" aria-label="Car radio" hidden>
      <header>
        <div class="fm-brand">${brand} <b>FM</b></div>
        <button type="button" class="fm-power" title="Radio power" aria-label="Radio power">${icon("M12 3v9m-5-6a8 8 0 1 0 10 0")}</button>
        <button type="button" class="fm-close" aria-label="Close radio" title="Close (Esc)">${icon("M6 6l12 12M18 6 6 18")}</button>
      </header>
      <div class="fm-current">
        ${cover}
        <div class="fm-song">
          <div aria-live="polite"><div class="fm-status"></div><strong></strong><span></span></div>
          <div class="fm-credit"><a class="fm-source" target="_blank" rel="noopener"></a><a class="fm-licence" target="_blank" rel="noopener"></a></div>
        </div>
        <button type="button" class="fm-skip" aria-label="Next track" title="Next track">${icon("M5 5l11 7-11 7zM19 5v14")}</button>
      </div>
      <div class="fm-dials">
        <div class="fm-stations">${stations.map((s, i) => `<button type="button" data-station="${i}" title="${s.genre}"><b>${s.fm}</b>${s.name}</button>`).join("")}</div>
        <div class="fm-guests">
          <button type="button" class="fm-hits" title="Music videos on YouTube"><b>Hits</b><span>YouTube</span></button>
          <button type="button" class="fm-own" title="Play files from this device. They are not uploaded. Press again to change them"><b>My music</b><span>Choose files</span></button>
          <input type="file" accept="audio/*" multiple hidden>
        </div>
      </div>
      <p class="fm-note">Hits plays on YouTube. If you use it, you agree to its <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener">Terms of Service</a>. <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a></p>
      ${["music", "effects"].map((name) => `<label>${name === "music" ? "Music" : "Effects"}<input type="range" name="${name}" min="0" max="100" value="${Math.round(settings[name] * 100)}"><span></span></label>`).join("")}
      <footer><span> [ &nbsp; ] &nbsp; Change station</span><button type="button" class="fm-horn" title="Horn (Z)">${icon("M3 10h4l8-5v14l-8-5H3zM19 8q4 4 0 8")} Horn <kbd>Z</kbd></button></footer>
    </section>`;
  const get = (selector) => root.querySelector(selector);
  const toggle = get(".fm-toggle"),
    panel = get(".fm-panel");
  const player = new Audio();
  player.preload = "none";
  root.append(player);
  view.append(root);

  let volume,
    active = false,
    playing = false,
    failure = "",
    pending = false;
  let pauseTimer, shown;
  // the guest station that plays instead of the dial. it is never saved: a new visit starts on the
  // dial, so youtube is asked for nothing until the player picks it again.
  let guest,
    ownTrack = 0,
    wasHits = false;
  const picker = get(".fm-guests input");
  const screen = createScreen(view, signal, hits, {
    change: () => render(),
    close: () => tune(settings.station),
    // unlike a press on a station, this leaves a muted or switched off radio as it is.
    fail(reason) {
      guest = undefined;
      failure = "";
      start();
      render();
      screen.say(`${reason}. Back to ${stations[settings.station].name}`);
    },
  });
  const station = () => guest ?? stations[settings.station];
  const track = () =>
    guest === video ? screen.track : guest ? own.tracks[ownTrack] : station().tracks[settings.track];
  const loudness = () => 0.85 * settings.music ** 2;
  function arabic(text) {
    const name = document.createElement("bdi");
    name.lang = "ar";
    name.textContent = text;
    return name;
  }
  function credit(selector, text, href, label) {
    const link = get(selector);
    link.textContent = text;
    link.href = href;
    link.ariaLabel = label;
  }
  function show(station, track) {
    const { title, native, artist, home, source, licence, channel } = track;
    shown = track;
    ["--dial", "--sky", "--sun", "--ink"].forEach((name, i) => root.style.setProperty(name, station.colors[i]));
    get(".fm-current strong").replaceChildren(title, ...(native ? [" ", arabic(native)] : []));
    get(".fm-current span").textContent = home ? `${artist} · ${home}` : artist;
    get(".fm-credit").hidden = station === own;
    get(".fm-licence").hidden = !licence;
    if (station === video) {
      const watch = "https://www.youtube.com/watch?v=" + track.video;
      credit(".fm-source", `${channel} on YouTube`, watch, `Watch ${title} by ${artist} on YouTube (opens in a new tab)`);
    }
    if (!licence) return;
    credit(".fm-source", "Song page", source, `Song page of ${title} by ${artist} (opens in a new tab)`);
    const name = "CC " + licence.replace("/", " ").toUpperCase();
    credit(".fm-licence", name, `https://creativecommons.org/licenses/${licence}/`, name + " licence (opens in a new tab)");
  }
  function render() {
    const current = station();
    const song = track();
    if (song !== shown) show(current, song);
    const live = active && (guest === video ? screen.playing : playing);
    root.classList.toggle("on-air", live);
    get(".fm-name").textContent = !live ? "Radio" : guest ? current.fm : current.fm + " FM";
    get(".fm-title").textContent = live ? song.title : "";
    get(".fm-status").textContent = !settings.enabled
      ? "Sound muted"
      : !settings.radio
        ? "Radio off"
        : !settings.music
          ? "Music muted"
          : guest === video
            ? screen.message || current.genre
            : failure || (pending ? "Tuning…" : current.genre);
    get(".fm-power").ariaPressed = String(settings.radio && settings.enabled);
    for (const button of get(".fm-stations").children) {
      button.ariaPressed = String(!guest && +button.dataset.station === settings.station);
    }
    get(".fm-hits").ariaPressed = String(guest === video);
    get(".fm-own").ariaPressed = String(guest === own);
  }
  function start() {
    if (!active || guest === video || pending || (!player.paused && !player.ended && !player.error)) return;
    const { file, url = new URL("radio/" + file, import.meta.url).href } = track();
    if (player.src !== url || player.error) {
      volume.gain.setValueAtTime(0, volume.context.currentTime);
      player.src = url;
    }
    failure = "";
    pending = true;
    render();
    player.play().catch((error) => {
      if (signal.aborted || player.src !== url || error.name === "AbortError") return;
      pending = false;
      playing = false;
      failure = error.name === "NotAllowedError" ? "Tap station to play" : "Unavailable · Try next";
      render();
    });
  }
  // stop what plays now, and let the change choose what plays next.
  function select(change) {
    change();
    if (track() !== shown) {
      player.pause();
      pending = playing = false;
      failure = "";
    }
    if (guest === video) screen.tune();
    else screen.hide();
    settings.radio = true;
    enable();
  }
  player.addEventListener(
    "playing",
    () => {
      playing = true;
      pending = false;
      if (active) volume.gain.setTargetAtTime(loudness(), volume.context.currentTime, 0.045);
      render();
    },
    { signal },
  );
  player.addEventListener(
    "pause",
    () => {
      if (player.paused) {
        playing = pending = false;
        render();
      }
    },
    { signal },
  );
  player.addEventListener(
    "error",
    () => {
      if (player.error) {
        failure = "Unavailable · Try next";
        playing = pending = false;
        render();
      }
    },
    { signal },
  );
  player.addEventListener(
    "ended",
    () => {
      if (active) nextTrack();
    },
    { signal },
  );
  function nextTrack() {
    if (guest === video) return screen.next();
    const next = (n) => (n + 1) % station().tracks.length;
    select(() => {
      if (guest) ownTrack = next(ownTrack);
      else settings.track = next(settings.track);
    });
  }
  function tune(index) {
    select(() => {
      guest = undefined;
      if (index !== settings.station) Object.assign(settings, { station: index, track: 0 });
    });
  }
  function invite(next) {
    select(() => (guest = next));
    if (next !== video) return;
    wasHits = true;
    // on a small window the open panel takes the place of the screen.
    if (getComputedStyle(screen.root).visibility === "hidden") open(false);
  }
  picker.onchange = () => {
    const files = [...picker.files];
    picker.value = "";
    if (!files.length) return;
    release();
    own.tracks = files.map((file) => ({
      title: file.name.replace(/\.[^.]+$/, ""),
      artist: "From this device",
      url: URL.createObjectURL(file),
    }));
    ownTrack = 0;
    get(".fm-own span").textContent = files.length === 1 ? "1 song" : `${files.length} songs`;
    invite(own);
  };
  function release() {
    for (const { url } of own.tracks) URL.revokeObjectURL(url);
  }
  function open(value) {
    panel.hidden = !value;
    toggle.ariaExpanded = String(value);
    screen.update();
    if (value && settings.enabled && !playing) enable();
    world.focus({ preventScroll: true });
  }
  function cycle(direction) {
    const dial = [...stations, ...(wasHits ? [video] : []), ...(own.tracks.length ? [own] : [])];
    const next = (dial.indexOf(station()) + direction + dial.length) % dial.length;
    if (next < stations.length) tune(next);
    else invite(dial[next]);
  }
  toggle.onclick = () => open(panel.hidden);
  get(".fm-close").onclick = () => open(false);
  get(".fm-skip").onclick = nextTrack;
  get(".fm-power").onclick = () => {
    settings.radio = !settings.enabled || !settings.radio;
    enable();
    render();
  };
  get(".fm-horn").onclick = horn;
  for (const button of get(".fm-stations").children) button.onclick = () => tune(+button.dataset.station);
  get(".fm-hits").onclick = () => invite(video);
  // the first press chooses the files, and so does a press while they play.
  get(".fm-own").onclick = () => (own.tracks.length && guest !== own ? invite(own) : picker.click());
  for (const input of root.querySelectorAll("input[type=range]")) {
    const level = () => {
      input.nextElementSibling.textContent = input.value + "%";
      input.style.setProperty("--level", input.value + "%");
    };
    level();
    input.oninput = () => {
      settings[input.name] = input.valueAsNumber / 100;
      if (input.name === "music" && settings.music) settings.radio = true;
      level();
      enable();
    };
    input.onkeydown = (e) => {
      if (e.key.startsWith("Arrow")) e.stopPropagation();
    };
    input.onpointerup = () => world.focus({ preventScroll: true });
  }
  root.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("button")) world.focus({ preventScroll: true });
    },
    { signal },
  );
  // the driving keys come back when the pointer leaves the screen.
  screen.root.addEventListener("pointerleave", () => {
    if (screen.root.contains(document.activeElement)) world.focus({ preventScroll: true });
  });
  world.addEventListener(
    "pointerdown",
    (e) => {
      if (!panel.hidden && !root.contains(e.target) && !e.target.closest("[data-action],.radio-screen")) open(false);
    },
    { capture: true, signal },
  );
  signal.addEventListener("abort", () => {
    clearTimeout(pauseTimer);
    player.pause();
    player.removeAttribute("src");
    player.load();
    release();
    root.remove();
  });
  render();
  return {
    connect(context, master) {
      volume = context.createGain();
      volume.gain.value = 0;
      context.createMediaElementSource(player).connect(volume).connect(master);
    },
    sync(inCar, retry) {
      const wanted = Boolean(volume && inCar && settings.enabled && settings.radio && settings.music);
      if (active !== wanted) {
        active = wanted;
        clearTimeout(pauseTimer);
        if (!active) {
          pauseTimer = setTimeout(() => {
            player.pause();
            playing = pending = false;
            render();
          }, 140);
        }
      }
      if (volume)
        volume.gain.setTargetAtTime(
          active ? loudness() : 0,
          volume.context.currentTime,
          0.027,
        );
      screen.set({ on: settings.radio, play: active, level: loudness() });
      if (active && (!failure || retry)) start();
      render();
    },
    close() {
      if (!panel.hidden) open(false);
    },
    key(e) {
      if (!["Escape", "KeyO", "KeyZ", "BracketLeft", "BracketRight"].includes(e.code)) return false;
      if (!panel.hidden && e.key === "Escape") open(false);
      else if (toggle.offsetWidth === 0) return false;
      else if (e.code === "KeyO" && (!place.regional || e.shiftKey)) open(panel.hidden);
      else if (e.code === "KeyZ") horn();
      else if (e.code === "BracketLeft" || e.code === "BracketRight")
        cycle(e.code === "BracketLeft" ? -1 : 1);
      else return false;
      e.preventDefault();
      return true;
    },
  };
}
