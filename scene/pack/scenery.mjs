// split the city model into the cells that the game loads around the player.
//
//   bun scene/pack/scenery.mjs toronto target/city.glb [more.glb ...] deck/city
//
// each cell becomes up to three files, named after what they hold, so an unchanged block
// keeps its name and stays in every cache. index.json lists them with their sizes. the
// game sets its memory aside from those numbers before a file arrives. the life of the
// streets comes from district.json and footways.json beside the directory of the cells, and
// from the surveys in activity.json and traffic.json where a city has them.
//
// what no cell can hold goes into a few files of its own: the courses of the races, the streets
// for directions, and the pictures of the map with their list. the game asks for the last two
// when somebody needs them.
import { createHash } from "node:crypto";
import { mkdir, readdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { cityFiles, pavementOf, pictureFile, pieceFile, positions, readCell, townFile } from "../../deck/cell-file.js";
import { cellKey, coverSide } from "../../deck/cells.js";
import { strides } from "../../deck/course-file.js";
import { MeshoptDecoder } from "../../deck/meshopt.js";
import { cityPavement } from "../../deck/pavement.js";
import { polesOf } from "../../deck/poles.js";
import { shortName } from "../../deck/route.js";
import { budget, roomFor } from "../../deck/scenery.js";
import { chassis } from "../../deck/vehicle-data.js";
import { cutGround, gather, joinPieces, shareOut } from "./cells.mjs";
import { driveCourses } from "./courses.mjs";
import { openCell } from "./read.mjs";
import { readCover } from "./cover.mjs";
import { crowdActivity } from "./crowd.mjs";
import { encodeCell } from "./encode.mjs";
import { cutFar } from "./far.mjs";
import { readScene } from "./glb.mjs";
import { cutBlocks, within } from "./ground.mjs";
import { cityLamps } from "./lamps.mjs";
import { addLevels } from "./levels.mjs";
import { cutLife, sheet, write, writeLife } from "./life.mjs";
import { drawMap } from "./map.mjs";
import { openGround } from "./openings.mjs";
import { packRoofs, roofField } from "./roofs.mjs";
import { faceOutward, roofHeights, walls } from "./sides.mjs";
import { cutWays } from "./ways.mjs";

const shapes = ["base", "detail"];

function finish(name, pieces) {
  const near = joinPieces(pieces);
  const { indices, blocks } = addLevels(near, name);
  return { name, blocks, ...gather([{ mesh: near, faces: indices }]) };
}

const nameOf = (content) => createHash("sha256").update(content).digest("hex").slice(0, 12);
const zip = (text) => ({ bytes: Bun.gzipSync(text, { level: 9 }), hash: nameOf(text) });

// the streets for directions, without their width.
function streetList({ roads }) {
  const file = sheet();
  for (const { name, one, points } of roads) write(file, "streets", { name, one }, points);
  return writeLife(file);
}

// the pictures of the map, and where the names of its large streets fit.
function atlasList(pictures, { roads }, majors) {
  const file = sheet(), wanted = new Set(majors);
  for (const { level, x, z, hash } of pictures) write(file, "pictures", { level, row: x, column: z, file: hash });
  for (const { name, points } of roads) if (wanted.has(shortName(name))) {
    for (let i = 1; i < points.length; i++) write(file, "labels", { name: shortName(name) }, [points[i - 1], points[i]]);
  }
  return writeLife(file);
}

export async function packScenery(sources, directory, map = {}) {
  const cells = new Map(), materials = [], planted = {}, tables = {}, city = roofField(), ordinary = [];
  for (const source of sources) {
    const meshes = readScene(Buffer.from(await Bun.file(source).arrayBuffer()));
    const heights = roofHeights(meshes);
    for (const mesh of meshes) {
      const { name, extras = {} } = mesh.node;
      for (const [key, list] of Object.entries(extras)) (key === "buildings" ? tables : planted)[key] = JSON.parse(list);
      if (!materials.includes(name)) materials.push(name);
      city.add(mesh);
      if (mesh.houses) ordinary.push(mesh);
      // scene/architecture.py turns every wall of an ordinary building outward.
      const turned = name === "wall" ? { ...mesh, outward: mesh.indices.length } : mesh;
      shareOut(cutGround(walls.has(name) ? faceOutward(mesh, heights) : openGround(turned, map.openings)), cells);
    }
  }
  for (const life of cutLife({ ...map, planted })) {
    const { x, z } = life, key = cellKey(x, z);
    if (!cells.has(key)) cells.set(key, { x, z, base: new Map(), detail: new Map() });
    cells.get(key).life = life;
  }
  await mkdir(directory, { recursive: true });
  const kept = new Set(["index.json", "planted.json"]), pavement = cityPavement();
  const keep = (file, bytes) => {
    kept.add(file);
    return Bun.write(join(directory, file), bytes);
  };
  const list = [], lamps = cityLamps(map.district, map.viaducts, map.key), ways = map.key ? cutWays(map.district, map.key) : new Map();
  for (const { x, z, life, ...parts } of [...cells.values()].sort((a, b) => a.x - b.x || a.z - b.z)) {
    const row = [x, z];
    const store = async (kind, { vertices, corners, bytes, hash }, top, ...surfaces) => {
      await keep(`${x}_${z}.${kind}.${hash}.bin`, bytes);
      row.push([hash, vertices, corners, bytes.length, top, ...surfaces]);
    };
    for (const kind of shapes) {
      // the order of the materials is the order they are drawn in.
      const ready = materials.filter(name => parts[kind].has(name)).map(name => finish(name, parts[kind].get(name)));
      if (!ready.length) {
        row.push(0);
        continue;
      }
      const key = cellKey(x, z), { buildings } = tables;
      const file = encodeCell(ready, x, z, {
        buildings, ...(kind === "base" && { lamps: lamps.get(key), ways: ways.get(key), cover: map.cover?.(x, z) }),
      });
      // a cell with towers shows from further away. the game prepares the materials while the
      // file is on its way.
      await store(kind, file, Math.max(...ready.flatMap(({ blocks }) => blocks.boxes.map(box => box[4]))),
        ready.map(({ name }) => materials.indexOf(name)), ...(file.rows ? [file.rows] : []));
      if (kind === "base") lamps.delete(key);
      if (kind === "base" && map.courses) {
        await MeshoptDecoder.ready;
        const cell = readCell(Bun.gunzipSync(file.bytes).buffer, MeshoptDecoder);
        pavement.add(x, z, pavementOf(cell, positions(cell, x, z), x, z));
      }
    }
    if (life) await store("life", { vertices: 0, corners: 0, ...zip(writeLife(life)) }, 0);
    else row.push(0);
    list.push(row);
  }
  if (lamps.size) throw Error("there is no ground below the lamps of " + [...lamps.keys()].join(", "));
  const { bounds, props = [] } = map.district ?? {}, town = {}, pieces = {};
  if (map.courses) {
    const pictures = (await drawMap(map.district, map.viaducts)).map(picture => ({ ...picture, hash: nameOf(picture.bytes) }));
    for (const { level, x, z, hash, bytes } of pictures) await keep(pictureFile(level, x, z, hash), bytes);
    for (const [name, text] of Object.entries({
      courses: driveCourses(map.courses, map.district, { parking: planted.parking, height: (x, z) => pavement.height(x, z) }),
      streets: streetList(map.district),
      atlas: atlasList(pictures, map.district, map.majors),
    })) {
      const { hash, bytes } = zip(text);
      town[name] = hash;
      await keep(townFile({ town }, name), bytes);
    }
  }
  // the simulation asks for its own map by the cell, see deck/map-supply.js.
  if (map.district) {
    city.plant(planted.trees ?? []);
    // the flat merges are drivable before the car joins the ramp, but
    // must not create junctions for traffic or free-drive directions.
    const merges = (map.viaducts ?? []).flatMap(path => [path, path.toReversed()].map(end => {
      const points = end.slice(0, end.findIndex(p => p[2] > end[0][2]));
      return { width: end[0][3] * 2, points: points.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]) };
    }));
    pieces.ground = cutBlocks({ ...map.district, roads: map.district.roads.concat(merges) }, planted.parking);
    pieces.roofs = city.cells().filter(within(bounds)).map(({ x, z, heights }) => ({ x, z, bytes: packRoofs(heights) }));
  }
  for (const [kind, all] of Object.entries(pieces)) {
    pieces[kind] = await Promise.all(all.sort((a, b) => a.x - b.x || a.z - b.z).map(async ({ x, z, bytes }) => {
      const file = zip(Buffer.from(bytes).toString("base64"));
      await keep(pieceFile(kind, x, z, file.hash), file.bytes);
      return [x, z, file.hash];
    }));
  }
  // the land around toronto can lie under its cells, so only that city can leave some of them out.
  const far = [];
  for (const { x, z, houses, top, bytes } of map.key === "toronto-drive" ? cutFar(ordinary, tables.buildings) : []) {
    const file = zip(bytes);
    await keep(`${x}_${z}.far.${file.hash}.bin`, file.bytes);
    far.push([x, z, file.hash, file.bytes.length, top, houses]);
  }
  for (const file of await readdir(directory)) if (!kept.has(file)) await unlink(join(directory, file));
  // the game prepares the shaders of these before a street brings the first one.
  const poles = polesOf(map.key ?? "toronto-drive");
  const furniture = [...new Set(props.flatMap(({ kind, look, sign }) => [poles.kinds.includes(kind) ? poles.nameOf(kind, look) : "things", ...(sign ? ["names"] : [])]))].sort();
  const index = { version: 2, kinds: [...shapes, "life"], town, bounds, furniture, materials, cells: list, far, pieces, cover: map.cover && coverSide };
  const files = cityFiles(index);
  index.room = Object.fromEntries(Object.keys(budget).map(size => [size, roomFor(files, size, far.length > 0)]));
  await Bun.write(join(directory, "planted.json"), JSON.stringify(planted));
  await Bun.write(join(directory, "index.json"), JSON.stringify(index));
  return index;
}

// what a city has beside its streets: the courses of its races, the names of its large streets.
// the pages of toronto hold its own, and those of the other cities are in their folder.
export async function townOf(city) {
  if (city === "toronto") {
    const [{ tracks }, { eventStops }, { place }, { carriageways }] = await Promise.all(
      ["routes", "events", "location", "carriageways"].map(name => import(`../../deck/${name}.js`)));
    const { torontoEvents } = await import("./toronto-circuits.mjs");
    return { ...coursesOf(tracks, torontoEvents, eventStops), majors: place.streets, viaducts: carriageways, raccoons: true };
  }
  const [{ trials, entries, streets }, { eventStops }] = await Promise.all([import(`../${city}/courses.js`), import("../../deck/events.js")]);
  return { ...coursesOf(trials.map(([id, , stops]) => ({ id, stops })), entries, eventStops), majors: streets };
}

function coursesOf(trials, events, eventStops) {
  // the ideal line also fits the longest car.
  const length = Math.max(...Object.values(chassis).map(({ halfLength }) => halfLength));
  return { courses: [
    ...trials.map(({ id, stops }) => ({ id: "trial/" + id, stops, stride: strides.trial, length })),
    ...events.map(event => ({ id: "event/" + event.id, stops: eventStops(event), way: event.way, contraflow: event.contraflow, stride: strides.event })),
  ] };
}

if (import.meta.main) {
  const [city, ...files] = Bun.argv.slice(2), directory = files.pop();
  const map = (name) => Bun.file(join(directory, "..", name + ".json"));
  // rebuild only the course table when the streets and pavement are unchanged.
  if (files.length === 1 && files[0] === "--courses") {
    const indexFile = Bun.file(join(directory, "index.json"));
    const index = await indexFile.json(), pavement = cityPavement();
    const { parking } = await Bun.file(join(directory, "planted.json")).json();
    const district = await map("district").json();
    if (index.bounds.join() !== district.bounds.join()) throw Error("district changed, repack scenery");
    for (const file of cityFiles(index)) {
      if (file.kind !== "base") continue;
      const { cell, metres } = await openCell(directory, file);
      pavement.add(file.x, file.z, pavementOf(cell, metres, file.x, file.z));
    }
    const { courses } = await townOf(city);
    const { hash, bytes } = zip(driveCourses(courses, district, { parking, height: (x, z) => pavement.height(x, z) }));
    index.town.courses = hash;
    await Bun.write(join(directory, townFile(index, "courses")), bytes);
    await Bun.write(indexFile, JSON.stringify(index));
    console.log(courses.length, "courses in", townFile(index, "courses"));
    process.exit(0);
  }
  const survey = async (name) => (await map(name).exists() ? (await map(name).json()).sites : []);
  const [district, footways, people, counts, town] = await Promise.all(
    [map("district").json(), map("footways").json(), survey("activity"), survey("traffic"), townOf(city)]);
  if (footways.bounds.join() !== district.bounds.join()) throw Error("run scene/footways.py again, the district has changed");
  const started = performance.now();
  // new york has kept the name of its first edition.
  const key = (city === "nyc" ? "midtown" : city) + "-drive";
  // only the survey of toronto saw its trees from the air.
  const cover = city === "toronto" ? await readCover(join(directory, "../../scene/cover.webp"), district.bounds) : undefined;
  // a road of a region may go down beside the city, see scene/editions/openings.mjs.
  const openings = city === "toronto" ? [] : await Bun.file(join(directory, "../../scene/openings.json")).json();
  const { kinds, cells, materials, far } = await packScenery(files, directory, { key, district, footways, crowd: crowdActivity(people), counts, cover, openings, ...town });
  const sum = (rows, k) => rows.reduce((all, row) => all + row[k], 0);
  const total = k => kinds.map((_, i) => cells.reduce((sum, row) => sum + (row[i + 2] ? row[i + 2][k] : 0), 0));
  console.log(cells.length, "cells,", materials.length, "materials,", Math.round(performance.now() - started), "ms");
  kinds.forEach((kind, i) => {
    const [vertices, corners, bytes] = [1, 2, 3].map(k => total(k)[i]);
    console.log(kind.padEnd(7), (bytes / 1e6).toFixed(2), "MB in files,", ((vertices * 24 + corners * 4) / 1e6).toFixed(1),
      "MB in memory,", vertices, "vertices,", corners / 3, "triangles");
  });
  if (far.length) console.log("far    ", (sum(far, 3) / 1e6).toFixed(2), "MB in files,", (sum(far, 5) * 48 / 1e6).toFixed(1), "MB in memory,", sum(far, 5), "houses");
}
