// the buttons step back while somebody drives. they stay in sight and they work, and they come
// forward as soon as a hand looks for them.
const rest = 2500;
const slow = 2.2;
// so long somebody drives before the keys at the bottom go away.
const learned = 10000;
const pedals = '[data-testid="drive"], [data-testid="brake"], [data-testid="handbrake"]';
// these keys change what a button says, so the button shows it.
const spoken = ["KeyC", "KeyI", "KeyN", "BracketLeft", "BracketRight"];

export function quietButtons(world, { signal }) {
  let asked = -Infinity, driven = 0, last;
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
    const now = performance.now();
    if (moving && Math.abs(speed) > slow && last) driven += Math.min(100, now - last);
    last = now;
    if (driven > learned) world.toggleAttribute("data-knows", true);
    const quiet = moving && Math.abs(speed) > slow && performance.now() - asked > rest;
    if (world.hasAttribute("data-quiet") !== quiet) world.toggleAttribute("data-quiet", quiet);
  };
}
