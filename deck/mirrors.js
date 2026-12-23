import * as T from "./three.js";
import { createCockpit } from "./cockpit.js";
import { windshield } from "./windshield.js";

// a single rear-facing render feeds all three mirrors. keep it out of the
// normal chase/flight render path.
export function driverView(scene, camera, renderer, view) {
  let target,
    rear,
    cabin,
    glass,
    elapsed = 1;
  function hide() {
    if (view.hasAttribute("data-cabin")) delete view.dataset.cabin;
    cabin?.hide();
    glass?.hide();
    elapsed = 1;
  }
  // the cabin stays hidden until the first update. its shaders can compile before that.
  function prepare() {
    if (!cabin) {
      target = new T.WebGLRenderTarget(576, 160, { samples: 4 });
      // draw the mirrors with the shaders of the main view. three makes a second set
      // for a plain target, and compiling the city again stops the game for seconds.
      // the image is then ready for the screen, so keep its bytes as they are.
      target.isXRRenderTarget = true;
      target.texture.colorSpace = T.SRGBColorSpace;
      target.texture.internalFormat = "RGBA8";
      rear = new T.PerspectiveCamera(34, 3.6, 0.35, 285);
      cabin = createCockpit(scene, camera, view.querySelector(".atlas canvas"), target.texture);
    }
    return cabin.root;
  }
  function update(pose, hour, weather, dt) {
    prepare();
    if (!view.hasAttribute("data-cabin")) view.dataset.cabin = "true";
    elapsed += dt;
    const indoor = view.parentNode.dataset.room === "garage";
    const { carHeading: yaw, carX, carZ } = pose;
    const nose = pose.roadPitch || 0;
    if (elapsed >= 1 / 18) {
      elapsed = 0;
      rear.position.set(
        carX - 1.7 * Math.sin(yaw),
        camera.position.y - 0.06 - 1.7 * nose,
        carZ + 1.7 * Math.cos(yaw),
      );
      rear.rotation.set(-0.052 - nose, Math.PI - yaw, 0, "YXZ");
      cabin.hide();
      glass?.hide();
      const previous = renderer.getRenderTarget();
      const shadows = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, rear);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.shadowMap.needsUpdate = shadows;
      }
    }
    cabin.update({ ...pose, indoor }, hour);
    if (!indoor && (weather === "rain" || weather === "snow")) {
      glass ??= windshield(scene);
      glass.update(camera, pose, dt, weather);
    } else glass?.hide();
  }
  return {
    prepare,
    update,
    hide,
    dispose() {
      target?.dispose();
    },
  };
}
