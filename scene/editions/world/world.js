import { place } from "./location.js";
import { activityAt } from "./activity-profile.js";
import { createRoadLife } from "./road-life.js";
import { addHeights, createTerrain, terrainHeight as height } from "./terrain.js";
import { createLand } from "./land.js";
import { roadIndex, createRoads } from "./roads.js";
import { createAirports } from "./airports.js";
import { createTransitLines } from "./transit-lines.js";
import { createMapLayer } from "./map-layer.js";
import { chartPictures, groundPicture } from "./chart-pictures.js";
import { createStrips, unzip } from "./strips.js";
import { driveArrival, pinArrival } from "./arrival.js";
import { createAtlas } from "./atlas.js";
import { journey } from "./drive-controls.js";
import { createStreetLights } from "./street-lights.js";
import { createAerialLights } from "./aerial-lights.js";
import { flightSurvey } from "./lamp-layout.js";
import { sunlight } from "./time.js";

async function get(name, signal) {
  const response = await fetch(new URL(name, import.meta.url), { signal });
  if (!response.ok) throw Error("Missing regional asset " + name);
  return response;
}

// how far ahead the country beyond the city has to be there: for a car or a plane, and around the end of a trip.
const reach = 14000, around = 4000;

export async function loadWorld(signal) {
  const [data, profile] = await Promise.all([
    get("world.json.gz", signal).then((r) => r.blob()).then(unzip),
    get("region-profile.json", signal).then((r) => r.json()),
  ]);
  Object.assign(data, profile);
  // the roads of the city come first. those of the country beyond it follow, one strip after the other.
  data.own = data.roads.length;
  place.activityAt = activityAt;
  let index = 0;
  const airports = data.airports.map((site, i) => {
    site.gate = profile.gates[i];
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
    const { scene, city, view, signal, focus, schedule, reset, available } = context;
    const roads = roadIndex(data, height);
    // the water of the land also fills the harbours of the city.
    if (place.land && city.has("lake")) city.surface("lake").visible = false;
    const streets = scene.getObjectByName("city");
    // everybody who has to know that more of the country is here.
    const heard = [];
    const strips = createStrips(profile.strips, signal, (n, strip, edges) => {
      addHeights(n, strip.heights);
      const squares = roads.join(strip);
      heard.forEach((tell) => tell(squares, strip, edges));
    });
    // the nearest road to a place, as soon as the country around it is here.
    const surely = (find) => (p, ...rest) => {
      const [x, z] = typeof p === "number" ? [p, rest[0]] : [p.x, p.z], edges = [z - around, z + around];
      return strips.over(...edges) ? find(p, ...rest) : strips.ready(...edges).then(() => find(p, ...rest), () => null);
    };
    const terrain = place.land
      ? await createLand({
          ...place.land,
          scene,
          renderer: context.renderer,
          profile,
          known: strips.over,
          streets: roads.within,
          runways: runways.map(({ points: [a, b], width }) => [...a, ...b, width]),
        })
      : await createTerrain(scene, profile);
    // a saved drive may go on far out in the country.
    const { pose: saved } = context.read();
    if (saved) await strips.ready(saved.z - around, saved.z + around);
    const highways = await place.highways?.({ scene, data, height, roads, signal });
    roads.highways = highways;
    const neighborhoods = await place.neighborhoods?.({ scene, data, height, roads, maps: context.maps, schedule, trees: context.trees });
    roads.neighborhoods = neighborhoods;
    const landscape = createRoads(scene, data, height, roads, context.maps);
    const streetLights = createStreetLights({ scene, data, roads, height, asphalt: landscape.asphalt });
    const aerial = createAerialLights(scene, (register) => flightSurvey(data, roads, height, register));
    const travel = (mode, ...args) => {
      const [, z] = args;
      if (["drive", "walk", "cruise"].includes(mode) && !strips.over(z - around, z + around))
        return strips.ready(z - around, z + around).then(() => travel(mode, ...args), () => {});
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
    let atlas;
    const pictures = place.land ? chartPictures(profile.pictures, signal, () => atlas?.paint()) : groundPicture(terrain.image, data.imageBounds);
    const drawBase = createMapLayer(data, roads, pictures);
    const pickRoad = surely((p) => (roads.gap(p.x, p.z) < 0 ? context.localArrival(p) : pinArrival(data, roads, p)));
    const options = {
      drawBase,
      pickRoad,
      ...context,
      data,
      height,
      travel,
      nearest: surely(roads.nearest),
      // the roads from one place to another, and how much of the country is here.
      along: (a, b) => strips.ready(Math.min(a.z, b.z) - around, Math.max(a.z, b.z) + around),
      known: () => strips.count,
      cityKey: place.key,
      arrival: (p) => highways?.arrival?.(p) ?? driveArrival(data, roads, p),
      onRoute: landscape.onRoute,
    };
    const life = createRoadLife({ ...options, roads });
    const fields = createAirports(options);
    atlas = createAtlas(options);
    const transit = createTransitLines({
      ...options,
      available: () => !view.classList.contains("event-map") && available(),
    });
    const boarding = terminal(options);
    const inset = miniMap(view, data, pictures, roads);
    heard.push(
      (squares) => aerial.join((register) => flightSurvey(data, roads, height, register, squares)),
      (squares, strip, edges) => landscape.renew(...edges),
      (squares, strip) => highways?.join?.(strip),
      life.renew,
      streetLights.renew,
      drawBase.renew,
      () => atlas.paint(),
    );
    const outside = (p) => p && !p.room && roads.gap(p.x, p.z) >= 0;
    const credit = view.querySelector('a[href*="openstreetmap"]');
    credit.href = new URL("map-sources.txt", import.meta.url).href;
    credit.textContent = "© OpenStreetMap contributors · Imagery & sources";
    return {
      runways,
      outside,
      toggle: atlas.toggle,
      map: { drawBase, pickRoad, bounds: data.bounds, places: data.places, route: atlas.route },
      clearRoute: atlas.clear,
      navigate: atlas.navigate,
      position: roads.position,
      update(pose, dt, hour, flight, liveCount) {
        const p = flight || pose;
        strips.over(p.z - reach, p.z + reach);
        const away = Boolean(flight || outside(pose));
        if (view.dataset.regional !== String(away)) view.dataset.regional = String(away);
        life(pose, dt, hour, flight, activityAt(hour));
        context.conditions.observe(p, data.places);
        fields(pose, dt, hour, flight, liveCount);
        if (!pose.room) {
          landscape.update(p, flight, context.conditions.kind);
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

function miniMap(view, data, pictures, roads) {
  const canvas = view.querySelector(".atlas canvas"),
    label = view.querySelector(".atlas .street");
  const c = canvas.getContext("2d");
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
    const half = width / 2 / scale;
    for (const { image, bounds: [n, e, s, w] } of pictures(p.z - half, p.z + half))
      c.drawImage(image, x(w), y(n), (w - e) * scale, (s - n) * scale);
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
              line = data.roads[refs[l]][4];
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
