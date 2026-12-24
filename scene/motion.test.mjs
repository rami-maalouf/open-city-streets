import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { across, capacity, down, follow, most, moving, rows, spread } from "../deck/motion.js";

// what brings a place in the world onto the screen, from nought to one.
function lens(x) {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  camera.position.set(x, 3, 12);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const half = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).premultiply(half);
  return { lens: matrix, inverse: matrix.clone().invert() };
}

test("every moving thing tells where each of its points was in the last picture", () => {
  const things = [-4, 0, 4].map((x) => ({ x, now: new T.Matrix4(), before: new T.Matrix4() }));
  const past = lens(-0.4), now = lens(0), size = [1, 0.8, 2];
  for (const [i, { x, now, before }] of things.entries()) {
    before.makeRotationY(0.2 * i).setPosition(x, 1, -0.5);
    now.makeRotationY(0.3 * i).setPosition(x + 0.2, 1, 0.3 * i);
  }
  for (const when of ["before", "now"]) {
    moving.frame++;
    moving.count = 0;
    for (const thing of things) follow(thing, thing[when], [0, 0, 0], size);
  }
  const rides = new Float32Array(capacity * rows * 4), who = new Float32Array(across * down * most);
  expect(spread(now, past, rides, who)).toBe(true);
  for (const [i, thing] of things.entries()) {
    const point = [0.7, 0.4, 1.8], seen = new T.Vector3(...point).applyMatrix4(thing.now).applyMatrix4(now.lens);
    const should = new T.Vector3(...point).applyMatrix4(thing.before).applyMatrix4(past.lens);
    const row = (k, { x, y, z } = seen) => [x, y, z, 1].reduce((sum, v, c) => sum + v * rides[4 * (rows * i + k) + c], 0);
    expect(row(3) / row(5)).toBeCloseTo(should.x, 4);
    expect(row(4) / row(5)).toBeCloseTo(should.y, 4);
    const tile = Math.floor(seen.y * down) * across + Math.floor(seen.x * across);
    expect([...who.slice(tile * most, tile * most + most)]).toContain(i);
    // the point lies inside the box and a place far behind it does not.
    const w = seen.x * now.inverse.elements[3] + seen.y * now.inverse.elements[7] + seen.z * now.inverse.elements[11] + now.inverse.elements[15];
    for (const k of [0, 1, 2]) expect(Math.abs(row(k) / w)).toBeCloseTo(Math.abs(point[k]) / size[k], 3);
    // the same place of the thing in the last picture lay at the same place of the box that was there then.
    const { elements: e } = past.inverse, deep = should.x * e[3] + should.y * e[7] + should.z * e[11] + e[15];
    for (const k of [0, 1, 2]) expect(row(6 + k, should) / deep).toBeCloseTo(row(k) / w, 3);
    // half of its sides, and how far around it the road is dark.
    size.forEach((side, k) => expect(rides[4 * (rows * i + 9) + k]).toBeCloseTo(side, 5));
    expect(rides[4 * (rows * i + 9) + 3]).toBeGreaterThan(1);
  }
  moving.count = 0;
});

test("a thing that stands still takes no place in the list, and comes back as soon as it moves", () => {
  const thing = {}, at = (x) => new T.Matrix4().makeTranslation(x, 0, 0), seen = [];
  for (const x of [1, 1, 1.5, 1.5]) {
    moving.frame++;
    moving.count = 0;
    follow(thing, at(x), [0, 0, 0], [1, 1, 1]);
    seen.push(moving.count);
  }
  expect(seen).toEqual([0, 0, 1, 0]);
  moving.count = 0;
});

test("what stands behind the camera or beside it takes no place from the car before it", () => {
  const camera = lens(0), size = [1, 0.8, 2], places = [[0, 1, 0]];
  // the camera looks along the road from z = 12. five things stand behind it, and five far to its left on both sides of its plane.
  for (let i = 0; i < 5; i++) places.push([i - 2, 1, 20 + i], [-30 - 3 * i, 1, 12]);
  const things = places.map(() => ({}));
  for (const step of [0, 0.1]) {
    moving.frame++;
    moving.count = 0;
    for (const [i, [x, y, z]] of places.entries()) follow(things[i], new T.Matrix4().makeTranslation(x, y, z - step), [0, 0, 0], size);
  }
  expect(moving.count).toBe(places.length);
  const who = new Float32Array(across * down * most);
  spread(camera, camera, new Float32Array(capacity * rows * 4), who);
  const tile = (x, y) => [...who.slice(most * (y * across + x), most * (y * across + x + 1))];
  const seen = new T.Vector3(0, 1, 0).applyMatrix4(camera.lens);
  expect(tile(Math.floor(seen.x * across), Math.floor(seen.y * down))).toEqual([0, -1, -1, -1]);
  // on the right side of the road nothing moves.
  expect(tile(across - 1, down >> 1)).toEqual([-1, -1, -1, -1]);
  moving.count = 0;
});

test("a box around the camera shows everywhere", () => {
  const camera = lens(0), thing = {}, who = new Float32Array(across * down * most);
  for (const z of [12, 12.1]) {
    moving.frame++;
    moving.count = 0;
    follow(thing, new T.Matrix4().makeTranslation(0, 3, z), [0, 0, 0], [1, 1, 2.6]);
  }
  expect(spread(camera, camera, new Float32Array(capacity * rows * 4), who)).toBe(true);
  for (let i = 0; i < across * down; i++) expect(who[most * i]).toBe(0);
  moving.count = 0;
});

test("a tile knows the things that it has shown in the last picture, and the dark road around a car but not around a person", () => {
  const camera = lens(0), tiles = (from, to, size) => {
    const thing = {}, who = new Float32Array(across * down * most);
    for (const x of [from, to]) {
      moving.frame++;
      moving.count = 0;
      follow(thing, new T.Matrix4().makeTranslation(x, 1, 0), [0, 0, 0], size);
    }
    spread(camera, camera, new Float32Array(capacity * rows * 4), who);
    moving.count = 0;
    return (x) => {
      const seen = new T.Vector3(x, 1, 0).applyMatrix4(camera.lens);
      return who[most * (Math.floor(seen.y * down) * across + Math.floor(seen.x * across))];
    };
  };
  const car = tiles(-5, 4, [1, 0.8, 1]), person = tiles(-5, 4, [0.3, 0.9, 0.3]);
  for (const at of [car, person]) for (const x of [-5, 4]) expect(at(x)).toBe(0);
  expect(car(5.9)).toBe(0);
  expect(person(5.9)).toBe(-1);
});
