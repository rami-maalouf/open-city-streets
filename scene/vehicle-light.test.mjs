import { vehicleFiles } from "../deck/vehicle-options.js";
import { expect, test } from "bun:test";
import { ShaderLib } from "three";
import * as T from "../deck/three.js";
import { carLoader, motor } from "../deck/vector.js";
import { skylineProfile, vehicleReflections } from "../deck/vehicle-reflections.js";
import { vehicleShadow } from "../deck/vehicle-shadow.js";

test("the skyline wraps at north, keeps the highest roof and follows the driver", () => {
  const scene = new T.Scene();
  function wall(x, y, indexed) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute([x, 0, -5, x, 0, 5, x, y, 5, x, y, -5], 3));
    geometry.setIndex([0, 1, 2, 2, 0, 3]);
    scene.add(
      new T.Mesh(indexed ? geometry : geometry.toNonIndexed(), new T.MeshStandardMaterial({ name: "facade" })),
    );
  }
  wall(5, 4, false);
  wall(10, 11, true);
  wall(250, 300, true);
  const { texture, update } = skylineProfile(scene);
  const eye = new T.Vector3();
  update(eye);
  const { data, width } = texture.image;
  for (const i of [0, width - 1]) {
    expect(data[i * 4]).toBeCloseTo(255 / Math.sqrt(2), 0);
    expect(data[i * 4 + 1]).toBe(16);
  }
  expect(data[width * 2]).toBe(0);
  expect(data[4 * Math.round(width / 10)]).toBeGreaterThan(0);
  const version = texture.version;
  update(eye.set(0.1, 0, 0));
  expect(texture.version).toBe(version);
  update(eye.set(20, 0, 0));
  expect(data[0]).toBe(0);
  expect(data[width * 2]).toBeGreaterThan(0);
  update(eye.set(20, 15, 0));
  expect(data.every((v) => v === 0)).toBe(true);
});

test("sunlight, shade and contact follow the actual wheels and roof of each model", async () => {
  const loader = carLoader();
  const world = new T.Scene();
  const sun = new T.DirectionalLight(0xffffff, 4);
  sun.position.set(3, 4, 0);
  world.add(sun);
  for (const name of Object.values(vehicleFiles)) {
    const file = Bun.file(new URL(`../deck/${name}`, import.meta.url));
    const { scene } = await loader.parseAsync(await file.arrayBuffer(), "");
    const model = motor(scene);
    const patch = vehicleShadow(world, model);
    const u = patch.material.uniforms;
    expect(patch.castShadow).toBe(false);
    expect(patch.material.depthWrite).toBe(false);
    expect(u.roof.value).toBeCloseTo(model.body.getObjectByName("Paint").geometry.boundingBox.max.y);
    expect(u.front.value.y).toBe(model.wheels[2].position.z);
    expect(u.rear.value.y).toBe(model.wheels[0].position.z);
    sun.shadow.map = null;
    patch.onBeforeRender();
    expect(u.strength.value).toBe(0);
    sun.shadow.map = { depthTexture: new T.DataTexture() };
    sun.shadow.intensity = 1;
    patch.onBeforeRender();
    expect(u.sunRay.value.x).toBeCloseTo(0.6);
    expect(u.cityDepth.value).toBe(sun.shadow.map.depthTexture);
    const clear = u.strength.value;
    expect(clear).toBeGreaterThan(0);
    sun.shadow.intensity = 0.2;
    patch.onBeforeRender();
    expect(u.strength.value).toBeCloseTo(0.2 * clear);
    patch.userData.indoors = true;
    patch.onBeforeRender();
    expect(u.strength.value).toBe(0);
  }
});

test("reflections preserve the lamp shader, isolate player glass and drop broken lights while parked", async () => {
  const file = Bun.file(new URL("../deck/" + vehicleFiles.gt, import.meta.url));
  const { scene } = await carLoader().parseAsync(await file.arrayBuffer(), "");
  const { body, paint } = motor(scene);
  const shared = body.getObjectByName("Glass").material;
  const lamp = new T.ShaderMaterial({ uniforms: { brightness: { value: 1 } } });
  const lamps = new T.InstancedMesh(new T.PlaneGeometry(), lamp, 2);
  for (const [i, x] of [16, 4].entries()) {
    lamps.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 9, 0));
    lamps.setColorAt(i, new T.Color(0xffcc77));
  }
  const update = vehicleReflections(scene, new T.DataTexture(), { value: 0 }, { value: 0 }, lamps);
  paint.onBeforeCompile = (shader) => (shader.uniforms.lampPool = { value: 1 });
  const position = new T.Vector3();
  update(body, position, false, false);
  const glass = body.getObjectByName("Glass").material;
  expect(glass).not.toBe(shared);
  expect(scene.getObjectByName("Glass").material).toBe(shared);
  const shader = { ...ShaderLib.physical, uniforms: {} };
  paint.onBeforeCompile(shader);
  const u = shader.uniforms;
  expect(u.lampPool.value).toBe(1);
  expect(u.carLamps.value[0].x).toBe(4);
  expect(u.carLampTints.value[1].r).toBe(1);
  lamps.count = 1;
  lamps.instanceMatrix.needsUpdate = true;
  update(body, position, true, false);
  expect(u.carLamps.value[0].x).toBe(16);
  expect(u.carLampTints.value[1].r).toBe(0);
  expect(u.carOvercast.value).toBe(1);
  expect(body.getObjectByName("Glass").material).toBe(glass);
  update(body, position, false, true);
  expect(u.carIndoors.value).toBe(true);
});
