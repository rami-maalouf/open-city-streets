// the round gauge behind the speed: engine revs, the red zone of this car, the gear and the pedals.
// app.contract owns the speed number. everything drawn here comes from the car.
const middle = 100;
const from = 135;
const sweep = 270;
// above this part of the redline it is time for the next gear.
const shift = 0.92;

const point = (radius, degrees) => {
  const a = (degrees * Math.PI) / 180;
  return (middle + radius * Math.cos(a)).toFixed(2) + " " + (middle + radius * Math.sin(a)).toFixed(2);
};
function arc(radius, start, end) {
  const large = Math.abs(end - start) > 180 ? 1 : 0;
  return `M${point(radius, start)}A${radius} ${radius} 0 ${large} ${end > start ? 1 : 0} ${point(radius, end)}`;
}

// the scale ends on a full thousand above the redline, as in the cars themselves.
export const scale = (redline) => Math.ceil(redline / 1000 + 0.5) * 1000;

export function face(redline) {
  const top = scale(redline) / 1000;
  const at = (thousands) => from + (sweep * thousands) / top;
  let marks = "";
  for (let i = 0; i <= top * 2; ++i) {
    const revs = i / 2;
    const hot = revs * 1000 >= redline ? " hot" : "";
    const whole = i % 2 === 0;
    // every second number is enough, and there is room to read it.
    const named = i % 4 === 0;
    const line = `<path d="M${point(77, at(revs))}L${point(whole ? 69 : 73, at(revs))}"/>`;
    const [x, y] = point(58, at(revs)).split(" ");
    marks += `<g class="mark${hot}">${line}${named ? `<text x="${x}" y="${y}">${revs}</text>` : ""}</g>`;
  }
  return `<path class="zone" d="${arc(86, at(redline / 1000), from + sweep)}"/>${marks}`;
}

export function speedometer(tach) {
  const dial = arc(86, from, from + sweep);
  tach.innerHTML = `<svg viewBox="0 0 200 200">
    <defs><linearGradient id="revs" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="150" y2="0">
      <stop stop-color="currentColor" stop-opacity=".5"/><stop offset="1" stop-color="currentColor"/>
    </linearGradient></defs>
    <path class="track" d="${dial}"/><g class="face"></g>
    <path class="revs" pathLength="1" d="${dial}"/>
    <path class="needle" d="M192 100H173"/>
    <path class="track" d="${arc(86, 126, 104)}"/><path class="track" d="${arc(86, 54, 76)}"/>
    <path class="brake" pathLength="1" d="${arc(86, 126, 104)}"/>
    <path class="throttle" pathLength="1" d="${arc(86, 54, 76)}"/>
    <text class="gear" x="100" y="163">1</text></svg>`;
  const el = (selector) => tach.querySelector(selector);
  const [plate, revs, needle, brake, throttle, gear] = [".face", ".revs", ".needle", ".brake", ".throttle", ".gear"].map(el);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let marks = [], limit, lit;
  const seen = new Map();
  // the page changes only when the picture does.
  function fill(path, part) {
    const value = Math.round(Math.min(1, Math.max(0, part || 0)) * 500) / 500;
    if (seen.get(path) === value) return false;
    seen.set(path, value);
    path.style.strokeDashoffset = 1 - value;
    // a round end shows a dot at zero.
    path.style.visibility = value ? "" : "hidden";
    return true;
  }
  return (car) => {
    if (limit !== car.redline) {
      limit = car.redline;
      plate.innerHTML = face(limit);
      marks = [...plate.querySelectorAll(".mark")];
      lit = undefined;
    }
    const part = Math.min(1, car.rpm / scale(limit));
    if (fill(revs, part)) needle.style.transform = `rotate(${from + sweep * seen.get(revs)}deg)`;
    const passed = Math.floor(car.rpm / 500);
    if (lit !== passed) marks.forEach((mark, i) => mark.classList.toggle("lit", i <= passed));
    lit = passed;
    fill(brake, car.brake);
    fill(throttle, car.throttle);
    tach.classList.toggle("redline", car.rpm >= shift * limit);
    const name = car.gear < 0 ? "R" : String(car.gear);
    if (gear.textContent === name) return;
    gear.textContent = name;
    gear.classList.toggle("reverse", car.gear < 0);
    if (!still.matches) gear.animate({ transform: ["scale(1.4)", "scale(1)"] }, { duration: 220, easing: "ease-out" });
  };
}
