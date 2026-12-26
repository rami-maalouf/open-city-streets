// the ways of the trials and events of a city, for scene/street_set.py: where a racing car may
// go, nothing may stand. the roads come on stdin as [{ name, width, one, points }]; the answer
// is a list of courses, each a list of [x, z, half the width of the street at that point].
import { streetSearch } from "../deck/route.js";
import { townOf } from "./pack/scenery.mjs";

const [city = "toronto"] = process.argv.slice(2);
const roads = JSON.parse(await new Response(Bun.stdin.stream()).text());
const search = streetSearch(roads), width = new Map(roads.map(({ name, width }) => [name, width]));
const { courses } = await townOf(city);
const ways = [];
for (const { stops } of courses) {
  const line = search(...stops);
  if (line) ways.push(line.map(({ point: [x, z], name }) => [x, z, (width.get(name) ?? 8) / 2]));
}
process.stdout.write(JSON.stringify(ways));
