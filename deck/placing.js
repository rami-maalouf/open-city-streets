// where the things of a scene stand in the world, worked out only for those that show.
//
// three.js does this for everything before each picture. but two of three things in a street are hidden: the cabin
// around a driver who looks from outside, the plane, the boat, the empty crowds. and what stands still at the top of
// the scene never moves. a hidden thing gets its place in the first picture that shows it.
import { Object3D } from "./three.js";

const { updateMatrixWorld } = Object3D.prototype;

function place(thing, moved) {
  if (thing.matrixAutoUpdate) thing.updateMatrix();
  if (moved || thing.matrixWorldNeedsUpdate) {
    if (thing.matrixWorldAutoUpdate) {
      if (thing.parent) thing.matrixWorld.multiplyMatrices(thing.parent.matrixWorld, thing.matrix);
      else thing.matrixWorld.copy(thing.matrix);
    }
    thing.matrixWorldNeedsUpdate = false;
    moved = true;
  }
  const { children } = thing;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child.visible) {
      // it has to follow later, also when it has not moved itself.
      if (moved) child.matrixWorldNeedsUpdate = true;
    } else if (child.updateMatrixWorld === updateMatrixWorld) place(child, moved);
    // a camera or a skeleton has more to work out.
    else child.updateMatrixWorld(moved);
  }
}

export function placeShown(scene) {
  scene.matrixAutoUpdate = false;
  scene.updateMatrixWorld = (moved = false) => place(scene, moved);
}
