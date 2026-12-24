// the landing practice at billy bishop: the usual approach, with a wind that nobody names. a
// buoy with orange smoke lies on the water and shows it, and then you hold the line against it.
//
// one wind does everything. it carries the aircraft and the smoke, fills the windsock and leans
// on the trees, and it stands beside the compass on the map of the flight deck.
import { journey } from "./drive-controls.js";
import { mobile } from "./mobile.js";
import { wind as air } from "./wind.js";

// which way the air moves in metres a second, as the simulation publishes it. x is south, z west.
export function windOf(text) {
  if (!text) return null;
  const [x, z] = text.split(",").map(Number);
  return { x, z };
}

// first a wind from one side, and later sometimes calm air. never the same twice in a row.
let last;
export function practise() {
  const sides = (last === undefined ? [-1, 1] : [-1, 0, 1]).filter((side) => side !== last);
  last = sides[Math.floor(Math.random() * sides.length)];
  journey("crosswind", last);
}

export function windButton() {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "flight-wind";
  button.ariaLabel = "Crosswind landing";
  button.title = "Crosswind landing (B)";
  button.innerHTML = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V3M4 4l16 3.5v5L4 16M10 5.3v9.3M15.5 6.5v7"/></svg>`;
  // the keys of the flight stay on the canvas.
  button.addEventListener("pointerdown", (event) => event.preventDefault());
  button.addEventListener("click", practise);
  return button;
}

// the buoy lies on the middle line of the runway, two hundred metres before it begins.
const buoy = { x: 1534.6, y: -1, z: 1141.9 }, orange = [1, 0.24, 0.015], life = 26, pace = mobile ? 0.38 : 0.19;

// takes the smoke of the aircraft, so that the wheels and the buoy have one kind of smoke.
export function smokeBuoy({ puff, wind }) {
  let due = 0, far = 0;
  const jitter = (size) => (Math.random() - 0.5) * size;
  const smoke = (age) => puff(
    { x: buoy.x + jitter(1.2), y: buoy.y, z: buoy.z + jitter(1.2) },
    // the hot smoke climbs first, and then the wind lays it down over the water.
    { x: jitter(2), y: 9 + jitter(3), z: jitter(2) },
    { drag: 0.7, life, from: 1.8, to: 21 + jitter(8), strength: 0.95, age, colour: orange },
  );
  return ({ wind: practice, x, z, heading, state }, dt) => {
    // the breeze of the leaves counts in eight metres a second.
    const { x: south, y: west } = air.breeze.value;
    wind.set(practice?.x ?? south * 8, 0, practice?.z ?? west * 8);
    if (!practice || state !== 2) return void (far = 0);
    const ahead = (buoy.x - x) * Math.sin(heading) - (buoy.z - z) * Math.cos(heading);
    // a new approach finds the smoke there already. behind the aircraft nobody sees it.
    if (ahead > far + 50) for (let age = life; age > 0; age -= pace) smoke(age);
    far = ahead;
    if (ahead < 0) return;
    for (due += dt; due > 0; due -= pace) smoke(due);
  };
}
