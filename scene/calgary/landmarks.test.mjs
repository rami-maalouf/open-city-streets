import { expect, test } from "bun:test";
import district from "./calgary.json";

test("calgary tower has a narrow round footprint on the south side of ninth avenue", () => {
  const [x, z] = [300.2, -60.5];
  const building = district.buildings.find((b) => b.id === 25719793);
  for (const [a, b] of building.points) {
    const radius = Math.hypot(x - a, z + b);
    expect(radius).toBeGreaterThan(16);
    expect(radius).toBeLessThan(23);
  }
});

// supply the staged game to check the actual blender export, before web packaging.
if (process.env.CALGARY_OUTPUT) {
  const { place } = await import(process.env.CALGARY_OUTPUT + "/deck/location.js");
  const { readCity } = await import("../pack/read.mjs");
  const { batch } = await readCity(process.env.CALGARY_OUTPUT + "/deck/city");

  function positions(material) {
    const { points } = batch(material);
    expect(points.length, material).toBeGreaterThan(0);
    return points;
  }

  test("the visitor entrance, glass drum and beacon share the tower marker", () => {
    const [x, z, height] = place.tower;
    const tip = positions("beacon").filter(([, y]) => Math.abs(y - height) < 0.01);
    expect(tip.length).toBeGreaterThan(0);
    expect(tip.every(([a, , b]) => Math.hypot(a - x, b - z) < 0.3)).toBe(true);
    const glass = positions("glass").filter(([, y]) => y > 150 && y < 160);
    expect(glass.length).toBeGreaterThan(100);
    expect(glass.every(([a, , b]) => Math.abs(Math.hypot(a - x, b - z) - 16.6) < 1)).toBe(true);
    expect(positions("towername").every(([a, y]) => a < x - 15 && y < 9)).toBe(true);
  });

  test("the bow plaza wire portrait and transit shelters leave centre street clear", () => {
    const portrait = positions("wirework");
    const heights = portrait.map(([, y]) => y);
    expect(Math.max(...heights) - Math.min(...heights)).toBeCloseTo(11.6, 0);
    expect(portrait.every(([x, , z]) => Math.hypot(x + 72.2, z + 133.6) < 6.8)).toBe(true);
    const shelters = positions("busstop");
    expect(shelters.some(([, , z]) => z < -95)).toBe(true);
    expect(shelters.some(([, , z]) => z > -71)).toBe(true);
    for (const batch of [shelters, positions("flower"), positions("parkname"), positions("carpark")]) {
      // centre street's four lanes occupy 14.8 m and the walks are 2.2 m beyond each curb.
      const gap = batch.map(([x, , z]) => Math.abs(z + 84.2 - (x + 246.1) * 0.04));
      expect(Math.min(...gap)).toBeGreaterThan(11);
    }
  });

  test("the saddledome roof rises and falls from the centre on perpendicular axes", () => {
    const roof = positions("roof").filter(([x]) => x > 980);
    function sample(x, z) {
      const [, y] = roof.find(([a, , b]) => Math.hypot(a - x, b - z) < 4);
      return y;
    }
    const centre = sample(1069, -840);
    for (const side of [-1, 1]) {
      expect(sample(1069 + side * 37, -840 + side * 65)).toBeGreaterThan(centre + 14);
      expect(sample(1069 + side * 64, -840 - side * 38)).toBeLessThan(centre - 5);
    }
  });

  test("the peace bridge canopy meets both banks above the pedestrian deck", () => {
    const glass = positions("skylight");
    for (const [x, y] of district.peace_bridge) {
      expect(glass.some(([a, h, b]) => h > 4.5 && Math.hypot(a - x, b + y) < 1)).toBe(true);
    }
  });
}
