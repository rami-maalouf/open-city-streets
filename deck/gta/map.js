import * as T from "../three.js";
import { carriageways } from "../carriageways.js";
import { courseHeight } from "../course-file.js";
import { mobile } from "../mobile.js";
import { sunlight } from "../time.js";
import { campuses } from "./campuses.js";
import { cartography } from "./cartography.js";
import { cells } from "./ground.js";
import { readTerrain, land } from "./terrain.js";
import { regionalTrees } from "./trees.js";
import { highwaySign } from "./roadside.js";
import {
  beside,
  Roads,
  roadIndex,
  highways,
  createRoads,
  createRoadLife,
  createStreetLights,
  createGuidance,
  atlasDock,
  createMapLayer,
  driveArrival,
  pinArrival,
} from "./shared.js";

async function asset(name, signal) {
  const response = await fetch(new URL(name, import.meta.url), { signal });
  if (!response.ok) throw Error(name + " returned " + response.status);
  return response;
}

async function elevations(signal) {
  const file = await asset("terrain.bin", signal);
  const bytes = file.body.pipeThrough(new DecompressionStream("gzip"));
  return new Response(bytes).arrayBuffer();
}

async function image(name, signal) {
  return createImageBitmap(await (await asset(name, signal)).blob(), { colorSpaceConversion: "none" });
}

function style(view, signal) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = new URL("atlas.css", import.meta.url).href;
  return new Promise((resolve, reject) => {
    link.onload = resolve;
    link.onerror = () => {
      link.remove();
      reject(Error("GTA map style unavailable"));
    };
    signal.addEventListener(
      "abort",
      () => {
        link.remove();
        reject(signal.reason);
      },
      { once: true },
    );
    view.append(link);
  });
}

// a background download and the loading dialog can be waiting for the
// same survey. a retry should own a fresh worker, fetches and stylesheet.
export async function load(options) {
  const attempt = new AbortController();
  const signal = AbortSignal.any([options.signal, attempt.signal]);
  const timeout = setTimeout(() => attempt.abort(), 55000);
  try {
    signal.throwIfAborted();
    return await assemble({ ...options, signal });
  } catch (error) {
    attempt.abort();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function assemble({
  scene,
  view,
  signal,
  maps,
  cars,
  trees,
  read,
  available,
  closedRoad,
  localArrival,
  travel,
  onOpen,
  report,
  paint,
  onRoute,
  cityKey,
}) {
  const [{ columns, chunks, rest }, grid, base, ground] = await Promise.all([
    beside("region-worker.js", new URL("region.bin", import.meta.url).href, signal),
    elevations(signal),
    image("base.webp", signal),
    image(mobile ? "chart.webp" : "land.webp", signal),
    style(view, signal),
  ]);
  signal.throwIfAborted();
  const network = new Roads(columns);
  const data = { roads: network, own: network.length };
  for (const [name, text] of rest) data[name] = JSON.parse(text);
  // its roads climb to their bridges on banks of earth.
  for (const [r, heights] of data.rises) network.at(r).push(heights, true);
  const { height, cover } = readTerrain(data, grid);
  const roads = roadIndex(data, height, chunks);
  // the separate downtown decks supply their own rails, lamps and pavement.
  // retain these roads in the graph for directions and grade queries.
  const decks = new Set(data.throughRoads);
  roads.highways = { replaces: (road) => decks.has(road) };
  const group = new T.Group();
  group.name = "greater toronto";
  group.visible = false;
  const sites = campuses(group, data, height, trees, maps);
  roads.neighborhoods = sites;
  const signs = highways({ scene: group, data, height, roads, signal, edge: 0, sign: highwaySign });
  const forest = regionalTrees(trees, data, roads, height, cover);
  const surface = land(group, data, height, ground, maps.grass);
  const lights = createStreetLights({ scene: group, data, roads, height });
  const streets = createRoads(group, data, height, roads, maps);
  const traffic = createRoadLife({ scene: group, data, roads, height, cars, signal });
  const outside = (p) => p && !p.room && roads.gap(p.x, p.z) > 0;
  const pickRoad = (p) => (outside(p) ? pinArrival(data, roads, p) : localArrival(p));
  const pictures = () => [{ image: base, bounds: data.bounds }];
  const background = cartography(data, roads);
  // these two elevated lanes belong to the downtown simulation. draw them
  // without joining the highway to the intersections below it.
  const raised = carriageways.map((lane) => ["Gardiner Expressway", 8, 1, 1, lane.flatMap(([x, z]) => [x, z])]);
  const layer = () => createMapLayer(data, roads, pictures, { underlay: background.draw, raised });
  const dock = atlasDock();
  dock.querySelector(".journey-open").remove();
  view.append(dock);
  const guidance = createGuidance({
    roads: network,
    signal,
    read,
    cityKey,
    dock,
    nearest: roads.nearest,
    known: () => network.length,
    openMap: onOpen,
    report,
    paint,
    onRoute(points, rises) {
      if (points.length) onRoute();
      streets.onRoute(points, rises);
    },
  });
  const map = {
    bounds: data.bounds,
    core: data.core,
    shields: Object.values(data.roadside)
      .flatMap((tile) => tile.signs ?? [])
      .filter((sign) => sign[3] === "marker")
      .map(([x, z, , , id]) => [id, x, z]),
    route: guidance.route,
    clear: guidance.clear,
    drawBase: layer(),
    drawMini: layer(),
    async parks() {
      const file = await asset("parks.bin", signal);
      const tiles = await new Response(file.body.pipeThrough(new DecompressionStream("gzip"))).json();
      background.install(tiles);
      map.drawBase.renew();
      map.drawMini.renew();
    },
    pickRoad,
    access: (point) => roads.nearest(point.x, point.z),
    drive(point, access) {
      const start = data.driveStarts?.[point.name];
      if (start) return travel("drive", ...start);
      const road = driveArrival(data, roads, access);
      travel("drive", road.x, road.z, road.heading, road.highway);
    },
  };
  scene.add(group);

  return {
    cell: cells(data, roads, height),
    map,
    outside,
    busy: () => group.visible && (view.dataset.regional === "true" || streets.busy() || signs.busy()),
    clearRoute: guidance.clear,
    navigate: guidance.navigate,
    position(pose, course) {
      let level;
      if (course && outside(pose) && !pose.walking) {
        const { d, along } = course.closest([pose.x, pose.z]);
        if (d < 12) level = courseHeight(course, along);
      }
      roads.position(pose, level);
    },
    update(pose, dt, hour, flight) {
      const away = !!outside(pose) && !flight;
      if (view.dataset.regional !== String(away)) view.dataset.regional = String(away);
      const shown = !flight && !pose.room && (guidance.route() || roads.gap(pose.x, pose.z) > -1600);
      group.visible = !!shown;
      traffic(pose, dt, hour, flight, closedRoad() ? { traffic: 0 } : undefined);
      forest.update(shown ? pose : null);
      if (shown) {
        streets.update(pose, null);
        signs.update(pose, null, null, hour);
        sites.update(pose, hour);
        surface.update(pose);
        surface.hide(pose.tunnel);
      } else sites.dispose();
      guidance.update(pose, dt, flight, available());
    },
    light(camera, hour) {
      if (group.visible) lights.update(camera, sunlight(hour).lights);
    },
    dispose() {
      sites.dispose();
      forest.dispose();
      lights.dispose();
      surface.dispose();
      group.removeFromParent();
      dock.remove();
      base.close();
      ground.close();
    },
  };
}
