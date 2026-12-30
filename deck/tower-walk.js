// a walk on the outside of the cn tower, 356 metres above the street, on a rope. the city below is the same one
// that you drive through, with its traffic, its weather and its clock.
import * as T from "./three.js";
import { createPlayer } from "./player-model.js";
import { towerControls } from "./tower-walk-hud.js";
import { createGear, createLedge } from "./tower-walk-models.js";
import { advance, arrive, around, axis, clamp, damp, deck, glance, leaning, ledge, sighted, sightline, turn, zoom } from "./tower-walk-path.js";
import { sights } from "./tower-sights.js";
import { climber } from "./wardrobe.js";
import { wind as air } from "./wind.js";

const smooth = (t) => t * t * t * (t * (6 * t - 15) + 10);
// the ride up takes this many seconds. it is a surprise only once, so a later visit begins with its last part.
const rise = 2.8, last = 0.9;
let seenBefore = false;
// the crowd on a stage keeps its pictures for as long as the game runs, so every visit takes the same stage.
const stages = new WeakMap();
function stageOf(renderer) {
  if (!stages.has(renderer)) stages.set(renderer, { stage: new T.Group(), player: createPlayer(renderer, climber) });
  return stages.get(renderer);
}

export function embark(kind, controls) {
  const { world, view, scene, camera, renderer, picture, airfield, airTraffic, lighting, weather, conditions,
    city, held, warmup, trees, parking, furnish, sound, focus, transit, walkers } = controls;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)"), touch = matchMedia("(pointer: coarse)").matches;
  const p = arrive();
  const floor = createLedge(), gear = createGear(), { stage, player } = stageOf(renderer);
  const previous = { far: camera.far, near: camera.near, fov: camera.fov };
  const cameraName = view.querySelector(".camera span");
  // the outside camera flies around the walker: how far to the side, how high and how far away.
  const orbit = { side: 0.95, up: 0.2, range: 8.5 };
  const eye = new T.Vector3(), aim = new T.Vector3(), from = new T.Vector3(), target = new T.Vector3();
  const head = new T.Object3D(), towards = new T.Matrix4();
  let laps = 0, outside = false, ride = reduced.matches ? rise : seenBefore ? rise - last : 0, seen = null, snap = false, wide = 1, roll = 0, blink = 0;

  scene.add(floor.group, gear.group, stage);
  world.dataset.tower = "arriving";
  camera.near = 0.3;
  // the land goes on for twenty kilometres, and from up here you see where a shorter view would end.
  camera.far = 40000;

  function act() {
    // whoever touches the controls is in a hurry.
    if (ride < rise - last) ride = rise - last;
  }
  const hud = towerControls({ ...controls, touch }, p, {
    act, camera: cycle,
    zoom(factor) {
      if (outside) orbit.range = clamp(orbit.range * factor, 3.2, 42);
      else zoom(p, factor);
    },
    photo() {
      if (ride >= rise) snap = true;
    },
  });
  function named() {
    view.dataset.camera = outside ? "outside" : "eyes";
    cameraName.textContent = outside ? "Outside" : "Your eyes";
  }
  function cycle() {
    act();
    outside = !outside;
    named();
    focus();
  }
  named();
  // the controls come with the first picture from up here, also for somebody who wants less motion and skips the ride.
  let there = false;
  function arrived() {
    there = true;
    world.dataset.tower = "";
    seenBefore = true;
    hud.tell(touch ? "Drag to look · Pinch to zoom" : "Drag to look · Scroll to zoom · Hold Space to lean out", 6);
  }

  // where the eyes are, and where they look.
  function look(dt) {
    const breath = reduced.matches ? 0 : 1;
    // the wind up here moves a person a little, and more when only the rope holds them.
    const push = breath * (0.0016 + 0.005 * leaning(p)) * (0.6 + air.breeze.value.length());
    const pace = breath * clamp(p.speed, 0, 1.4);
    eye.set(...p.eye);
    eye.y += Math.abs(Math.sin(p.stride)) * 0.022 * pace - 0.011 * pace;
    roll = damp(roll, breath * p.way * -0.006, 4, dt);
    head.rotation.set(sightline(p) + Math.sin(p.time * 0.9) * push, -p.heading + Math.sin(p.time * 0.63 + 2) * push, roll + Math.sin(p.time * 1.3) * push * 0.6, "YXZ");
    // a tall screen keeps the horizon wide enough to see it.
    const portrait = clamp((1.1 - camera.aspect) * 1.5, 0, 1);
    wide = damp(wide, p.wide, 14, dt);
    return (64 + 8 * leaning(p) + 14 * portrait) * wide;
  }
  // a camera in the air in front of the walker. it never flies into the tower.
  function hover(side, up, range, fov) {
    aim.set(p.x, ledge.floor + 1.05, p.z);
    const way = p.angle + side, flat = Math.cos(up) * range;
    from.set(aim.x + Math.sin(way) * flat, aim.y + Math.sin(up) * range, aim.z - Math.cos(way) * flat);
    const x = from.x - axis[0], z = from.z - axis[1], far = Math.hypot(x, z), least = 24.6;
    if (far < least && from.y < 364) from.set(axis[0] + (x / far) * least, from.y, axis[1] + (z / far) * least);
    camera.position.copy(from);
    camera.up.set(0, 1, 0);
    camera.lookAt(aim);
    return fov;
  }
  // from the street, up along the shaft, once past the pod and into the eyes of the walker.
  function arrival(dt, fov) {
    ride = Math.min(rise, ride + dt);
    const t = ride / rise, up = smooth(clamp(t / 0.72, 0, 1)), into = smooth(clamp((t - 0.62) / 0.38, 0, 1));
    const way = p.angle + 1.25 * (1 - up) + 0.35, far = 92 - 58 * up;
    const [x, z] = around(way, far);
    from.set(x, 45 + (deck + 7 - 45) * up, z);
    // the camera looks past the walker to the pod, and turns around only when it is there.
    aim.set(p.x, Math.min(ledge.floor + 1.2, from.y + 46), p.z);
    towards.lookAt(from, aim, target.set(0, 1, 0));
    camera.quaternion.setFromRotationMatrix(towards);
    camera.position.lerpVectors(from, eye, into);
    camera.quaternion.slerp(head.quaternion, into);
    return 52 + (fov - 52) * into;
  }

  async function keep(blob) {
    if (!blob) return hud.tell("The photo did not work. Try again.");
    const file = new File([blob], "toronto-356-metres.jpg", { type: "image/jpeg" });
    if (touch && navigator.canShare?.({ files: [file] })) {
      try {
        return await navigator.share({ files: [file] });
      } catch (error) {
        // whoever closes the sheet does not want the photo. any other trouble leaves the plain way.
        if (error.name === "AbortError") return;
      }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    hud.tell("Photo saved");
  }

  return {
    name: "CN Tower · 356 m", pose: p, key: hud.key, pad: hud.pad, camera: cycle,
    rearView() {},
    drag(dx, dy) {
      if (ride < rise) return;
      if (!outside) return glance(p, dx, dy);
      orbit.side = clamp(orbit.side - dx * 0.006, -1.45, 1.45);
      orbit.up = clamp(orbit.up + dy * 0.005, -0.7, 1.35);
    },
    draw(dt, hour, driver, broken) {
      const arriving = ride < rise;
      advance(p, arriving ? {} : hud.read(), dt);
      if (p.laps > laps) {
        laps = p.laps;
        hud.tell(laps === 1 ? "All the way around the tower" : laps + " times around the tower", 5);
      }
      let fov = look(dt);
      if (arriving) fov = arrival(dt, fov);
      else if (outside) fov = hover(orbit.side, orbit.up, orbit.range, 50);
      else {
        camera.position.copy(eye);
        camera.quaternion.copy(head.quaternion);
      }
      if (Math.abs(camera.fov - fov) > 0.001) camera.fov = fov;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();

      const apart = camera.position.distanceTo(eye) > 1.1;
      gear.update(p, dt, !apart, air.breeze.value.length());
      stage.visible = apart;
      if (apart) {
        // the crowd wants places in the city, so the stage tips around the feet and stays where the city is.
        stage.quaternion.copy(gear.tip);
        stage.position.set(p.x, ledge.floor, p.z);
        stage.position.sub(target.copy(stage.position).applyQuaternion(gear.tip));
        stage.updateMatrixWorld();
        player.update(stage, { room: "tower", sky: conditions.kind, cold: conditions.cold },
          { x: p.x, y: ledge.floor, z: p.z, yaw: p.angle + p.body, speed: p.speed, turn: 0 }, dt);
      } else player.hide();

      // everything that knows an aircraft treats this height like one: the far shore, the air and the traffic in it.
      const aloft = { x: p.x, y: deck, z: p.z, heading: p.heading, pitch: 0, bank: 0, speed: 0, jet: false, lookout: true };
      const below = { ...driver, x: p.x, z: p.z, y: deck, speed: 0, heading: p.heading, walking: true, spectating: true,
        room: "", roadY: null, sky: conditions.kind, windX: conditions.wind?.x, windZ: conditions.wind?.z };
      airfield(aloft, dt, hour);
      airTraffic(aloft, dt);
      transit.update(below, dt, null, hour, camera, walkers, false);
      const darkness = lighting.update(below, hour, aloft, broken);
      floor.light(darkness);
      weather.update(camera, dt, conditions.kind, aloft, below, conditions.wind);
      city.follow({ ...aloft, open: true });
      trees.follow(camera, dt, conditions);
      parking.follow(camera);
      furnish(camera.position);

      // one name at a time, and not while the hands are busy with the rope.
      if ((blink -= dt) < 0) {
        blink = 0.12;
        seen = !arriving && !outside && hud.names ? sighted(sights, p, p.heading, sightline(p), 0.24 * (0.45 + 0.55 * wide), seen) : null;
      }
      let place;
      if (seen) {
        target.set(seen.x, seen.y, seen.z).project(camera);
        place = { x: (target.x + 1) / 2, y: (1 - target.y) / 2 };
      }
      const high = arriving ? Math.round(Math.min(deck, camera.position.y)) : deck;
      hud.update(p.heading, high, conditions.windSpeed, seen, place, seen && Math.hypot(seen.x - p.x, seen.z - p.z));
      sound.update(p);
      if (held()) {
        // the ride waits for the first streets.
        if (arriving) ride = Math.max(0, ride - dt);
        return;
      }
      if (!warmup.ready()) return;
      picture.draw(scene, camera);
      if (!there && ride >= rise) arrived();
      if (snap) {
        snap = false;
        hud.flash();
        // the canvas forgets its picture after this frame.
        renderer.domElement.toBlob(keep, "image/jpeg", 0.93);
      }
    },
    dispose() {
      delete world.dataset.tower;
      delete view.dataset.camera;
      hud.dispose();
      player.leave();
      airfield(null, 0);
      airTraffic(null, 0);
      Object.assign(camera, previous);
      camera.updateProjectionMatrix();
      stage.removeFromParent();
      floor.dispose();
      gear.dispose();
    },
  };
}
