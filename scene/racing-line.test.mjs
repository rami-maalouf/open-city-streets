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

test("only spaced arrows mark the street, including beyond the first turn", () => {
  const scene = new T.Scene();
  const city = new T.Group();
  city.name = "city";
  city.userData.pavement = { height: () => 1, version: 0 };
  scene.add(city);
  const draw = streetGuide(scene);
  draw(route, 0);
  expect(scene.children).toHaveLength(2);
  const arrows = scene.children[1];
  expect(arrows.isInstancedMesh).toBe(true);
  expect(arrows.visible).toBe(true);
  expect(arrows.material.opacity).toBeLessThan(.8);
  const transform = new T.Matrix4();
  let previous = 0;
  for (let i = 0; i < arrows.count; i++) {
    arrows.getMatrixAt(i, transform);
    const [x, y, z] = new T.Vector3().setFromMatrixPosition(transform).toArray();
    const { along, d } = route.closest([x, z]);
    expect(d).toBeLessThan(.01);
    expect(along - previous).toBeGreaterThan(10);
    expect(y).toBeGreaterThan(1);
    const forward = new T.Vector3(0, 0, -1).transformDirection(transform);
    expect(forward.y).toBeGreaterThan(.25);
    expect(Math.cos(Math.atan2(forward.x, -forward.z) - route.heading(along))).toBeGreaterThan(.99);
    previous = along;
  }
  expect(previous).toBeGreaterThan(250);
  draw(route, route.length - 3);
  expect(arrows.visible).toBe(false);
  draw(route, 0);
  draw(null);
  expect(arrows.visible).toBe(false);
});

test("solo arrows tilt further under braking and corners mode hides long straights", () => {
  const scene = new T.Scene();
  const [x, z] = route.at(244);
  const eye = new T.Vector3(x, 4, z);
  const draw = racingGuide(scene, eye);
  const markers = scene.children[0];
  const pose = { speed: 35, vehicle: "gt", throttle: 0, heading: route.heading(245) };
  const transform = new T.Matrix4();
  function tilt() {
    draw(route, pose, 245, 0, "full", "clear");
    markers.getMatrixAt(0, transform);
    const points = markers.geometry.attributes.position;
    const base = new T.Vector3().fromBufferAttribute(points, 0).applyMatrix4(transform);
    const nose = new T.Vector3().fromBufferAttribute(points, 10).applyMatrix4(transform);
    expect(base.y).toBeCloseTo(.055);
    return nose.y - base.y;
  }
  const chase = tilt();
  expect(chase).toBeGreaterThan(.6);
  eye.y = 1.15;
  expect(tilt()).toBeLessThan(chase);
  const axis = new T.Vector3(0, 0, -1).transformDirection(transform);
  expect(Math.asin(axis.y)).toBeCloseTo(.91);
  pose.speed = 10;
  const cruise = tilt();
  expect(cruise).toBeGreaterThan(0);
  expect(cruise).toBeLessThan(chase);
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

test("street arrows on regional circuits follow the course over rises and under bridges", () => {
  const scene = new T.Scene();
  const draw = streetGuide(scene);
  const free = { rise: Float64Array.of(2.5, 4, 2.5) };
  draw({ ...route, regional: true, free }, 0);
  const arrows = scene.children[0];
  const matrix = new T.Matrix4();
  expect(arrows.count).toBeGreaterThan(4);
  for (let i = 0; i < arrows.count; i++) {
    arrows.getMatrixAt(i, matrix);
    const [x, y, z] = new T.Vector3().setFromMatrixPosition(matrix).toArray();
    const { along } = route.closest([x, z]);
    const fraction = along / route.length;
    expect(y).toBeCloseTo(2.61 + 3 * Math.min(fraction, 1 - fraction), 3);
  }
});
