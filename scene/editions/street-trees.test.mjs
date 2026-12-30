import { expect, test } from "bun:test";
import { join } from "node:path";
import { species } from "../../deck/species.js";

const listed = (city) => Bun.file(join(import.meta.dir, "..", city, "trees.json")).json();

for (const [city, common] of Object.entries({ nyc: ["honeyLocust", "calleryPear", "elm", "ginkgo"], sf: ["londonPlane", "brisbaneBox", "ficus", "eucalyptus", "canaryPalm"], calgary: ["elm", "ash", "poplar", "spruce"] }))
  test(`${city}: the trees of the survey have a model, a size and the species of their city`, async () => {
    const { kinds, trees } = await listed(city), count = new Map();
    for (const [, , kind, height] of trees) {
      const name = kinds[kind];
      count.set(name, (count.get(name) ?? 0) + 1);
      expect(name === "" || name in species).toBeTrue();
      expect(height).toBeGreaterThan(2);
      expect(height).toBeLessThanOrEqual(30);
    }
    expect(trees.length).toBeGreaterThan(3000);
    // the page chooses a kind for the few whose name nobody knows.
    expect(count.get("") / trees.length).toBeLessThan(0.15);
    count.delete("");
    const most = [...count].sort(([, a], [, b]) => b - a).map(([name]) => name);
    expect(new Set(most.slice(0, common.length))).toEqual(new Set(common));
  });

test("the palms of the embarcadero stand before the ferry building", async () => {
  const { kinds, trees } = await listed("sf"), palms = trees.filter(([x, , kind]) => kinds[kind] === "canaryPalm" && x < 500);
  expect(palms.length).toBeGreaterThan(60);
  for (const [, , , height] of palms) expect(height).toBeGreaterThan(10);
});
