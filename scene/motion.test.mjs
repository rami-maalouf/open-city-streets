import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { light } from "../deck/air.js";
import { across, capacity, down, follow, most, moving, nobody, rows, spread } from "../deck/motion.js";
import { createPicture } from "../deck/picture.js";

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

// the tiles of a picture, and what one of them knows at a place on the screen: each box, whether the road around it is
// dark because of it, and whether it has just been bent. before asks for the last picture.
function tiles(now, past = now) {
  const rides = new Float32Array(capacity * rows * 4), who = new Uint16Array(2 * across * down * most);
  const nearest = spread(now, past, rides, who);
  const at = ({ x, y }, before = false) => {
    const tile = ((before ? down : 0) + Math.floor(y * down)) * across + Math.floor(x * across);
    return [...who.slice(tile * most, tile * most + most)].filter((code) => code !== nobody).map((code) => ({ box: code >> 2, dark: !!(code & 1), bent: !!(code & 2) }));
  };
  return { rides, nearest, at };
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
  const { rides, nearest, at } = tiles(now, past);
  expect(nearest).toBe(2);
  for (const [i, thing] of things.entries()) {
    const point = [0.7, 0.4, 1.8], seen = new T.Vector3(...point).applyMatrix4(thing.now).applyMatrix4(now.lens);
    const should = new T.Vector3(...point).applyMatrix4(thing.before).applyMatrix4(past.lens);
    const row = (k, { x, y, z } = seen) => [x, y, z, 1].reduce((sum, v, c) => sum + v * rides[4 * (rows * i + k) + c], 0);
    expect(row(3) / row(5)).toBeCloseTo(should.x, 4);
    expect(row(4) / row(5)).toBeCloseTo(should.y, 4);
    expect(at(seen).map(({ box }) => box)).toContain(i);
    expect(at(should, true).map(({ box }) => box)).toContain(i);
    // the point lies inside the box and a place far behind it does not.
    const w = seen.x * now.inverse.elements[3] + seen.y * now.inverse.elements[7] + seen.z * now.inverse.elements[11] + now.inverse.elements[15];
    for (const k of [0, 1, 2]) expect(Math.abs(row(k) / w)).toBeCloseTo(Math.abs(point[k]) / size[k], 3);
    // the same place of the thing in the last picture lay at the same place of the box that was there then.
    const { elements: e } = past.inverse, deep = should.x * e[3] + should.y * e[7] + should.z * e[11] + e[15];
    for (const k of [0, 1, 2]) expect(row(6 + k, should) / deep).toBeCloseTo(row(k) / w, 3);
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

test("a hidden thing has no box, and begins without a past when it shows again", () => {
  const car = { visible: true }, at = (x) => new T.Matrix4().makeTranslation(x, 0, 0), seen = [];
  for (const [x, visible] of [[1, true], [2, true], [3, false], [4, false], [9, true], [10, true]]) {
    moving.frame++;
    moving.count = 0;
    car.visible = visible;
    follow(car, at(x), [0, 0, 0], [1, 1, 2]);
    // the step since the last picture.
    seen.push(moving.count && moving.boxes[3] - moving.boxes[15]);
  }
  expect(seen).toEqual([0, 1, 0, 0, 0, 1]);
  moving.count = 0;
});

test("a car that the game takes away stays in the last picture for one frame, at a place where nothing is now", () => {
  const own = {}, other = {}, view = lens(0), size = [1, 0.8, 2], spot = new T.Vector3(0.4, 1.2, 4).applyMatrix4(view.lens), seen = [];
  const start = (z) => {
    moving.frame++;
    moving.count = 0;
    follow(own, new T.Matrix4().makeTranslation(0, 1, -0.1 * z), [0, 0, 0], size);
  };
  for (let i = 0; i < 6; i++) {
    start(i);
    // the other car stands between the eye and the own car, and in the fourth frame it is gone.
    if (i < 3) follow(other, new T.Matrix4().makeTranslation(0, 1, 5 - 0.1 * i), [0, 0, 0], size);
    const { rides, at } = tiles(view), before = at(spot, true), gone = before.find(({ box }) => box >= moving.count);
    seen.push([at(spot).length, before.length, !!gone]);
    if (!gone) continue;
    const row = (k) => [spot.x, spot.y, spot.z, 1].reduce((sum, v, c) => sum + v * rides[4 * (rows * gone.box + k) + c], 0);
    expect(Math.abs(row(3) / row(5) - spot.x)).toBeGreaterThan(1);
    const { elements: e } = view.inverse, deep = spot.x * e[3] + spot.y * e[7] + spot.z * e[11] + e[15];
    for (const k of [6, 7, 8]) expect(Math.abs(row(k) / deep)).toBeLessThan(1);
  }
  expect(seen).toEqual([[0, 0, false], [2, 2, false], [2, 2, false], [1, 2, true], [1, 1, false], [1, 1, false]]);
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
  const { at } = tiles(camera), seen = new T.Vector3(0, 1, 0).applyMatrix4(camera.lens);
  for (const before of [false, true]) {
    expect(at(seen, before)).toEqual([{ box: 0, dark: true, bent: false }]);
    // on the right side of the road nothing moves.
    expect(at({ x: 0.99, y: 0.5 }, before)).toEqual([]);
  }
  moving.count = 0;
});

test("a box around the camera shows everywhere", () => {
  const camera = lens(0), thing = {};
  for (const z of [12, 12.1]) {
    moving.frame++;
    moving.count = 0;
    follow(thing, new T.Matrix4().makeTranslation(0, 3, z), [0, 0, 0], [1, 1, 2.6]);
  }
  const { nearest, at } = tiles(camera);
  expect(nearest).toBe(0);
  for (let y = 0.5 / down; y < 1; y += 1 / down) for (let x = 0.5 / across; x < 1; x += 1 / across) for (const before of [false, true]) expect(at({ x, y }, before)[0].box).toBe(0);
  moving.count = 0;
});

test("the tiles know where a thing is and where it was, and the dark road around a near car but not around a person", () => {
  const camera = lens(0), drive = (from, to, size, z = 0, bent = false) => {
    const thing = {};
    for (const x of [from, to]) {
      moving.frame++;
      moving.count = 0;
      follow(thing, new T.Matrix4().makeTranslation(x, 1, z), [0, 0, 0], size, bent);
    }
    const { at } = tiles(camera);
    moving.count = 0;
    return (x, before, y = 1) => at(new T.Vector3(x, y, z).applyMatrix4(camera.lens), before);
  };
  const car = [1, 0.8, 1.6], person = [0.3, 0.9, 0.3];
  for (const size of [car, person]) {
    const at = drive(-5, 4, size), one = [{ box: 0, dark: size === car, bent: false }];
    expect(at(4, false)).toEqual(one);
    expect(at(-5, true)).toEqual(one);
    expect(at(-5, false)).toEqual([]);
    expect(at(4, true)).toEqual([]);
    // beside it on the road.
    expect(at(5.6, false, 0.2)).toEqual(size === car ? one : []);
  }
  // nobody sees how the darkness of a far car moves.
  expect(drive(-5, 4, car, -30)(4, false)).toEqual([{ box: 0, dark: false, bent: false }]);
  // a thing that has been bent is in the list even when it stands.
  expect(drive(4, 4, car, 0, true)(4, false)).toEqual([{ box: 0, dark: true, bent: true }]);
});

test("a body that leans on its springs moves whole, but the road behind it stays out of its box", () => {
  const camera = lens(0), size = [1, 0.8, 2], car = {}, lean = (angle) => new T.Matrix4().makeRotationX(angle);
  const places = [0.2, 0].map((z) => new T.Matrix4().makeTranslation(0, 0, z)), bodies = [places[0].clone().multiply(lean(0.01)), places[1].clone().multiply(lean(0.06))];
  for (const [i, body] of bodies.entries()) {
    moving.frame++;
    moving.count = 0;
    follow(car, body, [0, 0.85, 0], size, false, places[i]);
  }
  const { rides } = tiles(camera);
  moving.count = 0;
  const { elements: e } = camera.inverse;
  const at = (point, k) => [0, 1, 2].map((r) => [point.x, point.y, point.z, 1].reduce((sum, v, c) => sum + v * rides[4 * (k + r) + c], 0));
  const inside = (point) => at(point, 0).map((v) => v / (point.x * e[3] + point.y * e[7] + point.z * e[11] + e[15]));
  // a letter on its back.
  const letter = [0.3, 0.7, 1.9], seen = new T.Vector3(...letter).applyMatrix4(bodies[1]).applyMatrix4(camera.lens);
  const [x, y, w] = at(seen, 3), should = new T.Vector3(...letter).applyMatrix4(bodies[0]).applyMatrix4(camera.lens);
  expect(x / w).toBeCloseTo(should.x, 5);
  expect(y / w).toBeCloseTo(should.y, 5);
  expect(Math.max(...inside(seen).map(Math.abs))).toBeLessThan(1);
  // the back has sunk by twelve centimetres, and the road is five below the box.
  expect(inside(new T.Vector3(0.3, 0, 1.9).applyMatrix4(camera.lens))[1]).toBeLessThan(-1);
});

test("a place in the box of a car and in the wide box of somebody who has fallen is a part of the car", () => {
  const camera = lens(0), car = [1, 0.8, 2], fallen = [1.1, 0.9, 1.1], things = [{}, {}];
  for (const step of [0, 0.1]) {
    moving.frame++;
    moving.count = 0;
    // the person lies nearer to the camera than the middle of the car, and comes first.
    for (const [i, [x, z, size]] of [[1, 2.5, fallen], [0, 0, car]].entries()) follow(things[i], new T.Matrix4().makeTranslation(x, 1, z - step), [0, 0, 0], size);
  }
  const { nearest, at } = tiles(camera);
  expect(nearest).toBe(0);
  for (const before of [false, true]) expect(at(new T.Vector3(0.6, 1, 1.8).applyMatrix4(camera.lens), before)).toEqual([{ box: 1, dark: true, bent: false }, { box: 0, dark: false, bent: false }]);
  moving.count = 0;
});

test("the own car comes before every other box, also before a nearer car that touches it", () => {
  const camera = lens(0), size = [1, 0.8, 2], things = [{}, {}], spot = new T.Vector3(0.6, 1, 1.95).applyMatrix4(camera.lens);
  const order = (own) => {
    things[1].userData = { own };
    for (const step of [0, 0.1]) {
      moving.frame++;
      moving.count = 0;
      // the other car stands behind the own one, nearer to the camera.
      for (const [i, z] of [3.9, 0].entries()) follow(things[i], new T.Matrix4().makeTranslation(0, 1, z - step), [0, 0, 0], size);
    }
    const { nearest, at } = tiles(camera);
    moving.count = 0;
    return [nearest, ...[false, true].map((before) => at(spot, before).map(({ box }) => box))];
  };
  expect(order(false)).toEqual([0, [0, 1], [0, 1]]);
  expect(order(true)).toEqual([1, [1, 0], [1, 0]]);
});

test("a picture that gets ready before anything has moved goes on, and tells a wet road how far the cars came since its last copy", () => {
  // the tests before this one have moved things.
  moving.things.length = 0;
  const nothing = () => {}, renderer = { domElement: { width: 64, height: 36 }, setRenderTarget: nothing, setClearColor: nothing, clear: nothing, render: nothing };
  const picture = createPicture(renderer), scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 2000), own = { userData: { own: true } }, other = {}, went = [];
  picture.prepare((_, draw) => draw());
  picture.draw(scene, camera);
  camera.position.set(0, 3, 12);
  for (let i = 0; i < 6; i++) {
    const at = (x, z) => new T.Matrix4().makeTranslation(x, 0, z), size = [[0, 1, 0], [1, 1, 2.5]];
    follow(other, at(3, -2 * i), ...size);
    follow(own, at(0, -i), ...size);
    picture.draw(scene, camera);
    went.push([light.ownStep.value.z, light.carSteps.value[0].z]);
    expect(light.carPlaces.value[0].toArray()).toEqual(i ? [3, 0, -2 * i] : [1e6, 1e6, 1e6]);
    expect(moving.count).toBe(0);
  }
  // the copy is one picture old, and two in every second frame. the cars start in the second one here.
  expect(went).toEqual([[0, 0], [-1, -2], [-1, -2], [-2, -4], [-1, -2], [-2, -4]]);
  // the cabin around the driver moves too, but the road shows no mirror image of it.
  const cabin = { userData: { own: true } };
  for (let i = 0; i < 3; i++) {
    follow(cabin, new T.Matrix4().makeTranslation(0, 1, -i), [0, 0, 0], [1, 0.7, 1.3]);
    picture.draw(scene, camera);
    expect(light.ownStep.value.length()).toBe(0);
    expect(light.carPlaces.value[0].x).toBe(1e6);
  }
});

test("a cut of the camera starts a fresh picture, but a fast drive, a slow moment and a quick look around do not", () => {
  moving.things.length = 0;
  let cleared = 0;
  const nothing = () => {}, renderer = { domElement: { width: 64, height: 36 }, setRenderTarget: nothing, setClearColor: nothing, clear: () => cleared++, render: nothing };
  const picture = createPicture(renderer), scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  const fresh = (x, z, turn) => {
    cleared = 0;
    camera.position.set(x, 2, z);
    camera.rotation.y = turn;
    picture.draw(scene, camera);
    return cleared > 0;
  };
  expect(fresh(0, 0, 0)).toBe(true);
  // from standing to 250 km/h, with one picture that takes three times as long.
  const steps = [0, 0.4, 0.8, 1.16, 3.5, 1.16, 1.16];
  let z = 0;
  for (const step of steps) expect(fresh(0, (z -= step), 0)).toBe(false);
  // half a second for half a turn.
  for (let i = 1; i <= 30; i++) expect(fresh(0, (z -= 1.16), (i * Math.PI) / 30)).toBe(false);
  // from behind the car to the seat of the driver, a look to the other side, and another street.
  expect(fresh(0, (z -= 1.16 + 6), Math.PI)).toBe(true);
  expect(fresh(0, (z -= 1.16), 0)).toBe(true);
  expect(fresh(0, (z -= 1.16), 0)).toBe(false);
  expect(fresh(400, z, 0)).toBe(true);
  expect(fresh(400, z, 0)).toBe(false);
  picture.dispose();
});
