import { expect, test } from "bun:test";
import { placeShown } from "../deck/placing.js";
import { Group, Mesh, Object3D, PerspectiveCamera, Scene } from "../deck/three.js";

const { updateMatrixWorld } = Object3D.prototype;
function street() {
  const scene = new Scene(), still = new Mesh(), car = new Group(), wheel = new Mesh(), cabin = new Group(), lever = new Mesh(), camera = new PerspectiveCamera();
  still.matrixAutoUpdate = false;
  car.add(wheel, cabin, camera);
  cabin.add(lever);
  wheel.position.set(1, 0, 2);
  lever.rotation.x = 0.4;
  scene.add(still, car);
  placeShown(scene);
  return { scene, still, car, wheel, cabin, lever, camera };
}
// three.js answers for the same scene.
function right(scene, ...things) {
  const seen = things.map((thing) => [...thing.matrixWorld.elements]);
  updateMatrixWorld.call(scene, true);
  things.forEach((thing, i) => expect(seen[i]).toEqual([...thing.matrixWorld.elements]));
}

test("what shows stands where three.js puts it, also a camera inside a car", () => {
  const { scene, still, car, wheel, cabin, lever, camera } = street();
  car.position.set(5, 0, -3);
  car.rotation.y = 0.7;
  scene.updateMatrixWorld();
  expect(camera.matrixWorldInverse.elements[12]).not.toBe(0);
  right(scene, still, car, wheel, cabin, lever, camera);
});

test("a hidden thing waits, and stands right in the first picture that shows it", () => {
  const { scene, car, cabin, lever } = street();
  scene.updateMatrixWorld();
  const before = [...lever.matrixWorld.elements];
  cabin.visible = false;
  car.position.x = 40;
  scene.updateMatrixWorld();
  expect([...lever.matrixWorld.elements]).toEqual(before);
  // the lever itself has not moved, and neither has the cabin.
  cabin.matrixAutoUpdate = lever.matrixAutoUpdate = false;
  car.matrixAutoUpdate = false;
  cabin.visible = true;
  scene.updateMatrixWorld();
  right(scene, cabin, lever);
});
