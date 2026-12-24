// stage each city's geography separately. the web renderer and exact collision
// simulation consume the same elevation raster, airport order and footprints.
import { readFile, writeFile, copyFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { airlineFor } from "../../deck/airlines.js";
import { aircraftShape } from "../../deck/airliner-shapes.js";
import { packSurvey } from "./region-survey.mjs";
import { regionGround } from "./world/region-ground.js";
import { Roads, chunkMap, lotsOf, readSurvey, sortChunks } from "./world/region-survey.js";

const fixed = (n) => n.toFixed(5);
const floats = (row) => "[" + row.map(fixed).join(",") + "]";
function distance(x, z, [, , a, b, c, d]) {
  const dx = c - a,
    dz = d - b;
  const t = Math.max(-0.25, Math.min(1.25, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a - t * dx, z - b - t * dz);
}

// what the page knows of a region, see world/world.js.
export function landOf(survey, heights) {
  const { columns, buildings, rest } = readSurvey(survey);
  const data = { ...Object.fromEntries(rest.map(([name, text]) => [name, JSON.parse(text)])), roads: new Roads(columns), buildings };
  return regionGround(data, heights, chunkMap(sortChunks(data)));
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
  const { bounds: core } = await Bun.file(join(root, "deck/district.json")).json();
  const world = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(file("world.json.gz")).bytes())));
  const { bounds, airports, buildings } = world;
  const lebanon = city === "beirut";
  const imageBounds = lebanon ? [-184320, -230400, 184320, 138240] : bounds;
  const cells = lebanon ? 2048 : city === "sf" || city === "calgary" ? 1024 : 512;
  const [north, east, south, west] = imageBounds;
  const dx = (south - north) / cells,
    dz = (west - east) / cells;
  const local = (name) => join(import.meta.dir, "../lebanon", name);
  const heights = new Int16Array(
    await Bun.file(lebanon ? local("lebanon-height.bin") : file("world.bin")).arrayBuffer(),
  );
  assert.equal(heights.length, (cells + 1) ** 2);
  await copyFile(lebanon ? local("lebanon-color.webp") : file("world.webp"), join(root, "deck/world.webp"));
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
  await write("deck/world.bin", heights);
  const profile = { imageBounds, cells, gates, core, runwayPairs };
  await write("deck/region-profile.json", JSON.stringify(profile));
  const survey = packSurvey({ ...world, ...profile }, place.customBuilding);
  await write("deck/region.bin", Bun.gzipSync(survey, { level: 9 }));
  // the page brings the simulation the land around the player. the program itself has only the squares that touch
  // the streets of the city, and the tests know all of them. flat land without a house needs no square.
  const land = landOf(survey, heights),
    squares = [];
  for (let i = 0; i < land.count; i++) for (let j = 0; j < land.count; j++) squares.push([i, j, land.square(i, j)]);
  const near = (i, j, d = 32) => {
    const [x, z] = [north + i * land.side * dx, west - j * land.side * dz];
    return x < core[2] + d && x + land.side * dx > core[0] - d && z > core[1] - d && z - land.side * dz < core[3] + d;
  };
  await write("logic/src/land.bin", shelf(squares.filter(([, , bytes]) => bytes.length)));
  await write("logic/src/land-start.bin", shelf(squares.filter(([i, j]) => near(i, j))));
  await write(
    "logic/src/location.rs",
    `use exact_game::Vec2;
pub const START: Vec2 = Vec2::new(${place.start.map(fixed).join(", ")});
pub const HEADING: f32 = ${place.heading.toFixed(8)};
pub use super::airports::{HIGHEST,LAND_START,SIDE,nearby,roof,square,terrain};
#[cfg(not(target_arch = "wasm32"))]
pub use super::airports::LAND;
pub const REGIONAL: bool = true;
pub const FLIGHT: bool = true;
pub const RUNWAY_PAIRS: &[[u8;2]] = &${JSON.stringify(Object.values(runwayPairs))};
pub const SCENIC_APPROACHES: &[(u8,f32)] = &[${scenicApproaches.map(([strip, lead]) => `(${strip}, ${fixed(lead)})`).join(", ")}];
pub const JET_DIMENSIONS: &[[f32;5]] = &[${jetDimensions.map(floats)}];
pub const GATES: &[[f32;2]] = &[${gates.map(floats)}];
pub const ACCESS: &[[f32;3]] = &[${access.map(floats)}];
`,
  );
  // nothing stands higher than this, and no land is.
  const tallest = buildings.concat(lotsOf(world).flat()).reduce((most, house) => Math.max(most, house[4]), 0);
  const highest = heights.reduce((most, height) => Math.max(most, height), 0) + tallest;
  await write(
    "logic/src/airports.rs",
    `// generated from the regional survey. see map-sources.txt for attribution.
pub const BOUNDS: [f32;4] = ${floats(bounds)};
pub const RUNWAYS: &[[f32;6]] = &[${strips.map(floats)}];
const RASTER: [f32;4] = ${floats([north, west, dx, dz])};
const CELLS: usize = ${cells};
pub const SIDE: usize = ${land.side};
pub const HIGHEST: f32 = ${fixed(highest)};
` + (await readFile(join(import.meta.dir, "regional.rs"), "utf8")),
  );
}
