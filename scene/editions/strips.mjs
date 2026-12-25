// a road may lead far out of a city. the page gets the country along it in strips, each with its roads, its
// houses and its heights, when somebody comes near. here they are cut from the survey, see world/strips.js.
const long = 9216;

// a main road for the chart of the whole region, with a point every two hundred metres or so.
function line([name, width, layer, one, path]) {
  const points = path.slice(0, 2);
  for (let k = 2; k < path.length; k += 2)
    if (k === path.length - 2 || Math.hypot(path[k] - points.at(-2), path[k + 1] - points.at(-1)) > 200) points.push(path[k], path[k + 1]);
  return [name, width, layer, one, points.map(Math.round)];
}

// a way keeps its number wherever it is, so everything that throws dice with it stands where it stood.
export function cutStrips({ roads, buildings, valley, landmarks = [] }, heights, roadside = {}) {
  const { bounds: [north, from, south, to], cells: [rows, cols] } = valley;
  const count = (to - from) / long, wide = cols / count, step = long / wide;
  const strips = Array.from({ length: count }, (_, n) => {
    const changes = [], first = cols - wide * (n + 1);
    // every row begins with a height and goes on with what is added to it.
    for (let r = 0; r <= rows; r++)
      for (let c = 0, last = 0; c <= wide; c++) {
        const h = heights[r * (cols + 1) + first + c];
        changes.push(h - last);
        last = h;
      }
    return { roads: {}, buildings: [], heights: changes };
  });
  const stripOf = (z) => Math.floor((z - from) / long);
  const beyond = ([, , , , path]) => path.every((z, k) => k % 2 === 0 || z >= from);
  const city = roads.filter((road) => !beyond(road)), country = roads.filter(beyond);
  country.forEach((road, i) => {
    const west = road[4].filter((_, k) => k % 2);
    for (let n = Math.max(0, stripOf(Math.min(...west))); n <= Math.min(count - 1, stripOf(Math.max(...west))); n++) strips[n].roads[city.length + i] = road;
  });
  // what stands beside the highway lies in squares, eight to a strip, see ../calgary/region/roadside.py.
  const beside = {};
  for (const [name, square] of Object.entries(roadside)) {
    const n = Math.floor(name.split(",")[1] / 8);
    (n < 0 ? beside : ((strips[n] ?? strips.at(-1)).roadside ??= {}))[name] = square;
  }
  for (const [name, model] of landmarks) (strips[stripOf(model.at[1])].landmarks ??= []).push([name, model]);
  for (const lot of buildings) if (lot[1] >= from) strips[Math.min(count - 1, stripOf(lot[1]))].buildings.push(lot);
  return {
    strips,
    roads: city,
    buildings: buildings.filter((lot) => lot[1] < from),
    roadside: beside,
    profile: { from, long, count, north, step: (south - north) / rows, column: step, rows, cols: wide, metre: 0.1 },
    lines: country.filter(([, width, , one]) => width > 11 || (one && width > 7)).map(line),
  };
}
