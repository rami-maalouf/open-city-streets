import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { createProps } from "../deck/props.js";
import { openLife } from "./pack/life.mjs";

const here = { x: 0, z: 0 };

function lamp(row, buildings = []) {
  const scene = new T.Scene();
  const life = openLife({ district: { props: [{ ...here, kind: "lamp" }], buildings } });
  const props = createProps(scene, life);
  life.work();
  const mesh = scene.getObjectByName("street-lamp");
  const matrix = new T.Matrix4();
  expect(props.sync(row)).toBe(1);
  return {
    mesh,
    props,
    matrix,
    sample(dt = 1 / 60, eye = here) {
      props.update(eye, dt);
      mesh.getMatrixAt(0, matrix);
      return [
        new T.Vector3(0, 0.16, 0),
        new T.Vector3(0, 9.38, 0),
        new T.Vector3(-3.8, 9.7, 0),
      ].map((point) => point.applyMatrix4(matrix));
    },
  };
}

test("a bumper hit throws the base forward, bounces, then leaves the lamp on the road", () => {
  const row = "0,15,0,-1,0";
  const { mesh, matrix, sample, props } = lamp(row);
  const start = sample(0);
  let firstContact = false, bounce = false, points;
  for (let frame = 1; frame <= 600 && props.active; frame++) {
    points = sample();
    const [foot, top, light] = points;
    if (frame === 15) {
      expect(foot.x).toBeGreaterThan(3);
      expect(foot.y).toBeGreaterThan(1);
      expect(top.x).toBeLessThan(foot.x);
    }
    if (light.y < 0.26) firstContact = true;
    if (firstContact && light.y > 0.6) bounce = true;
    expect(points.every((p) => p.y > 0 && mesh.boundingSphere.containsPoint(p))).toBe(true);
    expect(matrix.determinant()).toBeCloseTo(1, 5);
  }
  expect(props.active).toBe(0);
  expect(bounce).toBe(true);
  expect(points.every((p) => p.y < 0.35)).toBe(true);
  expect(props.sync(row)).toBe(0);
  sample(0.1, { x: 900, z: 0 });
  expect(mesh.visible).toBe(false);
  expect(sample()).toEqual(points);
  expect(mesh.visible).toBe(true);
  props.sync("");
  expect(sample()).toEqual(start);
});

test("a glancing contact deflects the pole and transfers less speed than a direct strike", () => {
  function launch(row) {
    const { sample } = lamp(row);
    sample(0.1);
    return sample(0.1)[0];
  }
  const direct = launch("0,24,0,-1,0");
  const side = launch("0,24,0,-0.5,0.866");
  expect(side.z).toBeLessThan(-1);
  expect(side.x).toBeLessThan(direct.x);
  expect(side.y).toBeLessThan(direct.y);
  expect(launch("0,24,0")).toEqual(direct);
});

test("a pole propped on a stopped car drops when the driver pulls away", () => {
  const { sample, props } = lamp("0,0,12,0,-1");
  const car = { ...here, carX: -1, carZ: 1, carHeading: 0 };
  let points;
  for (let i = 0; i < 900 && props.active; i++) points = sample(1 / 60, car);
  expect(props.active).toBe(0);
  expect(Math.max(...points.map((point) => point.y))).toBeGreaterThan(1.4);
  const departed = { ...car, carZ: -20 };
  sample(1 / 60, departed);
  expect(props.active).toBe(1);
  for (let i = 0; i < 900 && props.active; i++) points = sample(1 / 60, departed);
  expect(props.active).toBe(0);
  expect(points.every((point) => point.y < 0.45)).toBe(true);
});

test("a spinning lamp stays outside the facade and lands consistently across frame rates", () => {
  function flight(fps) {
    const wall = [[7, -50], [7, 50], [9, 50], [9, -50]];
    const { matrix, sample, props } = lamp("0,50,0,-1,0", [wall]);
    let near = -Infinity, airborne;
    for (let frame = 1; frame <= 12 * fps && props.active; frame++) {
      const points = sample(1 / fps);
      if (frame === fps / 2) airborne = matrix.clone();
      for (const point of points) near = Math.max(near, point.x);
    }
    expect(near).toBeGreaterThan(6.5);
    expect(near).toBeLessThan(7);
    expect(props.active).toBe(0);
    return [airborne, matrix];
  }
  expect(flight(30)).toEqual(flight(144));
});

test("a wall hit beside a stopped car cannot launch a lamp into the sky", () => {
  const wall = [[5, -50], [5, 50], [8, 50], [8, -50]];
  const { sample, props } = lamp("0,25,0,-1,0", [wall]);
  const car = { ...here, carX: -1, carZ: 0, carHeading: Math.PI / 2 };
  let peak = 0, near = 0;
  for (let i = 0; i < 900 && props.active; i++) {
    for (const p of sample(1 / 60, car)) {
      peak = Math.max(peak, p.y);
      near = Math.max(near, p.x);
    }
  }
  expect(near).toBeGreaterThan(4.5);
  expect(near).toBeLessThan(5);
  expect(peak).toBeLessThan(12);
  expect(props.active).toBe(0);
});

test("a broken lamp lies where it fell when its street comes back", () => {
  const scene = new T.Scene(), matrix = new T.Matrix4(), after = new T.Matrix4();
  const life = openLife({ district: { props: [{ x: 9, z: 9, kind: "lamp" }, { ...here, kind: "lamp" }] } });
  const props = createProps(scene, life);
  life.work();
  const cell = life.cell(0, 0), lamp = () => scene.getObjectByName("street-lamp");
  expect(props.sync("1,15,0,-1,0")).toBe(1);
  for (let i = 0; i < 900 && props.active; i++) props.update(here, 1 / 60);
  lamp().getMatrixAt(1, matrix);
  life.remove(0, 0);
  life.work();
  expect(lamp()).toBeUndefined();
  // it stays broken while nobody sees it, and a second hit of the same number is no news.
  expect(props.sync("1,15,0,-1,0;0,1,0,-1,0")).toBe(1);
  life.add(cell);
  life.work();
  lamp().getMatrixAt(1, after);
  expect(after).toEqual(matrix);
  expect(props.active).toBe(1);
  props.sync("");
  lamp().getMatrixAt(1, after);
  expect(after.elements.slice(12, 15)).toEqual([0, 0, 0]);
});
