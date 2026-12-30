// the hits station plays through youtube's own player, on a screen that stays in view. its rules:
// https://developers.google.com/youtube/terms/required-minimum-functionality
// nothing here asks youtube for anything until tune() opens the screen.
const poll = 250;
// a player that shows no sign of life is gone. one that answers may still be in an advert.
const silence = 12000;
const patience = 60000;

let api;
function loadApi() {
  api ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = reject;
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    document.head.append(script);
  });
  return api;
}

const icon = (path) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;

export function createScreen(view, signal, tracks, { change, fail, close }) {
  const root = document.createElement("section");
  root.className = "radio-screen";
  root.ariaLabel = "YouTube player";
  root.hidden = true;
  root.innerHTML = `
    <div class="screen-frame"></div>
    <div class="screen-bar">
      <span role="status"></span>
      <button type="button" class="screen-next" aria-label="Next video" title="Next video">${icon("M5 5l11 7-11 7zM19 5v14")}</button>
      <button type="button" class="screen-close" aria-label="Close video" title="Close video">${icon("M6 6l12 12M18 6 6 18")}</button>
    </div>`;
  view.append(root);
  const frame = root.querySelector(".screen-frame"),
    text = root.querySelector("span");

  let index = 0,
    loaded = 0,
    player,
    ready = false,
    wanted = false,
    running = false,
    playing = false,
    message = "",
    volume = 0;
  let timer, later, deadline;
  // the videos that youtube refused since the station was opened.
  const refused = new Set();

  function report(value = "") {
    message = value;
    const { title, artist } = tracks[index];
    text.textContent = message || `${title} · ${artist}`;
    change();
  }
  // true when every part of the player is on screen and nothing lies over it.
  function clear() {
    const iframe = frame.firstElementChild;
    if (!iframe) return false;
    const { left, top, width, height } = iframe.getBoundingClientRect();
    if (width < 200 || height < 200) return false;
    const steps = [0.01, 0.25, 0.5, 0.75, 0.99];
    return steps.every((x) =>
      steps.every((y) => document.elementFromPoint(left + width * x, top + height * y) === iframe),
    );
  }
  function update() {
    if (!frame.firstElementChild) return;
    const run = ready && wanted && !later && clear();
    if (run !== running) {
      running = run;
      if (run) {
        deadline = performance.now() + silence;
        player.playVideo();
      } else player.pauseVideo();
    }
    if ((running || !ready) && performance.now() > deadline) stop("YouTube is not responding");
  }
  function load() {
    playing = false;
    loaded = index;
    deadline = performance.now() + silence;
    const { video } = tracks[index];
    if (running) player.loadVideoById(video);
    else player.cueVideoById(video);
    report("Tuning…");
  }
  function step() {
    clearTimeout(later);
    later = undefined;
    for (const _ of tracks) {
      index = (index + 1) % tracks.length;
      if (!refused.has(tracks[index].video)) return ready ? load() : report("Tuning…");
    }
  }
  function stop(reason) {
    hide();
    fail(reason);
  }
  const events = {
    onReady() {
      ready = true;
      player.unMute();
      player.setVolume(volume);
      if (loaded !== index) load();
      update();
    },
    onStateChange({ data }) {
      const { PLAYING, PAUSED, ENDED, CUED } = window.YT.PlayerState;
      deadline = data === PLAYING || data === PAUSED ? Infinity : performance.now() + patience;
      playing = data === PLAYING && running;
      if (data === PLAYING && !running) player.pauseVideo();
      // youtube drops a play request that comes before the video is cued.
      if (data === CUED && running) player.playVideo();
      if (data === ENDED) step();
      else if (data === PLAYING) report();
      else if (data === PAUSED && !later) report(running ? "Paused on the screen" : "");
    },
    onError() {
      refused.add(tracks[index].video);
      playing = false;
      deadline = Infinity;
      if (refused.size === tracks.length || refused.size > 2) return stop("These videos cannot play here");
      report("Video not available. Skipping");
      clearTimeout(later);
      later = setTimeout(step, 1500);
    },
    onAutoplayBlocked() {
      deadline = Infinity;
      report("Press play on the screen");
    },
  };
  function tune() {
    if (frame.firstElementChild) return;
    refused.clear();
    clearTimeout(later);
    later = undefined;
    const iframe = document.createElement("iframe");
    iframe.title = "YouTube video player";
    iframe.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    // youtube refuses a page that hides its address. the game's own pages keep their stricter policy.
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    const query = new URLSearchParams({ enablejsapi: 1, playsinline: 1, rel: 0, origin: location.origin });
    iframe.src = `https://www.youtube-nocookie.com/embed/${tracks[index].video}?${query}`;
    frame.replaceChildren(iframe);
    loaded = index;
    root.hidden = false;
    root.classList.remove("notice-only");
    deadline = performance.now() + silence;
    clearInterval(timer);
    timer = setInterval(update, poll);
    report("Tuning…");
    loadApi().then(
      (YT) => {
        if (iframe.isConnected) player = new YT.Player(iframe, { events });
      },
      () => {
        api = undefined;
        if (iframe.isConnected) stop("YouTube is not available");
      },
    );
  }
  function hide() {
    clearInterval(timer);
    clearTimeout(later);
    later = undefined;
    ready = running = playing = false;
    try {
      player?.destroy();
    } catch {}
    player = undefined;
    frame.replaceChildren();
    root.hidden = true;
    message = "";
  }
  // the message outlives the player, so a driver sees why the music changed.
  function say(value) {
    text.textContent = value;
    root.classList.add("notice-only");
    root.hidden = false;
    later = setTimeout(() => {
      later = undefined;
      root.hidden = true;
    }, 6000);
  }
  root.querySelector(".screen-next").onclick = step;
  root.querySelector(".screen-close").onclick = close;
  signal.addEventListener("abort", () => {
    hide();
    root.remove();
  });
  return {
    root,
    tune,
    hide,
    say,
    update,
    next: step,
    get track() {
      return tracks[index];
    },
    get playing() {
      return playing;
    },
    get message() {
      return message;
    },
    // the radio's switches reach the player here. it has no other way in: its sound is youtube's.
    set({ on, play, level }) {
      if (!frame.firstElementChild) return;
      root.hidden = !on;
      wanted = play;
      const next = Math.round(level * 100);
      if (next !== volume) {
        volume = next;
        if (ready) player.setVolume(volume);
      }
      update();
    },
  };
}
