import { setupCities } from "./cities.js";

const stage = document.querySelector(".stage");
const tour = document.querySelector(".tour");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const lighting = document.querySelector("#lighting");
const action = document.querySelector("#action");
const marker = document.querySelector(".marker");
const heading = document.querySelector("#title");
const description = document.querySelector("#description");
const opening = { title: heading.innerHTML, text: description.textContent };
const stops = [...document.querySelectorAll(".destinations a")];
// keep the artwork on direct links, in dialogs and when scripting is off.
const pictures = document.querySelectorAll(".destinations, .track");
if (location.hash === "#next" || !window.IntersectionObserver) {
  for (const picture of pictures) picture.classList.add("illustrated");
} else {
  const artwork = new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.classList.add("illustrated");
      artwork.unobserve(target);
    }
  }, { rootMargin: "0px 0px 480px" });
  const observe = () => { for (const picture of pictures) artwork.observe(picture); };
  // the shorter static tour would otherwise fetch every card on first paint.
  if (scrollY) observe();
  else window.addEventListener("scroll", observe, { once: true });
}

const cities = [
  opening,
  {title:"New <em>York.</em>", text:"Trace the edge of Manhattan, weave through Midtown or take in the skyline from the air."},
  {title:"<em>Calgary.</em>", text:"Start at Calgary Tower, head west and follow the highway toward the Canadian Rockies."},
  {title:"San <em>Francisco.</em>", text:"Take on the hills of San Francisco, then fly out over the Golden Gate and the bay."},
  {title:"<em>Dubai.</em>", text:"Follow the coast, cruise past the Burj Khalifa or take off for a view above the palms."},
  {title:"<em>Beirut.</em>", text:"Drive the Corniche, then fly from the Mediterranean coast to the mountains of Lebanon."},
];
const dots = document.querySelector(".stops");
let world;
let active = -1;
let progress = 0;
let distance = 0;

function showCity(index) {
  if (active === index) return;
  active = index;
  const link = stops[index];
  const city = link.dataset.city;
  const waiting = Boolean(link.hash);
  stage.dataset.city = city;
  for (const button of dots.children) button.setAttribute("aria-current", String(button === dots.children[index]));
  heading.innerHTML = cities[index].title;
  description.textContent = cities[index].text;
  action.querySelector("span").textContent = waiting ? "Join the waitlist" : "Play " + city;
  action.querySelector("use").setAttribute("href", waiting ? "#plus" : "#play");
  marker.querySelector("span").textContent = city;
  for (const target of [action, marker]) {
    target.href = link.href;
    target.setAttribute("aria-haspopup", waiting ? "dialog" : "false");
  }
}

function render(value) {
  progress = Math.min(stops.length - 1, Math.max(0, value));
  showCity(Math.round(progress));
  world?.turn(progress);
}

function go(index) {
  const to = (index + stops.length) % stops.length;
  if (distance) {
    const top = scrollY + tour.getBoundingClientRect().top + distance * to / (stops.length - 1);
    scrollTo({ top, behavior:"instant" });
  }
  render(to);
}

stops.forEach(({dataset}, index) => {
  const button = document.createElement("button");
  button.setAttribute("aria-label", "Show " + dataset.city);
  button.addEventListener("click", () => go(index));
  dots.append(button);
});
document.querySelector("#prev").addEventListener("click", () => go(active - 1));
document.querySelector("#forward").addEventListener("click", () => go(active + 1));
document.querySelector("#globe").addEventListener("keydown", event => {
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    go(active + (event.key === "ArrowLeft" ? -1 : 1));
  }
});
document.querySelector("#scroll").addEventListener("click", event => {
  if (distance && active !== stops.length - 1) {
    event.preventDefault();
    go(active + 1);
  }
});
function scrollTour() {
  if (!distance) return;
  const fraction = -tour.getBoundingClientRect().top / distance;
  const next = Math.max(0, Math.min(1, fraction)) * (stops.length - 1);
  if (next !== progress) render(next);
}
function resize() {
  distance = Math.max(0, tour.offsetHeight - stage.offsetHeight);
  scrollTour();
}
render(0);
new ResizeObserver(resize).observe(tour);
window.addEventListener("scroll", scrollTour, {passive:true});
window.addEventListener("resize", resize);

lighting.addEventListener("click", () => {
  const night = document.body.classList.toggle("night");
  lighting.setAttribute("aria-pressed", String(night));
  lighting.title = night ? "Switch to day" : "Switch to night";
  world?.night(night);
});
const canvas = document.querySelector("#globe");
function fallback() {
  stage.classList.add("still");
  marker.hidden = true;
  canvas.hidden = true;
  resize();
}
async function loadGlobe() {
  // use the actual canvas so devices without webgl keep the poster and
  // skip downloading three.js, without allocating a second gpu context.
  const context = canvas.getContext("webgl2", {alpha:true, antialias:true, powerPreference:"low-power"});
  if (!context) return fallback();
  const {mount} = await import("./globe.js");
  world = mount(canvas, marker, motion, go, context);
  world.night(document.body.classList.contains("night"));
  world.turn(progress);
  canvas.addEventListener("webglcontextlost", fallback, {once:true});
}

const account = document.querySelector("#account");
if (account) {
  let request;
  async function refresh() {
    if (document.hidden) return;
    request?.abort();
    const controller = request = new AbortController();
    try {
      const response = await fetch("/api/player", { cache:"no-store", signal:controller.signal });
      if (!response.ok) return;
      const { player } = await response.json();
      if (request !== controller) return;
      account.textContent = player ? player.username || player.name || "Account" : "Sign in";
      account.classList.toggle("signed-in", Boolean(player));
    } catch {
      // keep the working account link when offline or navigating away.
    }
  }
  refresh();
  window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
  document.addEventListener("visibilitychange", refresh);
}

const trailer = document.querySelector("#trailer");
const video = trailer.querySelector("video");
const error = trailer.querySelector("p");

document.querySelector("#watch").addEventListener("click", () => {
  error.hidden = true;
  trailer.showModal();
  video.src = "https://playthe6ix.com/media/trailer.mp4";
  video.play().catch(() => {
    if (video.error) error.hidden = false;
  });
});
video.addEventListener("error", () => {
  if (trailer.open) error.hidden = false;
});
trailer.addEventListener("close", () => {
  video.pause();
  video.removeAttribute("src");
  video.load();
});
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.querySelector(".dismiss").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}

const destinations = new Map([["#request", "other"]]);
for (const link of document.querySelectorAll(".destinations a")) {
  if (link.hash) destinations.set(link.hash, link.dataset.city);
}
// old city waitlist bookmarks now open the matching game.
function followBookmark() {
  const city = stops.find(link => !link.hash && location.hash === "#" + link.pathname.slice(1));
  if (city) location.replace(city.href);
}
window.addEventListener("hashchange", followBookmark);
followBookmark();
setupCities(() => {
  if (trailer.open) trailer.close();
}, destinations);
loadGlobe().catch(fallback);
