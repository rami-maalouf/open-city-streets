import { afterAll, beforeAll, expect, test } from "bun:test";
import { parkCars } from "../deck/parking.js";
import * as T from "../deck/three.js";
import { openLife } from "./pack/life.mjs";

// a canvas that takes every stroke and keeps none.
const before = globalThis.document, pen = new Proxy({}, { get: () => () => {}, set: () => true });
beforeAll(() => (globalThis.document = { createElement: () => ({ getContext: () => pen }) }));
afterAll(() => (before === undefined ? delete globalThis.document : (globalThis.document = before)));

function body() {
  const chassis = new T.Object3D(), car = new T.Mesh(new T.BoxGeometry(2, 1.4, 5), new T.MeshStandardMaterial());
  chassis.name = "Chassis";
  chassis.userData.plate = [0, 0.7, -2.4];
  new T.Group().add(chassis, car);
  return car;
}
function lot(parking) {
  const scene = new T.Scene(), life = openLife({ district: {}, planted: { parking } });
  const cars = parkCars(scene, life, [body(), body()]), [one, far, two, farTwo, shade, signs] = scene.getObjectByName("parked-cars").children;
  const camera = new T.PerspectiveCamera(50, 1.6, 0.1, 2000);
  camera.position.set(0, 2, 0);
  life.work(Infinity);
  const place = new T.Matrix4();
  // where the cars of both bodies stand that the card draws.
  const shown = (bodies = [one, far, two, farTwo]) => bodies.flatMap((mesh) => Array.from({ length: mesh.visible ? mesh.count : 0 }, (_, i) => {
    mesh.getMatrixAt(i, place);
    return [place.elements[12], place.elements[14]].map(Math.round).join();
  })).sort();
  return { cars, life, camera, one, far, two, farTwo, shade, signs, shown };
}

test("the card gets only the parked cars in view, and nothing new while those stay the same", () => {
  const { cars, camera, one, shade, signs, shown } = lot([[0, -20, 0], [6, -30, 0], [0, 25, 0]]);
  cars.follow(camera);
  expect(shown()).toEqual(["0,-20", "6,-30"]);
  expect([shade.count, signs.geometry.drawRange.count]).toEqual([2, 12]);
  const { version } = one.instanceMatrix;
  camera.position.x = 0.3;
  cars.follow(camera);
  expect(one.instanceMatrix.version).toBe(version);
  camera.rotation.y = Math.PI;
  cars.follow(camera);
  expect(shown()).toEqual(["0,25"]);
});

test("a car in the distance has the simple body, and a full lot shows its nearest cars", () => {
  const { cars, camera, one, far, two, farTwo, shown } = lot([[0, -20, 0], [6, -30, 0], [3, -100, 0], [0, -900, 0]]);
  cars.follow(camera);
  expect([shown([one, two]), shown([far, farTwo])]).toEqual([["0,-20", "6,-30"], ["3,-100"]]);
  const many = lot(Array.from({ length: 900 }, (_, i) => [((i * 7) % 30) - 15, -12 - i / 3, 0]));
  many.cars.follow(many.camera);
  const down = many.shown().map((at) => -at.split(",")[1]);
  expect(down.length).toBe(420);
  expect(Math.max(...down)).toBeLessThan(160);
  expect(many.shown([many.one, many.two]).every((at) => -at.split(",")[1] < 56)).toBe(true);
});

test("a car that a crash moved is drawn where it came to rest, and so are its discs and its plate", () => {
  const { cars, life, camera, signs, shown } = lot([[0, -20, 0]]);
  cars.follow(camera);
  const plate = () => [0, 1, 2].map((k) => signs.geometry.attributes.position.array[k]);
  const [x, y, z] = plate();
  cars.sync("0,4,-22,0");
  cars.follow(camera);
  expect(shown()).toEqual(["4,-22"]);
  expect(cars.circles.map(([x]) => x)).toEqual([4, 4, 4]);
  plate().forEach((n, k) => expect(n - [x, y, z][k]).toBeCloseTo([4, 0, -2][k], 4));
  expect(cars.bay(0)).toEqual([0, -20]);
  // the street behind the player leaves the memory.
  for (const cell of life.over(-600, -600, 600, 600)) life.remove(cell.x, cell.z);
  life.work(Infinity);
  cars.follow(camera);
  expect([shown(), cars.circles]).toEqual([[], []]);
});
