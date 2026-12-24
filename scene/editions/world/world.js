import { place } from "./location.js";
import { activityAt } from "./activity-profile.js";
import { createRoadLife } from "./road-life.js";
import { createTerrain, raster, terrainHeight as height } from "./terrain.js";
import { createLand } from "./land.js";
import { roadIndex, createRoads } from "./roads.js";
import { createAirports } from "./airports.js";
import { createTransitLines } from "./transit-lines.js";
import { createMapLayer } from "./map-layer.js";
import { driveArrival, pinArrival } from "./arrival.js";
import { createAtlas } from "./atlas.js";
import { journey } from "./drive-controls.js";
import { createStreetLights } from "./street-lights.js";
import { createAerialLights } from "./aerial-lights.js";
import { flightSurvey } from "./lamp-layout.js";
import { inText, regionGround } from "./region-ground.js";
import { Roads } from "./region-survey.js";
import { sunlight } from "./time.js";

// a worker reads the roads and the houses, and the game goes on meanwhile.
function survey(signal) {
  const worker = new Worker(new URL("region-worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data));
    worker.onerror = () => reject(Error("the survey of the region did not arrive"));
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    worker.postMessage(new URL("region.bin", import.meta.url).href);
  }).finally(() => worker.terminate());
}

// pace cuts the work into steps between the pictures of the running game, see pace.js.
export async function loadWorld(signal, pace) {
  const { columns, chunks, rest } = await survey(signal);
  const data = { roads: new Roads(columns) };
  for (const [name, text] of rest) {
    await pace.rest();
    data[name] = JSON.parse(text);
  }
  let index = 0;
  const airports = data.airports.map((site, i) => {
    site.gate = data.gates[i];
    site.first = index;
    index += site.runways.length;
    return {
      code: site.id,
      name: site.name,
      runways: site.runways.map(([a, b, x, z, u, v, width]) => ({
        name: a + "/" + b,
        points: [
          [x, z],
          [u, v],
        ],
        width,
        code: site.id,
      })),
    };
  });
  const runways = airports.flatMap((site) => site.runways);
  async function mount(context) {
    const { scene, renderer, send, city, view, signal, focus, schedule, reset, available } = context;
    await pace.rest();
    const roads = roadIndex(data, height, chunks);
    const streets = scene.getObjectByName("city");
    const ground = { scene, renderer, profile: data, pace };
    const terrain = place.land
      ? await createLand({
          ...place.land,
          ...ground,
          streets: roads.within,
          runways: runways.map(({ points: [a, b], width }) => [...a, ...b, width]),
        })
      : await createTerrain({ ...ground, send });
    // the maps show a picture of the land. it may come last.
    const chart = { image: null };
    terrain.chart.then((image) => (chart.image = image), () => {});
    await pace.rest();
    const highways = await place.highways?.({ scene, data, height, roads, signal, pace });
    roads.highways = highways;
    await pace.rest();
    const neighborhoods = await place.neighborhoods?.({ scene, data, height, roads, maps: context.maps, schedule, trees: context.trees, pace });
    roads.neighborhoods = neighborhoods;
    await pace.rest();
    const landscape = createRoads(scene, data, height, roads, context.maps);
    await pace.rest();
    const streetLights = createStreetLights({ scene, data, roads, height });
    const aerial = createAerialLights(scene, (register) => flightSurvey(data, roads, height, register));
    const travel = (mode, ...args) => {
      reset();
      if (mode === "cruise") {
        const [x, z, bearing] = args;
        let floor = height(x, z);
        for (let distance = 250; distance <= 4200; distance += 250) {
          floor = Math.max(floor, height(x + Math.sin(bearing) * distance, z - Math.cos(bearing) * distance));
        }
        args[3] = Math.max(args[3], floor + 1120);
      }
      journey(mode, ...args);
      focus();
      schedule();
    };
    const drawBase = createMapLayer(data, roads, chart);
    const pickRoad = (p) => (roads.gap(p.x, p.z) < 0 ? context.localArrival(p) : pinArrival(data, roads, p));
    const options = {
      drawBase,
      pickRoad,
      ...context,
      data,
      height,
      travel,
      nearest: roads.nearest,
      cityKey: place.key,
      arrival: (p) => highways?.arrival?.(p) ?? driveArrival(data, roads, p),
      onRoute: landscape.onRoute,
    };
    await pace.rest();
    const life = createRoadLife({ ...options, roads });
    await pace.rest();
    const fields = createAirports(options);
    const atlas = createAtlas(options);
    await pace.rest();
    const transit = await pace.walk(createTransitLines({
      ...options,
      available: () => !view.classList.contains("event-map") && available(),
    }));
    const boarding = terminal(options);
    const inset = miniMap(view, data, chart, roads);
    const outside = (p) => p && !p.room && roads.gap(p.x, p.z) >= 0;
    const credit = view.querySelector('a[href*="openstreetmap"]');
    credit.href = new URL("map-sources.txt", import.meta.url).href;
    credit.textContent = "© OpenStreetMap contributors · Imagery & sources";
    let squares;
    // the water of the land also fills the harbours of the city.
    if (place.land && city.has("lake")) city.surface("lake").visible = false;
    return {
      runways,
      outside,
      // true while something around the player is still on its way.
      busy: () => [landscape, highways, neighborhoods, fields].some((part) => part?.busy?.()),
      toggle: atlas.toggle,
      map: { drawBase, pickRoad, bounds: data.bounds, places: data.places, route: atlas.route },
      // a square of the land as the simulation asks for it.
      land: (i, j) => inText((squares ??= regionGround(data, raster(), roads.chunks)).square(i, j)),
      clearRoute: atlas.clear,
      navigate: atlas.navigate,
      position: roads.position,
      update(pose, dt, hour, flight, liveCount) {
        const p = flight || pose;
        const away = Boolean(flight || outside(pose));
        if (view.dataset.regional !== String(away)) view.dataset.regional = String(away);
        life(pose, dt, hour, flight, activityAt(hour));
        context.conditions.observe(p, data.places);
        fields(pose, dt, hour, flight, liveCount);
        if (!pose.room) {
          landscape.update(p, flight);
          highways?.update?.(p, flight, context.conditions.kind, hour);
          neighborhoods?.update(p, flight, hour);
        }
        atlas(pose, dt, hour, flight);
        transit(pose, dt, hour, flight);
        boarding(pose, flight, available());
        if (flight || outside(pose)) inset(p, Boolean(flight), dt);
        terrain.group.visible = !!flight || !pose.tunnel;
      },
      light(camera, hour, flight) {
        const { lights } = sunlight(hour);
        terrain.update(camera);
        // from afar a house is less than a pixel, and the land below it has the colour of the city.
        streets.visible = roads.gap(camera.position.x, camera.position.z) < 16000;
        streetLights.update(camera, lights);
        aerial.update(flight, lights);
      },
      dispose() {
        neighborhoods?.dispose();
        highways?.dispose?.();
        streetLights.dispose();
        aerial.dispose();
        terrain.dispose();
      },
    };
  }
  return { airports, mount };
}

function terminal({ view, signal, data, travel }) {
  const button = document.createElement("button");
  button.className = "boarding";
  button.hidden = true;
  view.append(button);
  let action;
  button.addEventListener("click", () => action?.(), { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.code === "KeyJ" && !e.repeat && action) {
        e.preventDefault();
        e.stopImmediatePropagation();
        action();
      }
    },
    { capture: true, signal },
  );
  return (pose, flight, enabled) => {
    let label = "";
    action = null;
    if (enabled && !flight && Math.abs(pose.speed) < 1.5)
      for (const site of data.airports) {
        const [gx, gz] = site.gate,
          [x, z] = site.access;
        const [, , a, b, c, d] = site.runways[0];
        const h = Math.atan2(c - a, b - d);
        if (Math.hypot(pose.x - x, pose.z - z) < 130) {
          label = site.id + " · Gate shuttle";
          action = () => travel("walk", gx - 16 * Math.cos(h), gz - 16 * Math.sin(h), h + Math.PI / 2);
        } else if (Math.hypot(pose.x - gx, pose.z - gz) < 32) {
          label = site.id + " · Board aircraft";
          action = () => travel("taxi", site.first, 1);
        }
      }
    if (enabled && flight?.state === 0) {
      const site = data.airports.find((s) => s.first === flight.runway);
      if (site && Math.hypot(flight.x - site.gate[0], flight.z - site.gate[1]) < 30) {
        label = site.id + " · Line up";
        action = () => travel("fly", flight.runway, Number(flight.jet));
      }
    }
    if (button.hidden === !!label) button.hidden = !label;
    if (label && button.textContent !== "J  " + label) button.textContent = "J  " + label;
  };
}
function runwayCode(data, index) {
  return data.airports.find((s) => index >= s.first && index < s.first + s.runways.length)?.id;
}

function miniMap(view, data, chart, roads) {
  const canvas = view.querySelector(".atlas canvas"),
    label = view.querySelector(".atlas .street");
  const c = canvas.getContext("2d"),
    [n, e, s, w] = data.imageBounds;
  let clock = 1;
  return (p, air, dt) => {
    clock += dt;
    if (clock < 0.09) return;
    clock = 0;
    const width = canvas.clientWidth || 188,
      height = canvas.clientHeight || 125;
    if (canvas.width !== width * 2 || canvas.height !== height * 2) {
      canvas.width = width * 2;
      canvas.height = height * 2;
    }
    const scale = width / (air ? Math.max(9600, 7 * p.y) : 700);
    const x = (z) => width / 2 + (p.z - z) * scale,
      y = (x) => height / 2 + (x - p.x) * scale;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.fillStyle = "#112335";
    c.fillRect(0, 0, width, height);
    if (chart.image) c.drawImage(chart.image, x(w), y(n), (w - e) * scale, (s - n) * scale);
    c.fillStyle = "#0b1b2db3";
    c.fillRect(0, 0, width, height);
    c.strokeStyle = "#a8c3d2";
    c.lineWidth = 1.5;
    if (!air) {
      const i = Math.floor(p.x / 560),
        j = Math.floor(p.z / 560);
      c.beginPath();
      for (let a = i - 1; a <= i + 1; a++)
        for (let b = j - 1; b <= j + 1; b++) {
          const refs = roads.chunks.get(a * 4096 + b)?.refs;
          if (!refs) continue;
          for (let l = 0; l < refs.length; l += 2) {
            const k = refs[l + 1],
              line = data.roads.at(refs[l])[4];
            c.moveTo(x(line[k + 1]), y(line[k]));
            c.lineTo(x(line[k + 3]), y(line[k + 2]));
          }
        }
      c.stroke();
    }
    c.fillStyle = "#fff";
    c.font = "bold 11px system-ui";
    for (const site of data.airports) {
      c.fillText(site.id, x(site.access[1]), y(site.access[0]));
      c.strokeStyle = "#ffd082";
      c.lineWidth = 3;
      for (const [, , a, b, u, v] of site.runways) {
        c.beginPath();
        c.moveTo(x(b), y(a));
        c.lineTo(x(v), y(u));
        c.stroke();
      }
    }
    c.translate(width / 2, height / 2);
    c.rotate(p.heading);
    c.beginPath();
    c.moveTo(10, 0);
    c.lineTo(-7, 6);
    c.lineTo(-4, 0);
    c.lineTo(-7, -6);
    c.closePath();
    c.fillStyle = "#6ff7dc";
    c.fill();
    c.lineWidth = 1.3;
    c.strokeStyle = "#123";
    c.stroke();
    const text = air
      ? runwayCode(data, p.runway) + " · " + Math.max(0, Math.round(p.y - heightAt(p))) + " m AGL"
      : p.street;
    if (label.textContent !== text) label.textContent = text;
  };
}
const heightAt = (p) => height(p.x, p.z);
