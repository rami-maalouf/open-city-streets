// a finished trial on the big screen of the mall: what the poster says, and the choice of its design.
import { designs, hanging, high, keep, show, wide } from "./mall-poster.js";
import { clock } from "./sprint.js";

// what a poster says about a run. only a finished run has one: its time is one that the player drove.
export function posterOf(race, colour) {
  if (race?.phase !== "complete" || !(race.elapsed > 0)) return null;
  const { name, route } = race.course, step = Math.ceil(route.points.length / 120);
  const line = route.points.filter((_, i) => i % step === 0 || i === route.points.length - 1).map(([x, z]) => [Math.round(-z), Math.round(x)]);
  return { design: hanging()?.design ?? 0, time: clock(race.elapsed), record: race.record, paint: colour, name, metres: Math.round(route.length), line };
}

// in the curb lane of dundas street, where the whole screen stands above the canopy of the square.
const spot = { x: -1736, z: -962, heading: 2.753 };

// choose a design in front of the real screen. like a replay, this only changes what is drawn:
// the car itself waits at the finish.
export function posterPanel(view, controls, done) {
  const ui = document.createElement("section");
  ui.className = "poster-choice";
  ui.hidden = true;
  ui.setAttribute("aria-label", "Poster at Yonge and Dundas");
  ui.innerHTML = `<header><b>YOUR POSTER</b><span>Yonge and Dundas</span></header>
    <div class="designs" role="group" aria-label="Design">${designs.map(({ name }) => `<button type="button" aria-pressed="false"><canvas width="${wide / 5}" height="${high / 5}"></canvas>${name}</button>`).join("")}</div>
    <div class="poster-actions"><button type="button" class="poster-cancel">Cancel</button><button type="button" class="poster-keep">Put it up</button></div>`;
  view.append(ui);
  const choices = [...ui.querySelectorAll(".designs button")];
  let draft = null, pose = null;
  function choose(design) {
    draft = { ...draft, design };
    choices.forEach((button, i) => button.setAttribute("aria-pressed", String(i === design)));
    show(draft);
    controls.schedule();
  }
  function close() {
    if (ui.hidden) return;
    ui.hidden = true;
    draft = null;
    delete view.dataset.replay;
    controls.resetCamera();
    controls.focus();
    controls.schedule();
    done();
  }
  const cancel = () => {
    if (ui.hidden) return;
    show(hanging());
    close();
  };
  const hang = () => {
    keep(draft);
    close();
  };
  choices.forEach((button, i) => (button.onclick = () => choose(i)));
  ui.querySelector(".poster-cancel").onclick = cancel;
  ui.querySelector(".poster-keep").onclick = hang;
  return {
    open(poster, from) {
      if (!poster) return;
      draft = poster;
      pose = { ...from, ...spot, carX: spot.x, carZ: spot.z, carHeading: spot.heading, roadY: undefined, carY: undefined, speed: 0, steering: 0, impact: 0 };
      choices.forEach((button, design) => {
        const c = button.querySelector("canvas").getContext("2d");
        c.setTransform(0.2, 0, 0, 0.2, 0, 0);
        designs[design].draw(c, { ...poster, design });
      });
      view.dataset.replay = "true";
      ui.hidden = false;
      controls.resetCamera();
      choose(poster.design);
      choices[poster.design].focus({ preventScroll: true });
    },
    cancel,
    frame: () => (ui.hidden ? undefined : { pose }),
    get active() { return !ui.hidden; },
    playing: false,
    key(e) {
      const turn = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
      if (e.key === "Escape") cancel();
      else if (turn) {
        const next = (draft.design + turn + designs.length) % designs.length;
        choose(next);
        choices[next].focus({ preventScroll: true });
      } else if (e.code === "Enter" && !e.target.closest?.(".poster-choice button")) hang();
    },
  };
}
