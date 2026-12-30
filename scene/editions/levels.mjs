// the map of a region only says whether a road lies below the ground, on it or above it. where bridges pass over other bridges,
// levels.py has found out which one is the upper one. this gives those roads their true levels. source finds a file of the city.
export async function trueLevels(source, roads) {
  const file = Bun.file(source("region/levels.json"));
  if (!(await file.exists())) return;
  const { roads: many, levels } = await file.json();
  if (many !== roads.length) throw Error("the map has changed. run scene/editions/levels.py again");
  for (const [r, level] of Object.entries(levels)) {
    if (Math.sign(level) !== Math.sign(roads[r][2])) throw Error("road " + r + " is on the wrong side of the ground. run scene/editions/levels.py again");
    roads[r][2] = level;
  }
}
