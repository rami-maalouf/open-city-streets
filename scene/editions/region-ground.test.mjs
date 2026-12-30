import { expect, setDefaultTimeout, test } from "bun:test";
import { join } from "node:path";
import { groundOf } from "./ground.mjs";
import { levelOf, rasterOf } from "./raster.mjs";
import { landOf } from "./region.mjs";
import { packSurvey } from "./region-survey.mjs";
import { cutStrips } from "./strips.mjs";
import { planar } from "./world/land-grid.js";
import { inText } from "./world/region-ground.js";
import { clearOf, lotsOf } from "./world/region-survey.js";

// these pack whole regions, and other work may fill the machine.
setDefaultTimeout(60000);

const rasters = { nyc: 512, beirut: 2048, dubai: 512, sf: 1024, calgary: 1024 };
const file = (city, name) => Bun.file(join(import.meta.dir, "..", city, name));
const samples = async (...at) => new Int16Array(await file(...at).arrayBuffer());

// the survey and the heights as scene/editions/region.mjs takes them, before the streets make their place.
async function region(city) {
  const { valley, ...data } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await file(city, "region/world.json.gz").bytes())));
  const cells = rasters[city], beirut = city === "beirut", bounds = beirut ? [-184320, -230400, 184320, 138240] : data.bounds;
  const grids = [{ bounds: valley ? [...bounds.slice(0, 3), valley.bounds[1]] : bounds, cells: [cells, cells], metre: 1 }];
  grids[0].samples = beirut ? await samples("lebanon", "lebanon-height.bin") : await samples(city, "region/world.bin");
  let strips = [], own = data;
  if (valley) {
    grids.push({ ...valley, metre: 0.1, samples: await samples(city, "region/valley.bin") });
    const { strips: country, profile, ...rest } = cutStrips({ ...data, valley }, grids[1].samples);
    [strips, own] = [country, { ...data, ...rest }];
  }
  const raster = rasterOf(grids);
  return { grids, raster, strips, own: { ...own, raster, core: [-1500, -1500, 1500, 1500] }, level: levelOf(grids) };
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
    const { raster, strips, own, level } = await region(city), { north, west, step: [down, across], cells, side, unit } = raster;
    // two houses have a model of their own, one in the city and one in the country, beside those of the survey.
    const middle = ({ buildings }) => buildings[buildings.length >> 1], custom = middle(own), hotel = strips.length && middle(strips.at(-1));
    const isCustom = (house) => house === custom || house === hotel || house.length > 6;
    const land = landOf(packSurvey(own, isCustom), level, strips, isCustom);
    expect([land.rows * side, land.cols * side]).toEqual(cells);
    expect(side * Math.max(down, across)).toBeGreaterThanOrEqual(600);
    const clear = clearOf(own.core, own.airports), seen = new Map();
    let longest = 0;
    const squareAt = (x, z) => {
      const [i, j] = [Math.floor((x - north) / down / side), Math.floor((west - z) / across / side)], id = i + "_" + j;
      if (!seen.has(id)) {
        const bytes = land.square(i, j);
        longest = Math.max(longest, inText(bytes).length);
        // flat land without a house is an empty square.
        seen.set(id, { i, j, ...(bytes.length ? open(bytes, side) : { heights: new Array((side + 1) ** 2).fill(0), houses: [] }) });
      }
      return seen.get(id);
    };
    const country = strips.flatMap(({ buildings }) => buildings);
    for (const list of [own.buildings.concat(lotsOf(own).flat()), country]) {
      const all = list.filter(([x, z]) => clear(x, z));
      expect(all.length).toBeGreaterThan(list === country ? 0 : 20000);
      for (let n = 0; n < all.length; n += Math.ceil(all.length / 400)) {
        const own = list === country ? hotel : custom;
        const [x, z, w, d, , angle] = n || !clear(own[0], own[1]) ? all[n] : own, { houses } = squareAt(x, z);
        const found = houses.find((h) => h[0] === Math.round(x * 100) && h[1] === Math.round(z * 100) && h[2] === Math.round(w * 100));
        expect(found?.[3]).toBe(Math.round(d * 100));
        expect(found[5]).toBe(Math.round(angle * 1e4));
      }
      if (!strips.length) break;
    }
    // the planes between the heights of the raster are those of the land.
    const east = west - cells[1] * across;
    for (let n = 0; n < 2000; n++) {
      const x = north + Math.random() * down * cells[0], z = east + Math.random() * (west - east);
      const { i, j, heights } = squareAt(x, z), u = (x - north) / down - i * side, v = (west - z) / across - j * side;
      const r = Math.min(side - 1, Math.floor(u)), c = Math.min(side - 1, Math.floor(v)), at = (a, b) => heights[(r + a) * (side + 1) + c + b];
      expect(unit * planar(u - r, v - c, at(0, 0), at(1, 0), at(0, 1), at(1, 1))).toBeCloseTo(level(x, z), 6);
    }
    // a message to the simulation has room for 64 kb.
    expect(longest).toBeLessThan(60000);
  });

test("only the squares around a town get its fine posts, with the same ground for roads, walls and wheels", () => {
  const base = { bounds: [0, -1440, 1440, 0], cells: [8, 8], metre: 1, samples: new Int16Array(81).fill(10) };
  const town = { bounds: [180, -540, 540, -180], cells: [32, 32], metre: 0.1, samples: new Int16Array(33 ** 2).fill(100) };
  town.samples[34] = 147;
  const raster = rasterOf([base], [town]), level = levelOf([base], [town]), roads = groundOf(base, base.samples, [town]);
  const wall = [191.25, -191.25, 6, 2, 3, 0.3];
  const data = { raster, core: [-200, 0, -100, 100], airports: [], roads: [], buildings: [], walls: [wall] };
  const land = landOf(packSurvey(data), level);
  expect(raster.detail).toEqual([[0, 0, 1, 1, 16]]);
  const { heights, houses } = open(land.square(0, 0), 64);
  const post = heights[17 * 65 + 17] * raster.unit / 16;
  expect(post).toBeCloseTo(14.7, 6);
  expect(roads.height(wall[0], wall[1])).toBeCloseTo(post, 6);
  expect(roads.edges(180, wall[1], 202.5, wall[1])).toContain(0.5);
  expect(houses).toEqual([[19125, -19125, 600, 200, 1770, 3000]]);
  expect(open(land.square(0, 1), 4).heights).toEqual(new Array(25).fill(100));
});

test("the ground has no step where one grid ends and the next one begins", async () => {
  const { grids } = await region("calgary"), [city, valley] = grids.map((grid) => levelOf([grid])), [north, , south, west] = grids[0].bounds;
  for (let x = north; x <= south; x += 11) expect(Math.abs(city(x, west) - valley(x, west))).toBeLessThan(0.02);
});

test("a house stands in every square that it reaches, and flat land without a house is an empty square", () => {
  const house = [600, -600, 40, 30, 12.5, 0.3], heights = new Int16Array(81);
  const grids = [{ bounds: [-2400, -2400, 2400, 2400], cells: [8, 8], metre: 1, samples: heights }], raster = rasterOf(grids);
  const data = { raster, core: [-100, -100, 100, 100], airports: [], roads: [], buildings: [house] };
  const land = landOf(packSurvey(data), levelOf(grids));
  expect(raster.side).toBe(1);
  const full = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if (land.square(i, j).length) full.push([i, j]);
  expect(full).toEqual([[4, 4], [4, 5], [5, 4], [5, 5]]);
  heights[5 * 9 + 5] = 40;
  expect(open(landOf(packSurvey(data), levelOf(grids)).square(4, 4), 1)).toEqual({ heights: [0, 0, 0, 40], houses: [[60000, -60000, 4000, 3000, 5250, 3000]] });
});
