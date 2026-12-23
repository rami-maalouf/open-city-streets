// what the packer made of a city, for the browser checks and the tools. a check compares the
// game with the files, and never with the code that the game itself reads them with.
import { cityFiles, readText, townFile } from "../deck/cell-file.js";
import { cellOf } from "../deck/cells.js";
import { readCourses } from "../deck/course-file.js";
import { cityEvents } from "../deck/events.js";
import { line, readLife } from "../deck/life-file.js";
import { tracks } from "../deck/routes.js";

const local = new URL("../deck/city/", import.meta.url);
const read = async (url) => (url.protocol === "file:" ? Bun.file(url) : await fetch(url)).json();

// the solo trials and the events of toronto with their ways.
export async function packedCourses(city = local) {
  const index = await read(new URL("index.json", city));
  const ways = readCourses(await readText(new URL(townFile(index, "courses"), city)));
  return {
    courses: tracks.map((track) => ({ ...track, route: ways.get("trial/" + track.id) })),
    events: cityEvents(({ id }) => ways.get("event/" + id)),
  };
}

// the streets around a place, as { name, width, one, points }, with the bounds of the city.
export async function packedStreets(x, z, city = local) {
  const index = await read(new URL("index.json", city));
  const file = cityFiles(index).find((file) => file.kind === "life" && file.x === cellOf(x) && file.z === cellOf(z));
  if (!file) return { bounds: index.bounds, roads: [] };
  const { names, streets } = readLife(await readText(new URL(file.name, city)), file.x, file.z);
  const roads = Array.from({ length: streets?.count ?? 0 }, (_, i) =>
    ({ name: names[streets.name[i]], width: streets.width[i], one: Boolean(streets.one[i]), points: line(streets, i) }));
  return { bounds: index.bounds, roads };
}
