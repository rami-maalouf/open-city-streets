import { expect, test } from "bun:test";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openLife } from "../../pack/life.mjs";

// the regional build places shared modules and the selected city in one deck.
const scene = join(import.meta.dir, "../..");
const shared = (await readdir(join(scene, "../deck"))).filter(
  (name) => name.endsWith(".js") && name !== "location.js",
);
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
      const stage = (source, name) => copyFile(join(scene, source, name), join(dir, name));
      // match the build order so new material imports also resolve in the test deck.
      await Promise.all(shared.map((file) => stage("../deck", file)));
      await stage("editions/world", "activity-profile.js");
      for (const file of ["location.js", "signs.js", "courses.js"]) await stage(city, file);
      const own = await readdir(join(scene, city, "deck"));
      for (const file of own.filter((name) => name.endsWith(".js"))) await stage(city + "/deck", file);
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
