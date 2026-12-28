import * as T from "../three.js";
import { mobile } from "../mobile.js";
import { sunlight } from "../time.js";
import { say } from "../words.js";
import { campuses } from "./campuses.js";
import { chartLabels } from "./chart.js";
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
  createAtlas,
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
  localArrival,
  travel,
  onOpen,
  onRoute,
  cityKey,
}) {
  const [{ columns, chunks, rest }, grid, chart, ground] = await Promise.all([
    beside("region-worker.js", new URL("region.bin", import.meta.url).href, signal),
    elevations(signal),
    image("chart.webp", signal),
    mobile ? null : image("land.webp", signal),
    style(view, signal),
  ]);
  signal.throwIfAborted();
  const network = new Roads(columns);
  const data = { roads: network, own: network.length };
  for (const [name, text] of rest) data[name] = JSON.parse(text);
  for (const [r, heights] of data.rises) network.at(r).push(heights);
  const { height, cover } = readTerrain(data, grid);
  const roads = roadIndex(data, height, chunks);
  const group = new T.Group();
  group.name = "greater toronto";
  group.visible = false;
  const sites = campuses(group, data.campuses, height, trees, maps.grass);
  roads.neighborhoods = sites;
  const signs = highways({ scene: group, data, height, roads, signal, edge: 0, sign: highwaySign });
  const forest = regionalTrees(trees, data, roads, height, cover);
  const surface = land(group, data, height, ground ?? chart, maps.grass);
  const lights = createStreetLights({ scene: group, data, roads, height });
  const streets = createRoads(group, data, height, roads, maps);
  const traffic = createRoadLife({ scene: group, data, roads, height, cars, signal });
  const outside = (p) => p && !p.room && roads.gap(p.x, p.z) > 0;
  const pickRoad = (p) => (outside(p) ? pinArrival(data, roads, p) : localArrival(p));
  const pictures = () => [{ image: chart, bounds: data.bounds }];
  const background = createMapLayer(data, roads, pictures);
  function drawBase(c, view) {
    background(c, view);
    chartLabels(c, view);
  }
  const dock = atlasDock();
  // m opens this map outside the city. keep the dock for directions only.
  dock.querySelector(".journey-open").hidden = true;
  view.append(dock);
  const atlas = createAtlas({
    data,
    view,
    dock,
    signal,
    travel,
    read,
    available,
    cityKey,
    drawBase,
    pickRoad,
    onOpen,
    nearest: roads.nearest,
    along: () => {},
    known: () => network.length,
    arrival: (p) => driveArrival(data, roads, p),
    onRoute(points, rises) {
      if (points.length) onRoute();
      streets.onRoute(points, rises);
    },
  });
  const inset = miniMap(view, createMapLayer(data, roads, pictures), atlas.route);
  scene.add(group);

  return {
    cell: cells(data, roads, height),
    map: { drawBase, pickRoad, bounds: data.bounds, places: data.places, route: atlas.route },
    outside,
    busy: () => group.visible && (view.dataset.regional === "true" || streets.busy() || signs.busy()),
    clearRoute: atlas.clear,
    navigate: atlas.navigate,
    toggle: atlas.toggle,
    position: roads.position,
    update(pose, dt, hour, flight) {
      const away = !!outside(pose) && !flight;
      if (view.dataset.regional !== String(away)) view.dataset.regional = String(away);
      const shown = !flight && !pose.room && (atlas.route() || roads.gap(pose.x, pose.z) > -1600);
      group.visible = !!shown;
      traffic(pose, dt, hour, flight);
      forest.update(shown ? pose : null);
      if (shown) {
        streets.update(pose, null);
        signs.update(pose, null, null, hour);
        sites.update(pose, hour);
        surface.update(pose);
        surface.hide(pose.tunnel);
      } else sites.dispose();
      atlas(pose, dt, hour, flight);
      if (away) inset(pose, dt);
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
      chart.close();
      ground?.close();
    },
  };
}

// a small, independent cache keeps the nearby roads and the next turns in
// view without repainting the large map when the car moves.
function miniMap(view, drawBase, route) {
  const canvas = view.querySelector(".atlas canvas"),
    street = view.querySelector(".atlas .street");
  const c = canvas.getContext("2d");
  let clock = 1;
  return (p, dt) => {
    clock += dt;
    if (clock < 0.09) return;
    clock = 0;
    const w = canvas.clientWidth || 188,
      h = canvas.clientHeight || 125;
    if (canvas.width !== 2 * w || canvas.height !== 2 * h) {
      canvas.width = 2 * w;
      canvas.height = 2 * h;
    }
    const scale = w / (p.walking ? 270 : Math.max(680, Math.abs(p.speed) * 24));
    const X = (z) => w / 2 + (p.z - z) * scale,
      Y = (x) => h / 2 + (x - p.x) * scale;
    c.setTransform(2, 0, 0, 2, 0, 0);
    drawBase(c, { w, h, scale, X, Y, mini: true });
    const path = route();
    if (path) {
      c.beginPath();
      const end = Math.min(path.points.length, path.index + 180);
      for (let i = Math.max(0, path.index - 50); i < end; i++) {
        const [x, z] = path.points[i];
        c.lineTo(X(z), Y(x));
      }
      c.strokeStyle = "#67ffe1";
      c.lineWidth = 3;
      c.stroke();
    }
    c.translate(w / 2, h / 2);
    c.rotate(p.heading);
    c.beginPath();
    c.moveTo(10, 0);
    c.lineTo(-7, 6);
    c.lineTo(-4, 0);
    c.lineTo(-7, -6);
    c.closePath();
    c.fillStyle = "#fff";
    c.strokeStyle = "#0d2638";
    c.lineWidth = 2;
    c.stroke();
    c.fill();
    say(street, p.street);
  };
}
