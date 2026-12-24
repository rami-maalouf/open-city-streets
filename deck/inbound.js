// one scheduled service comes in over the lake while the player is on the street. a mark hangs on
// it in the sky and another one lies on the map. whoever selects a mark reads where the aircraft
// goes, and can stand beside the runway until it has landed. the simulation waits meanwhile, so
// the player comes back to the same place. between two arrivals nothing of this is there.
import * as T from "./three.js";
import { setPaused } from "./drive-controls.js";
import { ahead, beside, heardAt, inboundPose, inboundText, stopped } from "./inbound-path.js";
import { follow } from "./motion.js";

// a real service with an example aircraft, see the guide. its times belong to the game, so each
// text about it says "simulated". nobody else has a route here: a live aircraft sends its place
// and its speed, and where it goes stays unknown.
export const service = { flight: "PD2458", from: "Montréal (YUL)", to: "Billy Bishop (YTZ)" };

// seconds of play until the first arrival comes into view, and from one to the next.
const first = 30, every = 300, after = 12;
// from the first place the wheels touch the runway in front of the cn tower.
const stands = [["Skyline", beside(130, 200)], ["Runway", beside(330, 66)], ["Follow", null]];

// what the traffic tower would say about it.
export function progress(time) {
  if (time < -1) {
    const s = Math.ceil(-time);
    return `Lands in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }
  return time < 2 ? "Touchdown" : time < stopped ? "On the runway" : "Landed";
}

// the seconds since the touchdown of the arrival that is here now, or null between two of them.
export function timetable() {
  let touchdown;
  return (seconds, held) => {
    touchdown ??= seconds + first + ahead;
    if (!held && seconds > touchdown + after) touchdown += every * Math.ceil((seconds - touchdown - after) / every);
    const time = seconds - touchdown;
    return held || time > -ahead ? time : null;
  };
}

const plane = '<path d="M12 2.5c.9 0 1.5 1.2 1.5 2.8v4l7.5 4.4v2l-7.5-2.3v4.3l2.4 1.9v1.6L12 20.1l-3.9 1.1v-1.6l2.4-1.9v-4.3L3 15.7v-2l7.5-4.4v-4c0-1.6.6-2.8 1.5-2.8Z"/>';
const icon = (path, filled) => `<svg viewBox="0 0 24 24" aria-hidden="true"${filled ? ' class="filled"' : ""}>${path}</svg>`;

// far away an aircraft is a small cross with a bright lamp. the mark needs no model for that.
function farAircraft() {
  const white = 0xe9ecee, navy = 0x14284e, dark = 0x3a3f45;
  const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  const tube = (from, to, long, z) => new T.CylinderGeometry(from, to, long, 8, 1).rotateX(Math.PI / 2).translate(0, 0, z);
  const parts = [
    [tube(1.35, 1.35, 21, -1.5), white], [tube(1.35, 0.3, 3.6, -13.8), white], [tube(0.35, 1.35, 7.4, 12.7), white],
    [box(28.4, 0.4, 2.7, 0, 1.6, 0), white], [box(1.4, 1.7, 7.4, 4.4, 0.9, 0), dark], [box(1.4, 1.7, 7.4, -4.4, 0.9, 0), dark],
    [box(0.45, 5.4, 3.6, 0, 3.9, 14.2), navy], [box(9.3, 0.3, 1.9, 0, 6.5, 15.2), white],
  ].map(([shape, colour]) => {
    const { r, g, b } = new T.Color(colour), count = shape.attributes.position.count;
    shape.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: count }, () => [r, g, b]).flat(), 3));
    return shape;
  });
  const body = new T.Mesh(T.mergeGeometries(parts), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  // the light of the approach is a star with a halo, and it always faces the eye.
  const lamp = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: { power: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 at;
      void main() {
        at = position.xy;
        vec4 place = modelViewMatrix * vec4(0., 0., 0., 1.);
        place.xy += at * length(modelMatrix[0].xyz);
        gl_Position = projectionMatrix * place;
      }`,
    fragmentShader: `
      uniform float power;
      varying vec2 at;
      void main() {
        float r = length(at), edge = max(0., 1. - r);
        gl_FragColor = vec4(vec3(1., .96, .88) * power * edge * edge * (.12 + 5. * exp(-r * r * 60.) + .6 * exp(-r * r * 12.)), 1.);
      }`,
  }));
  // the graphics card tells with this ball whether a house stands in front of the aircraft.
  const probe = new T.Mesh(new T.SphereGeometry(1, 8, 6), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  probe.renderOrder = 60;
  const group = new T.Group();
  group.add(body, lamp, probe);
  group.visible = false;
  return { group, body, lamp, probe };
}

// whether one sample of a mesh came through in the picture of this camera, some frames ago.
function seenBy(mesh, camera) {
  let gl, query, open = false, asked = false, seen = false;
  mesh.onBeforeRender = (renderer, _, eye) => {
    if (eye !== camera) return;
    gl ??= renderer.getContext();
    if (asked) {
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
      seen = Boolean(gl.getQueryParameter(query, gl.QUERY_RESULT));
      asked = false;
    }
    query ??= gl.createQuery();
    gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query);
    open = true;
  };
  mesh.onAfterRender = () => {
    if (!open) return;
    gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
    open = false;
    asked = true;
  };
  return () => seen;
}

// controls: read() takes the text of the flight again, free() tells whether the player has time
// for this, busy() whether the map belongs to a race, and focus() gives the keys back to the canvas.
export function createInbound(view, { scene, camera, free, busy, read, focus, schedule }) {
  const due = timetable(), spot = new T.Vector3(), way = new T.Vector3();
  let time = null, sight, mark, card, pane, shown = false, chosen = false, away = 9, watching = false, stand = 0, holding = false, craft = null, written = "";
  const label = (element, text) => {
    if (element.textContent !== text) element.textContent = text;
  };
  function build() {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL("inbound.css", import.meta.url).href;
    sight = farAircraft();
    sight.seen = seenBy(sight.probe, camera);
    mark = document.createElement("button");
    mark.type = "button";
    mark.className = "inbound-mark";
    mark.hidden = true;
    mark.title = "Where does it go? (L)";
    mark.innerHTML = `${icon(plane, true)}<span>${service.flight}</span>`;
    mark.onclick = () => choose(true);
    card = document.createElement("div");
    card.className = "call-out inbound-card";
    card.hidden = true;
    card.setAttribute("role", "status");
    card.innerHTML = `<span class="sign">${icon(plane, true)}</span><span><strong>${service.flight} to ${service.to}</strong><small></small></span>
      <button type="button" class="inbound-watch" title="Watch the landing from the ground (L)">Watch<b>L</b></button>
      <button type="button" class="inbound-close" aria-label="Close" title="Close">${icon('<path d="m5 5 14 14M19 5 5 19"/>')}</button>`;
    card.querySelector(".inbound-watch").onclick = watch;
    card.querySelector(".inbound-close").onclick = () => choose(false);
    view.append(css, mark, card);
  }
  function choose(on) {
    chosen = on;
    focus();
    schedule();
  }
  function hide() {
    if (!shown) return;
    shown = chosen = false;
    craft = null;
    sight.group.removeFromParent();
    mark.hidden = card.hidden = true;
  }
  // what the player sees of it from the street. pose tells where the player stands.
  function update(seconds, pose, dt) {
    time = due(seconds, watching);
    if (time === null) return hide();
    if (!sight) build();
    if (!shown) {
      shown = true;
      scene.add(sight.group);
    }
    const p = inboundPose(time), able = free(), { group, body, lamp, probe } = sight;
    spot.set(p.x, p.y + 2.4, p.z);
    way.copy(spot).sub(camera.position);
    const distance = way.length(), near = Math.min(1, 1500 / distance);
    // the street ends before the lake does. so it flies nearer and is smaller, at the same place in the picture.
    group.visible = time < -1.5;
    group.position.copy(camera.position).addScaledVector(way, near);
    group.rotation.set(p.pitch, -p.heading, -p.bank, "YXZ");
    group.scale.setScalar(near);
    group.updateMatrixWorld();
    follow(group, group.matrixWorld, [0, 1, 0], [15, 7, 18]);
    // the lamps of the approach shine ahead, and a white flash comes twice in a second.
    const facing = Math.max(0, -(Math.sin(p.heading) * way.x - Math.cos(p.heading) * way.z) / distance), beat = seconds % 1.15;
    lamp.position.set(0, -0.6, -15);
    lamp.scale.setScalar(0.0062 * distance);
    lamp.material.uniforms.power.value = 0.15 + 2.6 * facing ** 6 + (beat < 0.05 || (beat > 0.12 && beat < 0.17) ? 1.4 : 0);
    probe.scale.setScalar(Math.max(4, 0.0035 * distance));

    camera.updateMatrixWorld();
    way.copy(group.position).project(camera);
    const ahead_ = way.z < 1 && Math.abs(way.x) < 0.94 && way.y > -0.6 && way.y < 0.9;
    away = ahead_ && sight.seen() ? 0 : away + dt;
    const marked = able && group.visible && ahead_ && away < 0.7 && !chosen;
    if (mark.hidden === marked) mark.hidden = !marked;
    if (marked) {
      const at = `${(50 + 50 * way.x).toFixed(2)}% ${(50 - 50 * way.y).toFixed(2)}%`;
      if (at !== written) [mark.style.left, mark.style.top] = (written = at).split(" ");
    }
    const wanted = chosen && able;
    if (card.hidden === wanted) card.hidden = !wanted;
    if (wanted) {
      label(card.querySelector("small"), `Simulated · from ${service.from.split(" ")[0]} · ${progress(time).toLowerCase()}`);
      // the small aircraft on the card points to the real one.
      const turn = Math.round(((Math.atan2(p.x - pose.x, pose.z - p.z) - pose.heading) * 180) / Math.PI);
      card.querySelector(".sign").firstChild.style.transform = `rotate(${turn}deg)`;
    }
    // the map takes a new place twice in a second.
    const step = Math.floor(time * 2);
    craft = time < 0 && !busy() ? (craft?.step === step ? craft : { step, x: p.x, z: p.z, heading: p.heading, name: service.flight }) : null;
  }

  function open() {
    pane = document.createElement("section");
    pane.className = "rail-view inbound-view";
    pane.setAttribute("aria-label", "Arrival of " + service.flight);
    pane.innerHTML = `
      <div class="rail-switch"><button type="button" class="back-street" title="Return to street (Esc)"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12H4m7-7-7 7 7 7"/></svg>Street</button></div>
      <div class="rail-ticket"><span class="rail-badge">${icon(plane, true)}</span>
        <div class="rail-info"><strong>${service.flight} to ${service.to}</strong><span class="rail-status" role="status"></span></div>
        <button type="button" class="rail-angle" title="Switch view (C)"></button></div>`;
    pane.querySelector(".back-street").onclick = leave;
    pane.querySelector(".rail-angle").onclick = cycle;
    view.append(pane);
    view.dataset.replay = "arrival";
  }
  function watch() {
    if (watching || time === null || time > 0 || !free()) return;
    watching = true;
    stand = 0;
    chosen = false;
    mark.hidden = card.hidden = true;
    sight.group.removeFromParent();
    open();
    hold();
    read();
  }
  // held keys are let go first. then nothing reaches the car.
  function hold() {
    if (!holding) window.dispatchEvent(new Event("blur"));
    holding = true;
    setPaused(true);
  }
  function leave() {
    if (!watching) return;
    watching = shown = holding = false;
    craft = null;
    pane.remove();
    delete view.dataset.replay;
    read();
    setPaused(false);
    focus();
    schedule();
  }
  function cycle() {
    stand = (stand + 1) % stands.length;
    focus();
    schedule();
  }
  return {
    update,
    hide,
    hold,
    leave,
    cycle,
    // the text of its flight while somebody watches it.
    text(seconds, wind) {
      if (!watching) return "";
      time = due(seconds, true);
      label(pane.querySelector(".rail-status"), `Simulated · from ${service.from} · ${progress(time)}`);
      label(pane.querySelector(".rail-angle"), "View · " + stands[stand][0]);
      return inboundText(time, wind);
    },
    // the pose that the ear at the camera hears now, how far it was, and how much higher it sounds.
    heard() {
      const { x, y, z } = camera.position, sent = heardAt(time, x, y, z), p = inboundPose(sent);
      return { pose: p, far: Math.hypot(p.x - x, p.y - y, p.z - z), shift: (sent - heardAt(time - 0.05, x, y, z)) / 0.05 };
    },
    // the first press asks where it goes, and the second one goes there.
    key(e) {
      if (watching) {
        if (e.code === "Escape" || e.code === "KeyL") {
          e.preventDefault();
          leave();
        } else if (e.code === "KeyC") cycle();
        return true;
      }
      if (e.code !== "KeyL" || time === null || time > 0 || !free()) return false;
      if (chosen) watch();
      else choose(true);
      return true;
    },
    select: () => time !== null && time < 0 && choose(true),
    get stand() {
      return stands[stand][1];
    },
    get watching() {
      return watching;
    },
    // whether the aircraft moves in the picture of the street.
    get moving() {
      return shown && sight.group.visible;
    },
    get craft() {
      return craft;
    },
  };
}
