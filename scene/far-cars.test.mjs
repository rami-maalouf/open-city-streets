import { expect, test } from "bun:test";
import { farBodies } from "../deck/far-cars.js";
import { trafficFiles } from "../deck/vehicle-options.js";
import { carLoader } from "../deck/vector.js";
import { farBody } from "./far-cars.mjs";

const numbers = ({ array }) => Array.from(array);
const mesh = async (name) => (await carLoader().parseAsync(await Bun.file(new URL("../deck/" + name, import.meta.url)).arrayBuffer(), "")).scene.getObjectByName("Mesh");

test("the parked cars in the distance fit the models of today, also those of a phone", async () => {
  for (const [i, name] of trafficFiles.entries()) {
    const list = new Uint16Array(Uint8Array.from(atob(farBodies[i]), (c) => c.charCodeAt(0)).buffer);
    expect(numbers({ array: list })).toEqual(numbers({ array: await farBody(name) }));
    expect(list.length / 3).toBeLessThan(650);
    const [large, small] = await Promise.all([mesh(name), mesh("mobile/" + name)]);
    for (const part of ["position", "uv"]) expect(numbers(small.geometry.attributes[part])).toEqual(numbers(large.geometry.attributes[part]));
    // it stays as long, as wide and as high as the whole car.
    const { position } = large.geometry.attributes;
    for (const axis of [0, 1, 2]) {
      const all = Array.from({ length: position.count }, (_, k) => position.getComponent(k, axis)), few = Array.from(list, (k) => all[k]);
      expect(Math.abs(Math.max(...few) - Math.max(...all))).toBeLessThan(0.12);
      expect(Math.abs(Math.min(...few) - Math.min(...all))).toBeLessThan(0.12);
    }
  }
});
