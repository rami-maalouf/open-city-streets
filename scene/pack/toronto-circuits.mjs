// the exhibition place circuits cross the edge of the detailed district. use the
// same street junctions and grades as the regional map, only while packing.
import { entries } from "../../deck/events.js";
import { roadIndex } from "../../deck/gta/shared.js";
import { readTerrain } from "../../deck/gta/terrain.js";
import { route, streetSearch } from "../../deck/route.js";
import { readSurvey, Roads } from "../editions/world/region-survey.js";

// restrict the race to the streets closed for the event. in particular, a stop
// under the gardiner must never snap to a faster route on the deck above.
const streets = new Set([
  "Lake Shore Boulevard West", "Ontario Drive", "Princes' Boulevard", "Canada Boulevard",
  "Manitoba Drive", "Fleet Street", "Fort York Boulevard", "Bremner Boulevard", "Spadina Avenue",
  "Blue Jays Way", "Front Street West", "Bay Street", "York Street", "British Columbia Road",
  "Saskatchewan Road", "Nunavut Road", "Nova Scotia Avenue",
]);

async function waterfront() {
  const read = async name => Bun.gunzipSync(await Bun.file(new URL("../../deck/gta/" + name + ".bin", import.meta.url)).bytes());
  const { columns, rest } = readSurvey(await read("region"), { indexed: true });
  const map = new Roads(columns);
  const { core, bounds, step, rises } = Object.fromEntries(rest
    .filter(([key]) => ["core", "bounds", "step", "rises"].includes(key))
    .map(([key, text]) => [key, JSON.parse(text)]));
  const grades = new Map(rises);
  const course = [], roads = [], outside = [];
  for (let r = 0; r < map.length; r++) {
    if (!streets.has(columns.names[columns.name[r]])) continue;
    const [name, width, layer, one, p] = map.at(r);
    const points = Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2], p[i * 2 + 1]]);
    if (!points.some(([x, z]) => x > -900 && x < 1500 && z > -1400 && z < 3300)) continue;
    // travel both ways on closed streets, but keep the original widths and
    // directions for the surface sampler. downtown uses its own pavement.
    const road = { name, width, points };
    course.push(road);
    if (points.some(([x, z]) => x > core[2] || z > core[3])) {
      roads.push(road);
      outside.push([name, width, layer, one, p.slice(), ...(grades.has(r) ? [grades.get(r), true] : [])]);
    }
  }
  const { height } = readTerrain({ bounds, step }, (await read("terrain")).buffer);
  const index = roadIndex({ roads: outside, core, rises, airports: [], buildings: [] }, height);
  const survey = {
    roads,
    height(x, z) {
      if (index.gap(x, z) <= 0) return;
      return index.paving(index.nearest(x, z), x, z);
    },
  };
  return { search: streetSearch(course), survey };
}

const { search, survey: circuitSurvey } = await waterfront();

// the turn off lake shore is a 135 degree hairpin. round its apex within
// the two carriageways so the line never points up the interchange ramp.
function hairpin(line) {
  const turn = line.findIndex(step => step.name === "British Columbia Road");
  if (turn < 0) return line;
  const way = route(line), m = way.lengths[turn - 1];
  const a = way.at(m - 16), b = way.at(m), c = way.at(m + 16);
  const arc = [0, .25, .5, .75, 1].map(t => ({
    point: a.map((n, i) => n * (1 - t) ** 2 + 2 * b[i] * t * (1 - t) + c[i] * t * t),
    name: line[t <= .5 ? turn - 1 : turn].name,
  }));
  const first = way.lengths.findIndex(d => d >= m - 16);
  const last = way.lengths.findIndex(d => d > m + 16);
  return [...line.slice(0, first), ...arc, ...line.slice(last)];
}

function lap(grid, ...stops) {
  const line = search(grid, ...stops, grid);
  if (!line) throw Error("disconnected circuit at " + grid);
  return hairpin(line);
}

// smit patel's three earlier toronto layouts. follow the mapped dogleg on
// ontario drive between the two sections of princes' boulevard.
const west = [[681, 1393], [911, 1569], [1058, 1938], [1112, 2143]];
const princes = [[965, 2256], [834, 1914]];
const fort = [
  [572, 1218], ...west, [1100, 2273], ...princes, [667, 1468], [520, 1502], [489, 1349],
  [488, 1239], [473, 1237], [380, 1188], [263, 833], [201, 735], [137, 524], [75, 333], [10, 135],
];
const lake = [[-48, -770], [53, -504], [180, 43], [380, 492], [536, 837]];

const circuits = {
  endurance: lap([569, 1146.9], ...fort,
    [-74, 134], [-134, -39], [-303, -22], [-586, -1000], [-275, -1094], ...lake),
  shortcut: lap([545.7, 912.4], ...fort,
    [-11, 3], [26, -178], [-79, -367], [-247, -808], [-103, -851], ...lake),
  exhibition: lap([1157.5, 2433.5],
    [1185, 2682], [1026, 3036], [899, 2685], [858, 2565], [893, 2282], ...princes,
    [669, 1990], [695, 2149], [594, 2184], [421, 1720], [520, 1502], [489, 1459],
    [473, 1237], [488, 1239], [574, 1229], ...west),
};

// store identical laps, dropping the duplicate point at the finish line.
export const torontoEvents = entries.map(event => {
  if (!event.regional) return event;
  const path = circuits[event.id];
  const line = Array.from({ length: event.laps }, (_, i) => i ? path.slice(1) : path).flat();
  const way = {
    points: line.map(step => step.point.map(n => Math.round(n * 100) / 100)),
    names: line.map(step => step.name),
    survey: circuitSurvey,
  };
  return { ...event, way };
});
