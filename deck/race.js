import { courseHeight } from "./course-file.js";
import { cross } from "./cross.js";
import { hanging, keep } from "./mall-poster.js";
import { posterOf, posterPanel } from "./poster-panel.js";
import { trialResults } from "./sector-results.js";
import { place } from "./location.js";
import { racingGuide, streetGuide, turnSign } from "./racing-guide.js";
import { createRivals } from "./rivals.js";
import { tiers } from "./rival-drivers.js";
import { cityEvents, eventRun, career } from "./events.js";
import { eventBoard, objective } from "./event-board.js";
import { createReplay } from "./replay.js";
import { journey, reportImpact, setGridHold } from "./drive-controls.js";
import { raceBarriers } from "./race-barriers.js";
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { distance, metres } from "./route.js";
import { eaton, start, tracks } from "./routes.js";
import { readRecord, sprint, clock } from "./sprint.js";
import { stunt, stuntBest } from "./stunt.js";
import { say as text } from "./words.js";

const flag =
  '<svg viewBox="0 0 24 24"><path d="M4 21V4m0 1c5-5 10 4 16 0v10c-6 4-11-5-16 0"/><path d="M9 4v10m6-8v10M4 10c5-5 10 4 16 0"/></svg>';
const arrow = '<svg viewBox="0 0 24 24"><path d="M12 21V3m-7 8 7-8 7 8"/></svg>';

function courseArt(canvas, route) {
  const ctx = canvas.getContext("2d");
  const xs = route.points.map((p) => p[0]),
    zs = route.points.map((p) => p[1]);
  const x = Math.min(...xs),
    z = Math.max(...zs);
  const w = z - Math.min(...zs),
    h = Math.max(...xs) - x;
  const scale = Math.min(132 / w, 88 / h);
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "#72f6d2";
  ctx.translate((canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2);
  ctx.beginPath();
  for (const [u, v] of route.points) ctx.lineTo((z - v) * scale, (u - x) * scale);
  ctx.stroke();
  for (const [u, v] of [route.points[0], route.points.at(-1)]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc((z - v) * scale, (u - x) * scale, 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

function raceObjects(scene, car, controls) {
  const racingLine = racingGuide(scene, controls.eye);
  const ghost = car.clone();
  ghost.material = car.material.clone();
  Object.assign(ghost.material, { transparent: true, opacity: 0.34, depthWrite: false, roughness: 0.35 });
  ghost.material.color.setHex(0x73ffdf);
  ghost.material.emissive.setHex(0x15816f);
  ghost.castShadow = false;
  ghost.visible = false;
  const gate = new T.Object3D();
  const glow = canvasMap(128, 256, (ctx, w, h) => {
    const light = ctx.createLinearGradient(0, 0, w, 0);
    light.addColorStop(0, "#ffffff00");
    light.addColorStop(0.46, "#ffffff50");
    light.addColorStop(0.5, "white");
    light.addColorStop(0.54, "#ffffff50");
    light.addColorStop(1, "#ffffff00");
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
  });
  const beam = new T.MeshBasicMaterial({
    map: glow,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const stripe = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
  for (const sign of [-1, 1]) {
    const pole = new T.Mesh(new T.PlaneGeometry(1.5, 5.6), beam);
    pole.position.set(sign * 5, 2.8, 0);
    gate.add(pole);
  }
  const cross = new T.Mesh(new T.PlaneGeometry(10, 0.7).rotateX(-Math.PI / 2), stripe);
  cross.position.y = 0.065;
  gate.add(cross);
  gate.visible = false;
  scene.add(ghost, gate);
  const streetLine = streetGuide(scene);
  const sign = turnSign(scene);
  return (race, pose, route, along, off, elapsed, mode, turn) => {
    const run = race && race.phase !== "complete";
    gate.visible = Boolean(run);
    ghost.visible = false;
    const solo = run && !race.course.type;
    racingLine(solo ? route : null, pose, along, off, mode, controls.weather());
    streetLine(run && !pose.carriageway && !solo && off < 20 ? route : null, along);
    sign(route, solo && mode === "off" ? null : turn, along);
    if (!run) return;
    const replay = race.ghost(elapsed);
    if (replay) {
      const [x, z, h] = replay;
      ghost.visible = Math.hypot(x - pose.x, z - pose.z) > 3;
      ghost.position.set(x, 0.02, z);
      ghost.rotation.y = Math.PI - h;
    }
    const m = route.gates[race.passed],
      [x, z] = route.at(m);
    gate.position.set(x, courseHeight(route, m), z);
    gate.rotation.y = -route.heading(m);
    const last = race.passed === route.gates.length - 1;
    beam.color.setHex(last ? 0xffca64 : 0x54ffd1);
    stripe.color.copy(beam.color);
    stripe.opacity = 0.74;
  };
}

// routes has the finished courses, see deck/course-file.js. directions finds any other way.
export function createRaces(view, scene, car, { routes, directions }, controls) {
  const courses = tracks.map(({ id, name }) => ({ id, name, route: routes.get("trial/" + id) }));
  const events = cityEvents(({ id }) => routes.get("event/" + id));
  const raceCount = events.filter((event) => event.type === "race").length;
  const objects = raceObjects(scene, car, controls);
  const ui = document.createElement("div");
  ui.className = "racing";
  ui.innerHTML = `
    <button class="events" type="button" title="Races (R)" aria-label="Races" aria-expanded="false">${flag}<span>Races</span></button>
    <div class="guide"><span class="arrow">${arrow}</span><div><strong></strong><small></small></div></div>
    <div class="timing">
      <span class="course-title"></span><strong></strong><small></small>
      <div class="turn-call" hidden>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21v-7a6 6 0 0 1 6-6h10m-6-6 6 6-6 6"/></svg>
        <span></span><b></b>
      </div>
    </div>
    <div class="event-picker" hidden>
      <div class="event-list" role="dialog" aria-label="Choose a race">
        <div class="event-header"><div><small>${place.title.toUpperCase()}</small><h2>Races</h2></div><button type="button" aria-label="Close races">${cross}</button></div>
        <button class="open-series" type="button">City events <small>${raceCount} street races · ${events.length - raceCount} jobs</small> <b>›</b></button>
        <div class="courses">
          <button class="stunt" type="button">
            <svg viewBox="0 0 160 104" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round">
              <path d="M31 89c55-33 75-26 50-53-13-14 6-19 33-27M63 92c66-32 73-39 48-58-9-7-2-11 15-17" stroke-dasharray="29 10"/>
              <path d="M45 9l-3 15-15 4 15 3 4 14 3-14 14-4-14-3z" fill="currentColor"/>
            </g></svg>
            <span><strong>Street scramble</strong><small>90 s · Drift &amp; smash</small></span><b class="best"></b>
          </button>
        </div>
        <div class="line-mode" role="group" aria-label="Solo racing line">
          <span>Solo racing line</span>
          <button type="button" data-line="full">Full</button>
          <button type="button" data-line="corners">Corners</button>
          <button type="button" data-line="off">Off</button>
        </div>
        <div class="event-actions"><button type="button" class="cruise">Free drive</button><button type="button" class="directions"></button></div>
        <button type="button" class="unhang">Take down my poster at Yonge and Dundas</button>
        <p>Select a city event to race other drivers, or chase your best ghost in a solo time trial.</p>
      </div>
    </div>`;
  view.append(ui);
  const el = (s) => ui.querySelector(s);
  const button = el(".events"),
    panel = el(".event-picker"),
    guide = el(".guide"),
    timer = el(".timing"),
    call = el(".turn-call");
  const lineKey = place.key + ":racing-line";
  const modes = ui.querySelectorAll("[data-line]");
  let lineMode = "full";
  try {
    const saved = localStorage.getItem(lineKey);
    if (saved === "corners" || saved === "off") lineMode = saved;
  } catch {}
  const showMode = () => {
    for (const option of modes) option.setAttribute("aria-pressed", String(option.dataset.line === lineMode));
  };
  for (const option of modes) option.onclick = () => {
    lineMode = option.dataset.line;
    showMode();
    try {
      localStorage.setItem(lineKey, lineMode);
    } catch {}
    controls.schedule();
  };
  showMode();
  const records = new Map(courses.map((c) => [c.id, readRecord(c)]));
  let challenge = null,
    highScore = stuntBest(),
    race = null,
    target = eaton,
    targetName = place.destinationName,
    route = courses[0].route,
    along = 0,
    off = 0,
    lastReroute = null,
    // counts the questions for a way.
    asked = 0;
  let pending = null,
    lastPoint = null,
    lastTick = 0,
    idle = 0,
    userPose,
    oldPassed = 0;

  const results = trialResults(ui, () => begin(race.course), () => navigate(null, ""), () => {
    results.panel.hidden = true;
    poster.open(posterOf(race, userPose.paint || "#8eacc5"), userPose);
  });
  const poster = posterPanel(view, controls, () => {
    if (race?.phase === "complete") results.panel.hidden = false;
  });
  const profile = career(events);
  const state = { route, along: 0, next: null, goal: eaton, events, profile };
  const rivals = createRivals(scene, car, controls.eye);
  const replay = createReplay(view, controls, rivals);
  const board = eventBoard(ui, scene, state, profile, { navigate, ...controls, launch, watch: replay.watch });
  let barriers, gridTime = 0;
  function dismiss() {
    barriers?.dispose();
    barriers = null;
    if (race?.course.conditions) controls.raceConditions(null);
    controls.travel(null);
    poster.cancel();
    if (!results.panel.hidden) {
      results.panel.hidden = true;
      setGridHold(false);
    }
    replay.reset();
    if (race?.course.type && race.phase !== "racing") setGridHold(false);
    board.reset();
    rivals.clear();
    state.rivals = null;
  }
  // the player's chosen rival tier, falling back to the course's own label. only races have rivals.
  function launch(course, key) {
    if (profile.locked(course)) return;
    // the old city has to be here first. it launches again then.
    const past = course.type === "time";
    if (past && !controls.past(() => launch(course, key))) return;
    const tier = course.type !== "race" ? undefined : tiers[key] ? key : tiers[course.difficulty] ? course.difficulty : "club";
    dismiss();
    controls.map(false);
    toggle(false);
    race = eventRun(course, tier);
    if (course.conditions) controls.raceConditions(course.conditions);
    replay.reset(course);
    challenge = target = lastPoint = lastReroute = pending = null;
    asked++;
    route = course.route;
    if (course.id === "tower" || course.regional) barriers = raceBarriers(scene, course, reportImpact);
    along = off = oldPassed = lastTick = 0;
    gridTime = controls.gameTime();
    if (course.type === "race") rivals.start(course, tiers[tier], { vehicle: userPose?.vehicle, track: userPose?.track });
    controls.travel(past ? course : null);
    controls.grid(course.grid, course);
    controls.schedule();
  }
  el(".open-series").onclick = () => {
    toggle(false);
    controls.map(true);
  };

  function toggle(open = panel.hidden) {
    if (open && !results.panel.hidden) navigate(null, "");
    panel.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) {
      text(el(".stunt .best"), highScore ? highScore.toLocaleString("en-CA") + " pts" : "Play");
      for (const c of courses) {
        const record = records.get(c.id);
        text(el("." + c.id + " .best"), record ? clock(record.ticks) : "Race");
      }
      text(el(".directions"), target && !race ? "Hide route" : "Route to " + place.routeLabel);
      el(".unhang").hidden = !hanging();
      el(".open-series").focus({ preventScroll: true });
    } else controls.focus();
    controls.schedule();
  }
  function reset() {
    dismiss();
    challenge = pending?.id === "stunt" ? stunt(controls.bay) : null;
    race = pending && !challenge ? sprint(pending, records.get(pending.id), controls.pace[pending.id]) : null;
    target = race || challenge ? null : eaton;
    targetName = place.destinationName;
    asked++;
    route = challenge ? null : race ? race.course.route : courses[0].route;
    along = 0;
    lastPoint = null;
    lastReroute = null;
    oldPassed = 0;
    lastTick = 0;
    pending = null;
    if (!panel.hidden) toggle(false);
    controls.schedule();
  }
  function begin(course) {
    pending = course;
    toggle(false);
    controls.reset();
  }
  function drivingRace() {
    return race && (!race.course.type || race.course.type === "race");
  }
  function raceKey(restart) {
    if (!panel.hidden || !drivingRace() || (!restart && race.phase === "complete")) return false;
    if (restart) {
      if (race.course.type) launch(race.course, race.tier);
      else begin(race.course);
    } else if (race.phase === "racing") {
      // the last earned gate is unambiguous even on a hairpin or a second lap.
      // moving the car in the current world keeps the clock and rivals running.
      const m = route.gates[race.passed - 1] ?? 0;
      journey("drive", ...route.at(m), route.heading(m));
      controls.resetCamera();
      controls.schedule();
    }
    return true;
  }
  function navigate(point, name) {
    dismiss();
    race = null;
    challenge = null;
    target = point;
    targetName = name;
    asked++;
    route = null;
    lastPoint = null;
    lastReroute = null;
    along = 0;
    if (point) seek(userPose ? [userPose.x, userPose.z] : start);
    toggle(false);
  }
  // find the way to the target. an old way stays until the new one is here, and an answer
  // that nobody waits for any more changes nothing.
  async function seek(from) {
    const question = ++asked, found = await directions(from, target);
    if (question !== asked || !found) return;
    route = found;
    lastPoint = null;
    controls.schedule();
  }
  for (const course of courses) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = course.id;
    item.innerHTML = `<canvas width="160" height="104"></canvas><span><strong>${course.name}</strong><small>${metres(course.route.length)} · ${course.route.gates.length} gates</small></span><b class="best"></b>`;
    courseArt(item.querySelector("canvas"), course.route);
    item.onclick = () => begin(course);
    el(".stunt").before(item);
  }
  el(".stunt").onclick = () => begin({ id: "stunt" });
  button.onclick = () => toggle();
  panel.onclick = (e) => {
    if (e.target === panel) toggle(false);
  };
  el(".event-header button").onclick = () => toggle(false);
  el(".cruise").onclick = () => navigate(null, "");
  el(".unhang").onclick = () => {
    keep(null);
    toggle(false);
  };
  el(".directions").onclick = () => navigate(target && !race ? null : eaton, place.destinationName);

  function updateChallenge(pose, now, broken, parked) {
    const c = challenge;
    const score = c.score,
      wasComplete = c.phase === "complete";
    if (pose.ticks !== lastTick) {
      lastTick = pose.ticks;
      idle = now;
    }
    c.update(pose, broken, parked);
    c.advance(pose.ticks + Math.floor((now - idle) * 0.06));
    const done = c.phase === "complete";
    if (done && !wasComplete) {
      controls.beep(true);
      highScore = Math.max(highScore, c.best);
    } else if (c.score > score) controls.beep(false);
    const points = c.score.toLocaleString("en-CA") + " pts";
    timer.dataset.phase = c.phase;
    text(el(".course-title"), done ? "Street scramble" : points + (c.combo > 1 ? "  ×" + c.combo : ""));
    text(el(".timing strong"), done ? points : clock(c.remaining));
    text(
      el(".timing small"),
      done
        ? c.record
          ? "Personal best"
          : "Best " + highScore.toLocaleString("en-CA") + " pts"
        : c.phase === "ready"
          ? "Accelerate to start"
          : c.message || "Drift or hit a post or car",
    );
  }

  function update(pose, now, broken, parked, hour) {
    userPose = pose;
    const p = [pose.x, pose.z];
    if (pose.walking && challenge?.phase !== "complete") challenge = null;
    if (challenge) updateChallenge(pose, now, broken, parked);
    if (race && pose.walking && race.phase !== "complete" && race.phase !== "grid") {
      dismiss();
      race = null;
      target = null;
      route = null;
    }
    const city = race?.course.type;
    const record = city && race.phase !== "complete";
    if (city) {
      const before = race.phase;
      if (before === "grid" && now - gridTime > 5000) {
        navigate(null, "");
        controls.gridError();
        return false;
      }
      race.update(pose, now);
      if (race.phase === "racing") barriers?.update(pose);
      if (before === "ready" && race.phase === "racing") setGridHold(false);
      if (before !== "complete" && race.phase === "complete") setGridHold(true);
      if (oldPassed !== race.passed || (before !== "complete" && race.phase === "complete")) {
        oldPassed = race.passed;
        controls.beep(race.phase === "complete" && !race.reason);
      }
    } else if (race && !pose.walking && pose.ticks !== lastTick) {
      race.update(pose);
      lastTick = pose.ticks;
      idle = now;
      if (race.passed !== oldPassed) {
        oldPassed = race.passed;
        controls.beep(race.phase === "complete");
        if (race.phase === "complete") {
          if (race.record) records.set(race.course.id, race.best);
          setGridHold(true);
          results.show(race, pose.track ? "track" : pose.vehicle, controls.weather());
        }
      }
    }
    const active = race && race.phase !== "complete";
    board.approach(pose, now, !!(race || challenge) || !panel.hidden);
    const changed = !lastPoint || distance(lastPoint, p) > 0.2;
    if (changed && route) {
      const prev = active && race.passed > 0 ? route.gates[race.passed - 1] : 0;
      const match = route.closest(
        p,
        Math.max(0, prev - 22),
        active ? route.gates[race.passed] + 8 : route.length,
      );
      if (!race && target && match.d > 23 && (!lastReroute || distance(lastReroute, p) > 18)) {
        lastReroute = p;
        seek(p);
      }
      along = match.along;
      off = match.d;
      lastPoint = p;
    }
    timer.hidden = (!race && !challenge) || pose.walking;
    button.classList.toggle("running", Boolean(active || challenge?.phase === "racing"));
    let elapsed = 0;
    if (city) {
      const { course, phase } = race;
      const field = rivals.update(
        pose,
        race.elapsed,
        along,
        phase === "grid" ? "ready" : phase,
        controls.weather(),
      );
      state.rivals = phase === "complete" ? null : field?.rivals;
      if (record) replay.record(race, pose, field?.rivals, hour, broken, parked);
      board.show(race, field);
      timer.hidden = phase === "complete";
      timer.dataset.phase = phase;
      text(el(".course-title"), race.tier ? course.name + " · " + tiers[race.tier].name : course.name);
      text(
        el(".timing strong"),
        clock(course.limit ? (phase === "ready" ? course.limit * 60 : race.remaining) : race.elapsed),
      );
      text(el(".timing small"), objective(race, field, along, view.dataset.controls));
    } else if (race) {
      timer.dataset.phase = race.phase;
      const passed = race.passed;
      text(el(".course-title"), race.course.name);
      elapsed = race.elapsed + (race.phase === "racing" ? Math.max(0, now - idle) * 0.06 : 0);
      text(el(".timing strong"), clock(elapsed));
      const split = race.delta;
      const reference = race.best ? "Best" : "Pace";
      const comparison =
        split === null
          ? race.reference
            ? " · " + reference + " " + clock(race.reference.ticks)
            : ""
          : " · " + reference + " " + (split > 0 ? "+" : "") + (split / 60).toFixed(2) + "s";
      text(
        el(".timing small"),
        race.phase === "ready"
          ? "Accelerate to start"
          : race.phase === "complete"
            ? (race.record ? "Personal best" : "Finished") + " · Races to retry"
            : passed + " / " + race.course.route.gates.length + " gates" + comparison,
      );
    }
    // regional gps has its own card. on a closed circuit the race still
    // owns the next turn and the distance, on both sides of downtown.
    const following = route && (!race || active) && !pose.walking;
    guide.hidden = !following || (!race && view.dataset.regional === "true");
    const racing = active && drivingRace();
    const title = racing ? "Races · R to recover · Shift+R to restart" : "Races (R)";
    if (button.title !== title) button.title = title;
    let upcoming = null, gate = null;
    let showCall = false;
    if (following) {
      // keep calling this turn until the driver has actually reached it.
      const next = route.turns.find((t) => t.m > along + (racing ? -4 : 3));
      const remaining = route.length - along;
      const name = active ? race.course.name : targetName;
      gate = active ? route.at(route.gates[race.passed]) : null;
      const missed = active && (pose.carriageway || off > 18 || along > route.gates[race.passed] + 3);
      const goal = missed ? gate : route.at(Math.min(route.length, along + 18));
      const heading = Math.atan2(goal[0] - p[0], p[1] - goal[1]) - pose.heading;
      const back = Math.cos(racing ? route.heading(along) - pose.heading : heading) < -0.33;
      const lookAhead = racing ? Math.max(170, Math.min(260, pose.speed * 5)) : 160;
      const near = next && next.m - along < lookAhead;
      if (racing && race.phase === "racing" && (near || missed || back)) {
        showCall = true;
        const lost = missed || back;
        if (!lost) upcoming = next;
        const side = next?.bend < 0 ? "Left" : "Right";
        const hairpin = near && Math.abs(next.bend) > 1.95;
        call.classList.toggle("left", side === "Left");
        call.classList.toggle("lost", lost);
        call.classList.toggle("urgent", lost || next.m - along <= Math.max(35, pose.speed * 1.8));
        const action = hairpin ? "Hairpin " + side.toLowerCase() : side;
        const recovery = view.dataset.controls ? "Menu › Recover" : "R to recover";
        text(el(".turn-call span"), lost ? (missed ? "Return to gate" : "Turn around") : action);
        text(el(".turn-call b"), lost ? recovery : next.m - along < 6 ? "Now" : metres(next.m - along));
      }
      const turn = near ? (Math.sign(next.bend) * Math.PI) / 2 : 0;
      const arrive = !active && distance(route.points.at(-1), p) < 15;
      const stopping = race?.stop && (!missed || distance(p, gate) <= 11);
      const dropoff = stopping && race.course.dropoff && race.passed === route.gates.length - 1;
      const arrowAngle = stopping ? 0 : missed || back ? heading : turn;
      el(".arrow svg").style.transform = "rotate(" + arrowAngle + "rad)";
      text(
        el(".guide strong"),
        stopping
          ? (race.course.photos ? "Stop here" : dropoff ? "Stop to deliver" : "Stop for pickup")
          : arrive
            ? "Arrived"
            : missed
              ? "Return to gate"
              : back
                ? "Turn around"
                : near
                  ? next.name
                  : name,
      );
      text(
        el(".guide small"),
        arrive
          ? name
          : missed || stopping
            ? metres(distance(p, gate))
            : near
              ? (racing && next.m - along < 6 ? "Now" : metres(next.m - along)) + " · " + name
              : metres(remaining) + " remaining",
      );
    }
    call.hidden = !showCall;
    objects(race, pose, route, along, off, elapsed, lineMode, upcoming);
    Object.assign(state, {
      route: following ? route : null,
      along,
      next: gate,
      goal: route?.points.at(-1),
    });
    return active || challenge?.phase === "racing";
  }
  return {
    reset,
    update,
    toggle,
    raceKey,
    get onCourse() {
      return drivingRace() && race.phase !== "complete";
    },
    navigate,
    board,
    // the choice of a poster takes the place of a replay: both show the car somewhere else.
    replay: {
      get active() { return poster.active || replay.active; },
      get playing() { return !poster.active && replay.playing; },
      frame: (now) => poster.frame() ?? replay.frame(now),
      key: (e) => (poster.active ? poster : replay).key(e),
    },
    get closedRoad() {
      return !!race && (race.phase !== "complete" || !!race.course.type);
    },
    suspend() {
      board.hideMarker();
      if (race || challenge) navigate(null, "");
      else if (!panel.hidden) toggle(false);
      objects(null);
    },
    state,
    get open() {
      return !panel.hidden;
    },
  };
}
