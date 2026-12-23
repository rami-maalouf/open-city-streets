// the solo trials and the events of a city, driven ahead of time by scene/pack/courses.mjs. the
// game follows them without a map of all the streets.
import { line, lines, readTables } from "./life-file.js";
import { route } from "./route.js";

// metres between two places where a course says how much of the road is free: for the ideal line
// of a trial, and for the lines of the rivals.
export const strides = { trial: 3, event: 2 };

// every course by its id, as a route with the way beside it. left and right say how far a car
// may leave the middle of the road, and rise how high the road lies.
export function readCourses(text) {
  const { names, courses, signs, free } = readTables(text), routes = new Map();
  lines(courses);
  let sample = 0;
  for (let i = 0; i < courses.count; i++) {
    const from = courses.start[i], to = sample + courses.samples[i];
    const way = route(line(courses, i).map((point, n) => ({ point, name: names[signs.street[from + n]] })));
    way.free = Object.fromEntries(["left", "right", "rise"].map((key) => [key, free[key].subarray(sample, to)]));
    sample = to;
    routes.set(names[courses.course[i]], way);
  }
  return routes;
}
