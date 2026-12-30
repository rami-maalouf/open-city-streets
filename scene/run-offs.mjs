// the run-offs of a city: the ground beside its race courses where no furniture may stand, for scene/street_set.py.
//
// a car leaves the road only on the outside of a bend that the guide takes at the limit of the tyres, and just behind it.
// so nearly every street keeps its furniture.
import { planRacingLine } from "../deck/racing-line.js";
import { route, streetGraph } from "../deck/route.js";
import { ownWay, survey } from "./pack/courses.mjs";
import { townOf } from "./pack/scenery.mjs";

// the guide pulls to the side with up to 11.8 m/s2. nearly all that cars touched on 1,764 drives through toronto, new york and san
// francisco stood less than 1.6 seconds behind the last place with a pull over 10, and within 7.5 metres of the middle of the road.
const hard = 10, seconds = 1.7, reach = 7.5;

// each one is the way beside it, and how far it reaches from there: to the left of a driver above zero, to the right below.
export function runOffs(roads, courses) {
  const directions = streetGraph(roads);
  return courses.flatMap(({ id, stops, stride, length, way: own }) => {
    const way = own ? route(ownWay(own)) : directions(...stops), found = [];
    if (!way) throw Error("no way through the stops of " + id);
    const { sample } = planRacingLine(survey(way, { roads }, { stride, length }));
    // how hard the guide pulls to the right here, and below zero to the left.
    const pull = (m) => {
      const { speed, bend } = sample(m), turn = sample(m + 2).heading - sample(m - 2).heading;
      return speed ** 2 * bend * Math.sign(Math.sin(turn));
    };
    for (let m = 0; m < way.length; m++) {
      const side = Math.sign(pull(m)), from = m;
      if (pull(m) * side < hard) continue;
      while (m < way.length && pull(m + 1) * side >= hard) m++;
      let to = m;
      for (let t = 0; t < seconds && to < way.length; to++) t += 1 / sample(to).speed;
      const between = way.points.filter((_, i) => way.lengths[i] > from && way.lengths[i] < to);
      found.push([[way.at(from), ...between, way.at(to)], side * reach]);
    }
    return found;
  });
}

// bun scene/run-offs.mjs <city>, with the streets of its map on stdin.
if (import.meta.main) {
  const { courses } = await townOf(process.argv[2]);
  await Bun.write(Bun.stdout, JSON.stringify(runOffs(await Bun.stdin.json(), courses)));
}
