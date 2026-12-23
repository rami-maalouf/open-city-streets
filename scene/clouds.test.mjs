import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { light } from "../deck/air.js";
import { cloudLayer } from "../deck/clouds.js";
import { createSky } from "../deck/sky.js";
import { place } from "../deck/location.js";

// counts the passes of a renderer without a graphics context.
function recorder() {
  let target = null;
  const seen = { passes: 0, getRenderTarget: () => target, setRenderTarget: (next) => (target = next), render: () => seen.passes++ };
  return seen;
}
function weather(overcast, wetness = 0) {
  light.overcast.value = overcast;
  light.wetness.value = wetness;
}

test("the clouds are painted once, and the mirrored sky follows them without working out a new one", () => {
  const renderer = recorder();
  light.sun.value.set(0.6, 0.7, 0.39).normalize();
  weather(0);
  const sky = createSky(renderer);
  // the warm-up paints the clouds, and then a first sky with them.
  sky.prepare((materials, draw) => draw());
  expect(renderer.passes).toBe(2);
  sky.update();
  expect(renderer.passes).toBe(3);
  const { version } = light.skyTable.value;
  // a sky at rest costs nothing.
  for (let i = 0; i < 100; i++) sky.update();
  expect(renderer.passes).toBe(3);
  light.cloudDrift.value.y += 50;
  sky.update();
  expect(renderer.passes).toBe(3);
  light.cloudDrift.value.y += 50;
  sky.update();
  expect(renderer.passes).toBe(4);
  expect(light.skyTable.value.version).toBe(version);
  expect(renderer.getRenderTarget()).toBeNull();
  sky.dispose();
});

test("a fair day has the clouds of its city, and a closed sky has no sun for them", () => {
  const sky = createSky(recorder());
  weather(0);
  sky.update();
  expect(light.cloudAmount.value).toBeCloseTo(place.clouds ?? 0.56);
  const fair = light.cloudSun.value.g;
  expect(fair).toBeGreaterThan(0.5);
  weather(0.98, 1);
  sky.update();
  expect(light.cloudSun.value.g).toBeLessThan(0.01 * fair);
  expect(light.cloudAmount.value).toBeGreaterThan(0.8);
  weather(0);
  sky.update();
  expect(light.cloudSun.value.g).toBeCloseTo(fair);
  sky.dispose();
});

test("the layer hides behind the city, covers the sky and never hides from the camera", () => {
  const layer = cloudLayer();
  expect([layer.material.transparent, layer.material.premultipliedAlpha, layer.material.depthTest, layer.material.depthWrite])
    .toEqual([true, true, true, false]);
  // it comes after the dome, which is drawn with the opaque things, and before every other glass.
  expect(layer.renderOrder).toBeLessThan(0);
  expect(layer.frustumCulled).toBeFalse();
  expect(layer.material.uniforms.cloudDrift).toBe(light.cloudDrift);
  const { index, attributes: { position } } = layer.geometry;
  expect(Math.max(...index.array)).toBe(position.count - 1);
  // the sheet closes around the eye.
  const turns = Array.from({ length: position.count }, (_, i) => position.getX(i));
  expect([Math.min(...turns), Math.max(...turns)]).toEqual([0, Math.fround(Math.PI * 2)]);
  layer.geometry.dispose();
  layer.material.dispose();
});
