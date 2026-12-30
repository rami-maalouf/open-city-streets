// run against a packaged deck. check the dataset the player actually gets.
import assert from "node:assert/strict";
import { join, resolve } from "node:path";

const root = process.argv[2];
if (!root) throw Error("usage: bun scene/editions/pins.mjs /path/to/target/web-dist");
const file = (name) => join(resolve(root), "deck", name);
const { roadIndex } = await import(file("roads.js"));
const { driveArrival } = await import(file("arrival.js"));
const { readSurvey, Roads } = await import(file("region-survey.js"));
const { columns, buildings, rest } = readSurvey(Bun.gunzipSync(await Bun.file(file("region.bin")).bytes()));
const about = Object.fromEntries(rest.map(([name, text]) => [name, JSON.parse(text)]));
const data = { ...about, roads: new Roads(columns), buildings };
const index = roadIndex(data, () => 0);
for (const [name, x, z] of data.places) {
  const road = index.nearest(x, z);
  assert.ok(Number.isFinite(road.distance), name + " is unreachable");
  const car = driveArrival(data, index, road);
  assert.notEqual(car, road, name + " fell back to the original point");
  assert.ok(car.distance <= 90, name + " too far from destination");
  const [, , , oneWay, points] = data.roads.at(car.r);
  const dx = Math.sin(car.heading),
    dz = -Math.cos(car.heading);
  const k = car.k;
  if (oneWay)
    assert.ok(
      dx * (points[k + 2] - points[k]) + dz * (points[k + 3] - points[k + 1]) > 0,
      name + " faces oncoming traffic",
    );
  for (let distance = 0; distance <= 60; distance += 5) {
    const at = index.nearest(car.x + distance * dx, car.z + distance * dz);
    assert.ok(at.distance < at.width / 2 + 0.7, name + " runs out of pavement after " + distance + " m");
  }
}
console.log(root, data.places.length, "arrivals passed");
