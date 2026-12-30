// the people of the street: who is near, what they wear and what they do with their bodies.
// foot-traffic.js says where they are, people.js draws them.
import { footTraffic } from "./foot-traffic.js";
import { bodies, moves } from "./people/cast.js";
import { crowdIn } from "./people.js";
import { begin, bone, look, mix, over, tumble } from "./pose.js";
import { surfaceHeight } from "./spatial.js";
import { cast, dress, seasonOf, umbrellaOf } from "./wardrobe.js";

const tau = 2 * Math.PI;
const fade = (x) => Math.max(0, Math.min(1, x));

export function createPedestrians(scene, life, renderer, clearance) {
  return createPeople(scene, renderer, footTraffic(life, surfaceHeight(scene), clearance));
}

// neighbours do not walk alike: of the walks that suit a speed, everybody has their own.
const walks = ["stroll", "amble", "walk", "stride", "brisk", "hurry", "jog", "run"];
const stands = ["stand", "rest", "wait", "look"];
function habits(p) {
  const { kind, size } = bodies[cast[p.clothes.who]], speed = (p.speed ?? 1.3) / (size * p.scale);
  const far = (name) => Math.abs(Math.log((speed * moves[name][kind][2]) / moves[name][kind][3]));
  const suit = [...walks].sort((a, b) => far(a) - far(b));
  p.walk = suit[(p.style >>> 3) % (far(suit[1]) < 0.18 ? 2 : 1)];
  p.stand = stands[(p.style >>> 7) % stands.length];
}

// of a group one person talks for a while, the others listen, and now and then they laugh.
function converse({ talk: { size, seed }, place, seen }) {
  const beat = Math.floor(seen / 6.5) + seed, dice = Math.imul(beat, 0x9e3779b1) >>> 16;
  return dice % size === place ? (beat % 2 ? "talk" : "chat") : dice % 5 ? "listen" : "laugh";
}

// the move of a person and how far they are in it. a step covers the ground that they cover,
// so no foot slides. a new move takes over within a moment.
export function act(p, dt) {
  const { kind, size } = bodies[cast[p.clothes.who]];
  if (!p.walk) habits(p);
  // from far away the clip holds the umbrella, and close by the arm does it in any move.
  const name = p.umbrella && p.distance2 > 200 ? (p.walking > 0.4 ? "walkUmbrella" : "shelter")
    : p.walking > 2.4 ? "run" : p.walking > 1.25 ? "hurry" : p.walking > 0.4 ? p.walk
    : p.talk && typeof p.talk === "object" ? converse(p) : p.stand;
  const [first, count, long, reach] = moves[name][kind];
  if (name !== p.move) {
    p.changing = p.move ? 0 : 1;
    p.before = p.row ?? moves[p.move ?? name][kind][0];
    // it takes longer to get up from a seat or to sit down on it.
    p.takes = p.move === "sit" || name === "sit" ? 0.9 : 0.35;
    p.move = name;
  }
  p.changing = Math.min(1, p.changing + dt / p.takes);
  const covered = Math.hypot(p.x - p.lastX, p.z - p.lastZ);
  p.lastX = p.x;
  p.lastZ = p.z;
  // whoever comes back into the street has not walked there from where they were seen last.
  const ahead = reach ? (covered < 0.5 ? covered / (reach * size * p.scale * (name === "run" ? leap : 1)) : 0) : dt / long;
  p.gait = (p.gait + (p.back ? tau - ahead * tau : ahead * tau)) % tau;
  p.row = first + (p.gait / tau) * (count - 1);
}

// people run faster than the one in the clip, with longer steps.
export const leap = 1.35;
const [leftArm, rightArm] = ["left", "right"].map((side) => ["Collar", "Arm", "Elbow", "Hand", "Fingers", "Thumb"].map((name) => bone[side + name]));
// the row of a move after a share of its cycle.
function at(name, kind, share) {
  const [first, count] = moves[name][kind];
  return first + (share % 1) * (count - 1);
}
// bend the skeleton of somebody close by.
export function pose(p) {
  const { kind, size } = bodies[cast[p.clothes.who]], { fall, reply } = p;
  // somebody who turns on the spot steps around.
  const around = p.around > 0.02 ? p.around : 0, now = p.changing * (1 - around);
  begin();
  if (p.move === "run") {
    // what the legs do in turns gets larger, and what they do together stays.
    mix(p.row, (now * (1 + leap)) / 2);
    mix(at("run", kind, p.gait / tau + 0.5), (now * (1 - leap)) / 2);
  } else mix(p.row, now);
  if (p.changing < 1) mix(p.before, 1 - around - now);
  if (around) mix(at("stroll", kind, p.seen * 0.9), around);
  if (fall) return tumble(kind, fall, size * p.scale, p.style % 7);
  if (reply) {
    const [first, count, long] = moves.wave[kind], t = reply.age - 0.18;
    const share = fade(Math.min(t / 0.25, (long - t) / 0.3)) * reply.weight;
    if (share > 0) over(first + (t / long) * (count - 1), share, rightArm);
  }
  if (p.umbrella) over(moves.walkUmbrella[kind][0], 1, leftArm);
  // a glance to the side now and then, and less from far away, where nobody has it.
  const calm = fade(1.4 - p.distance2 / 140) * (1 - (reply?.weight ?? 0));
  look((p.look || 0) + calm * 0.22 * Math.sin(p.style % 7 + p.seen * 0.9), reply ? 0.05 * reply.weight * Math.sin(6.5 * reply.age) : 0);
}

export function createPeople(scene, renderer, simulate) {
  const crowd = crowdIn(scene, renderer), list = crowd.join(pose);
  let people = [], count = 0, seconds = 0;
  // lights is the clock of the traffic lights.
  function update(pose, dt, flight, hour, closedRoad, lights) {
    seconds += dt;
    if (closedRoad && count) simulate.reset?.();
    people = closedRoad ? [] : simulate(pose, dt, flight, hour, lights);
    count = people.length;
    const season = seasonOf(pose);
    for (const p of people) {
      // whoever comes in clothes of their own keeps them in any weather.
      if (p.season ? p.season !== season : !p.clothes) {
        p.clothes = dress(p.style, hour);
        p.season = season;
        p.walk = null;
      }
      p.seen = seconds;
      // somebody on a platform or in a door has closed it.
      p.umbrella = p.path && pose?.sky === "rain" ? umbrellaOf(p.style) : 0;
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
    guests: simulate.guests ?? [],
    reset: simulate.reset,
    dispose() {
      simulate.greet?.(null);
      crowd.leave(list);
    },
    canGreet,
    sink(depth) {
      list.sunk = depth;
    },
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
