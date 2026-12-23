import { expect, test } from "bun:test";
import { readCity } from "../pack/read.mjs";
import midtown from "./midtown.json";

test("the extract retains the historic sites and ground-floor businesses", () => {
  const buildings = new Set(midtown.buildings.map((entry) => entry.id));
  for (const id of [266170801, 266170808, 138141251, 258646144]) expect(buildings.has(id)).toBe(true);
  expect(midtown.retail.length).toBeGreaterThan(3000);
  expect(
    midtown.retail.every(
      ([x, y, type]) => Number.isFinite(x) && Number.isFinite(y) && ["food", "shop"].includes(type),
    ),
  ).toBe(true);
});

const output = process.env.MIDTOWN_OUTPUT;
test.if(!!output)("the built scene batches shops and landmark displays with mapped textures", async () => {
  const { batch } = await readCity(output + "/deck/city");
  // two textured faces per shop, spread through the full district.
  const shops = batch("shopfront");
  expect(shops.triangles).toBeGreaterThan(2000 * 4);
  expect(shops.max[0] - shops.min[0]).toBeGreaterThan(2400);
  expect(batch("nycampaign").triangles).toBeGreaterThan(8);
  const displays = batch("nydisplay");
  expect(displays.min[2]).toBeLessThan(-570); // plaza flags
  expect(displays.max[2]).toBeGreaterThan(700); // arena
  expect(displays.max[1]).toBeGreaterThan(110); // annual numerals
  expect(batch("rink").max[1]).toBeLessThan(0.3);
});
