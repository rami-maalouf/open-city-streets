// stage each city's geography separately. the web renderer and exact collision
// simulation consume the same elevation raster, airport order and footprints.
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { airlineFor } from "../../deck/airlines.js";
import { aircraftShape } from "../../deck/airliner-shapes.js";
import { evenGround } from "./even.mjs";
import { famousRoads } from "./famous.mjs";
import { groundOf } from "./ground.mjs";
import { liftRoads } from "./heights.mjs";
import { trueLevels } from "./levels.mjs";
import { groundOpenings } from "./openings.mjs";
import { packSurvey } from "./region-survey.mjs";
import { levelOf, rasterOf } from "./raster.mjs";
import { cutStrips } from "./strips.mjs";
import { reach, regionGround } from "./world/region-ground.js";
import { Roads, chunkMap, joinSurvey, lotsOf, readSurvey, settle, sortChunks, tile } from "./world/region-survey.js";

// towns of the region that were surveyed on their own, house by house, on finer ground.
const surveyed = { beirut: ["zahle", "sidon"] };

const fixed = (n) => n.toFixed(5);
const floats = (row) => "[" + row.map(fixed).join(",") + "]";
function distance(x, z, [, , a, b, c, d]) {
  const dx = c - a,
    dz = d - b;
  const t = Math.max(-0.25, Math.min(1.25, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a - t * dx, z - b - t * dz);
}

// what the page knows of a region when every strip of it is there, see world/world.js.
export function landOf(survey, level, strips = [], custom) {
  const { columns, buildings, rest } = readSurvey(survey);
  const data = { ...Object.fromEntries(rest.map(([name, text]) => [name, JSON.parse(text)])), roads: new Roads(columns), buildings };
  const chunks = chunkMap(sortChunks(data));
  settle(chunks, lotsOf(data).flat());
  for (const strip of strips) joinSurvey(chunks, data, strip, custom);
  return regionGround(data, level, chunks);
}

// the squares one after the other, as logic/src/ground.rs opens them: number, size and bytes.
function shelf(squares) {
  return Buffer.concat(squares.map(([i, j, bytes]) => {
    const head = Buffer.alloc(8);
    head.writeInt16LE(i, 0);
    head.writeInt16LE(j, 2);
    head.writeUInt32LE(bytes.length, 4);
    return Buffer.concat([head, bytes]);
  }));
}

export async function geography(city, root, source, place) {
  const file = (name) => source("region/" + name);
  const write = (path, bytes) => writeFile(join(root, path), bytes);
  // the floor of the city covers its whole rectangle, but for the openings where its water lies.
  const { bounds: core, water: openings } = await Bun.file(join(root, "deck/district.json")).json();
  const survey = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(file("world.json.gz")).bytes())));
  const { bounds, valley, airports } = survey;
  await trueLevels(source, survey.roads);
  const lebanon = city === "beirut";
  const towns = await Promise.all((surveyed[city] ?? []).map(async (name) => {
    const [own, posts] = await Promise.all([Bun.file(file(name + ".json.gz")).bytes(), Bun.file(file(name + ".bin")).arrayBuffer()]);
    return { name, posts: new Int16Array(posts), ...JSON.parse(new TextDecoder().decode(Bun.gunzipSync(own))) };
  }));
  for (const town of towns) {
    // it brings every house within its bounds, so the sample of them goes.
    const [n, e, s, w] = town.bounds;
    survey.buildings = survey.buildings.filter(([x, z]) => x < n || x > s || z < e || z > w).concat(town.buildings);
    survey.places = survey.places.concat(town.places);
    survey.driveStarts = { ...survey.driveStarts, ...town.driveStarts };
  }
  const imageBounds = lebanon ? [-184320, -230400, 184320, 138240] : bounds;
  const cells = lebanon ? 2048 : city === "sf" || city === "calgary" ? 1024 : 512;
  // the heights of the city are metres. a valley that its roads lead into lies west of them, in larger cells of
  // decimetres.
  const grids = [{ bounds: valley ? [...bounds.slice(0, 3), valley.bounds[1]] : imageBounds, cells: [cells, cells], metre: 1 }];
  if (valley) grids.push({ ...valley, metre: 0.1, samples: new Int16Array(await Bun.file(file("valley.bin")).arrayBuffer()) });
  const [north, east, south, west] = grids[0].bounds;
  const dx = (south - north) / cells,
    dz = (west - east) / cells;
  const local = (name) => join(import.meta.dir, "../lebanon", name);
  const heights = new Int16Array(
    await Bun.file(lebanon ? local("lebanon-height.bin") : file("world.bin")).arrayBuffer(),
  );
  assert.equal(heights.length, (cells + 1) ** 2);
  await copyFile(lebanon ? local("lebanon-color.webp") : file("world.webp"), join(root, "deck/world.webp"));
  // the pictures under the chart, each with the land that it shows.
  const pictures = [["world.webp", grids[0].bounds]];
  const profile = { imageBounds, grid: grids[0], pictures };
  await rm(join(root, "deck/valley"), { recursive: true, force: true });
  const runwayPairs = {};
  const scenicApproaches = [];
  // use the same wing and body dimensions for roof collisions as for the rendered jet.
  const jetDimensions = airports.map(({ id }) => {
    const { span, length, center, wing } = aircraftShape(airlineFor(id, true).type);
    return [span / 2, wing[0][3], wing.at(-1)[3] - wing[0][3], length / 2, center];
  });
  const strips = [],
    gates = [],
    access = [];
  for (const [i, site] of airports.entries()) {
    // keep the gate and takeoff on 03. resolve the southbound approach by its runway marking.
    if (site.id === "BEY") {
      const arrival = site.runways.findIndex(([name]) => name === "17");
      assert.equal(site.runways[0][0], "03");
      assert.ok(arrival >= 0, "missing BEY runway 17");
      runwayPairs[site.id] = [strips.length, strips.length + arrival];
      // fly in over the mediterranean, about 2.4 km offshore from the corniche.
      scenicApproaches.push([strips.length + arrival, 9500]);
    }
    const [, , a, b, c, d] = site.runways[0];
    const h = Math.atan2(c - a, b - d);
    gates.push([a + 100 * Math.sin(h) + 60 * Math.cos(h), b - 100 * Math.cos(h) + 60 * Math.sin(h)]);
    access.push([...site.access.slice(0, 2), h]);
    for (const [, , x, z, u, v, width] of site.runways) strips.push([x, z, u, v, width, i]);
  }
  assert.ok(strips.length && strips.length < 256);
  const lines = airports.flatMap((site) => site.runways);
  const outside = (x, z) => Math.max(core[0] - x, core[1] - z, x - core[2], z - core[3]);
  const fade = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  // the approaches to the runways keep the ground that they get here.
  const approaches = new Set();
  // keep the detailed street mesh coplanar. blend the airfield datum into
  // surrounding terrain far enough from each approach to clear the glide path.
  for (let r = 0; r <= cells; r++)
    for (let c = 0; c <= cells; c++) {
      const k = r * (cells + 1) + c,
        x = north + r * dx,
        z = west - c * dz;
      if (!heights[k]) continue;
      let scale =
        city === "sf"
          ? fade((outside(x, z) - 48) / 320)
          : fade((outside(x, z) - 260) / (lebanon ? 2500 : 640));
      if (Math.abs(x) < 50000 && Math.abs(z) < 50000)
        for (const line of lines) {
          const near = fade((distance(x, z, line) - 390) / 700);
          if (near < 1) approaches.add(k);
          scale = Math.min(scale, near);
        }
      // calgary uses the downtown elevation as zero. the lower bow valley lies below it.
      const h = city === "calgary" ? heights[k] : Math.max(0, heights[k]);
      heights[k] = Math.round(h * scale);
    }
  const patches = [], decks = towns.flatMap((town) => town.walks ?? []);
  for (const { name, posts, bounds, cells: [rows, cols], coast, places, driveStarts, buildings, walls, walks, ...own } of towns) {
    assert.equal(posts.length, (rows + 1) * (cols + 1));
    // a row begins with a height and goes on with what is added to it.
    const steps = posts.map((h, k) => (k % (cols + 1) ? h - posts[k - 1] : h));
    await write(`deck/${name}-ground.bin`, Bun.gzipSync(steps, { level: 9 }));
    patches.push({ bounds, cells: [rows, cols], metre: 0.1, file: name + "-ground.bin" });
    // where the sea begins, finer than the satellite saw it.
    if (coast) {
      await copyFile(file(name + "-coast.bin.gz"), join(root, `deck/${name}-coast.bin`));
      (profile.coasts ??= []).push({ ...coast, file: name + "-coast.bin" });
    }
    await write(`deck/${name}.json`, JSON.stringify({ bounds, ...own }));
  }
  if (patches.length) {
    Object.assign(profile, { patches, decks });
    // walls have their own models. only the collision squares need their outlines.
    survey.walls = towns.flatMap((town) => town.walls);
  }
  const detailed = patches.map((patch, k) => ({ ...patch, samples: towns[k].posts }));
  // leave the posts shared with the towns in place when smoothing the highways of the gorges.
  if (lebanon) {
    const free = (k) => {
      const x = north + Math.floor(k / (cells + 1)) * dx, z = west - (k % (cells + 1)) * dz;
      return heights[k] > 0 && !approaches.has(k) && !patches.some(({ bounds: [n, e, s, w] }) => x >= n && x <= s && z >= e && z <= w);
    };
    evenGround(grids[0], heights, survey.roads, { outside, free });
  }
  const ground = groundOf(grids[0], heights, detailed);
  survey.roads = liftRoads(survey.roads, { gap: outside, ground, ...(await famousRoads(source, ground, survey)) });
  // what the page gets at once. the country in the valley comes in strips.
  let own = survey, country = [];
  if (valley) {
    const roadside = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(file("roadside.json.gz")).bytes())));
    const { strips, lines, profile: rows, ...city } = cutStrips(survey, grids[1].samples, roadside);
    await mkdir(join(root, "deck/valley"));
    await copyFile(file("valley.webp"), join(root, "deck/valley/chart.webp"));
    pictures.push(["valley/chart.webp", valley.bounds]);
    profile.strips = rows;
    await Promise.all(strips.map((strip, n) => write(`deck/valley/${n}.json.gz`, Bun.gzipSync(JSON.stringify(strip), { level: 9 }))));
    own = { ...survey, ...city, lines };
    delete own.valley;
    delete own.models;
    country = strips;
  }
  await write("deck/world.bin", heights);
  // the page has these heights in world.bin, so its profile keeps the grid without them.
  grids[0] = { ...grids[0], samples: heights };
  const raster = rasterOf(grids, patches), level = levelOf(grids, detailed);
  // nobody may feel where one grid ends and the next one begins.
  if (detailed.length) {
    const plain = levelOf(grids);
    for (const { bounds: [n, e, s, w], cells: [rows, cols], metre } of detailed) {
      const check = (x, z) => assert.ok(Math.abs(plain(x, z) - level(x, z)) <= metre / 2 + 1e-6, "a step at the edge of a town at " + [x, z]);
      for (const x of [n, s]) for (let c = 0; c <= cols; c++) check(x, w - c * (w - e) / cols);
      for (const z of [e, w]) for (let r = 1; r < rows; r++) check(n + r * (s - n) / rows, z);
    }
  }
  if (valley) {
    const [city, country] = grids.map((grid) => levelOf([grid]));
    for (let x = north; x <= south; x += dx / 4) assert.ok(Math.abs(city(x, west) - country(x, west)) < 0.02, "a step in the land at " + x);
  }
  Object.assign(profile, { gates, core, openings, runwayPairs, raster });
  const about = JSON.stringify(profile);
  assert.ok(about.length < 1e5, "the profile of a region is a few numbers and the shore of its city, and not its land");
  await write("deck/region-profile.json", about);
  const packed = packSurvey({ ...own, ...profile }, place.customBuilding);
  await write("deck/region.bin", Bun.gzipSync(packed, { level: 9 }));
  // the page brings the simulation the land around the player. the program itself has only the squares that touch
  // the streets of the city, and the tests know all of them. flat land without a house needs no square.
  const houses = survey.buildings.concat(lotsOf(survey).flat(), survey.walls ?? []);
  assert.ok(houses.every(([, , w, d]) => reach(w, d) < tile), "a house is larger than a chunk");
  const land = landOf(packed, level, country, place.customBuilding),
    squares = [];
  for (let i = 0; i < land.rows; i++) for (let j = 0; j < land.cols; j++) squares.push([i, j, land.square(i, j)]);
  const near = (i, j, d = 32) => {
    const [x, z] = [raster.north + i * raster.side * dx, raster.west - j * raster.side * dz];
    return x < core[2] + d && x + raster.side * dx > core[0] - d && z > core[1] - d && z - raster.side * dz < core[3] + d;
  };
  await write("logic/src/land.bin", shelf(squares.filter(([, , bytes]) => bytes.length)));
  await write("logic/src/land-start.bin", shelf(squares.filter(([i, j]) => near(i, j))));
  const roads = new Roads(readSurvey(packed).columns), page = (name) => import(join(root, "deck", name));
  await write("scene/openings.json", JSON.stringify(await groundOpenings(page, { roads, core, level })));
  // nothing stands higher than this, and no land is.
  const most = (list, of) => list.reduce((top, one) => Math.max(top, of(one)), 0);
  const highest = most([...grids, ...detailed], ({ samples, metre }) => metre * most(samples, Number)) + most(houses, (house) => house[4]);
  await write(
    "logic/src/location.rs",
    `use exact_game::Vec2;
pub const START: Vec2 = Vec2::new(${place.start.map(fixed).join(", ")});
pub const HEADING: f32 = ${place.heading.toFixed(8)};
// the raster of the heights: its corner in the north-west, its steps, how many, their unit, and those of a square.
pub const RASTER: [f32;4] = ${floats([raster.north, raster.west, dx, dz])};
pub const CELLS: [usize;2] = ${JSON.stringify(raster.cells)};
pub const UNIT: f32 = ${fixed(raster.unit)};
pub const SIDE: usize = ${raster.side};
// squares with finer ground, and walkways above them.
pub const DETAIL: &[[i32;5]] = &${JSON.stringify(raster.detail ?? [])};
pub const DECKS: &[[f32;7]] = &[${decks.map(floats)}];
pub const HIGHEST: f32 = ${fixed(highest)};
#[cfg(any(target_arch = "wasm32", test))]
pub static LAND_START: &[u8] = include_bytes!("land-start.bin");
#[cfg(not(target_arch = "wasm32"))]
pub static LAND: &[u8] = include_bytes!("land.bin");
pub const REGIONAL: bool = true;
pub const DRIVING_BOUNDS: [f32; 4] = super::airports::BOUNDS;
pub const FLIGHT: bool = true;
pub const RUNWAY_PAIRS: &[[u8;2]] = &${JSON.stringify(Object.values(runwayPairs))};
pub const SCENIC_APPROACHES: &[(u8,f32)] = &[${scenicApproaches.map(([strip, lead]) => `(${strip}, ${fixed(lead)})`).join(", ")}];
pub const JET_DIMENSIONS: &[[f32;5]] = &[${jetDimensions.map(floats)}];
pub const GATES: &[[f32;2]] = &[${gates.map(floats)}];
pub const ACCESS: &[[f32;3]] = &[${access.map(floats)}];
`,
  );
  await write(
    "logic/src/airports.rs",
    `// generated from the regional survey. see map-sources.txt for attribution.
pub const BOUNDS: [f32;4] = ${floats(bounds)};
pub const RUNWAYS: &[[f32;6]] = &[${strips.map(floats)}];
// the buildings of these airports are houses of the land.
pub fn roof(_: f32, _: f32) -> f32 {
    0.
}
`,
  );
}
