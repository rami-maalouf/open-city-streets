import { expect, test } from "bun:test";
import { join } from "node:path";
import { cellOf, cellSize } from "../../deck/cells.js";
import { cells, groundPlan } from "../../deck/gta/ground.js";
import { driveArrival, pinArrival, roadIndex, roadNetwork, Roads } from "../../deck/gta/shared.js";
import { readTerrain } from "../../deck/gta/terrain.js";
import { through } from "../../deck/gta/through.js";
import { roadArrival } from "../../deck/road-arrival.js";
import { carriageways } from "../../deck/carriageways.js";
import { streetMap } from "../../deck/street-map.js";
import { city, district } from "../../hosting/neighborhood.js";
import { lampLayout } from "../editions/world/lamp-layout.js";
import { cell, key, readSurvey, sortChunks } from "../editions/world/region-survey.js";
import { bundle } from "./vendor.mjs";

const bytes = async (name) => Bun.gunzipSync(await Bun.file(join(import.meta.dir, "../../deck/gta", name)).bytes());
const { columns, buildings, rest } = readSurvey(await bytes("region.bin"));
const roads = new Roads(columns);
const data = { ...Object.fromEntries(rest.map(([k, v]) => [k, JSON.parse(v)])), roads, buildings };
for (const [r, heights] of data.rises) roads.at(r).push(heights, true);
const { height, cover } = readTerrain(data, (await bytes("terrain.bin")).buffer);
const sorted = sortChunks(data);
const index = roadIndex(data, height, sorted);
const places = Object.fromEntries(data.places.map(([name, x, z]) => [name, { x, z }]));
const plan = groundPlan(data, index);
const packed = cells(data, index, height);
const mac = "McMaster University",
  waterloo = "University of Waterloo",
  toronto = "Toronto · CN Tower";

test("toronto ships the same regional renderer as the other editions", async () => {
  for (const [name, text] of await bundle()) expect((await Bun.file(name).text()) === text, name).toBe(true);
});

function detailedStreets() {
  const local = roadIndex(data, height, sorted), links = new Set(data.centres.flatMap((town) => town.links));
  local.neighborhoods = { replaces: () => false, paves: (r) => links.has(r) && !roads.at(r)[2] && !roads.at(r)[5] };
  return local;
}

test("the new lane at the brampton stop is road under the wheels as well as in the picture", () => {
  const local = detailedStreets();
  const { r, k, length, name } = local.nearest(-5055, 29631);
  expect(name).toBe("Queen Street East");
  const [a, b, c, d] = roads.at(r)[4].slice(k, k + 4), u = (c - a) / length, v = (d - b) / length;
  const i = cellOf(c), j = cellOf(d), map = streetMap();
  map.add(i, j, local.streetRows(i, j));
  const ground = groundPlan(data, local)(i, j);
  // the simulation tests a point against a list of segments with round ends.
  function drive(along, side, paved) {
    const x = c - along * u - side * v, z = d - along * v + side * u;
    const pose = { x, z, heading: Math.atan2(u, -v) };
    local.position(pose);
    expect(map.at(x, z).kerb > 0).toBe(paved);
    expect(pose.roadY - height(x, z) < 0.2).toBe(paved);
    expect(ground.roads.some(([a, b, c, d, half]) => {
      const dx = c - a, dz = d - b;
      const t = Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(x - a - t * dx, z - b - t * dz) <= half;
    })).toBe(paved);
  }
  for (const side of [-1, 1]) {
    drive(10, side * 5.6, true);
    drive(10, side * 6.7, false);
    drive(22, side * 5.6, false);
  }
  expect(cells(data, local, height)(i, j).length).toBeGreaterThan(0);
});

test("corporate drive keeps its outer kerb and lamp clear of both carriageways", () => {
  const local = detailedStreets(), point = local.nearest(-15339.84, -10995.94);
  expect(point.name).toBe("Corporate Drive");
  const { r, k, x, z } = point;
  expect(local.pavement(r, k).median).toEqual(new Set([-1]));
  const lamps = lampLayout(data, local, height)(local.chunks.get(key(cell(x), cell(z))));
  const positions = lamps.map(({ x, z }) => local.nearest(x, z)).filter((p) => p.r === r && p.k === k && p.shoulder > 0);
  expect(positions.length).toBeGreaterThan(0);
  for (const p of positions) expect(p.distance - p.width / 2 - p.shoulder).toBeCloseTo(0.39);
});

test("the fast worker index places every road and building in the same squares as the simulation", async () => {
  const { chunks } = readSurvey(await bytes("region.bin"), { indexed: true });
  for (const [key, values] of Object.entries(sorted))
    expect(Buffer.from(chunks[key].buffer).equals(Buffer.from(values.buffer)), key).toBe(true);
});

test("the detailed map has parks, woodlands, lakes and streams within their tiles", async () => {
  const tiles = JSON.parse(new TextDecoder().decode(await bytes("parks.bin")));
  const layers = new Set(), names = new Set();
  let features = 0;
  for (const tile of Object.values(tiles)) {
    for (const path of tile) {
      const [layer, name] = path;
      layers.add(layer);
      names.add(name);
      features++;
      let x = 0, z = 0;
      for (let i = 2; i < path.length; i += 2) {
        x += 2 * path[i];
        z += 2 * path[i + 1];
        if (!(x >= 0 && x <= 4096 && z >= 0 && z <= 4096)) throw Error("bad map tile near " + name);
      }
    }
  }
  expect(features).toBeGreaterThan(50000);
  expect([...layers].sort()).toEqual([0, 1, 2, 3]);
  for (const name of ["High Park", "Waterloo Park"]) expect(names.has(name), name).toBe(true);
});

test("the multiplayer and driving bounds agree and local streets continue outside the old map", () => {
  expect(data.bounds).toEqual(city);
  expect(data.core).toEqual(district);
  const inside = new Set(),
    outside = new Set();
  for (const [, , , , p] of roads) {
    for (let k = 0; k < p.length; k += 2) {
      if (index.gap(p[k], p[k + 1]) !== 0) continue;
      for (const j of [k - 2, k + 2]) {
        if (j < 0 || j >= p.length) continue;
        const gap = index.gap(p[j], p[j + 1]);
        if (gap) (gap < 0 ? inside : outside).add(p[k] + "," + p[k + 1]);
      }
    }
  }
  expect([...inside].filter((id) => outside.has(id)).length).toBeGreaterThan(125);
});

test("every named stop has a lane and the ground cells agree at their edges", () => {
  expect(Object.keys(places).length).toBeGreaterThanOrEqual(45);
  for (const [name, p] of Object.entries(places)) {
    const road = index.nearest(p.x, p.z);
    const arrival = driveArrival(data, index, road);
    const [x, z, heading] = data.driveStarts[name] ?? [arrival.x, arrival.z, arrival.heading];
    const lane = index.nearest(x, z);
    expect(Number.isFinite(heading), name).toBe(true);
    expect(lane.distance + 0.9, name).toBeLessThan(lane.width / 2);
    expect(Math.hypot(p.x - x, p.z - z), name).toBeLessThan(95);
    const i = cellOf(x),
      j = cellOf(z);
    const a = Buffer.from(packed(i, j), "base64").subarray(-50);
    const b = Buffer.from(packed(i + 1, j), "base64").subarray(-50);
    expect(a.subarray(40)).toEqual(b.subarray(0, 10));
    expect(a.readInt16LE(0)).toBe(Math.round(10 * height(i * cellSize, j * cellSize)));
  }
  expect(pinArrival(data, index, { x: 19000, z: -30300 })).toBeNull();
  expect(cover(19000, -30300)).toBe(0);
  expect(height(0, 0)).toBe(0);
  expect(height(19094, 92388)).toBeGreaterThan(220);
  expect(height(42027, 42226)).toBeGreaterThan(10);
});

// test the actual outlines passed to physics, including water cut around bridges.
// a car centred on a route should have at least a metre of clearance either side.
function wall(points) {
  const xs = points.map(([x]) => x),
    zs = points.map(([, z]) => z);
  const n = Math.min(...xs) - 1,
    s = Math.max(...xs) + 1;
  const e = Math.min(...zs) - 1,
    w = Math.max(...zs) + 1;
  return (x, z) => {
    if (x < n || x > s || z < e || z > w) return false;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [a, b] = points[i],
        [u, v] = points[j];
      const dx = u - a,
        dz = v - b;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)));
      if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < 1) return true;
      if (b > z !== v > z && x < a + ((z - b) * dx) / dz) inside = !inside;
    }
    return inside;
  };
}

test("campus buildings have solid footprints, open passages and mapped paths", () => {
  const [hamilton, uw] = data.campuses;
  for (const site of [hamilton, uw]) {
    expect(site.land.some(([name]) => name === "grounds")).toBe(true);
    expect(site.paths.length).toBeGreaterThan(700);
    expect(site.trees.length).toBeGreaterThan(1000);
    const [x, z] = site.gate;
    expect(
      plan(cellOf(x), cellOf(z))
        .faces.map(wall)
        .some((blocks) => blocks(x, z)),
    ).toBe(true);
  }
  expect(hamilton.buildings.some(([name]) => name === "University Hall")).toBe(true);
  expect(uw.buildings.some(([name]) => name === "Dana Porter Library")).toBe(true);
  expect(
    hamilton.paths.some(
      ([width, p]) =>
        width >= 4 &&
        p[0] < 41916 &&
        p.at(-2) > 41924 &&
        Math.abs(p[1] - 42448.4) < 1 &&
        Math.abs(p.at(-1) - 42448.4) < 1,
    ),
  ).toBe(true);
  const x = 41920,
    z = 42448.4;
  expect(
    plan(cellOf(x), cellOf(z))
      .faces.map(wall)
      .some((blocks) => blocks(x, z)),
  ).toBe(false);
});

test("town centres have local street names, walks and solid landmark outlines", () => {
  const landmarks = new Set();
  expect(new Set(data.centres.map((site) => site.id)).size).toBe(38);
  let signs = 0;
  for (const { id, grid, buildings, paths, trees, links, posts } of data.centres) {
    const [n, e, s, w] = grid;
    const p = places[id];
    expect(p.x > n && p.x < s && p.z > e && p.z < w, id).toBe(true);
    expect(buildings.length, id).toBeGreaterThan(0);
    expect(paths.length, id).toBeGreaterThan(0);
    expect(trees.length, id).toBeGreaterThan(0);
    const streets = new Set(links.map((r) => roads.at(r)[0]));
    for (const [x, z, first, a, second, b] of posts) {
      if (!streets.has(first) || !streets.has(second) || first === second || !Number.isFinite(a + b))
        throw Error("bad street sign in " + id + " at " + first + " and " + second);
      const lane = index.nearest(x, z);
      if (lane.distance < lane.width / 2 + 1) throw Error("sign on the road in " + id);
      signs++;
    }
    for (const [name, , , , , volumes] of buildings) {
      if (!name) continue;
      landmarks.add(name);
      const [x, z] = volumes[0][1][0];
      const solid = plan(cellOf(x), cellOf(z)).faces.some((face) => wall(face)(x, z));
      expect(solid, id + " " + name).toBe(true);
    }
  }
  expect(signs).toBeGreaterThan(2000);
  for (const name of ["Hamilton City Hall", "Mississauga Civic Centre", "Kitchener City Hall", "Terminal 1"])
    expect(landmarks.has(name), name).toBe(true);
});

function checkRoad(points, name) {
  let i, j, walls, streets;
  for (let k = 1; k < points.length; k++) {
    const [a, b] = points[k - 1],
      [u, v] = points[k];
    const count = Math.ceil(Math.hypot(a - u, b - v) / 2);
    let checked = false;
    for (let t = 0; t < count; t++) {
      const x = a + ((u - a) * t) / count,
        z = b + ((v - b) * t) / count;
      if (index.gap(x, z) <= 0) continue;
      if (i !== cellOf(x) || j !== cellOf(z)) {
        i = cellOf(x);
        j = cellOf(z);
        const ground = plan(i, j);
        walls = ground.faces.map(wall);
        streets = ground.roads;
        checked = false;
      }
      if (!checked) {
        checked = true;
        if (
          !streets.some(
            ([x, z, y, w]) =>
              (a === x && b === z && u === y && v === w) || (a === y && b === w && u === x && v === z),
          )
        )
          throw Error(name + " missing road at " + [x, z]);
      }
      if (walls.some((blocks) => blocks(x, z))) throw Error(name + " blocked at " + [x, z]);
    }
  }
}

test("connected and unobstructed in both directions from downtown, between campuses and across the GTA", async () => {
  const find = await roadNetwork(roads, new AbortController().signal, index.nearest);
  for (const [from, to, min, max] of [
    [toronto, mac, 62, 87],
    [toronto, waterloo, 100, 119],
    [mac, waterloo, 53, 69],
    ["Oshawa", waterloo, 140, 177],
  ]) {
    for (const [a, b] of [
      [from, to],
      [to, from],
    ]) {
      const route = await find(places[a], places[b], () => false);
      const name = a + " to " + b;
      expect(route, name).toBeTruthy();
      expect(route.remaining[0] / 1000, name).toBeGreaterThan(min);
      expect(route.remaining[0] / 1000, name).toBeLessThan(max);
      expect(route.points.at(-1), name).toEqual([places[b].x, places[b].z]);
      expect(route.rises).toHaveLength(route.points.length);
      expect(Math.max(...route.rises)).toBeGreaterThanOrEqual(6);
      checkRoad(route.points, name);
    }
  }
}, 15000);

// run the full survey after rebuilding the road graph or the terrain.
if (process.env.GTA_FULL_SURVEY === "1") {
  test("all neighbouring terrain cells meet at the same heights", () => {
    const [north, east, south, west] = city.map((v) => v / cellSize);
    const previous = [];
    for (let i = north; i < south; i++) {
      let side;
      for (let j = east; j < west; j++) {
        const block = Buffer.from(packed(i, j), "base64");
        if (block.length < 56) throw Error("truncated terrain at " + [i, j]);
        const grid = block.subarray(-50);
        if (i > north && !grid.subarray(0, 10).equals(previous[j - east]))
          throw Error("north edge mismatch at " + [i, j]);
        previous[j - east] = grid.subarray(40);
        if (side)
          for (let row = 0; row < 50; row += 10)
            if (grid.readInt16LE(row) !== side.readInt16LE(row + 8)) throw Error("east edge mismatch at " + [i, j]);
        side = grid;
      }
    }
  }, 120000);

  test("every ordered pair of destinations has a clear route", async () => {
    const find = await roadNetwork(roads, new AbortController().signal, index.nearest);
    for (const from of Object.keys(places)) {
      for (const to of Object.keys(places)) {
        if (from === to) continue;
        const name = from + " to " + to;
        const route = await find(places[from], places[to], () => false);
        expect(route, name).toBeTruthy();
        expect(route.rises.every(Number.isFinite), name).toBe(true);
        expect(
          route.remaining.every((d, i, a) => !i || d < a[i - 1]),
          name,
        ).toBe(true);
        checkRoad(route.points, name);
      }
    }
  }, 600000);
}

test("approach grades join at the same height and highway signs identify the routes to campus", () => {
  const joins = new Map();
  for (const [r, h] of data.rises) {
    const p = roads.at(r)[4];
    if (h.length * 2 !== p.length) throw Error("missing altitude on road " + r);
    for (let i = 0; i < h.length; i++) {
      const k = i * 2,
        key = p[k] + "," + p[k + 1];
      if (joins.has(key) && joins.get(key) !== h[i]) throw Error("disconnected grade at " + key);
      joins.set(key, h[i]);
      if (!i) continue;
      const length = Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
      // heights are rounded to a centimetre and positions to a decimetre.
      if (Math.abs(h[i] - h[i - 1]) > 1 + 6.3 * length) throw Error("abrupt change in grade at " + key);
    }
  }
  expect(joins.size).toBeGreaterThan(30000);
  const signs = Object.values(data.roadside).flatMap((tile) => tile.signs ?? []);
  for (const name of ["QEW", "401", "403", "400", "8"]) {
    expect(
      signs.some((s) => s[3] === "marker" && s[4] === name),
      name,
    ).toBe(true);
  }
  expect(signs.some((s) => s[3] === "exit" && s.includes("Aberdeen Avenue"))).toBe(true);
});

test("outside shoulders meet the approaches and the barriers taper smoothly", () => {
  for (const { label, points, ends } of through) {
    for (const i of [0, -1]) {
      const [x, z, , left, right] = points.at(i);
      const [u, v] = points.at(i === 0 ? 1 : -2);
      const approach = index.nearest(x + 3 * (x - u), z + 3 * (z - v));
      // allow for the wide two-lane approaches. the regional barrier is
      // set back 13 cm from the outer edge of the paved shoulder.
      const outsideLane = (ends.at(i) - 1) * 1.75;
      expect(left - outsideLane, label).toBeGreaterThan(1.3);
      expect(right, label).toBeCloseTo(approach.width / 2 + 2.13, 2);
    }
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const side of [3, 4]) {
        if (b[side] < 3.5 || Math.abs(b[side] - a[side]) > 0.01 + 0.045 * length)
          throw Error(label + " abrupt barrier at " + i);
      }
    }
  }
});

test("both directions of the gardiner and parkway cross downtown without leaving their decks", async () => {
  const find = await roadNetwork(roads, new AbortController().signal, index.nearest);
  const lanes = [...carriageways, ...through.map(({ points }) => points)];
  const directions = ["Gardiner E", "Gardiner W", ...through.map(({ label }) => label)];
  expect(through.map((road) => road.label)).toEqual(["Gardiner E", "Gardiner W", "DVP N", "DVP S"]);
  expect(new Set(data.throughRoads).size).toBe(through.length);
  for (const [i, { name, label, points }] of through.entries()) {
    const road = roads.at(data.throughRoads[i]);
    expect(road[0]).toBe(name);
    expect(Array.from(road[4])).toEqual(points.flatMap(([x, z]) => [x, z]));
    // start and finish on the regional sides. a route on a parallel street
    // can still reach the destination, so check the actual vertices too.
    const beyond = (a, b) => {
      const x = a[0] + 3 * (a[0] - b[0]), z = a[1] + 3 * (a[1] - b[1]);
      const hit = index.nearest(x, z);
      expect(hit.name, label).toBe(name);
      expect(index.gap(hit.x, hit.z), label).toBeGreaterThan(0);
      return { x: hit.x, z: hit.z, heading: hit.heading };
    };
    const from = beyond(points[0], points[1]), to = beyond(points.at(-1), points.at(-2));
    const route = await find(from, to, () => false);
    const at = route.points.findIndex(([x, z]) => x === points[0][0] && z === points[0][1]);
    expect(at, label).toBeGreaterThan(0);
    for (const [j, [x, z, y]] of points.entries()) {
      const node = route.points[at + j];
      if (node?.[0] !== x || node?.[1] !== z || Math.abs(route.rises[at + j] + 0.12 - y) > 0.01)
        throw Error(label + " leaves the deck at " + [x, z]);
    }
    const [x, z] = points[Math.floor(points.length / 6)];
    const arrival = roadArrival({ x, z }, null, data.core, lanes, directions);
    expect(arrival.highway, label).toBe(i + 3);
    expect(arrival.name).toBe(label);
  }
}, 10000);

test("the 403 route begins between vertices on the lower deck, not on the ramp above", async () => {
  const find = await roadNetwork(roads, new AbortController().signal, index.nearest);
  const here = { x: 33684, z: 35445, heading: 2.53421 };
  const lane = index.nearest(here.x, here.z, here.heading);
  const route = await find(here, places[mac], () => false);
  expect(route.points[0]).toEqual([lane.x, lane.z]);
  expect(route.rises.slice(0, 2)).toEqual([6.8, 6.8]);
  expect(route.remaining[0]).toBeGreaterThan(13000);
  expect(route.remaining[0]).toBeLessThan(14000);
  const ahead = { x: 33726, z: 35505, heading: here.heading };
  const short = await find(here, ahead, () => false);
  expect(short.points.length).toBe(2);
  expect(short.remaining[0]).toBeCloseTo(73.24, 1);
  const reverse = await find(ahead, here, () => false);
  expect(reverse.remaining[0]).toBeGreaterThan(1000);
}, 10000);
