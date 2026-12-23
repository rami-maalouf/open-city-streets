// everything of a start that needs neither the player nor the engine. it begins with the page:
// the graphics card builds the shaders one after the other, which takes longer than all the
// rest, and the files of the first street are on their way while the engine still wakes up.
// a view takes the city over as soon as there is a world, see city.js.
import { flightModels } from "./aerial-scenery.js";
import { readText, townFile } from "./cell-file.js";
import { readCourses } from "./course-file.js";
import { facadeDetail } from "./facades.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";
import { squareSign } from "./nathan-phillips.js";
import { loadCars } from "./parking.js";
import { createPicture } from "./picture.js";
import { burst, createScenery, loadScenery } from "./scenery.js";
import { citySurfaces, textures } from "./surfaces.js";
import * as T from "./three.js";
import { createTime } from "./time.js";
import { transitData } from "./transit.js";
import { growTrees } from "./trees.js";
import { carLoader } from "./vector.js";
import { vehicleFiles } from "./vehicle-options.js";
import { createWarmup } from "./warmup.js";
import { createWeather } from "./weather.js";

// three.js asks how the card reads a picture before it copies a part of one, and the answer waits
// behind the shaders. it does not ask for what it has set itself.
function knowPictures(renderer) {
  const gl = renderer.getContext();
  for (const name of ["ROW_LENGTH", "IMAGE_HEIGHT", "SKIP_PIXELS", "SKIP_ROWS", "SKIP_IMAGES"])
    renderer.state.pixelStorei(gl["UNPACK_" + name], 0);
}

function createRenderer() {
  const renderer = new T.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  // the scene writes plain light. picture.js makes the colours of the screen from it.
  renderer.toneMapping = T.NoToneMapping;
  renderer.outputColorSpace = T.LinearSRGBColorSpace;
  // three.js would ask four more questions about every shader. warmup.js asks a single one.
  renderer.debug.checkShaderErrors = false;
  // a shader may read sixteen pictures for its corners and sixteen more for its pixels. three.js
  // counts them together, and would complain about the seventeenth in every picture.
  renderer.capabilities.maxTextures += renderer.capabilities.maxVertexTextures;
  knowPictures(renderer);
  return renderer;
}

// what comes back is there at once, except the three promises: the streets with their light and
// weather, the files of everything that stands in them, and the photographs of the surfaces.
export function openCity() {
  const events = new AbortController(), { signal } = events, scene = new T.Scene();
  const start = new URLSearchParams(location.search).get("start");
  const arrival = place.starts?.find(({ id }) => id === start);
  // a view puts its own ears here. before that, nobody has to hear of a change.
  const heard = { changed() {}, schedule() {} }, schedule = () => heard.schedule();
  const renderer = createRenderer(), picture = createPicture(renderer);
  // more questions to the graphics card. asked later, they would wait behind all the shaders.
  renderer.extensions.get("WEBGL_multi_draw");
  renderer.capabilities.getMaxAnisotropy();
  const warmup = createWarmup(renderer, scene, signal, schedule);
  picture.prepare(warmup.pass);
  const garden = growTrees(renderer, signal, warmup.pass);
  const sign = place.citySigns ? null : squareSign();
  const pictures = textures(renderer, signal, warmup.send), { maps } = pictures;

  const streets = Promise.all([loadScenery(signal), pictures.known]).then(([{ index, directory }]) => {
    signal.throwIfAborted();
    let surfaces, lighting;
    const city = createScenery({ index, directory }, {
      renderer, scene, mobile, signal, prepare: warmup.add,
      surfaces: (name) => surfaces(name),
      copies: sign ? { nathanLights: sign.draw } : {},
      changed() {
        heard.changed();
        land();
      },
      // the sun and the shade of the whole view must be right in its first picture.
      arrived() {
        opening.arrived = true;
        lighting.settle();
        schedule();
      },
    });
    // the buffers of the city made three.js forget what it had set.
    knowPictures(renderer);
    // what has arrived goes to the card between the shaders, before the view asks for it.
    let landing = false;
    function land() {
      if (landing || opening.arrived) return;
      landing = true;
      warmup.send(burst, () => {
        landing = false;
        if (!opening.arrived) city.follow();
      });
    }
    // the land and the boxes far away leave a place open for the cells that are here.
    maps.held = city.held;
    maps.ground = city.ground;
    // the streets around the start arrive together with everything else.
    const { x, z } = arrival?.road ?? { x: place.start[0], z: place.start[1] };
    city.seek({ x, z });
    // the shaders of the city take longest. they get ready while everything else arrives.
    surfaces = citySurfaces(maps, place.citySigns, sign?.map, city.buildings);
    lighting = createTime(scene, renderer, city, schedule);
    lighting.prepare(warmup.pass);
    const weather = createWeather(scene, renderer, city), detail = facadeDetail(city, maps);
    city.foresee();
    garden.then((garden) => warmup.add(garden.samples()), () => {}); // who leaves early needs no trees.
    return { index, directory, city, lighting, weather, detail };
  });
  const json = (name) => fetch(new URL(name, import.meta.url), { signal }).then((response) => response.json());
  const car = (mobile ? "mobile/" : "") + vehicleFiles.gt;
  const files = Promise.all([
    streets.then(({ index, directory }) => readText(new URL(townFile(index, "courses"), directory), signal)).then(readCourses),
    loadCars(),
    carLoader().loadAsync(new URL(car, import.meta.url).href),
    garden,
    place.rail ? transitData(signal) : null,
    place.ghosts ? json("pace.json").catch(() => ({})) : {},
    place.regional ? Promise.all([import("./world.js").then(({ loadWorld }) => loadWorld(signal)), flightModels()]) : null,
  ]);
  // whoever waits for them tells the player what went wrong. there may be nobody yet.
  for (const promise of [streets, files, pictures.loaded]) promise.catch(() => {});
  const opening = { events, scene, arrival, heard, renderer, picture, warmup, maps, streets, files, pictures: pictures.loaded, arrived: false };
  return opening;
}
