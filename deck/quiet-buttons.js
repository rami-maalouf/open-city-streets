// the buttons step back while somebody drives. they stay in sight and they work, and they come
// forward as soon as a hand looks for them.
const rest = 2500;
const slow = 2.2;
const pedals = '[data-testid="drive"], [data-testid="brake"], [data-testid="handbrake"]';
// these keys change what a button says, so the button shows it.
const spoken = ["KeyC", "KeyI", "KeyN", "BracketLeft", "BracketRight"];

export function quietButtons(world, { signal }) {
  let asked = -Infinity;
  function ask() {
    asked = performance.now();
    world.removeAttribute("data-quiet");
  }
  const options = { signal, capture: true };
  world.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(pedals)) ask();
  }, options);
  // a pressed pointer looks around or steers.
  world.addEventListener("pointermove", (e) => {
    if (!e.buttons) ask();
  }, options);
  world.addEventListener("keydown", (e) => {
    if (spoken.includes(e.code)) ask();
  }, options);

  return (moving, speed) => {
    const quiet = moving && Math.abs(speed) > slow && performance.now() - asked > rest;
    if (world.hasAttribute("data-quiet") !== quiet) world.toggleAttribute("data-quiet", quiet);
  };
}
