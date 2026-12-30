import { expect, test } from "bun:test";
import list from "../../deck/facades.json";
import { createRoads, roadIndex } from "../../deck/gta/shared.js";
import { Raycaster, Scene, Vector3 } from "../../deck/three.js";

test("the road, wall and underside of a gta ramp meet around both kinds of bend", () => {
  // the two pieces belong to different chunks. look out from the bend through the gap between their old square ends.
  for (const turn of [-1, 1]) {
    const x = 5040, z = 100, land = () => 0;
    const line = [x - 25, z, x, z, x + 25, z + turn * 15];
    const road = ["Interchange", 10, 1, 1, line, [680, 680, 680], true];
    const data = { roads: [road], buildings: [], airports: [], core: [-100, -100, 100, 100] };
    const scene = new Scene();
    const streets = createRoads(scene, data, land, roadIndex(data, land), { facades: { list } });
    do streets.update({ x, z }); while (streets.busy());
    const hit = (from, direction) => new Raycaster(from, direction, 0, 6).intersectObject(scene)[0]?.distance ?? -1;
    for (const angle of [0.1, 0.27, 0.43]) {
      const out = new Vector3(Math.sin(angle), 0, -turn * Math.cos(angle));
      expect(hit(new Vector3(x, 7.4, z), out)).toBeGreaterThan(5);
      expect(hit(new Vector3(x, 5.9, z), out)).toBeGreaterThan(5);
      const above = new Vector3(x, 10, z).addScaledVector(out, 4.6);
      expect(hit(above, new Vector3(0, -1, 0))).toBeCloseTo(10 - (6.8 + 0.12), 3);
      expect(hit(above.setY(2), new Vector3(0, 1, 0))).toBeCloseTo(6.8 - 1.5 - 2, 3);
    }
  }
});
