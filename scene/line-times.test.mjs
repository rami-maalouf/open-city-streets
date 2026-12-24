import { expect, test } from "bun:test";
import { timesNear } from "./editions/world/line-times.js";

// a line that passes the same place twice, with a stop between.
const corners = [[0, 0], [3000, 0], [3000, 2600], [400, 2600], [400, 9000]];
const points = [];
for (const [x, z] of corners) {
  const last = points.at(-1);
  points.push({ x, z, m: last ? last.m + Math.hypot(x - last.x, z - last.z) : 0 });
}
const line = { points, speed: 10, dwell: 20, stops: [0, 1400, 3100, 5200, 7000, 11000, points.at(-1).m].map((m, i) => ({ m, seconds: m / 10 + 20 * i })) };
line.duration = line.stops.at(-1).seconds;

function at(seconds) {
  let i = line.stops.length - 1;
  while (i > 0 && line.stops[i].seconds > seconds) i--;
  const m = line.stops[i].m + Math.max(0, seconds - line.stops[i].seconds - line.dwell) * line.speed;
  const k = Math.max(1, points.findIndex((p) => p.m >= m)), a = points[k - 1], b = points[k], t = (m - a.m) / (b.m - a.m);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

test("no vehicle near a place is missed, and none is counted twice", () => {
  for (const place of [{ x: 0, z: 0 }, { x: 2300, z: 1300 }, { x: 1700, z: 700 }, { x: 3300, z: 900 }, { x: 400, z: 5000 }, { x: 20000, z: 0 }]) {
    const times = timesNear(line, place, 900);
    for (let i = 2; i < times.length; i += 2) expect(times[i]).toBeGreaterThan(times[i - 1]);
    let inside = 0, near = 0;
    for (let seconds = 0; seconds <= line.duration + line.dwell; seconds += 0.5) {
      const p = at(seconds), listed = times.some((from, i) => i % 2 === 0 && seconds >= from && seconds <= times[i + 1]);
      if (listed) inside++;
      if (Math.hypot(p.x - place.x, p.z - place.z) >= 899) continue;
      near++;
      expect(listed).toBe(true);
    }
    // the pieces of this line are long, so the times are generous, but a place far away has none.
    if (place.x === 20000) expect(inside + near).toBe(0);
    else expect(near).toBeGreaterThan(0);
  }
});
