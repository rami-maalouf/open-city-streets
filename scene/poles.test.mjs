import { expect, test } from "bun:test";
import { polesOf } from "../deck/poles.js";

const cities = ["toronto", "midtown", "beirut", "dubai", "sf", "calgary"].map((key) => [key, polesOf(key + "-drive")]);
const each = (kind) => cities.flatMap(([city, poles]) => poles.looks(kind).map((look) => ({ city, poles, look, model: poles.model(kind, look) })));

test("every pole of every city is a whole shape that stands on its foot, within its own weight", () => {
  for (const { model: { metal, contacts, rods, balance } } of [...each("lamp"), ...each("signal")]) {
    const { position, normal, color } = metal.attributes;
    for (const { array } of [position, normal, color]) expect(array.every(Number.isFinite)).toBeTrue();
    metal.computeBoundingBox();
    expect(metal.boundingBox.min.y).toBeCloseTo(0, 3);
    // it can lie on the road from its foot to its top, and a car meets its post.
    expect(Math.min(...contacts.map(({ local, radius }) => local.y + balance.y - radius))).toBeLessThan(0.05);
    expect(Math.max(...contacts.map(({ local, radius }) => local.y + balance.y + radius))).toBeGreaterThan(0.8 * metal.boundingBox.max.y);
    expect(rods.some(({ start, delta }) => start.y + balance.y < 0.01 && delta.y > 2)).toBeTrue();
    expect(metal.index.count / 3).toBeLessThan(800);
  }
});

test("a traffic light over the road leaves room for a truck, and shows its lamps to the drivers who come", () => {
  for (const { city, poles, look, model } of each("signal")) {
    for (const { at } of model.lenses) if (at.x < -1) expect(at.y - 0.25).toBeGreaterThan(4.6);
    // this one stands at the right of a road that runs along z. its drivers go towards smaller z.
    const heads = poles.heads({ x: 10, z: 20, angle: 0, look });
    expect(heads.length).toBe(model.lenses.length);
    for (const [i, { x, z, dx, dz, flat }] of heads.entries()) {
      expect([dx, dz]).toEqual([-0, -1]);
      expect(x).toBeCloseTo(10 + model.lenses[i].at.x);
      expect(z).toBeGreaterThan(20);
      // only the lights over the roads of calgary lie on their side.
      expect(flat).toBe(city === "calgary" && x < 9);
    }
  }
});

test("a lamp shines from its own glass, over the road or above its post, and turns with its pole", () => {
  for (const { poles, look, model } of each("lamp")) {
    // a mast holds a wire, a flagpole its flag, and a pipe leads steam away.
    if (/^(mast|flag|stack)-/.test(model.name)) continue;
    expect(model.bulbs.length).toBeGreaterThan(0);
    const [here] = poles.bulbs({ x: 0, z: 0, angle: 0, look }), [there] = poles.bulbs({ x: 0, z: 0, angle: 0, side: -1, look });
    expect(there.x).toBeCloseTo(-here.x);
    expect(here.x).toBeLessThanOrEqual(0);
    expect(here.y).toBeGreaterThan(4);
  }
});

test("a look has a name for the builder and a number for the files of the city", () => {
  for (const [, poles] of cities) for (const kind of poles.kinds) {
    expect(poles.number(kind)).toBe(0);
    expect(poles.nameOf(kind)).toBe(kind);
    expect(() => poles.number(kind, "unknown")).toThrow();
  }
  const [, sf] = cities.find(([city]) => city === "sf");
  expect(sf.model("lamp", "dragon")).toBe(sf.model("lamp", 1));
  expect(sf.nameOf("signal", "wide")).toBe("wide-signal");
});
