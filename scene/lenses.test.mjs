import { vehicleFiles } from "../deck/vehicle-options.js";
import { expect, test } from "bun:test";
import { playerLenses } from "../deck/lenses.js";
import * as T from "../deck/three.js";
import { carLoader } from "../deck/vector.js";

test("halos follow the actual running lights, suspension and damaged bodywork", async () => {
  const loader = carLoader();
  const car = new T.Object3D();
  const update = playerLenses(car);
  const glow = car.getObjectByName("player-lenses");
  expect(glow.visible).toBe(false);
  expect(glow.count).toBe(4);
  const matrix = new T.Matrix4();
  const position = (index) => {
    glow.getMatrixAt(index, matrix);
    return new T.Vector3().setFromMatrixPosition(matrix);
  };
  for (const name of Object.values(vehicleFiles)) {
    const glb = Bun.file(new URL(`../deck/${name}`, import.meta.url));
    const { scene } = await loader.parseAsync(await glb.arrayBuffer(), "");
    const body = scene.getObjectByName("Chassis");
    update(body, 0.5);
    expect(glow.visible).toBe(true);
    expect(glow.material.uniforms.brightness.value).toBe(0.5);
    for (const [index, label] of [
      [0, "Headlight"],
      [2, "Brakelight"],
    ]) {
      const left = position(index);
      const right = position(index + 1);
      expect(left.z).toBeCloseTo(right.z);
      expect(left.y).toBeCloseTo(right.y);
      expect(left.x).toBeCloseTo(-right.x);
      expect(left.x).toBeLessThan(-0.53);
      const p = body.getObjectByName(label).geometry.attributes.position;
      const nearest = (lamp) => {
        let distance = Infinity;
        for (let i = 0; i < p.count; i++) {
          distance = Math.min(distance, lamp.distanceTo(new T.Vector3().fromBufferAttribute(p, i)));
        }
        return distance;
      };
      expect(nearest(left)).toBeCloseTo(0.02);
      expect(nearest(right)).toBeCloseTo(0.02);
    }
    const version = glow.instanceMatrix.version;
    body.rotation.z = 0.03;
    update(body, 1);
    expect(glow.quaternion.equals(body.quaternion)).toBe(true);
    expect(glow.instanceMatrix.version).toBe(version);
    expect(glow.material.uniforms.brightness.value).toBe(1);
    const back = position(2).z;
    for (const label of ["Headlight", "Brakelight"]) {
      const p = body.getObjectByName(label).geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * 0.95);
      p.needsUpdate = true;
    }
    update(body, 1);
    expect(position(2).z).toBeGreaterThan(back + 0.09);
    update(body, 0);
    expect(glow.visible).toBe(false);
  }
  update(undefined, 1);
  expect(glow.visible).toBe(false);
  expect(car.children).toHaveLength(1);
});
