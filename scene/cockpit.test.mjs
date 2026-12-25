import { test, expect } from "bun:test";
import * as T from "../deck/three.js";
import { bounds, createCockpit } from "../deck/cockpit.js";
import { moving } from "../deck/motion.js";
import { bonnet, driverHood } from "../deck/parking.js";

// capture display output without a browser. all layout and ray tests use the
// actual meshes, including the steering rim, mirror housings and trim.
function canvas() {
  const gradient = () => ({ addColorStop() {} });
  const labels = [];
  const result = { labels, getContext: () => ctx };
  const ctx = {
    canvas: result,
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    fillText: (text) => labels.push(String(text)),
    moveTo() {},
    lineTo() {},
    arc() {},
    rotate() {},
    translate() {},
    transform() {},
    beginPath() {},
    fill() {},
    stroke() {},
    fillRect() {},
    save() {},
    restore() {},
    drawImage() {},
    putImageData() {},
  };
  return result;
}

function fixture() {
  const camera = new T.PerspectiveCamera(65, 16 / 9, 0.15, 1900);
  const atlas = {
    width: 206,
    height: 127,
    closest: () => ({ querySelector: () => ({ textContent: "Bremner Blvd" }) }),
  };
  const scene = new T.Scene();
  const previous = globalThis.document;
  const mirror = new T.CanvasTexture(canvas());
  let cockpit;
  try {
    globalThis.document = { createElement: canvas };
    cockpit = createCockpit(scene, camera, atlas, mirror);
  } finally {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  }
  const { root } = cockpit;
  function update(extra, hour = 15) {
    const pose = {
      carHeading: -0.48,
      roadPitch: 0.071,
      speed: 25,
      gear: 3,
      rpm: 4100,
      steering: 0,
      lean: { y: 0, nod: 0, sway: 0 },
      ...extra,
    };
    camera.position.set(-212.86, 14.25, -566.8);
    camera.rotation.set(pose.roadPitch - 0.055, -pose.carHeading, 0, "YXZ");
    camera.updateMatrixWorld();
    cockpit.update(pose, hour);
    scene.updateMatrixWorld();
  }
  return { camera, cockpit, mirror, root, update };
}

test("road, gauges and map are visible from the driver's eye on a ramp", () => {
  const { root, camera, mirror, update } = fixture();
  update();
  const ray = new T.Raycaster();
  function hit(x, y) {
    ray.setFromCamera(new T.Vector2(2 * x - 1, 1 - 2 * y), camera);
    return ray.intersectObject(root, true)[0];
  }
  expect(hit(0.5, 0.5)).toBeUndefined();
  expect(hit(0.5, 0.8).object.material.name).toBe("instrument-cluster");
  expect(hit(0.73, 0.8).object.material.name).toBe("centre-display");
  expect(hit(0.72, 0.2).object.material.map).toBe(mirror);
  expect(hit(0.69, 0.2).uv.x).toBeGreaterThan(hit(0.76, 0.2).uv.x);
  expect(hit(0.07, 0.64).uv.x).toBeGreaterThan(0.5);
  camera.aspect = 390 / 844;
  camera.fov = 76;
  camera.updateProjectionMatrix();
  expect(hit(0.5, 0.5)).toBeUndefined();
  expect(hit(0.5, 0.75).object.material.name).toBe("instrument-cluster");
});

test("the picture knows how the whole cabin shakes before the eye", () => {
  const { root, update } = fixture(), [middle, half] = bounds.map((v) => new T.Vector3(...v));
  const counts = [0, 0.01].map((y) => {
    moving.frame++;
    moving.count = 0;
    update({ lean: { y, nod: 0.4 * y, sway: 0 } });
    return moving.count;
  });
  expect(counts).toEqual([0, 1]);
  const { own, now, before } = moving.things[0];
  expect(own).toBe(true);
  // in every fourth place are the numbers of the middle of the box, first in this picture and then in the last one.
  const [spot, stood] = [now, before].map((matrix) => middle.clone().applyMatrix4(matrix));
  for (const [k, { x, y, z }] of [spot, stood].entries())
    for (const [i, v] of [x, y, z].entries()) expect(moving.boxes[12 * k + 4 * i + 3]).toBeCloseTo(v, 3);
  expect(spot.y - stood.y).toBeGreaterThan(0.008);
  // the box holds each part of the cabin in every car, but not much more, because that would be a piece of the street.
  const box = new T.Box3(middle.clone().sub(half), middle.clone().add(half)), part = new T.Box3();
  for (const vehicle of ["sedan", "gt", "trail", "track"]) {
    update({ vehicle, steering: 0.6 });
    const whole = new T.Box3(), metres = root.matrixWorld.clone().invert().premultiply(new T.Matrix4().makeScale(0.001, 0.001, 0.001));
    root.traverse(({ geometry, matrixWorld }) => {
      if (!geometry) return;
      geometry.computeBoundingBox();
      whole.union(part.copy(geometry.boundingBox).applyMatrix4(matrixWorld.clone().premultiply(metres)));
    });
    expect(box.containsBox(whole)).toBe(true);
    expect(Math.max(...box.getSize(new T.Vector3()).sub(whole.getSize(new T.Vector3())).toArray())).toBeLessThan(0.12);
  }
  moving.count = 0;
  // the bonnet shows without the cabin when a wall pushes the camera into the car.
  const { geometry } = driverHood(), [centre, side] = bonnet.map((v) => new T.Vector3(...v));
  geometry.computeBoundingBox();
  expect(new T.Box3(centre.clone().sub(side), centre.clone().add(side)).containsBox(geometry.boundingBox)).toBe(true);
});

test("instruments follow speed, gear and steering, dim at night and switch out stale GPS in replay", () => {
  const { cockpit, root, update } = fixture();
  const cluster = root.children.find((mesh) => mesh.material?.name === "instrument-cluster").material;
  const gps = root.children.find((mesh) => mesh.material?.name === "centre-display").material;
  const wheel = root.getObjectByName("steering-rim");
  expect(root.visible).toBeFalse();
  update({ steering: 1 });
  expect(wheel.rotation.z).toBeLessThan(0);
  expect(cluster.map.image.labels).toEqual(["M3", "90", "D3"]);
  expect(gps.map.image.labels).toContain("Bremner Blvd");
  const version = cluster.map.version;
  update({ steering: -1 });
  expect(cluster.map.version).toBe(version);
  expect(wheel.rotation.z).toBeGreaterThan(0);
  update({ vehicle: "trail" });
  expect(cluster.map.image.labels.slice(-3)).toEqual(["AMG G 63", "90", "D3"]);
  update({ vehicle: "trail", character: "test" });
  expect(cluster.map.image.labels.slice(-3)).toEqual(["TEST", "90", "D3"]);
  update({ vehicle: "gt", speed: -5, gear: -1, replay: true }, 23);
  expect(cluster.map.image.labels.slice(-3)).toEqual(["911 GT3", "18", "R"]);
  expect(gps.map.image.labels).toContain("Event replay");
  expect(cluster.color.r).toBeLessThan(1);
  update({ indoor: true });
  expect(gps.map.image.labels).toContain("Parking");
  cockpit.hide();
  expect(root.visible).toBeFalse();
});
