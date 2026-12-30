// the person that somebody plays: one of the people of the street, who does what the keys say.
import { act, pose } from "./pedestrians.js";
import { crowdIn } from "./people.js";
import { hero, seasonOf, umbrellaOf } from "./wardrobe.js";

// one after the other, for somebody who stands and has nothing to do.
const idle = ["stand", "look", "rest", "wait"];

// outfit gives the clothes for the weather of the moment.
export function createPlayer(renderer, outfit = hero) {
  const p = { style: 4, scale: 1, walk: "brisk", gait: 0, look: 0, around: 0, distance2: 4, seen: 0 };
  let home, crowd, list;
  function leave() {
    if (home) crowd.leave(list);
    home = null;
  }
  return {
    leave,
    hide: () => home && list.draw([], 0),
    // a street and each room draw the people who stand in them.
    update(scene, driver, now, dt) {
      if (scene !== home) {
        leave();
        home = scene;
        crowd = crowdIn(scene, renderer);
        list = crowd.join(pose);
        crowd.load();
      }
      p.umbrella = !driver.room && driver.sky === "rain" ? umbrellaOf(p.style) : 0;
      const season = seasonOf(driver);
      if (p.season !== season) Object.assign(p, { season, clothes: outfit() });
      if (p.y === undefined && !driver.room) alight(p, driver, now);
      behave(p, now, dt);
      list.draw([p], 1);
    },
  };
}

// whoever steps out of a car comes up from its seat.
export function alight(p, { carX, carZ }, { x, z }) {
  if (Math.hypot(carX - x, carZ - z) > 3) return;
  p.move = "sit";
  p.out = [(carX - x) * 0.3, (carZ - z) * 0.3];
}

// yaw is where they face, speed how fast they go that way and turn how fast they turn.
export function behave(p, { x, y, z, yaw, speed, turn, hello }, dt) {
  const still = Math.abs(speed) < 0.3, soon = 1 - Math.exp(-dt * 8);
  p.seen += dt;
  p.x = x;
  p.z = z;
  p.yaw = yaw;
  // a kerb takes a moment.
  p.y = y + ((p.y ?? y) - y) * Math.exp(-dt * 16);
  p.walking = Math.abs(speed) / 1.6;
  p.back = speed < 0;
  p.stand = idle[Math.floor(p.seen / 11) % idle.length];
  // on the spot they step around, and they look where they turn to.
  p.around += ((still ? Math.min(0.55, Math.abs(turn) * 0.4) : 0) - p.around) * soon;
  p.look += (Math.max(-0.7, Math.min(0.7, turn * -0.3)) - p.look) * soon;
  if (hello) p.reply ??= { age: 0, weight: 1 };
  if (p.reply && (p.reply.age += dt) > 2.6) p.reply = null;
  act(p, dt);
  if (p.out) {
    const rest = 1 - p.changing;
    p.x += p.out[0] * rest;
    p.z += p.out[1] * rest;
    if (!rest) p.out = null;
  }
}
