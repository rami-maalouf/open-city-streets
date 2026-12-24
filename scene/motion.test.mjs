import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { across, capacity, down, follow, most, moving, spread } from "../deck/motion.js";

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
  const rides = new Float32Array(capacity * 24), who = new Float32Array(across * down * most);
  expect(spread(now, past, rides, who)).toBe(true);
  for (const [i, thing] of things.entries()) {
    const point = [0.7, 0.4, 1.8], seen = new T.Vector3(...point).applyMatrix4(thing.now).applyMatrix4(now.lens);
    const should = new T.Vector3(...point).applyMatrix4(thing.before).applyMatrix4(past.lens);
    const row = (k) => [seen.x, seen.y, seen.z, 1].reduce((sum, v, c) => sum + v * rides[24 * i + 4 * k + c], 0);
    expect(row(3) / row(5)).toBeCloseTo(should.x, 4);
    expect(row(4) / row(5)).toBeCloseTo(should.y, 4);
    const tile = Math.floor(seen.y * down) * across + Math.floor(seen.x * across);
    expect([...who.slice(tile * most, tile * most + most)]).toContain(i);
    // the point lies inside the box and a place far behind it does not.
    const w = seen.x * now.inverse.elements[3] + seen.y * now.inverse.elements[7] + seen.z * now.inverse.elements[11] + now.inverse.elements[15];
    for (const k of [0, 1, 2]) expect(Math.abs(row(k) / w)).toBeCloseTo(Math.abs(point[k]) / size[k], 3);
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
