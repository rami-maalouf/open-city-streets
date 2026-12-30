// stage each city's geography separately. the web renderer and exact collision
// simulation consume the same elevation raster, airport order and footprints.
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { airlineFor } from "../../deck/airlines.js";
import { aircraftShape } from "../../deck/airliner-shapes.js";
import { packSurvey } from "./region-survey.mjs";
import { cutStrips } from "./strips.mjs";

// a town of the region that was surveyed on its own, house by house, on finer ground.
const towns = { beirut: "zahle" };

const fixed = (n) => n.toFixed(5);
const floats = (row) => "[" + row.map(fixed).join(",") + "]";
function distance(x, z, [, , a, b, c, d]) {
  const dx = c - a,
    dz = d - b;
  const t = Math.max(-0.25, Math.min(1.25, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a - t * dx, z - b - t * dz);
}

export async function geography(city, root, source, place) {
  const file = (name) => source("region/" + name);
  const write = (path, bytes) => writeFile(join(root, path), bytes);
  // the floor of the city covers its whole rectangle, but for the openings where its water lies.
  const { bounds: core, water: openings } = await Bun.file(join(root, "deck/district.json")).json();
  const survey = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(file("world.json.gz")).bytes())));
  const { bounds, valley, airports, hills, eastBay, campus } = survey;
  const lebanon = city === "beirut";
  const town = towns[city] && JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(file(towns[city] + ".json.gz")).bytes())));
  if (town) {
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
  if (valley) grids.push({ ...valley, metre: 0.1 });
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
  const valleyHeights = valley ? new Int16Array(await Bun.file(file("valley.bin")).arrayBuffer()) : new Int16Array(0);
  // what the page gets at once. the country in the valley comes in strips.
  let own = survey;
  if (valley) {
    const roadside = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(file("roadside.json.gz")).bytes())));
    const { strips, lines, profile: rows, ...city } = cutStrips(survey, valleyHeights, roadside);
    await mkdir(join(root, "deck/valley"));
    await copyFile(file("valley.webp"), join(root, "deck/valley/chart.webp"));
    pictures.push(["valley/chart.webp", valley.bounds]);
    profile.strips = rows;
    await Promise.all(strips.map((strip, n) => write(`deck/valley/${n}.json.gz`, Bun.gzipSync(JSON.stringify(strip), { level: 9 }))));
    own = { ...survey, ...city, lines };
    delete own.valley;
    delete own.models;
  }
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
        for (const line of lines) scale = Math.min(scale, fade((distance(x, z, line) - 390) / 700));
      // calgary uses the downtown elevation as zero. the lower bow valley lies below it.
      const h = city === "calgary" ? heights[k] : Math.max(0, heights[k]);
      heights[k] = Math.round(h * scale);
    }
  const patch = town && { bounds: town.bounds, cells: town.cells, metre: 0.1 };
  const patchHeights = town ? new Int16Array(await Bun.file(file(towns[city] + ".bin")).arrayBuffer()) : new Int16Array(0);
  if (town) {
    const [rows, cols] = town.cells;
    assert.equal(patchHeights.length, (rows + 1) * (cols + 1));
    // a row begins with a height and goes on with what is added to it.
    const steps = patchHeights.map((h, k) => (k % (cols + 1) ? h - patchHeights[k - 1] : h));
    await write(`deck/${towns[city]}-ground.bin`, Bun.gzipSync(steps, { level: 9 }));
    profile.patch = { ...patch, file: towns[city] + "-ground.bin" };
    const { river, shrine, trees } = town;
    await write(`deck/${towns[city]}.json`, JSON.stringify({ river, shrine, trees }));
  }
  const all = new Int16Array(heights.length + valleyHeights.length + patchHeights.length);
  all.set(heights);
  all.set(valleyHeights, heights.length);
  all.set(patchHeights, heights.length + valleyHeights.length);
  assert.equal(all.length - patchHeights.length, grids.reduce((sum, { cells: [rows, cols] }) => sum + (rows + 1) * (cols + 1), 0));
  await write("deck/world.bin", heights);
  await write("logic/src/terrain.bin", all);
  Object.assign(profile, { gates, core, openings, runwayPairs });
  await write("deck/region-profile.json", JSON.stringify(profile));
  await write("deck/region.bin", Bun.gzipSync(packSurvey({ ...own, ...profile }, place.customBuilding), { level: 9 }));
  await write(
    "logic/src/location.rs",
    `use exact_game::Vec2;
pub const START: Vec2 = Vec2::new(${place.start.map(fixed).join(", ")});
pub const HEADING: f32 = ${place.heading.toFixed(8)};
pub use super::airports::{nearby,terrain};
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
  const size = 192;
  const cols = Math.ceil((bounds[3] - bounds[1]) / size),
    rows = Math.ceil((bounds[2] - bounds[0]) / size);
  const groups = new Map(), { buildings } = survey;
  // the page draws the walls of the river itself, and the wheels feel them like a house.
  buildings.push(...(town?.walls ?? []));
  for (const lots of [hills?.homes, eastBay?.lots, campus?.lots])
    for (const lot of lots ?? []) buildings.push(lot.slice(0, 6));
  for (const b of buildings) {
    const [x, z, w, d] = b;
    if (outside(x, z) < 5 || lines.some((line) => distance(x, z, line) < 122)) continue;
    const radius = Math.hypot(w, d) / 2 + 3;
    const col = (v) => Math.floor((v - bounds[1]) / size);
    const row = (v) => Math.floor((v - bounds[0]) / size);
    for (let r = Math.max(0, row(x - radius)); r <= Math.min(rows - 1, row(x + radius)); r++)
      for (let c = Math.max(0, col(z - radius)); c <= Math.min(cols - 1, col(z + radius)); c++) {
        const key = r * cols + c;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(b);
      }
  }
  const offsets = new Uint32Array(rows * cols + 1);
  for (let i = 0; i < offsets.length - 1; i++) offsets[i + 1] = offsets[i] + (groups.get(i)?.length || 0);
  // a house is six small numbers: decimetres from the corner of its square, three sizes, and its angle.
  const blocks = new Int16Array(offsets.at(-1) * 6);
  for (const [key, list] of groups) {
    const corner = [bounds[0] + size * Math.floor(key / cols), bounds[1] + size * (key % cols), 0, 0, 0];
    for (const [i, b] of list.entries()) {
      const small = b.slice(0, 6).map((n, k) => Math.round(k < 5 ? 10 * (n - corner[k]) : 1e4 * Math.atan2(Math.sin(n), Math.cos(n))));
      assert.ok(small.every((n) => Math.abs(n) < 32768), "a house does not fit: " + b);
      blocks.set(small, 6 * (offsets[key] + i));
    }
  }
  await write("logic/src/blocks.bin", blocks);
  await write("logic/src/cells.bin", offsets);
  const posts = ({ bounds: [n, e, s, w], cells: [rows, cols], metre }) => `(${floats([n, w, (s - n) / rows, (w - e) / cols])},[${rows},${cols}],${fixed(metre)})`;
  await write(
    "logic/src/airports.rs",
    `// generated from the regional survey. see map-sources.txt for attribution.
pub const BOUNDS: [f32;4] = ${floats(bounds)};
pub const RUNWAYS: &[[f32;6]] = &[${strips.map(floats)}];
// each grid of heights: its corner in the north-west, the size of a cell, its cells, and its unit.
pub const GRIDS: &[([f32;4], [usize;2], f32)] = &[${grids.map(posts)}];
pub const PATCH: Option<([f32;4], [usize;2], f32)> = ${patch ? `Some(${posts(patch)})` : "None"};
const TILE: f32 = ${fixed(size)};
const COLS: usize = ${cols};
` + (await readFile(join(import.meta.dir, "regional.rs"), "utf8")),
  );
}
