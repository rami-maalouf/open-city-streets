// the solo trials of this city, and where its first route leads.
import { place } from "./location.js";
import { streetGraph } from "./route.js";
export { distance, metres, shortName, streetGraph } from "./route.js";

export const start = place.start;
export const eaton = place.destination;
export const harbour = [228, -298];

export const tracks = (place.trials ?? [
  ["eaton", "Eaton Centre", [start, eaton]],
  ["quay", "Harbourfront", [start, harbour]],
  [
    "circuit",
    "Downtown circuit",
    [start, eaton, [-1567.22, -245.37], [-773.01, -540.06], [-592.96, 63.27], [-104.19, 29.97], start],
  ],
]).map(([id, name, stops]) => ({ id, name, stops }));

// drive the trials on a street map. the game reads the finished ones, see deck/course-file.js.
export function makeCourses(roads, trials) {
  const directions = streetGraph(roads);
  const list = trials?.map(([id, name, stops]) => ({ id, name, stops })) ?? tracks;
  return { directions, courses: list.map(({ id, name, stops }) => ({ id, name, route: directions(...stops) })) };
}
