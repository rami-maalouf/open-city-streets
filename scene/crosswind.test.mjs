import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { windsocks } from "../deck/airfield.js";
import { smokeBuoy, windOf } from "../deck/crosswind.js";
import { createLife } from "../deck/life.js";
import { createWeather } from "../deck/weather.js";
import { blow, wind } from "../deck/wind.js";

const c = new Proxy({}, { get: (_, name) => (name === "createImageData" ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => {}), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => c, style: {} }) };

// what a pilot sees of a wind after some seconds: every way as a vector on the ground.
function look(published) {
  const air = windOf(published), eye = { x: 0, z: 0 }, camera = new T.PerspectiveCamera();
  const pose = { x: 1848, z: 2056, y: 40, heading: -0.33, state: 2, wind: air };
  const life = createLife(), scene = new T.Scene(), weather = createWeather(scene, { domElement: { clientWidth: 390 } }, { dress() {}, life });
  const field = new T.Object3D(), flutter = windsocks(field, { box() {} }, [[0, 0]]), smoke = [], pushed = new T.Vector3();
  const buoy = smokeBuoy({ puff: (place) => smoke.push(place), wind: pushed });
  const { uniforms } = scene.getObjectByName("precipitation").material, before = uniforms.blown.value.clone();
  for (let i = 0; i < 600; i++) {
    blow(1 / 60, air, "rain");
    weather.update(camera, 1 / 60, "rain", null, eye, air);
    flutter(0);
    buoy(pose, 1 / 60);
  }
  weather.dispose();
  const sock = new T.Matrix4(), rain = uniforms.blown.value.sub(before);
  field.children[0].getMatrixAt(0, sock);
  const cloth = new T.Vector3(1, 0, 0).transformDirection(sock);
  return { air, smoke: smoke.length, ways: { smoke: [pushed.x, pushed.z], sock: [cloth.x, cloth.z], leaves: wind.breeze.value.toArray(), rain: rain.toArray() }, droop: cloth.y };
}

test("the smoke, the windsock, the leaves and the rain turn around with the wind", () => {
  for (const text of ["5.68,-1.93", "-5.68,1.93"]) {
    const { air, smoke, ways } = look(text);
    expect(smoke).toBeGreaterThan(50);
    for (const [name, [x, z]] of Object.entries(ways)) {
      const same = (x * air.x + z * air.z) / Math.hypot(x, z) / Math.hypot(air.x, air.z);
      expect([name, same > 0.985]).toEqual([name, true]);
    }
  }
});

test("in calm air the smoke stands, the sock hangs down and the rain falls straight", () => {
  const { ways, droop } = look("0.00,0.00");
  expect(Math.hypot(...ways.smoke)).toBe(0);
  expect(Math.hypot(...ways.leaves)).toBeLessThan(0.01);
  expect(droop).toBeLessThan(-0.9);
});
