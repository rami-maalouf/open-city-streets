// drive every trial and event of a city once, so the game never needs all of its streets. each
// course keeps its way, and how much of the road is free beside parked cars and posts.
import { strides } from "../../deck/course-file.js";
import { eventStops } from "../../deck/events.js";
import { route, streetSearch } from "../../deck/route.js";
import { spatialGrid } from "../../deck/spatial.js";
import { sheet, write, writeLife } from "./life.mjs";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
// half the width that a course reserves for a car. a wider one takes the rest off by itself.
export const body = 0.94;
const clearance = body + 0.28;
// no car goes further from the middle than this, see lanes in deck/rival-drivers.js.
const furthest = 3;

// says how far a car can go to both sides at any place of a street.
function freeRoad({ roads, obstacles = [], props = [] }, parking, length) {
  const widths = spatialGrid(20), objects = spatialGrid(20);
  for (const road of roads) for (let i = 1; i < road.points.length; i++) {
    const [x, z] = road.points[i - 1], [u, v] = road.points[i];
    widths.add(Math.min(x, u) - 1, Math.min(z, v) - 1, Math.max(x, u) + 1, Math.max(z, v) + 1,
      { x, z, dx: u - x, dz: v - z, width: road.width });
  }
  const include = (x, z, r) => objects.add(x - 8, z - 8, x + 8, z + 8, { x, z, r });
  for (const [x, z, r] of obstacles) include(x, z, r);
  for (const { x, z } of props) include(x, z, 0.22);
  for (const [x, z, angle] of parking) {
    for (const t of [-1.27, 0, 1.27]) include(x - Math.sin(angle) * t, z - Math.cos(angle) * t, 0.99);
  }
  return ([x, z], heading) => {
    let width = 9.5, best = 1;
    for (const edge of widths.at(x, z)) {
      const u = x - edge.x, v = z - edge.z;
      const t = clamp((u * edge.dx + v * edge.dz) / (edge.dx ** 2 + edge.dz ** 2 || 1), 0, 1);
      const d = (u - t * edge.dx) ** 2 + (v - t * edge.dz) ** 2;
      if (d < best) {
        best = d;
        width = edge.width;
      }
    }
    let right = clamp(width / 2 - (width < 7 ? 2.12 : 1.36), 0, furthest), left = -right;
    const co = Math.cos(heading), si = Math.sin(heading);
    for (const { r, ...at } of objects.at(x, z)) {
      const u = at.x - x, v = at.z - z;
      if (Math.abs(u * si - v * co) > length + 1.2 + r) continue;
      const side = u * co + v * si;
      if (side > 0) right = Math.min(right, Math.max(0, side - r - clearance));
      else left = Math.max(left, Math.min(0, side + r + clearance));
    }
    return { left, right };
  };
}

// how far a course says what is free, for one route. length is half of the car.
export function survey(way, district, { parking = [], stride = strides.event, length = 2.25, height = () => 0, region } = {}) {
  if (region) district = { ...district, roads: district.roads.concat(region.roads) };
  const free = freeRoad(district, parking, length), count = Math.max(2, Math.ceil(way.length / stride));
  const rows = Array.from({ length: count + 1 }, (_, i) => {
    const along = (i * way.length) / count, point = way.at(along);
    return { ...free(point, way.heading(along)), rise: region?.height(...point) ?? height(...point) };
  });
  return Object.assign(way, { free: Object.fromEntries(["left", "right", "rise"].map(key => [key, Float64Array.from(rows, row => row[key])])) });
}

// the ways of events on a street map, for cityEvents in deck/events.js. the game reads finished
// ones, and the tests and the tools drive their own.
export function eventWays(district, options) {
  const search = courseSearch(district.roads);
  return (entry) => {
    const line = search({ ...entry, stops: eventStops(entry) });
    return line && survey(route(line), district, { ...options, region: entry.way?.survey });
  };
}

// a closed circuit can reverse a one-way street. keep the normal graph for every other trip.
export function courseSearch(roads) {
  const directions = streetSearch(roads);
  let closed;
  return ({ stops, way, contraflow }) => {
    if (way) return way.points.map((point, i) => ({ point, name: way.names?.[i] ?? way.name }));
    if (!contraflow) return directions(...stops);
    closed ??= streetSearch(roads.map(road => ({ ...road, one: false })));
    return closed(...stops);
  };
}

// courses are { id, stops, stride, length }, or a way of their own. the text goes into a file for deck/course-file.js.
export function driveCourses(courses, district, { parking, height } = {}) {
  const search = courseSearch(district.roads), file = sheet();
  for (const course of courses) {
    const { id, stride, length } = course;
    const line = search(course);
    if (!line) throw Error("no way through the stops of " + id);
    // the game reads whole centimetres, so measure along those.
    for (const step of line) step.point = step.point.map(n => Math.round(n * 100) / 100);
    const { free: { left, right, rise } } = survey(route(line), district, { parking, stride, length, height, region: course.way?.survey });
    write(file, "courses", { course: id, samples: left.length }, line.map(({ point }) => point));
    for (const { name } of line) write(file, "signs", { street: name });
    left.forEach((_, i) => write(file, "free", { left: left[i], right: right[i], rise: rise[i] }));
  }
  return writeLife(file);
}
