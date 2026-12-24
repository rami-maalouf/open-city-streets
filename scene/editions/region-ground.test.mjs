import { expect, setDefaultTimeout, test } from "bun:test";
import { join } from "node:path";
import { landOf } from "./region.mjs";
import { packSurvey } from "./region-survey.mjs";
import { inText, sideOf } from "./world/region-ground.js";
import { clearOf, lotsOf } from "./world/region-survey.js";

// these pack whole regions, and other work may fill the machine.
setDefaultTimeout(60000);

const rasters = { nyc: 512, beirut: 2048, dubai: 512, sf: 1024, calgary: 1024 };
async function region(city) {
  const file = await Bun.file(join(import.meta.dir, "..", city, "region/world.json.gz")).bytes();
  const data = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(file)));
  const cells = rasters[city], imageBounds = city === "beirut" ? [-184320, -230400, 184320, 138240] : data.bounds;
  // hills that no step repeats.
  const heights = Int16Array.from({ length: (cells + 1) ** 2 }, (_, k) => 200 * Math.sin(k / 37) + 90 * Math.cos(k / 1009));
  return { data: { ...data, cells, imageBounds, core: [-1500, -1500, 1500, 1500] }, heights };
}

// as logic/src/ground.rs reads a square.
function open(bytes, side) {
  let at = 0;
  const number = () => {
    for (let value = 0, weight = 1; ; weight *= 128) {
      const byte = bytes[at++];
      value += (byte & 127) * weight;
      if (byte < 128) return value % 2 ? -(value + 1) / 2 : value / 2;
    }
  };
  const heights = [];
  for (let k = 0, last = 0; k < (side + 1) ** 2; k++) heights.push((last += number()));
  let x = 0, z = 0;
  const houses = Array.from({ length: number() }, () => [(x += number()), (z += number()), number(), number(), number(), number()]);
  expect(at).toBe(bytes.length);
  return { heights, houses };
}

for (const city in rasters)
  test(`the simulation gets every height and every house of ${city} from the page`, async () => {
    const { data, heights } = await region(city), { cells, imageBounds: [north, , south, west] } = data;
    const custom = data.buildings[Math.floor(data.buildings.length / 2)];
    const land = landOf(packSurvey(data, (house) => house === custom), heights);
    const step = (south - north) / cells, across = (west - data.imageBounds[1]) / cells, { side } = land;
    expect(side).toBe(sideOf(Math.max(step, across)));
    const clear = clearOf(data.core, data.airports), all = [...data.buildings, ...lotsOf(data).flat()].filter(([x, z]) => clear(x, z));
    expect(all.length).toBeGreaterThan(20000);
    const seen = new Map();
    let longest = 0;
    for (let n = 0; n < all.length; n += Math.floor(all.length / 400)) {
      const [x, z, w, d, , angle] = n ? all[n] : clear(custom[0], custom[1]) ? custom : all[0];
      const [i, j] = [Math.floor((x - north) / step / side), Math.floor((west - z) / across / side)], id = i + "_" + j;
      if (!seen.has(id)) {
        const bytes = land.square(i, j);
        longest = Math.max(longest, inText(bytes).length);
        seen.set(id, open(bytes, side));
      }
      const { heights: corners, houses } = seen.get(id);
      const row = Math.floor(Math.random() * (side + 1)), column = Math.floor(Math.random() * (side + 1));
      expect(corners[row * (side + 1) + column]).toBe(heights[(i * side + row) * (cells + 1) + j * side + column]);
      const found = houses.find((h) => h[0] === Math.round(x * 100) && h[1] === Math.round(z * 100) && h[2] === Math.round(w * 100));
      expect(found?.[3]).toBe(Math.round(d * 100));
      expect(found[5]).toBe(Math.round(angle * 1e4));
    }
    // a message to the simulation has room for 64 kb.
    expect(longest).toBeLessThan(60000);
  });

test("a house stands in every square that it reaches, and flat land without a house is an empty square", () => {
  const house = [600, -600, 40, 30, 12.5, 0.3], data = {
    cells: 8, imageBounds: [-2400, -2400, 2400, 2400], core: [-100, -100, 100, 100], airports: [], roads: [], buildings: [house],
  };
  const heights = new Int16Array(81), land = landOf(packSurvey(data), heights);
  expect(land.side).toBe(1);
  const full = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (land.square(i, j).length) full.push([i, j]);
  expect(full).toEqual([[4, 4], [4, 5], [5, 4], [5, 5]]);
  heights[5 * 9 + 5] = 40;
  expect(open(landOf(packSurvey(data), heights).square(4, 4), 1)).toEqual({ heights: [0, 0, 0, 40], houses: [[60000, -60000, 4000, 3000, 5250, 3000]] });
});
