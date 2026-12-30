import { createPlaces } from "./places.js";
import { createGarage } from "./garage.js";
import { approaches, highwaySigns } from "./gardiner.js";
import { place } from "./location.js";
import { hosted } from "./hosted.js";
import { townFile } from "./cell-file.js";
import { openCity } from "./opening.js";
import { createDirections } from "./directions.js";
// exact owns the simulation. this camera reads the published local pose in metres.
import { aerialScenery, drawn, torontoAir } from "./aerial-scenery.js";
import { cityConditions } from "./conditions.js";
import { mapExplorer } from "./map-explorer.js";
import { arrivalBox, roadArrival } from "./road-arrival.js";
import { carriageways } from "./carriageways.js";
import { quickMenu } from "./quick-menu.js";
import { quietButtons } from "./quiet-buttons.js";
import { speedometer } from "./speedometer.js";
import { journey, startGrid, setFlightHandling, setHeld, setPast, setPaused, setGridHold, tapKey, visitRoom } from "./drive-controls.js";
import { controllers } from "./controllers.js";
import { pauseMenu } from "./pause.js";
import * as T from "./three.js";
import { supplyMap } from "./map-supply.js";
import { airside, streets, underShoe } from "./street-finish.js";
import { parkCars } from "./parking.js";
import { plantTrees } from "./trees.js";
import { createCameraRig } from "./camera.js";
import { drivingResolution } from "./driving-resolution.js";
import { navigation } from "./navigation.js";
import { raiseBarriers } from "./barriers.js";
import { hangWires } from "./wires.js";
import { raiseSteam } from "./steam.js";
import { hoistFlags } from "./flags.js";
import { scatterLitter } from "./litter.js";
import { createProps } from "./props.js";
import { openGround, streetClearance, surfaceHeight } from "./spatial.js";
import { hidePicture } from "./hidden-picture.js";
import { createRaces } from "./race.js";
import { mobile } from "./mobile.js";
import { flightPose, createInstruments } from "./flight-deck.js";
import { createLandingFilm } from "./landing-film.js";
import { createInbound } from "./inbound.js";
import { practise } from "./crosswind.js";
import { createPedestrians } from "./pedestrians.js";
import { createRaccoons } from "./raccoons.js";
import { raccoonLife } from "./wildlife.js";
import { cityClock } from "./clock.js";
import { createTownMap } from "./town-map.js";
import { eye as sight } from "./motion.js";
import { cityTransit } from "./transit.js";
import { createAudio } from "./audio.js";
import { say as label, steady } from "./words.js";

const loadingStreets = "Loading streets";

hidePicture();

// the city opens with the page, before there is a world. without a graphics card it cannot, and
// the view says so.
function attempt() {
  try {
    return openCity();
  } catch (error) {
    return { error, events: new AbortController(), scene: new T.Scene() };
  }
}
let early = attempt();

function mount(world) {
  const opening = early ?? attempt(), { events, scene, arrival } = opening, { signal } = events;
  early = null;
  opening.awake?.();
  const view = document.createElement("div");
  view.className = "road-view";
  world.dataset.city = place.key;
  view.innerHTML = `
    <div class="tools">
      <button class="sound" type="button" title="Enable sound" aria-label="Sound" aria-pressed="false">
        <svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z"/><path class="waves" d="M16 8q4 4 0 8m3-11q7 7 0 14"/><path class="mute" d="m16 9 6 6m0-6-6 6"/></svg>
      </button>
      <button class="camera" type="button" title="Switch camera (C)" aria-label="Switch camera">
        <svg viewBox="0 0 24 24"><path d="M4 7h3l2-3h6l2 3h3q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V9q0-2 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>
        <span>Camera</span>
      </button>
      <button class="look" type="button" title="Look at ${place.towerName} (T)">${place.towerName}</button>
    </div>
    <button class="atlas" type="button" aria-label="${place.regionMap ? "Greater Toronto map" : "District map"}" aria-expanded="false" title="Open map (M)">
      <canvas aria-hidden="true"></canvas>
      <span class="map-footer"><span class="street"></span><span class="pin-help">${place.regionMap ? "Drag to pan · Scroll or pinch to zoom" : "Drag to pan · Tap a road or event"}</span><span class="map-control">M</span></span>
    </button>
    <div class="road-help">
      <span><b>W S</b> <span class="forward">Drive</span></span>
      <span><b>A D</b> <span class="turn">Steer</span></span>
      <span class="drift"><b>Space</b> Handbrake</span><span class="drift"><b>Q</b> Look back</span>
      <span class="foot"><b>Shift</b> Run</span><span class="foot"><b>Q</b> Say hello</span><span>Drag to look</span>
    </div>
    <div class="tach" aria-hidden="true"></div>
    <div class="notice" role="status"></div>
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>
    <div class="loading" role="status">Loading ${place.title}</div>`;
  world.append(view);
  const el = (selector) => view.querySelector(selector);
  const status = el(".loading"),
    look = el(".look"),
    map = el(".atlas");
  const camera = new T.PerspectiveCamera(86, 1, 0.15, 1900);
  const ahead = new T.Vector3();
  let resolution = () => 1;
  const sound = createAudio(el(".sound"), signal);
  let walkers, wildlife, raccoons, transit, weather, places, garage, regional, regionalCourse;
  let initialTrip, pendingArrival, online;
  const linked = new URLSearchParams(location.search).get("start");
  // boat is whatever has taken the picture over from the street: a boat, or the walk around the cn tower.
  // climbing says that the walk is wanted, from the first wait for the far shore until the player is down again.
  let boat, launch, foot, startWalking, callout, climbing = false;
  let renderer, picture, rig, drag, frame, timer, lighting, drawMap, bounds, trees, barriers, wires, steam, flags, litter, detail, races, props, parking, parked, city, town, laying, nursery;
  let supply, approachRegion;
  let broken = "",
    lastBroken,
    wasMoving = false,
    // whether the scene is another one since the last picture.
    fresh = true;
  const instruments = createInstruments(view, signal);
  // while the film of the landing runs, the picture takes its aircraft from there.
  let cut = false;
  const film = createLandingFilm(view, {
    focus,
    schedule,
    setMode,
    mode: () => driveMode,
    flight: () => flight,
    show(parked) {
      flight = parked;
      sound.update(flight, true);
      readPose();
    },
    settle() {
      cut = true;
      airRig?.settle();
      renderer.shadowMap.needsUpdate = true;
    },
    hush: (on) => sound.setPaused(on),
  });
  // the scheduled aircraft that a player on the street can watch.
  let inbound, watched = "";
  // the live aircraft over the street. their code comes beside the running game, once somebody asks for them.
  let farPlanes;
  function lookUp(here, seconds, dt) {
    if (!farPlanes && conditions.planes && here && !place.regional && !status.isConnected) {
      farPlanes = () => false;
      import("./far-planes.js")
        .then(({ createFarPlanes }) => createFarPlanes({ scene, camera, signal, notify: conditions.notify, prepare: warmup.add }))
        .then((fly) => (farPlanes = fly))
        .catch((error) => {
          if (signal.aborted) return;
          console.error("Live aircraft unavailable", error);
          conditions.notify("Unavailable");
        });
    }
    return farPlanes?.(here, seconds, dt, conditions.planes);
  }
  // the old city of a drive through time, once somebody has started one, and the run that is on.
  let past, openPast, travelling = null, relaunch;
  // a free drive or flight through time. it steps aside while the player does something else, and comes back
  // after that. yearHeld is the year that somebody has chosen, or nought while the speed decides.
  let roaming = false, yearHeld = 0, journeyNow = null, aloft = false;
  // what stands along the streets around an eye. a boat and the tower call it too.
  function furnish(eye) {
    barriers.follow(eye);
    wires.follow(eye);
    steam?.follow(eye);
    flags.follow(eye);
  }
  function followTime() {
    const free = roaming && past && pose && !boat && !transit.active && !pose.room && (flight ? !film.active && !inbound?.watching :
      !pose.carriageway && !races.closedRoad && !races.replay.active && el(".timing").hidden && el(".event-result").hidden);
    const next = travelling ?? (free ? races.state.events.find(({ photos }) => photos) : null), flying = !!next && !!flight;
    if (next === journeyNow && !!past?.free === !!(next && !travelling) && aloft === flying) return;
    if (!journeyNow !== !next) setPast(!!next);
    journeyNow = next;
    const landed = aloft && !flying;
    aloft = flying;
    past?.open(next, !travelling);
    // a plane flies in a chosen year, and that stays after the landing unless it is today.
    if (flying) holdYear(yearHeld || everyYear);
    else if (yearHeld && (!next || travelling || landed)) holdYear(next && landed && yearHeld < everyYear ? yearHeld : 0);
  }
  // the end of the present, see physics.rs.
  const everyYear = 2027;
  function holdYear(year) {
    yearHeld = year;
    setHeld(year && Math.round(year * 100) / 100);
    past?.hold(year, aloft);
    schedule();
  }
  // the slider of a street goes back to the speed at its end, so nobody drives off in a present that never moves.
  const chooseYear = (year) => holdYear(aloft || year < everyYear ? year : 0);
  function hold() {
    // today needs no hold.
    if (past?.free && !flight) holdYear(yearHeld || pose.year > everyYear - 1 ? 0 : pose.year);
  }
  function roam(on = !roaming) {
    if (on && !openPast("past")) {
      relaunch = () => roam(true);
      return;
    }
    roaming = on;
    followTime();
    focus();
    schedule();
  }
  let flight = null,
    lastFlight = "",
    roadRig,
    airRig,
    createAircraft,
    ensureScenery,
    airspace,
    airTraffic,
    liveAir,
    airfield;
  let groundView = "chase";
  const gauge = speedometer(el(".tach"));
  let pose,
    lastPose,
    lastTime,
    ready = false,
    warmup,
    driveMode = "chase";

  // only local time stops. peer interpolation and live feeds use wall time.
  let pausedAt = null, pausedMs = 0;
  const gameTime = (time = performance.now()) => (pausedAt ?? time) - pausedMs;
  const clock = cityClock(view, { schedule, focus, signal, gameTime });
  const pauses = new Set();
  function changePause(paused, reason = "menu") {
    if (paused) pauses.add(reason);
    else pauses.delete(reason);
    if ((pausedAt !== null) === (pauses.size > 0)) return;
    const now = performance.now();
    sound.setPaused(paused);
    if (paused) {
      world.setAttribute("data-paused", "");
      pausedAt = now;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      if (drag && world.hasPointerCapture(drag.id)) world.releasePointerCapture(drag.id);
      drag = null;
      transit.mute?.();
      online?.(null, now);
      // release held keys and touch contacts before suspending exact.
      window.dispatchEvent(new Event("blur"));
      setPaused(true);
    } else {
      setPaused(false);
      world.removeAttribute("data-paused");
      pausedMs += now - pausedAt;
      pausedAt = lastTime = null;
      resize();
    }
  }
  // a dialog covers the city while something large gets ready.
  function curtain(paused) {
    world.toggleAttribute("data-preparing", paused);
    warmup.rest(paused);
    changePause(paused, "scenery");
  }
  view.addEventListener("drive-solo", () => {
    online = null;
    schedule();
  }, { signal, once: true });
  const dialogs = { signal, focus, ready: () => ready && !status.isConnected, change: changePause };
  const handlingKey = "ocs-flight-handling";
  let handlingState = { response: "standard", autoLevel: true };
  try {
    const saved = JSON.parse(localStorage.getItem(handlingKey) || "null");
    if (saved && ["gentle", "standard", "quick"].includes(saved.response)) {
      handlingState.response = saved.response;
    }
    if (saved && typeof saved.autoLevel === "boolean") {
      handlingState.autoLevel = saved.autoLevel;
    }
  } catch {}
  function applyFlightHandling() {
    setFlightHandling(handlingState.response + "," + (handlingState.autoLevel ? 1 : 0));
  }
  const flightHandling = {
    read: () => ({ ...handlingState }),
    write(patch) {
      handlingState = { ...handlingState, ...patch };
      try {
        localStorage.setItem(handlingKey, JSON.stringify(handlingState));
      } catch {}
      applyFlightHandling();
    },
  };
  applyFlightHandling();
  const pause = pauseMenu(world, view, {
    ...dialogs,
    handling: flightHandling,
    info: () => ({
      online: Boolean(online),
      flight: Boolean(flight),
      location: boat ? boat.name : flight ? flight.airline.model : transit.active ? "Transit" : el(".street").textContent,
      canRestart: !boat && !transit.active && !film.active && !inbound?.watching && !races.replay.active && !races.open && !garage?.open && !pose.room,
    }),
  });
  quickMenu(world, view, {
    ...dialogs,
    online: () => !!online,
    raceActions: () => races?.onCourse ? races.raceKey : null,
    launch: place.key === "toronto-drive" ? (kind) => launch(kind) : null,
    past: place.key === "toronto-drive" ? { get on() { return roaming; }, toggle: () => roam() } : null,
    dismissPanels() {
      clock.close();
      sound.radio.close();
    },
  });
  const quiet = quietButtons(world, { signal });
  const conditions = cityConditions(view, { schedule, signal });
  for (const file of ["conditions", "events", "controllers", "garage", "flight-speed", "map-explorer", "past", "pause", "radio", "hud"]) {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL(file + ".css", import.meta.url).href;
    view.append(css);
  }
  function focus() {
    world.focus({ preventScroll: true });
  }
  function schedule() {
    fresh = true;
    again();
  }
  // one more picture of the same scene. they add up to a calm one.
  function again() {
    clearTimeout(timer);
    if (ready && pausedAt === null && !frame) frame = requestAnimationFrame(draw);
  }
  // after a jump the last picture stays until the new streets are here.
  function held() {
    const waited = city.waiting(camera), notice = el(".notice");
    if (waited > 400) label(notice, loadingStreets);
    else if (!waited && notice.textContent === loadingStreets) label(notice, "");
    return waited > 0;
  }
  // the first picture brings work that the card does only once, and the game would stand still for it. so the
  // loading screen stays until the card is through.
  let settled;
  function settling() {
    if (settled === undefined) {
      settled = false;
      warmup.through().then(() => {
        settled = true;
        schedule();
      });
    }
    return !settled;
  }
  // the next picture takes the loading screen away.
  let begin;
  const begun = new Promise((done) => (begin = done));
  function shown() {
    if (!status.isConnected) return;
    begin();
    const still = document.createElement("div");
    still.className = "still";
    still.onanimationend = () => still.remove();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) renderer.domElement.after(still);
    status.remove();
    focus();
    walkers.load();
    if (new URLSearchParams(location.search).get("view") === "tower") launch?.("tower");
    // a shared link can lead to a place far outside the city.
    if (place.regional && linked && ensureScenery("link")) regional.visit(linked);
  }
  function draw(timestamp) {
    frame = 0;
    if (!pose || !ready || pausedAt !== null) return;
    const now = gameTime(timestamp);
    // cached assets can finish before exact publishes its initial pose. the
    // first frame with both is the first safe time to send a journey command.
    if (initialTrip) {
      initialTrip();
      initialTrip = null;
    }
    if (status.isConnected && pendingArrival) return;

    const dt = lastTime ? Math.min(0.05, Math.max(0, (now - lastTime) / 1000)) : 1 / 60;
    lastTime = now;
    const shot = film.frame(now);
    if (shot) {
      flight = shot.pose;
      sound.update(flight, cut);
      cut = false;
    }
    if (inbound?.watching) readFlight(inbound.text(now / 1000, conditions.wind));
    if (pose.walking && !boat && !flight && !transit.active && !races.replay.active) {
      foot ??= startWalking();
    } else if (foot) {
      foot.dispose();
      foot = null;
    }
    followTime();
    if (boat) {
      online?.(null, timestamp);
      inbound?.hide();
      lookUp(false);
      boat.draw(dt, clock.update(now), pose, broken);
      schedule();
      return;
    }
    if (transit.underground(dt)) {
      online?.(null, timestamp);
      schedule();
      return;
    }
    const replay = races.replay.frame(now);
    const driver = replay ? { ...replay.pose, replay: true } : pose;
    regional?.position(driver, races.closedRoad ? regionalCourse : undefined);
    online?.(flight || transit.active || pose.room || replay ? null : pose, timestamp);
    garage?.update(pose, flight || transit.active || replay);
    const moving = !flight && !transit.active && !driver.walking && !driver.room && Math.abs(driver.speed) > 0.5;
    quiet(moving && !replay, driver.speed);
    const ratio = resolution(dt, moving);
    picture.scale(ratio / renderer.getPixelRatio());
    const sky = replay?.weather ?? conditions.kind;
    driver.sky = sky;
    driver.cold = replay ? sky === "snow" : conditions.cold;
    driver.windX = replay ? undefined : conditions.wind?.x;
    driver.windZ = replay ? undefined : conditions.wind?.z;
    driver.steam = callout?.steam;
    const damage = replay?.broken ?? broken;
    parking.sync(replay?.parked ?? parked);
    const subject = flight || driver;
    if (flight && !airRig) airRig = createAircraft(scene, camera, view, airspace, renderer);
    const spotting = Boolean(flight && inbound?.watching);
    if (spotting && watched !== inbound.stand) {
      watched = inbound.stand;
      if (watched) airRig.standAt(watched);
      else airRig.setMode("chase");
    } else if (!spotting) watched = "";
    rig = flight ? airRig : roadRig;
    const hour = replay?.hour ?? clock.update(now);
    if (places?.update(driver, dt, hour, flight || transit.active || replay, picture, foot)) {
      schedule();
      return;
    }
    // the land of a region comes before the aircraft.
    regional?.update(driver, dt, hour, flight, place.regional && (liveAir?.(flight, dt, conditions.planes) ?? 0));
    if (flight && !place.regional) {
      airfield(flight, dt, hour);
      // nobody else uses the runway while the player stands beside it.
      airTraffic(flight, dt, liveAir(flight, dt, conditions.planes && !spotting) || spotting);
    }
    const animating = !transit.active && rig.update(subject, shot ? shot.elapsed : dt, foot ? walkers.greeting : null);
    sight.copy(camera.position);
    if (spotting) {
      const { pose: past, ...far } = inbound.heard();
      sound.flightView("ground", far);
      sound.update({ ...flight, ...past });
    } else if (flight) {
      sound.flightView(rig.cabinView);
      sound.parts(airRig.parts, flight);
    }
    const seated = String(Boolean(flight) && rig.cabinView === "window");
    if (view.dataset.passenger !== seated) view.dataset.passenger = seated;
    const pilot = String(Boolean(flight) && rig.seated);
    if (view.dataset.pilot !== pilot) view.dataset.pilot = pilot;
    if (view.dataset.camera !== rig.mode) {
      view.dataset.camera = rig.mode;
      label(
        el(".camera span"),
        rig.mode === "driver" && (flight || !pose.walking)
          ? "Cockpit"
          : { chase: "Chase", driver: "Driver", follow: "Follow", eyes: "First person", cinematic: "Cinema", window: "Window", free: "Free look" }[rig.mode] ||
              "Camera",
      );
    }
    const viewName =
      rig.mode === "tower" || rig.mode === "intro"
        ? flight
          ? "Plane view"
          : "Road view"
        : flight
          ? rig.landmark
          : place.towerName;
    if (look.textContent !== viewName) {
      label(look, viewName);
      look.title = viewName + " (T)";
    }

    // cut power before traffic and the signal lenses advance this frame.
    if (lastBroken !== damage) {
      if (lastBroken && !damage.startsWith(lastBroken)) props.sync("");
      const hits = props.sync(damage);
      if (hits && !replay) sound.crash(pose);
      renderer.shadowMap.needsUpdate = true;
      lastBroken = damage;
    }
    // the streets of the past have no traffic and nobody on foot.
    const cleared = races.closedRoad || !!past?.empty;
    walkers.sink(past?.crowdDepth ?? 0);
    const { eye, fleet, active: peopleMoving } = transit.update(
      driver,
      dt,
      flight,
      hour,
      camera,
      walkers,
      cleared,
    );
    callout?.update(driver, dt, !flight && !replay && !boat && !online && !driver.room && !cleared);
    if (foot) {
      const available = !races.open && !races.closedRoad && map.ariaExpanded !== "true" && el(".time-panel").hidden;
      foot.update(driver, dt, hour, roadRig.showPlayer, available);
    }
    if (!flight) inbound?.update(now / 1000, eye, dt);
    else if (!spotting) inbound?.hide();
    const planes = lookUp(!flight, now / 1000, dt);
    const darkness = lighting.update(eye, hour, flight, damage);
    const animals = wildlife?.update(
      eye, dt, darkness, fleet, walkers.people, flight || replay || cleared || driver.room,
    );
    if (animals) {
      raccoons.draw(animals);
      if (view.dataset.raccoons !== String(animals.length)) view.dataset.raccoons = String(animals.length);
    }
    regional?.light(camera, hour, flight);
    detail?.update(camera.position);
    const wind = flight?.wind ?? conditions.wind;
    const precipitation = weather.update(camera, dt, sky, flight, eye, wind);
    if (!flight) {
      const inside = rig.seated && !driver.walking && !transit.active;
      sound.street(eye, fleet, walkers.people, camera, sky, hour, inside);
      if (!replay && !transit.active) sound.wheels(roadRig.ride, driver, inside);
    }
    camera.getWorldDirection(ahead);
    city.follow(flight ? { ...flight, open: true } : { x: eye.x, z: eye.z, heading: Math.atan2(ahead.x, -ahead.z) });
    const station = status.isConnected && arrival?.station;
    // a race waits for its streets too.
    if (!station && held()) return;
    if (laying(eye.x, eye.z)) schedule();
    if (trees.follow(camera, dt, { kind: conditions.kind, wind })) renderer.shadowMap.needsUpdate = true;
    parking.follow(camera);
    const flying = props.update(driver, dt, camera);
    furnish(camera.position);
    // no car goes by on a walk, in a house or on a road in the air.
    const parted = eye.walking || eye.spectating || eye.carriageway || eye.roadY > 0.3;
    const blowing = !flight && litter.update({ x: eye.x, z: eye.z, speed: eye.speed, car: parted ? null : eye }, fleet, dt, driver.room);
    const ageing = past?.update(driver, hour, dt, damage, flight);
    if (wasMoving && !props.active) renderer.shadowMap.needsUpdate = true;
    wasMoving = Boolean(props.active);
    if (view.dataset.flying !== String(props.active)) view.dataset.flying = String(props.active);
    const racing = replay
      ? races.replay.playing
      : !transit.active && !flight && races.update(pose, now, broken, parked, hour);
    // the cockpit reads the corner map's canvas in this same frame.
    const zooming =
      !flight && !transit.active && !replay && (place.regionMap || !regional?.outside(pose)) && drawMap(pose, races.state, dt, callout?.pin, inbound?.craft);
    if (!flight && !transit.active) roadRig.cabin(driver, hour, sky, dt);
    const busy = Boolean(
      online ||
      (regional && (place.regional || regional.busy())) ||
      zooming ||
      precipitation ||
      peopleMoving ||
      animals?.length ||
      blowing ||
      animating ||
      racing ||
      flying ||
      ageing ||
      inbound?.moving ||
      planes ||
      subject.speed ||
      subject.impact ||
      (flight && flight.state !== 5),
    );
    if (station) {
      transit.openStation(station);
      transit.underground(dt);
    } else {
      if (!warmup.ready()) return;
      picture.draw(scene, camera, busy || fresh);
      fresh = false;
      if (status.isConnected && settling()) return;
    }
    shown();
    if (flight && !place.regional && !spotting) drawMap.flight(flight);
    if (busy) schedule();
    else if (picture.settling) again();
    else if (clock.active) timer = setTimeout(again, 500);
  }
  function resize() {
    if (!renderer || pausedAt !== null) return;
    const { clientWidth: w, clientHeight: h } = view;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const ratio = Math.min(mobile ? 1.25 : 1.5, devicePixelRatio);
    // an ordinary monitor has one pixel for each point. there the scene draws a larger part
    // of them, so that a moving street stays sharp, and a slow device goes back to the usual part.
    resolution = drivingResolution(w, h, mobile ? ratio : Math.max(1.26, ratio));
    renderer.setDrawingBufferSize(w, h, ratio);
    schedule();
  }
  function walkingControls(walking) {
    world.dataset.walking = String(walking);
    world.querySelector('[data-testid="brake"]')?.setAttribute("aria-label", walking ? "Run" : "Brake");
    label(el(".forward"), walking ? "Walk" : "Drive");
    label(el(".turn"), walking ? "Turn" : "Steer");
  }
  function readFlight(raw, wind) {
    if (!ready || raw === lastFlight) return false;
    if (film.active) {
      if (raw) return false;
      film.close();
    }
    const previous = flight;
    let relocated = false;
    flight = flightPose(raw, regional?.runways, previous, wind);
    lastFlight = raw;
    if (Boolean(previous) !== Boolean(flight)) {
      drag = null;
      world.dataset.flight = String(Boolean(flight));
      walkingControls(!flight && pose.walking);
      renderer.shadowMap.needsUpdate = true;
      clock.close();
      if (map.ariaExpanded === "true") toggleMap();
      if (flight) {
        races.suspend();
        roadRig.park(pose);
        groundView = driveMode;
        driveMode = "chase";
        camera.far = place.regional ? 96000 : 11500;
        camera.near = 0.55;
      } else {
        instruments(null);
        airRig?.hide();
        if (!place.regional) {
          airfield(null, 0);
          airTraffic(null, 0);
          liveAir(null, 0, conditions.planes);
        }
        camera.far = 1900;
        camera.near = 0.15;
        driveMode = groundView;
        roadRig.reset();
        roadRig.setMode(driveMode);
      }
      camera.updateProjectionMatrix();
      focus();
    }
    if (flight) {
      flight.expected = Boolean(inbound?.watching);
      // scale the teleport threshold so fast-forward keeps the current camera.
      if (
        previous &&
        ((flight.state === 0 && previous.state !== 0) ||
          Math.hypot(flight.x - previous.x, flight.z - previous.z) >
            50 * Math.max(previous.rate, flight.rate))
      ) {
        airRig?.hide();
        relocated = true;
        driveMode = "chase";
        // somebody beside the runway stays there, also when their tab slept for a while.
        watched = "";
      }
      if (flight.state === 5 && previous?.state !== 5) sound.crash(previous || flight);
      world.dataset.aircraft = flight.jet ? "jet" : "prop";
      world.dataset.airport = flight.airport;
      if (!inbound?.watching) instruments(flight);
    }
    // an aircraft that the player only watches is heard later than it is seen, see draw.
    if (!inbound?.watching) {
      film.capture(flight, gameTime() / 1000);
      sound.update(flight || pose, relocated);
    }
    schedule();
    return true;
  }
  // what the player does that needs more than the streets.
  function beyond(flying, room, raw) {
    if (inbound?.watching) return "arrival";
    if (flying) return "flight";
    if (room === "island") return "island";
    if (climbing) return "tower";
    if (!place.regional || regional || room || !raw) return "";
    const [x, z] = raw.split(",", 2).map(Number), [north, east, south, west] = bounds;
    return Math.max(north - x, east - z, x - south, z - west) >= 0 ? "outside" : "";
  }
  // exact keeps the elements in which the simulation writes its state, so a frame need not search the page for them.
  const told = new Map();
  function tell(name) {
    let node = told.get(name);
    if (!node?.isConnected) {
      node = world.querySelector(`[data-testid=${name}]`);
      told.set(name, node && steady(node));
    }
    return node?.textContent;
  }
  // this list follows the page by itself.
  const panels = document.getElementsByTagName("dialog");
  function dialogOpen() {
    for (const dialog of panels) if (dialog.open) return true;
    return false;
  }
  function readPose() {
    // exact reconciles the canvas children when the flight controls mount or unmount.
    // keep the same renderer and its loaded scene through that transition.
    if (view.parentNode !== world) world.append(view);
    supply?.();
    const rawFlight = inbound?.text(gameTime() / 1000, conditions.wind) || tell("flight") || "";
    const room = tell("room") || "", raw = tell("city-pose");
    if (rawFlight && pendingArrival?.departure) pendingArrival = null;
    if (ready && ensureScenery && !ensureScenery(beyond(rawFlight, room, raw))) return;
    if (ready && approachRegion && !regional && !rawFlight && !room && raw)
      approachRegion(raw, tell("region"));
    readFlight(rawFlight, tell("wind"));
    // the scenery has let the simulation go when it was ready.
    if (inbound?.watching) inbound.hold();
    const nextParked = tell("parked") || "";
    const nextBroken = tell("broken") || "";
    const damage = Number(tell("damage")) || 0;
    const ticks = Number(tell("ticks")) || 0;
    const year = Number(tell("year")) || 0;
    // nobody reads the speedometer here, but its number changes as often as the others.
    tell("speed");
    if (
      !raw ||
      (raw === lastPose &&
        parked === nextParked &&
        nextBroken === broken &&
        damage === pose?.damage &&
        year === pose?.year &&
        room === pose?.room &&
        ticks === pose?.ticks)
    )
      return;
    broken = nextBroken;
    parked = nextParked;
    const values = raw.split(",").map(Number);
    if (values.length !== 15 || !values.every(Number.isFinite)) return;
    lastPose = raw;
    const [
      x,
      z,
      heading,
      carX,
      carZ,
      carHeading,
      onFoot,
      speed,
      steering,
      slip,
      impact,
      engineRpm,
      transmission,
      throttle,
      brake,
    ] = values;
    const chassis = tell("chassis");
    const [rack, yaw, drift, longitudinal, lateral, redline = 9000, velocityX, velocityZ, rearLock] =
      chassis ? chassis.split(",").map(Number) : [];
    const highway = tell("highway");
    const [carriageway, roadY, roadPitch] = highway ? highway.split(",").map(Number) : [];
    // taking the wrong ramp must still leave the race and its recovery key active.
    if (!place.regional && carriageway && !pose?.carriageway && races && !races.onCourse) races.navigate(null, "");
    const walking = Boolean(onFoot);
    if (pose?.walking !== walking) walkingControls(!flight && walking);
    const goal = pendingArrival?.visit ?? pendingArrival;
    if (
      pendingArrival &&
      !pendingArrival.departure &&
      walking === Boolean(pendingArrival.visit) &&
      !flight &&
      Math.hypot(x - goal.x, z - goal.z) < 6
    ) {
      const shop = place.pizzeria;
      if (pendingArrival.site) roadRig.faceLandmark({ ...pendingArrival.site, x, z });
      else if (shop && Math.hypot(x - shop.x, z - shop.z) < 5) roadRig.faceLandmark(shop);
      pendingArrival = null;
    }
    const distance = Math.hypot(x - carX, z - carZ);
    const canInteract = walking ? distance <= 3.5 : !carriageway && Math.abs(speed) <= 1.5;
    if (world.dataset.near !== String(canInteract)) world.dataset.near = String(canInteract);
    // the car may travel sideways or backwards during a spin while still in drive.
    const reverse = !walking && transmission < 0;
    if (world.dataset.reverse !== String(reverse)) world.dataset.reverse = String(reverse);
    let message = "";
    if (bounds) {
      const [n, e, s, w] = regional?.map.bounds ?? bounds;
      if ((!place.regionMap || regional) && Math.min(x - n, s - x, z - e, w - z) < 16) message = "Edge of map";
      else if (walking && !canInteract) message = "Car · " + Math.round(distance) + " m";
    }
    label(el(".notice"), message);
    pose = {
      room,
      sky: conditions.kind,
      damage,
      year,
      ...garage?.selection,
      carriageway,
      roadY,
      roadPitch,
      x,
      z,
      heading,
      carX,
      carZ,
      carHeading,
      walking,
      speed,
      steering,
      slip,
      impact,
      ticks,
      rack,
      yaw,
      drift,
      longitudinal,
      lateral,
      redline,
      velocityX,
      velocityZ,
      rearLock,
      rpm: engineRpm,
      gear: transmission,
      throttle,
      brake,
    };
    gauge(pose);
    if (!boat && !flight && !transit?.active) sound.update(pose);
    schedule();
  }
  function setMode(mode) {
    if (!rig) return;
    if (["driver", "chase", "cinematic", "window"].includes(mode)) driveMode = mode;
    rig.setMode(mode);
    focus();
    schedule();
  }
  function showRegion() {
    if (!ready || flight) return;
    if (map.ariaExpanded !== "true") toggleMap(true);
    drawMap.explorer.fit();
  }
  function toggleMap(open = map.getAttribute("aria-expanded") !== "true", course) {
    clock.close();
    if (open && place.regional && regional && (flight || regional.outside(pose))) return regional.toggle();
    races?.board.map(open && !flight, course);
    view.classList.toggle("event-map", open && !flight);
    map.setAttribute("aria-expanded", String(open));
    label(el(".map-control"), open ? "Close" : "M");
    drawMap?.explorer?.toggle(open, !!flight, course);
    map.title = open ? "Close map (M)" : "Open map (M)";
    focus();
    schedule();
  }
  map.addEventListener(
    "click",
    (e) => {
      if (map.ariaExpanded === "true" && e.detail && e.target === el(".atlas canvas")) return;
      toggleMap();
    },
    { signal },
  );
  el(".sound").addEventListener(
    "click",
    () => {
      if (transit?.active) transit.toggleSound();
      else sound.toggle(boat?.pose || flight || pose);
      focus();
    },
    { signal },
  );
  el(".camera").addEventListener(
    "click",
    () => {
      if (boat) return boat.camera();
      if (!rig) return;
      if (inbound?.watching) return inbound.cycle();
      if (!flight && pose?.walking) {
        roadRig.toggleWalkView();
        focus();
        schedule();
        return;
      }
      const next = { chase: "driver", driver: "cinematic", cinematic: flight ? "window" : "chase", window: "chase" };
      setMode(next[rig.mode] || driveMode);
    },
    { signal },
  );
  look.addEventListener(
    "click",
    () => {
      if (!rig) return;
      setMode(rig.mode === "tower" || rig.mode === "intro" ? driveMode : "tower");
    },
    { signal },
  );
  world.addEventListener(
    "click",
    (e) => {
      if (e.target.closest("[data-testid=restart]")) {
        if (map.ariaExpanded === "true") toggleMap();
        rig?.reset?.();
        walkers?.reset?.();
        wildlife?.reset();
        races?.reset();
        regional?.clearRoute();
        setMode("chase");
      }
      if (e.target.closest("[data-action]")) focus();
    },
    { signal, capture: true },
  );
  world.addEventListener(
    "dblclick",
    (e) => {
      if (!boat && !transit?.active && !e.target.closest("button,a,.time-panel,.car-radio,.radio-screen")) setMode(driveMode);
    },
    { signal },
  );
  world.addEventListener(
    "keydown",
    (e) => {
      if (boat) {
        if (e.code === "KeyQ" && !e.altKey && !e.ctrlKey && !e.metaKey) boat.rearView(true);
        return boat.key(e);
      }
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || !ready || e.target.tagName === "SELECT") return;
      if (film.active) return film.key(e);
      if (inbound?.key(e)) return;
      if (launch && e.code === "KeyU") return launch(e.shiftKey ? "ferry" : "ski");
      if (["KeyM", "KeyR", "KeyV", "KeyB", "KeyO", "KeyK"].includes(e.code)) clock.close();
      if (sound.radio.key(e)) return;
      if (["KeyM", "KeyR", "KeyN", "KeyV", "KeyB", "KeyH"].includes(e.code)) sound.radio.close();
      if (map.ariaExpanded === "true" && drawMap.explorer.key(e)) return;
      if (e.code === "KeyV" && !flight) {
        garage?.toggle();
        return;
      }
      if (garage?.open) {
        garage.close();
        if (e.key === "Escape") return;
      }
      if (races.replay.active) {
        races.replay.key(e);
        return;
      }
      if (e.key === "Escape" && !el(".time-panel").hidden) {
        clock.close();
        return;
      }
      if (e.code === "KeyR" && !flight) {
        if (map.ariaExpanded === "true") toggleMap();
        e.preventDefault();
        if (!races.raceKey(e.shiftKey)) races.toggle();
        return;
      }
      if (races.open) {
        if (e.key === "Escape") races.toggle(false);
        return;
      }
      if (e.key === "Escape") {
        if (map.ariaExpanded === "true") toggleMap();
        else if (world.hasAttribute("data-clean")) world.removeAttribute("data-clean");
        else if (rig.mode === "free" || rig.mode === "tower") setMode(driveMode);
        else {
          e.preventDefault();
          pause();
        }
        return;
      }
      if (e.code === "Enter" && e.target === world && !flight && races.board.approachKey()) return;
      if (e.code === "KeyG" && !place.regional && place.flight && !flight && !transit.active && !pose?.room) {
        if (map.ariaExpanded === "true") toggleMap(false);
        races.navigate(null, "");
        clock.close();
        roadRig.reset();
        setMode(driveMode);
        startGrid(approaches[Number(e.shiftKey)]);
        return;
      }
      if (e.code === "KeyN" && map.ariaExpanded !== "true") clock.next();
      if (e.code === "KeyB" && flight && !place.regional) practise();
      if (e.code === "KeyX" && past?.free) hold();
      if (e.code === "KeyJ" && flight) film.watch();
      if (e.code === "KeyB" && !flight && place.rail) transit.toggle();
      if (e.code === "KeyT") look.click();
      if (e.code === "KeyI" && !flight && !pose.walking && !transit.active) {
        setMode(rig.mode === "driver" ? "chase" : "driver");
      }
      if (e.code === "KeyC") el(".camera").click();
      if (e.code === "KeyQ" && foot) foot.greet();
      else if (e.code === "KeyQ" && rig.rearView(true)) schedule();
      if (e.code === "KeyM") e.shiftKey && place.regionMap && !flight ? showRegion() : toggleMap();
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "KeyE",
          "KeyF",
          "KeyY",
          "KeyP",
          "KeyL",
          "KeyX",
          "KeyG",
          "KeyV",
          "Comma",
          "Period",
          "Equal",
          "Minus",
          "Space",
        ].includes(e.code) ||
        e.code.startsWith("Arrow")
      ) {
        clock.close();
        if (!transit.active) sound.activate(flight || pose);
        if (map.ariaExpanded === "true") toggleMap();
      }
    },
    { signal },
  );
  function releaseGlance() {
    (boat || rig)?.rearView(false);
    schedule();
  }
  window.addEventListener(
    "keyup",
    (e) => {
      if (e.code === "KeyQ") releaseGlance();
    },
    { signal },
  );
  window.addEventListener("blur", releaseGlance, { signal });
  // a touch can grant playback at release, after the initial pointerdown.
  world.addEventListener("pointerup", (e) => {
    if (ready && e.pointerType === "touch" && e.target.closest("[data-action]") && !transit.active) {
      sound.activate(boat?.pose || flight || pose);
    }
  }, { signal });
  world.addEventListener(
    "pointerdown",
    (e) => {
      if (!ready || e.button !== 0) return;
      if (!transit.active && !e.target.closest(".sound,.car-radio,.radio-screen,.game-pause")) sound.activate(boat?.pose || flight || pose);
      if (
        drag ||
        e.target.closest(
          "button,a,.car-radio,.radio-screen,.map-tools,.garage,[role=slider],.event-picker,.series-panel,.event-result,.replay,.time-panel,.rail-ticket,.rail-switch",
        )
      )
        return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      world.setPointerCapture(e.pointerId);
      focus();
    },
    { signal },
  );
  world.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerId !== drag?.id) return;
      (boat || (transit.active ? transit : rig)).drag(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX;
      drag.y = e.clientY;
      schedule();
    },
    { signal },
  );
  world.addEventListener(
    "lostpointercapture",
    (e) => {
      if (e.pointerId === drag?.id) drag = null;
    },
    { signal },
  );
  world.addEventListener(
    "wheel",
    (e) => {
      if (!ready || !flight || transit.active || map.ariaExpanded === "true") return;
      if (e.target.closest("dialog,.time-panel,.flight-speed-panel,.atlas")) return;
      if (airRig?.zoom(e.deltaY)) {
        e.preventDefault();
        schedule();
      }
    },
    { signal, passive: false },
  );
  const changes = new MutationObserver(readPose);
  changes.observe(world, { subtree: true, childList: true, characterData: true });
  const size = new ResizeObserver(resize);
  size.observe(view);

  function dispose() {
    foot?.dispose();
    callout?.dispose();
    boat?.dispose();
    regional?.dispose();
    roadRig?.dispose();
    places?.dispose();
    weather?.dispose();
    transit?.dispose();
    walkers?.dispose();
    raccoons?.dispose();
    lighting?.dispose();
    city?.dispose();
    nursery?.dispose();
    // include cached, detached flight objects in the final disposal pass.
    if (airspace && !airspace.parent) scene.add(airspace);
    picture?.dispose();
    const maps = new Set();
    scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry.dispose();
        for (const material of [obj.material].flat()) {
          for (const value of Object.values(material)) if (value?.isTexture) maps.add(value);
          material.dispose();
        }
        if (obj.isInstancedMesh) obj.dispose();
      }
      obj.shadow?.dispose();
    });
    for (const texture of maps) texture?.dispose();
    renderer?.dispose();
  }

  async function start() {
    if (opening.error) throw opening.error;
    ({ renderer, picture, warmup } = opening);
    const { maps, heard } = opening;
    view.prepend(renderer.domElement);
    const { index, directory, ...streetParts } = await opening.streets;
    if (signal.aborted) return;
    ({ city, lighting, weather, detail } = streetParts);
    // a journey may start before anything shows, and it waits for the streets of its place.
    const asked = (kind) => kind === "region" && !regional ? "" : tell(kind) || "";
    supply = supplyMap({
      pieces: index.pieces, directory, asked, signal,
      region: place.regional || place.regionMap ? (i, j) => regional.cell(i, j) : null,
      other: {
        past: (cell) => import("./past.js").then(({ oldGround }) => oldGround(cell)),
        eras: (cell) => import("./past.js").then(({ oldRoofs }) => oldRoofs(cell)),
      },
    });
    supply();
    town = createTownMap({ index, directory, survey: city.survey, mobile, signal, changed: schedule });
    const directions = createDirections(new URL(townFile(index, "streets"), directory), signal);
    heard.schedule = schedule;
    heard.changed = () => {
      const { here, pending, errors, attempts } = city.count();
      Object.assign(view.dataset, { sceneryTiles: here, sceneryPending: pending, sceneryErrors: errors });
      // the map takes its turn when nothing else is on the way.
      if (opening.arrived && !pending) town.prepare();
      // on a broken line the first picture would never come.
      if (!opening.arrived && attempts > 2) failed(Error("the streets did not arrive"));
      schedule();
    };
    heard.changed();
    const [routes, cars, gt, garden, transitAssets, pace, region] = await opening.files;
    if (signal.aborted) return;
    if (place.flight && !place.regional) highwaySigns(scene);
    place.regionMap?.buildExpressways(scene, maps, airside, city.lamps);
    const { life } = city;
    bounds = city.bounds;
    laying = streets(city.ways, life);
    trees = plantTrees(scene, life, (nursery = garden));
    barriers = raiseBarriers(scene, life);
    parking = parkCars(scene, life, cars);
    props = createProps(scene, life, renderer);
    wires = hangWires(scene, life, props.broken);
    flags = hoistFlags(scene, life, props.broken);
    litter = scatterLitter(scene, life, city.ways, surfaceHeight(scene));
    steam = place.steam && raiseSteam(scene, city.ways, life, props.broken);
    // one of everything that a street brings later. the lights, the weather and the shaders
    // are ready for it then.
    const samples = new T.Group();
    samples.visible = false;
    scene.add(samples.add(props.samples(city.furniture), barriers.sample(), wires.sample(), flags.sample(), litter.sample(), ...(steam ? [steam.sample()] : [])));
    openPast = aerialScenery({
      signal,
      scenery: {
        words: () => ["Old Toronto", "Loading the streets of 1903…"],
        patience: 90000,
        here: () => !!past,
        rest() {},
        dispose: () => past?.dispose(),
        async load() {
          const { createPast } = await import("./past.js");
          past = await createPast({ scene, camera, renderer, city, lighting, picture, warmup, view, airspace: () => airspace, signal, hold, leave: () => roam(false), choose: chooseYear });
          roadRig.sight = past.sight;
        },
      },
      pause: curtain,
      resume: () => relaunch(),
      leave() {
        openPast();
        focus();
      },
    });
    races = createRaces(view, scene, cars[0], { routes, directions }, {
      // true when the old city is here. otherwise it loads, and calls again.
      past(again) {
        relaunch = again;
        return openPast("past");
      },
      // the run of a drive through time, or nothing for every other drive.
      travel(course) {
        if (travelling === course) return;
        travelling = course;
        followTime();
        schedule();
      },
      eye: camera.position,
      bay: parking.bay,
      pace,
      gameTime,
      focus,
      schedule,
      beep: sound.beep,
      countdown: sound.countdown,
      map: toggleMap,
      frame: (course) => drawMap?.explorer?.frame(course),
      navigate: (point, name) => place.regionMap
        ? mapDirections(point && { x: point[0], z: point[1] }, name)
        : races.navigate(point, name),
      visit,
      weather: () => conditions.kind,
      raceConditions(preset) {
        clock.raceHour(preset?.hour);
        conditions.raceWeather(preset?.weather);
      },
      resetCamera() {
        roadRig.reset();
        renderer.shadowMap.needsUpdate = true;
      },
      grid(point, course) {
        regionalCourse = course?.regional ? course.route : undefined;
        if (place.regionMap) regional?.clearRoute();
        clock.close();
        drag = null;
        sound.activate(pose);
        roadRig.reset();
        setMode("chase");
        renderer.shadowMap.needsUpdate = true;
        startGrid(point, true);
      },
      gridError() {
        label(el(".notice"), "Grid unavailable. Choose another start.");
      },
      reset: () => world.querySelector("[data-testid=restart]").click(),
    });
    drawMap = navigation(map, { bounds, life, town }, { signal, schedule });
    // a clear lane near a point, or null. the streets there may have to load first.
    async function localArrival(point) {
      const streets = await city.survey.load(arrivalBox(point));
      const lanes = place.regional ? [] : place.regionMap?.lanes ?? carriageways;
      return roadArrival(point, streets, bounds, lanes, place.regionMap?.directions);
    }
    const available = () =>
      !boat &&
      !garage?.open &&
      !transit?.active &&
      !races.closedRoad &&
      !races.replay.active &&
      !races.open &&
      !pose?.room &&
      !dialogOpen();
    if (place.key === "toronto-drive") {
      inbound = createInbound(view, { scene, camera, focus, schedule, read: readPose, busy: () => races.closedRoad || races.replay.active, free: () => available() && map.ariaExpanded !== "true" });
      let sheet;
      const canLaunch = () => ready && !signal.aborted && !flight && !pendingArrival && available() &&
        el(".timing").hidden && el(".event-result").hidden && !status.isConnected;
      function unload() {
        sheet.remove();
        sheet = null;
      }
      function leave(ashore) {
        window.dispatchEvent(new Event("blur"));
        boat.dispose();
        boat = null;
        climbing = false;
        unload();
        drag = null;
        clock.close();
        setGridHold(false);
        roadRig.reset();
        roadRig.setMode(driveMode);
        sound.update(pose);
        if (ashore) places.land();
        renderer.shadowMap.needsUpdate = true;
        focus();
        schedule();
        // the far shore is not in the picture any more.
        readPose();
      }
      const loads = {
        tower: ["Stepping outside…", "Tower walk", "tower-walk.css", () => import("./tower-walk.js")],
        boat: ["Loading Toronto Harbour…", "Harbour", "watercraft.css", () => import("./watercraft.js")],
      };
      launch = async (kind) => {
        if (sheet) return;
        climbing = kind === "tower" && canLaunch();
        if (!canLaunch()) return;
        const [loading, name, style, load] = loads[kind] || loads.boat;
        // the walk comes together with the regional pictures, and goes on by itself when they are here.
        if (climbing) load().catch(() => {});
        if (climbing && !ensureScenery("tower")) return;
        const notice = document.createElement("div");
        notice.className = "notice";
        notice.setAttribute("role", "status");
        notice.style.top = "35%";
        notice.style.bottom = "auto";
        notice.textContent = loading;
        world.append(notice);
        sheet = document.createElement("link");
        sheet.rel = "stylesheet";
        sheet.href = new URL(style, import.meta.url).href;
        const styled = new Promise((resolve, reject) => {
          sheet.onload = resolve;
          sheet.onerror = reject;
          view.append(sheet);
        });
        try {
          const [{ embark }] = await Promise.all([load(), styled]);
          notice.remove();
          if (!canLaunch()) {
            climbing = false;
            return unload();
          }
          boat = embark(kind, {
            world, view, scene, camera, renderer, picture, lighting, weather, conditions,
            // the airport comes with the first flight, which may be later than the first boat.
            airfield: (...all) => airfield?.(...all),
            airTraffic: (p, dt) => airTraffic(p, dt, liveAir(p, dt, conditions.planes)),
            transit, walkers,
            city, held, warmup, trees, parking, furnish, clock, sound, pause, focus, leave, canLand: !pose.carriageway,
          });
          if (map.ariaExpanded === "true") toggleMap(false);
          clock.close();
          sound.radio.close();
          sound.leaveStreet();
          races.suspend();
          window.dispatchEvent(new Event("blur"));
          setGridHold(true);
          roadRig.park(pose);
          drag = null;
          sound.activate(boat.pose);
          focus();
          schedule();
        } catch (error) {
          if (boat) leave(false);
          else unload();
          climbing = false;
          console.error(error);
          notice.textContent = name + " unavailable. Try again.";
          world.append(notice);
          setTimeout(() => notice.remove(), 3000);
        }
      };
    }
    function resetTravel() {
      if (map.ariaExpanded === "true") toggleMap(false);
      clock.close();
      races.suspend();
      races.navigate(null, "");
      roadRig.reset();
      groundView = driveMode = "chase";
      roadRig.setMode(driveMode);
      renderer.shadowMap.needsUpdate = true;
    }
    roadRig = rig = createCameraRig(scene, camera, cars, life, parking, gt.scene, renderer, view);
    if (!arrival && new URLSearchParams(location.search).get("view") === "skyline") roadRig.setMode("intro");
    const hostedToronto = hosted && place.key === "toronto-drive";
    if (hostedToronto) {
      const number = document.querySelector('meta[name="six-driver-number"]')?.content;
      if (number) roadRig.setDriverNumber(Number(number));
    }
    if (place.flight) {
      function setAircraft(models, airports) {
        createAircraft = models.createAircraft;
        liveAir = models.createLiveAir(scene, signal, conditions.notify);
        instruments.setAirports(airports);
      }
      function dress(parts) {
        past?.widen(parts);
        lighting.dress(parts);
        weather.dress(parts);
      }
      function prepare(parts) {
        dress(parts);
        return warmup.add(drawn(parts));
      }
      const scenery = place.regional ? region.surroundings({
        context: {
          renderer, send: warmup.send, city, view, signal, maps, camera, cars, trees, conditions, focus, schedule,
          read: () => ({ pose, flight }),
          available,
          localArrival,
          reset: resetTravel,
          onOpen() {
            if (map.ariaExpanded === "true") toggleMap(false);
          },
        },
        scene,
        open: () => ready && ensureScenery("atlas") && regional.toggle(),
        dress,
        // a flight that begins with the page has no street yet.
        look(land) {
          const [x, z] = place.start;
          land.update(pose ?? { x, z, heading: place.heading, speed: 0 }, 0, clock.update(performance.now()), null, 0);
        },
        prepare: warmup.add,
        where: () => pose && pose.x.toFixed(1) + " " + pose.z.toFixed(1),
        fly: setAircraft,
        arrive(land) {
          regional = land;
          drawMap.explorer.extend(land.map);
          renderer.shadowMap.needsUpdate = true;
          // the simulation may stand still until it has the land.
          supply();
          schedule();
        },
      }) : torontoAir({
        signal, renderer,
        send: warmup.send,
        async attach({ region: land, ...models }, pace) {
          const { airports } = land, group = new T.Object3D();
          airfield = await pace.walk(models.createAirfield({ scene, group, region: land, maps, city, prepare }));
          airTraffic = models.createAirTraffic(group, airports);
          await Promise.all([prepare(group), models.prepareAircraft(renderer)]);
          airspace = group;
          setAircraft(models, airports);
        },
        chart: drawMap.chart,
        releaseChart: drawMap.releaseChart,
      });
      ensureScenery = aerialScenery({
        signal,
        scenery,
        pause: curtain,
        resume(why) {
          if (why === "atlas") regional.toggle(true);
          if (why === "link") regional.visit(linked);
          readPose();
          if (climbing) launch("tower");
        },
        leave(why) {
          focus();
          if (climbing) {
            climbing = false;
            return readPose();
          }
          if (why === "arrival") inbound.leave();
          else if (why === "flight") tapKey(world, "KeyF");
          else if (why === "island") visitRoom("street");
          else if (why === "outside") world.querySelector("[data-testid=restart]").click();
        },
      });
      if (place.regional) {
        airfield = () => {};
        // the land around the city comes once the first picture is there and all photographs are sharp.
        Promise.all([begun, opening.sharp]).then(scenery.prepare, () => {});
      }
    }
    // counts the trips, so a place that was still loading does not follow a newer one.
    let trips = 0;
    async function destinationAt(site, onFoot) {
      const road = await localArrival(site.road);
      if (!road) return null;
      if (!onFoot) return site.walk || !site.facade ? road : { ...road, site };
      const [x, z] = site.walk;
      const [tx, tz] = site.facade;
      return { ...road, site, visit: { x, z, heading: Math.atan2(tx - x, z - tz) } };
    }
    async function visit(site, onFoot = Boolean(site.walk)) {
      const trip = ++trips, destination = await destinationAt(site, onFoot);
      if (destination && trip === trips) teleport(destination);
    }
    function teleport(destination) {
      trips++;
      if (!available()) return;
      regional?.clearRoute();
      resetTravel();
      pendingArrival = destination;
      setTimeout(() => {
        if (signal.aborted || pendingArrival !== destination) return;
        pendingArrival = null;
        schedule();
        const notice = el(".notice");
        const message = destination.departure ? "Departure unavailable." : "Road blocked. Pick another spot.";
        label(notice, message);
        setTimeout(() => {
          if (notice.textContent === message) label(notice, "");
        }, 3000);
      }, 1200);
      const { departure, x, z, heading, highway, visit } = destination;
      if (departure) journey(departure);
      else if (visit) journey("visit", x, z, heading, visit.x, visit.z, visit.heading);
      else journey("drive", x, z, heading, ...(highway ? [highway] : []));
      focus();
      schedule();
    }
    // the driving survey is independent of the two-airport flight chart. start
    // it at the first map open or when approaching the district boundary.
    let loadRegion;
    if (place.regionMap) {
      let coming, failed = false;
      loadRegion = () => {
        if (regional) return Promise.resolve(regional.map);
        return coming ??= place.regionMap.load({
          scene, view, signal, maps, cars, trees, cityKey: place.key, localArrival,
          read: () => ({ pose, flight }),
          available: () => !flight && available(),
          closedRoad: () => races.closedRoad,
          onOpen: showRegion,
          onRoute: () => races.navigate(null, ""),
          report: (...args) => drawMap.explorer.report(...args),
          paint: schedule,
          travel: (_, x, z, heading, highway, site) =>
            teleport({ x, z, heading, highway, site: camera.aspect < 1 ? site : undefined }),
        }).then((land) => {
          failed = false;
          regional = land;
          drawMap.explorer.extend(land.map);
          renderer.shadowMap.needsUpdate = true;
          supply();
          schedule();
          return land.map;
        }).catch((error) => {
          coming = null;
          failed = true;
          throw error;
        });
      };
      const ensureRegion = aerialScenery({
        signal,
        scenery: {
          patience: 60000,
          here: () => !!regional,
          words: () => ["Greater Toronto & beyond", "Loading streets from Waterloo to Oshawa…"],
          load: loadRegion,
          rest() {},
          dispose() {},
        },
        pause(paused) {
          world.toggleAttribute("data-preparing", paused);
          changePause(paused, "region");
        },
        resume() {
          readPose();
        },
        leave(why) {
          if (why === "outside") world.querySelector("[data-testid=restart]").click();
          focus();
        },
      });
      approachRegion = (raw, requested) => {
        const [x, z] = raw.split(",", 2).map(Number), [n, e, s, w] = bounds;
        const distance = Math.min(x - n, s - x, z - e, w - z);
        // the countdown waits for the whole course, even on grids inside downtown.
        if (distance < 33 || (requested && failed) || (regionalCourse && races.closedRoad)) ensureRegion("outside");
        else if (!failed && (requested || distance < 255))
          loadRegion().catch((error) => { if (!signal.aborted) console.warn("Loading the GTA map", error); });
        else if (!requested) ensureRegion("");
      };
    }
    function mapDirections(point, name, timed = false) {
      regional?.clearRoute();
      if (point && regional && (regional.outside(point) || (place.regionMap && (timed || regional.outside(pose))))) {
        races.navigate(null, "");
        regional.navigate({ ...point, name }, point, timed);
      } else races.navigate(point && [point.x, point.z], name);
    }
    drawMap.explorer = mapExplorer(view, map, {
      loadRegion,
      signal,
      schedule,
      available,
      bounds,
      localArrival,
      position: () => flight || pose,
      location: drawMap.location,
      courses: () => races.state.events,
      select: (course) => races.board.select(course),
      craft() {
        toggleMap(false);
        inbound.select();
      },
      route(point, name, timed) {
        if (!available() || flight) return;
        toggleMap(false);
        mapDirections(point, name, timed);
      },
      teleport,
    });
    walkers = createPedestrians(scene, life, renderer, streetClearance(life, { parking, radius: 0.28 }));
    // the player belongs to one walking session. an import may finish after re-entry.
    let walking, pending;
    startWalking = () => {
      if (walking) return walking.createWalking({ scene, renderer, camera, world, view, life, parking, walkers, sound, focus });
      pending ??= import("./walking.js").then(module => {
        walking = module;
        if (!signal.aborted) schedule();
      }).catch(error => {
        console.error("Walking view unavailable", error);
        if (!signal.aborted && pose.walking && !flight) roadRig.setMode("eyes");
      });
    };
    transit = cityTransit(view, scene, renderer, cars, life, transitAssets, {
      broken: props.broken,
      signal,
      focus,
      schedule,
      clock,
      sound,
      picture,
      rig: roadRig,
      home() {
        if (map.ariaExpanded === "true") toggleMap();
        races.suspend();
        drag = null;
        driveMode = "chase";
      },
    });
    if (place.key === "toronto-drive") {
      const height = surfaceHeight(scene);
      wildlife = raccoonLife(life, (x, z) => Math.max(0.01, height(x, z)),
        streetClearance(life, { parking, radius: 0.24 }), openGround(life, bounds));
      raccoons = createRaccoons(scene);
    }
    sound.walkOn(underShoe(surfaceHeight(scene)));
    lighting.dress();
    weather.dress();
    places = createPlaces(view, scene, camera, cars, {
      signal,
      launch: (kind) => launch(kind),
      focus,
      schedule,
      map: toggleMap,
      clock,
      races,
      rig: roadRig,
      sound,
      lighting,
      weather,
      conditions,
      maps,
      nursery,
      city,
      held,
      shown,
      airfield: (pose, dt, hour) => airfield(pose, dt, hour),
    });
    garage = createGarage(view, {
      signal,
      focus,
      schedule,
      clock,
      races,
      setMode,
      read: () => pose,
      rig: roadRig,
      closeMap: () => toggleMap(false),
    });
    // the shaders of everything else, also of things that can show up at any moment: the cabin,
    // the marks of the tyres, the lights of the night.
    const things = [];
    for (const root of [scene, roadRig.prepareCabin()]) root.traverse((node) => node.material && things.push(node));
    warmup.add(things);
    // opening the sound of the device stops the page for a tenth of a second.
    warmup.aside(sound.prepare);
    // the contract can publish its first pose while the vehicle assets are still loading.
    if (pose) Object.assign(pose, garage.selection);
    if (hostedToronto && new URLSearchParams(location.search).get("online") === "1") {
      const style = document.createElement("link");
      style.rel = "stylesheet";
      style.href = "/online.css";
      view.append(style);
      const { sixOnline } = await import("/online.js");
      if (signal.aborted) return;
      online = sixOnline({
        scene, camera, renderer, cars, gt: gt.scene, view, signal, schedule, sound, focus,
        suggestPaint: garage.suggestPaint, setDriverNumber: roadRig.setDriverNumber,
      });
    }
    // the photographs may come last. the shaders are ready without them.
    await opening.pictures;
    const destination = await (arrival?.site ? destinationAt(arrival.site, Boolean(arrival.site.walk)) :
      arrival?.road ? localArrival(arrival.road) : arrival);
    if (signal.aborted) return;
    resize();
    readPose();
    ready = true;
    controllers(world, view, {
      signal,
      focus,
      read: () => ({ pose, flight, boat }),
      updateHints() {
        if (flight) instruments(flight);
      },
      activate() {
        clock.close();
        if (!transit.active) sound.activate(boat?.pose || flight || pose);
      },
      move(dx, dy) {
        (boat || (transit.active ? transit : rig)).drag(dx, dy);
        schedule();
      },
      glance(held) {
        (boat || rig).rearView(held);
        schedule();
      },
    });
    conditions.start();
    readPose();
    if (destination) initialTrip = () => teleport(destination);
    // startup observers may already have queued the first frame.
    schedule();
    // the first call comes after the first minute, so the first drive does not wait for its code.
    if (place.key === "toronto-drive")
      import("./callout.js").then(({ createCallout }) => {
        if (!signal.aborted) callout = createCallout({ view, scene, cars, transit, walkers, sound, focus });
      });
  }
  function failed(error) {
    if (signal.aborted || status.childElementCount) return;
    console.error(error);
    ready = false;
    status.textContent = place.city + " couldn’t load. Check WebGL and the local scene files.";
    const retry = document.createElement("button");
    retry.textContent = "Reload";
    retry.onclick = () => location.reload();
    status.append(retry);
    view.append(status);
  }
  start().catch(failed);
  return () => {
    ready = false;
    events.abort();
    size.disconnect();
    changes.disconnect();
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    dispose();
    view.remove();
  };
}

let current, unmount;
function sync() {
  const world = document.querySelector("[data-testid=world]");
  if (world === current) return;
  unmount?.();
  current = world;
  unmount = world ? mount(world) : undefined;
}
new MutationObserver(sync).observe(document.body, { childList: true, subtree: true });
sync();
