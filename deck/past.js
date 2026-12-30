// a drive through time. one kilometre per hour is one year: a car that stands is in the present, and at
// 123 km/h the street is the one of 1903. a faster one goes on to the first years of the city.
//
// the simulation turns the speed into a year and knows which walls stand then, see logic/src/ground.rs.
// this shows the city of that year. nothing here loads before somebody starts such a run, and all the
// numbers of it go to the graphics card behind a dialog.
import * as T from "./three.js";
import { photoAt } from "./events.js";
import { oldTown, tower } from "./past-town.js";
import { ageCorners, ageFar, ageFilm, ageHeights, ageRows, deepest, film, present, year } from "./past-look.js";
import { say } from "./words.js";
import { yearSlider } from "./year-slider.js";

const { sin, cos, min, max, abs } = Math;
const clamp = (v) => max(0, min(1, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// the pictures of the photographers. at is the top of the tower of old city hall and horizon the height of
// the eye, both in pixels of the file. edge is the part of the file that the picture fills.
const prints = {
  1903: {
    file: "bay-1903.jpg", at: [190.3, 354.5], horizon: 465, edge: [2, 2, 706, 556],
    title: "Bay Street, about 1903", credit: "Alexander W. Galbraith · City of Toronto Archives, Series 409, Item 61",
  },
  1904: {
    file: "bay-1904.jpg", at: [571, 467], horizon: 635.6, edge: [8, 24, 1034, 790],
    title: "Bay Street, April 1904, after the Great Fire", credit: "William James · City of Toronto Archives, Fonds 1244, Item 2",
  },
};
async function develop({ file, edge: [x, y, w, h], ...print }, signal) {
  const response = await fetch(new URL("./past/" + file, import.meta.url), { signal });
  if (!response.ok) throw Error(file + " returned " + response.status);
  const picture = await createImageBitmap(await response.blob());
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), ctx = canvas.getContext("2d");
  ctx.drawImage(picture, x, y, w, h, 0, 0, w, h);
  picture.close();
  // its borders fade into the street.
  ctx.globalCompositeOperation = "destination-in";
  for (const [u, v, stops] of [[w, 0, [0, 0.12, 0.88, 1]], [0, h, [0, 0.08, 0.86, 1]]]) {
    const fade = ctx.createLinearGradient(0, 0, u, v);
    stops.forEach((at, i) => fade.addColorStop(at, i % 3 ? "#000f" : "#0000"));
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
  }
  const map = Object.assign(new T.CanvasTexture(canvas), { generateMipmaps: false, minFilter: T.LinearFilter });
  return { ...print, map, w, h, at: [print.at[0] - x, print.at[1] - y], horizon: print.horizon - y };
}

// what stands in the streets of today and leaves them: from which year on it is gone, and when it is
// whole again.
const leaving = [
  [/^(street-|lamp-|barriers|wires|flags|TTC stops)/, 1946, 1960], [/^TTC subway entrances$/, 1950, 1954], [/^(traffic|parked-cars)$/, 1986, 1993],
];
const depth = 14;
const below = (gone, whole, now) => depth * (1 - smooth(gone, whole, now));
const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
// a car stands below the first speed and drives above the second one, in metres a second. between them nothing changes.
const still = 0.4, rolling = 1.6;

export async function createPast({ scene, camera, renderer, city, lighting, picture, warmup, view, airspace, signal, hold, leave, choose }) {
  const plates = Promise.all(Object.entries(prints).map(async ([taken, print]) => [+taken, await develop(print, signal)]));
  const [town, rows, albums] = await Promise.all([oldTown(signal), city.age(), plates]);
  signal.throwIfAborted();
  const pictures = new Map(albums), { geometry } = city;
  // every wall, roof and tower of today sinks in its own year, also what a new street brings later.
  city.dress((mesh) => {
    if (mesh.geometry !== geometry) return;
    ageCorners(mesh.material);
    if (mesh.name === "asphalt") mesh.customDepthMaterial = ageCorners(new T.MeshDepthMaterial({ side: T.DoubleSide }));
  });
  for (const name of ["facade-parts", "facade-rails"]) ageRows(scene.getObjectByName(name).material, rows);
  for (const { material } of lighting.heights) ageHeights(material);
  const ending = picture.age(ageFilm);
  // the houses around the city and below a plane come with the first flight.
  const dated = new Set();
  function date(mesh) {
    if (dated.has(mesh)) return;
    dated.add(mesh);
    const { geometry } = mesh, births = new T.InstancedBufferAttribute(new Float32Array(geometry.instanceCount * 2), 2);
    geometry.setAttribute("birth", births);
    geometry.addEventListener("dispose", () => dated.delete(mesh));
    city.date(geometry.getAttribute("spot").data.array).then((years) => {
      births.array.set(years);
      births.needsUpdate = true;
    }).catch((error) => signal.aborted || console.warn("the houses far away have no year", error));
  }
  let farthest;
  function widen(parts) {
    parts?.traverse(({ material }) => {
      if (material?.name !== "far-houses" || farthest) return;
      farthest = ageFar(material);
    });
    parts?.traverse((mesh) => mesh.material === farthest && farthest && date(mesh));
  }
  city.far.watch(date);

  film.print.value = albums[0][1].map;
  for (const { map } of pictures.values()) renderer.initTexture(map);
  town.show(present, false);
  // the land of a flight may be here already, also while it is not in the scene.
  widen(airspace());
  const known = [airspace(), scene.getObjectByName("city"), scene.getObjectByName("facade-parts"), scene.getObjectByName("facade-rails")];
  const things = [];
  for (const root of known) root?.traverse((node) => node.isMesh && things.push(node));
  warmup.pass([ending, ...lighting.heights], () => picture.draw(new T.Scene(), new T.PerspectiveCamera()));
  await Promise.all([city.join(...town.meshes), warmup.add(things)]);
  await warmup.through();
  signal.throwIfAborted();

  const ui = document.createElement("div");
  ui.className = "past";
  ui.hidden = true;
  ui.innerHTML = `<div class="past-now"><p class="past-hint"></p>
      <output class="past-year" aria-label="Year"></output>
      <div class="past-scale"></div>
      <button type="button" class="past-hold" aria-pressed="false">${icon("M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v5")}</button>
      <button type="button" class="past-leave" title="Back to today" aria-label="Back to today">${icon("M7 7l10 10M17 7L7 17")}</button></div>
    <div class="past-print" role="status"><b></b><span></span></div>`;
  view.append(ui);
  const hint = ui.querySelector(".past-hint"), pin = ui.querySelector(".past-hold");
  pin.onclick = () => hold();
  ui.querySelector(".past-leave").onclick = () => leave();
  const slider = yearSlider(ui.querySelector(".past-scale"), { choose, signal, world: view.parentElement });
  const label = ui.querySelector(".past-year"), caption = ui.querySelector(".past-print"), [title, credit] = caption.children;

  // what somebody has seen once needs no words again.
  let standing = false, stood = 0, travelled = false;
  let course = null, free = false, held = false, shaded = 0, measured = 0, stale = false, shown = null, told = null, until = 0;
  const point = new T.Vector3();
  const onScreen = (x, y, z) => {
    point.set(x, y, z).project(camera);
    return [point.x * 0.5 + 0.5, point.y * 0.5 + 0.5, point.z];
  };

  // the city moves with the year. its shadows follow twelve times a second, and the wide map of light four times.
  function move(now, time) {
    if (abs(year.value - now) > 0.01) {
      year.value = now;
      stale = true;
    }
    if (!stale || time - shaded < 80) return;
    shaded = time;
    renderer.shadowMap.needsUpdate = true;
    if (time - measured < 250) return;
    measured = time;
    lighting.renew();
    stale = false;
  }
  function clear(now) {
    for (const child of scene.children) for (const [name, gone, whole] of leaving) if (name.test(child.name)) {
      const y = -below(gone, whole, now);
      if (child.position.y === y) continue;
      child.position.y = y;
      if (!child.matrixAutoUpdate) child.updateMatrix();
    }
  }
  // a photograph hangs in the view so that its tower and its horizon meet those of the street.
  function hang(photo, dt) {
    const { flash, share, print, place } = film;
    if (photo && photo !== shown) {
      flash.value = 1;
      print.value = pictures.get(photo.year).map;
      say(title, pictures.get(photo.year).title);
      say(credit, pictures.get(photo.year).credit);
      told = photo.year;
      until = performance.now() + 5200;
    }
    shown = photo;
    flash.value = max(0, flash.value - dt / 0.38);
    share.value = clamp(share.value + (photo ? dt / 0.1 : -dt / 0.35));
    if (told && (abs(year.value - told) > 9 || performance.now() > until)) told = null;
    caption.classList.toggle("shown", !!told);
    if (!share.value) return;
    const { w, h, at: [x, y], horizon } = [...pictures.values()].find(({ map }) => map === print.value);
    camera.updateMatrixWorld();
    const [u, v, far] = onScreen(tower.x, tower.y, tower.z), level = onScreen(tower.x, camera.position.y, tower.z)[1];
    const scale = (v - level) / (horizon - y), wide = scale / camera.aspect;
    if (far >= 1 || !(scale > 0)) share.value = 0;
    else place.value.set([u - wide * x, v - scale * (h - y), 1 / (wide * w), 1 / (scale * h)]);
  }

  // who stands still gets the slider, and who drives only sees the year.
  function guide(driver, now, dt, flight) {
    const speed = driver.walking ? 0 : abs(driver.speed);
    if (speed > rolling) standing = false;
    // a car that turns around stops for a moment only.
    stood = speed < still ? stood + dt : 0;
    if (driver.walking || stood > 0.35) standing = true;
    const open = standing || !!flight;
    ui.classList.toggle("open", open);
    slider.open = open;
    // a car that stands is on its way to today, and the handle waits there for a hand.
    if (!held && !flight && !slider.playing) slider.show(open ? present : now);
    travelled ||= !held && now < 1960;
    const words = open ? !slider.used && "Drag to go back in time" : !held && !travelled && "One km/h is one year";
    hint.classList.toggle("shown", !!words);
    if (words) say(hint, words);
  }

  return {
    // start a run, or a free drive that also finds the photographs of a run. nothing goes back to the present at once.
    open(run, roaming = false) {
      course = run;
      free = !!run && roaming;
      ui.hidden = !run;
      ui.classList.toggle("free", free);
      standing = true;
      if (!run) {
        year.value = present;
        clear(present);
        town.show(present, false);
        renderer.shadowMap.needsUpdate = true;
        lighting.renew();
        stale = false;
      }
      told = shown = null;
      Object.assign(film.flash, { value: 0 });
      Object.assign(film.share, { value: 0 });
    },
    get free() {
      return free;
    },
    // whether cars and people of today have left the street.
    get empty() {
      return !!course && year.value < 1986;
    },
    // how deep the people of today are below the street. the player is drawn with them, and stays.
    get crowdDepth() {
      return course ? below(1986, 1993, year.value) : 0;
    },
    // a year that stays, or nothing. a plane has no other kind.
    hold(chosen, flying) {
      held = !!chosen;
      ui.classList.toggle("held", held);
      ui.classList.toggle("flying", !!flying);
      pin.setAttribute("aria-pressed", String(held));
      pin.title = held ? "Let the year go (X)" : "Hold the year (X)";
      pin.ariaLabel = held ? "Let the year go" : "Hold the year";
      if (chosen) slider.show(chosen);
    },
    slider,
    // how far a look goes in this year, for the camera.
    sight: (x, z, dx, dz, reach) => (course ? town.sight(x, z, dx, dz, reach) : reach),
    // things of a flight, before the card gets them ready.
    widen,
    // true while the picture still changes. driver is where the car stands, in the street or in a replay.
    update(driver, hour, dt, broken, flight) {
      const now = course && driver.year ? driver.year : present, { plane } = film;
      if (flight) plane.value.set(flight.x, flight.y, flight.z, flight.jet ? 34 : 18);
      else plane.value.w = 0;
      deepest.value = flight ? -0.8 : -1e4;
      slider.play(dt);
      if (!course && year.value === present && !stale) return false;
      const time = performance.now();
      move(now, time);
      clear(now);
      town.show(now, !!course);
      if (course) {
        town.fall(broken);
        film.day.value = 1 - 0.86 * max(smooth(20.2, 21.8, hour), 1 - smooth(5, 6.4, hour));
        film.car.value.set([driver.x, driver.z, sin(driver.heading), cos(driver.heading)]);
        const facing = [sin(driver.heading), -cos(driver.heading)], ahead = [tower.x - driver.x, tower.z - driver.z];
        const north = facing[0] * ahead[0] + facing[1] * ahead[1] > 0.75 * Math.hypot(...ahead);
        hang(north && !flight ? photoAt(course, driver) : null, dt);
        // the present counts to its end, see physics.rs.
        const text = String(shown?.year ?? Math.round(min(present - 1, now - 0.5)));
        say(label, text);
        if (free) guide(driver, now, dt, flight);
      }
      return stale || film.flash.value > 0 || film.share.value > 0 || !!told || (free && stood > 0 && !standing);
    },
    dispose() {
      slider.dispose();
      ui.remove();
    },
  };
}

// what the simulation needs of the old city, by the cell: the walls on the ground, and the roofs for a plane.
const sheets = {};
const sheet = (name) => async (cell) => {
  sheets[name] ??= fetch(new URL(`./past/${name}.json`, import.meta.url)).then((response) => {
    if (!response.ok) throw Error(`the old ${name} returned ` + response.status);
    return response.json();
  });
  try {
    return (await sheets[name])[cell] ?? "";
  } catch (error) {
    sheets[name] = null;
    throw error;
  }
};
export const oldGround = sheet("ground"), oldRoofs = sheet("eras");
