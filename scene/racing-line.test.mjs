import { test, expect } from "bun:test";
import { makeCourses } from "../deck/routes.js";
import { planRacingLine, guidance } from "../deck/racing-line.js";
import { racingGuide, streetGuide } from "../deck/racing-guide.js";
import { strides } from "../deck/course-file.js";
import { survey } from "./pack/courses.mjs";
import * as T from "../deck/three.js";
import district from "../deck/district.json";

const { courses } = makeCourses(district.roads);
for (const { route } of courses) survey(route, district, { stride: strides.trial });
const { route } = courses.find(c => c.id === "quay");

test("the smoothed line remains near the road and passes every solo gate", () => {
  for (const { route } of courses) {
    const plan = planRacingLine(route);
    for (const m of [0, ...route.gates]) {
      const [x, z] = route.at(m);
      const p = plan.sample(m);
      expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(4);
    }
    for (let m = 0; m <= route.length; m += 2) {
      const p = plan.sample(m);
      const [x, z] = route.at(m);
      expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(4);
      expect(Number.isFinite(p.heading)).toBe(true);
      expect(p.speed).toBeGreaterThanOrEqual(0);
      expect(p.speed).toBeLessThanOrEqual(p.limit);
    }
    expect(plan.sample(0).speed).toBe(0);
    expect(plan.sample(route.length).speed).toBeGreaterThan(0);
  }
});

test("the launch, cornering speeds and braking distance respond to car and weather", () => {
  const track = planRacingLine(route, { vehicle: "track" });
  const dry = planRacingLine(route);
  const trail = planRacingLine(route, { vehicle: "trail" });
  const rain = planRacingLine(route, { weather: "rain" });
  const snow = planRacingLine(route, { weather: "snow" });
  for (const [a, b] of [[track, dry], [dry, trail], [dry, rain], [rain, snow]]) {
    expect(a.sample(10).speed).toBeGreaterThan(b.sample(10).speed);
    expect(a.limit(250)).toBeGreaterThan(b.limit(250));
    expect(a.limit(route.turns[1].m)).toBeGreaterThan(b.limit(route.turns[1].m));
  }
  expect(dry.limit(250)).toBeGreaterThan(dry.limit(270));
  expect(dry.limit(270)).toBeGreaterThan(dry.limit(287));
  expect(dry.sample(310).speed).toBeGreaterThan(dry.sample(287).speed);
});

test("a fixed marker relaxes as the driver sheds speed", () => {
  const plan = planRacingLine(route);
  const at = 250;
  const speed = plan.limit(at);
  expect(guidance(plan, at, speed + 1).strength).toBe(1);
  const easing = guidance(plan, at, speed - 2);
  expect(easing.strength).toBeGreaterThan(0);
  expect(easing.strength).toBeLessThan(1);
  expect(guidance(plan, at, speed - 9).strength).toBe(0);
  expect(guidance(plan, at, speed - 9, 70).strength).toBeGreaterThan(0);
});

test("the street guide follows the route beyond the first turn and lifts arrows above the pavement", () => {
  const scene = new T.Scene();
  const city = new T.Group();
  city.name = "city";
  city.userData.pavement = { height: () => 1, version: 0 };
  scene.add(city);
  const previous = globalThis.document;
  const ctx = { fillRect() {}, clearRect() {} };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  let draw;
  try {
    draw = streetGuide(scene);
  } finally {
    globalThis.document = previous;
  }
  const [, strip, arrows] = scene.children;
  draw(route, 0);
  const { position } = strip.geometry.attributes;
  const end = strip.geometry.drawRange.count / 6;
  const centre = i => new T.Vector3().fromBufferAttribute(position, 2 * i)
    .lerp(new T.Vector3().fromBufferAttribute(position, 2 * i + 1), .5);
  const far = centre(end);
  expect(route.closest([far.x, far.z]).along).toBeGreaterThan(250);
  expect(far.y).toBeGreaterThan(1);
  const last = new T.Matrix4();
  arrows.getMatrixAt(arrows.count - 1, last);
  expect(last.elements[13]).toBeGreaterThan(1);
  arrows.geometry.computeBoundingBox();
  expect(arrows.geometry.boundingBox.max.y).toBeGreaterThan(.25);
  draw(route, route.length - 15);
  const finish = centre(strip.geometry.drawRange.count / 6);
  const [x, z] = route.at(route.length);
  expect(Math.hypot(finish.x - x, finish.z - z)).toBeLessThan(.01);
  draw(null);
  expect(strip.visible || arrows.visible).toBe(false);
});

test("only the nose of each braking tile rises and corners mode hides long straights", () => {
  const scene = new T.Scene();
  const [x, z] = route.at(244);
  const eye = new T.Vector3(x, 4, z);
  const draw = racingGuide(scene, eye);
  const markers = scene.children[0];
  const pose = { speed: 35, vehicle: "gt", throttle: 0, heading: route.heading(245) };
  const transform = new T.Matrix4();
  function panel() {
    draw(route, pose, 245, 0, "full", "clear");
    markers.getMatrixAt(0, transform);
    const base = new T.Vector3(-.85, 0, 0).applyMatrix4(transform);
    const nose = new T.Vector3(0, 0, -.88).applyMatrix4(transform);
    expect(base.y).toBeCloseTo(.055);
    return nose.y - base.y;
  }
  const chase = panel();
  expect(chase).toBeGreaterThan(.6);
  eye.y = 1.15;
  expect(panel()).toBeLessThan(chase);
  const axis = new T.Vector3(0, 0, -1).transformDirection(transform);
  expect(Math.asin(axis.y)).toBeCloseTo(.91);
  pose.speed = 10;
  expect(panel()).toBeCloseTo(0);
  draw(route, pose, 120, 0, "corners", "clear");
  expect(markers.visible).toBe(false);
  draw(route, pose, 245, 0, "corners", "clear");
  expect(markers.visible).toBe(true);
  draw(route, pose, 245, 0, "off", "clear");
  expect(markers.visible).toBe(false);
  draw(route, pose, 245, 9, "full", "clear");
  expect(markers.visible).toBe(false);
  pose.heading += Math.PI;
  draw(route, pose, 245, 0, "full", "clear");
  expect(markers.visible).toBe(false);
});

test("engine condition, available corner grip and gradient change attainable speed", () => {
  for (const vehicle of ["gt", "track", "sedan", "trail"]) {
    const plan = planRacingLine(route,{vehicle});
    const shunted = planRacingLine(route,{vehicle,damage:.9});
    const wet = planRacingLine(route,{vehicle,weather:"rain"});
    expect(plan.acceleration(30)).toBeGreaterThan(shunted.acceleration(30));
    expect(plan.acceleration(10,.055)).toBeLessThanOrEqual(plan.acceleration(10));
    expect(plan.braking(25,.012)).toBeLessThan(plan.braking(25));
    expect(plan.braking(25)).toBeGreaterThan(wet.braking(25));
    expect(plan.braking(25,0,1)).toBeGreaterThan(plan.braking(25,0,-1));
    expect(plan.acceleration(30,0,1)).toBeLessThan(plan.acceleration(30,0,-1));
  }
});
