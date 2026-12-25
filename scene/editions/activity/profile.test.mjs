import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openLife } from "../../pack/life.mjs";

// the regional build places shared modules and the selected city in one deck, and a file of the city wins. this brings
// only the modules that the test loads. the whole deck of five cities is a thousand files, and that took more than
// thirty seconds on a busy drive.
const scene = join(import.meta.dir, "../..");
async function stage(dir, city, names) {
  const places = [join(scene, city, "deck"), join(scene, city), join(scene, "editions/world"), join(scene, "../deck")];
  const known = new Set();
  async function bring(name) {
    if (known.has(name)) return;
    known.add(name);
    const found = await Promise.all(places.map((place) => Bun.file(join(place, name)).exists()));
    const text = await Bun.file(join(places[found.indexOf(true)], name)).text();
    await Bun.write(join(dir, name), text);
    await Promise.all([...text.matchAll(/(?:from|import)\s*\(?\s*"\.\/([\w-]+\.js)"/g)].map(([, next]) => bring(next)));
  }
  await Promise.all(names.map(bring));
}
const focus = { x: 0, z: 0, speed: 0, carX: 110, carZ: 110, carHeading: 0, spectating: true };
const paths = {
  walks: Array.from({ length: 10 }, (_, i) => [
    [i * 5, -90],
    [i * 5, 90],
  ]),
  crossings: [],
};

for (const city of ["nyc", "beirut", "dubai", "sf", "calgary"]) {
  test(city + " applies local activity to traffic and to stable sidewalk occupants", async () => {
    const dir = await mkdtemp(join(tmpdir(), "city-activity-"));
    try {
      await stage(dir, city, ["location.js", "activity-profile.js", "traffic-flow.js", "foot-traffic.js"]);
      const { place } = await import(join(dir, "location.js"));
      const { activityAt } = await import(join(dir, "activity-profile.js"));
      const { demand } = await import(join(dir, "traffic-flow.js"));
      const { footTraffic } = await import(join(dir, "foot-traffic.js"));
      place.activityAt = activityAt;
      const life = openLife({ footways: paths });
      const traffic = demand(life);
      const walkers = footTraffic(life);
      life.work();
      const count = (hour) => walkers(focus, 0, null, hour).length;
      for (let i = 0; i < 96; i++) {
        const hour = i / 4;
        const sample = activityAt(hour);
        expect(sample).toEqual(activityAt(hour - 24));
        expect(sample.traffic).toBeGreaterThanOrEqual(0.2);
        expect(sample.traffic).toBeLessThanOrEqual(1.28);
        expect(sample.walking).toBeGreaterThanOrEqual(0.2);
        expect(sample.walking).toBeLessThanOrEqual(1);
        expect(traffic(0, 0, hour)).toBe(sample.traffic);
      }
      expect(activityAt(0).walking).toBeCloseTo((activityAt(23.5).walking + activityAt(0.5).walking) / 2);
      expect(traffic(0, 0, 8)).toBeGreaterThan(traffic(0, 0, 3));
      expect(count(18)).toBeGreaterThan(count(3));
      if (city === "nyc") {
        expect(activityAt(3.5).traffic).toBeCloseTo(0.2 + (1.08 * (92737 / 3964)) / (558316 / 3967), 8);
        expect(activityAt(3.5).walking).toBeCloseTo(0.2 + (0.8 * (15308 / 21904)) / (170830 / 21920), 8);
      }
      if (city === "dubai") expect(count(20.5)).toBeGreaterThan(count(14.5));
      if (city === "beirut") expect(traffic(0, 0, 8.5)).toBeGreaterThan(traffic(0, 0, 11.5));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000); // a busy machine needs more than the usual five seconds.
}
