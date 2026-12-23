// the people of the street: who is near, what they wear and what they do with their bodies.
// foot-traffic.js says where they are, people.js draws them.
import { footTraffic } from "./foot-traffic.js";
import { bodies, moves } from "./people/cast.js";
import { crowdIn } from "./people.js";
import { surfaceHeight } from "./spatial.js";
import { cast, dress } from "./wardrobe.js";

const tau = 2 * Math.PI;

export function createPedestrians(scene, district, renderer, activity, footways, clearance) {
  if (!footways || footways.bounds.some((v, i) => v !== district.bounds[i])) {
    return {
      count: 0, people: [], greeting: null,
      update: () => false, canGreet: () => false, greet: () => false, dispose() {},
    };
  }
  return createPeople(scene, renderer, footTraffic(footways, activity, surfaceHeight(scene), clearance));
}

// the move of a person and how far they are in it. a new one takes over within a moment.
function act(p, dt) {
  const { kind, size } = bodies[cast[p.clothes.who]];
  const name = p.walking > 0.4 ? (p.walking > 1.25 ? "hurry" : "walk") : "stand";
  const [first, count, long, reach] = moves[name][kind];
  if (name !== p.move) {
    p.changing = p.move ? 0 : 1;
    p.before = p.row;
    p.move = name;
  }
  p.changing = Math.min(1, p.changing + dt / 0.35);
  const ahead = reach ? (dt * p.walking * (p.speed ?? 1.3)) / (reach * size * p.scale) : dt / long;
  p.gait = (p.gait + ahead * tau) % tau;
  p.row = first + (p.gait / tau) * (count - 1);
}

export function createPeople(scene, renderer, simulate) {
  const crowd = crowdIn(scene, renderer), list = crowd.join();
  let people = [], count = 0;
  function update(pose, dt, flight, hour, closedRoad) {
    if (closedRoad && count) simulate.reset?.();
    people = closedRoad ? [] : simulate(pose, dt, flight, hour);
    count = people.length;
    for (const p of people) {
      p.clothes ??= dress(p.style);
      act(p, dt);
    }
    list.draw(people, count);
    return count > 0;
  }
  function canGreet(person) {
    return simulate.canGreet?.(person) ? people.includes(person) : false;
  }
  return {
    update,
    load: crowd.load,
    reset: simulate.reset,
    dispose() {
      simulate.greet?.(null);
      crowd.leave(list);
    },
    canGreet,
    greet(person) {
      if (person && !canGreet(person)) return false;
      return simulate.greet?.(person) ?? false;
    },
    get greeting() {
      return simulate.greeting ?? null;
    },
    get count() {
      return count;
    },
    get people() {
      return people;
    },
  };
}
