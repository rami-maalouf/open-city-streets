import { expect, test } from "bun:test";
import * as T from "../deck/three.js";
import { carLoader } from "../deck/vector.js";
import { packs } from "../deck/character-packs.js";
import { characters, trafficFiles, vehicleFiles } from "../deck/vehicle-options.js";
import { createVehicle } from "../deck/vehicle.js";
import { moving } from "../deck/motion.js";

// the models contain vertex finishes, so the actual materials load without a dom.
const loader = carLoader();

async function model(path) {
  const file = Bun.file(new URL(`../deck/${path}`, import.meta.url));
  expect(file.size).toBeLessThan(path.startsWith("mobile/") ? 480_000 : 750_000);
  const { scene, parser } = await loader.parseAsync(await file.arrayBuffer(), "");
  expect(parser.json.extensionsRequired).toContain("EXT_meshopt_compression");
  return scene;
}

const panel = (car, name) => car.body.children.find((mesh) => mesh.material?.name === name);
const paint = (car) => panel(car, "Paint");
const plate = (car) => car.body.getObjectByName("driver-plate").material.map;
const front = (car) => car.body.parent.children.find((node) => node.userData.hub && node.position.z > 0);
const drive = (car, appearance, distance = 5) =>
  car.update(
    {
      carX: 0,
      carZ: 0,
      carHeading: 0,
      steering: 0,
      speed: 0,
      slip: 0,
      impact: 0,
      vehicle: "gt",
      paint: "#dc283a",
      ...appearance,
    },
    1 / 60,
    true,
    distance,
  );

for (const dir of ["", "mobile/"]) {
  test(`${dir}garage slots retain their production wheelbases, rooflines and traffic variants`, async () => {
    for (const [id, name, wheelbase, roof] of [
      ["gt", "gt3", 2.457, 1.279],
      ["sedan", "m3", 2.857, 1.433],
      ["trail", "g63", 2.89, 1.969],
    ]) {
      const scene = await model(dir + vehicleFiles[id]);
      const body = scene.getObjectByName("Chassis");
      const { model: type, axles } = body.userData;
      expect(type).toBe(name);
      expect(axles[1] - axles[0]).toBeCloseTo(wheelbase, 3);
      let top = 0;
      body.traverse((part) => {
        if (!part.geometry) return;
        part.geometry.computeBoundingBox();
        top = Math.max(top, part.geometry.boundingBox.max.y);
      });
      expect(top).toBeCloseTo(roof, 2);
      expect(!!scene.getObjectByName("Mesh")).toBe(id !== "gt");
    }
  });

  test(`${dir}driver and seven peers share car meshes but keep independent appearances`, async () => {
    const gt = await model(dir + vehicleFiles.gt);
    const cars = [];
    for (const name of trafficFiles) {
      const mesh = (await model(dir + name)).getObjectByName("Mesh");
      mesh.geometry.computeBoundingBox();
      cars.push(mesh);
    }
    const scene = new T.Scene();
    const previous = globalThis.document;
    globalThis.document = {
      createElement() {
        const ctx = {
          fillRect() {},
          beginPath() {},
          roundRect() {},
          fill() {},
          arc() {},
          scale() {},
          save() {},
          restore() {},
          fillText(text) {
            this.lastText = text;
          },
        };
        return { getContext: () => ctx };
      },
    };
    try {
      const local = createVehicle(scene, cars, undefined, gt);
      const peers = Array.from({ length: 7 }, () =>
        createVehicle(scene, cars, undefined, gt, { remote: true }),
      );
      const [blue, red] = peers;
      drive(local, {});
      const rear = local.body.parent.children.find((node) => node.userData.hub && node.position.z < 0);
      const locked = rear.userData.hub.rotation.x;
      drive(local, { speed: 12, slip: 0.8, brake: 1 });
      expect(rear.userData.hub.rotation.x).toBe(locked);
      expect(front(local).userData.hub.rotation.x).not.toBe(locked);
      drive(local, { speed: 12, carHeading: 0.02, slip: 0.5, throttle: 1 });
      expect(rear.userData.hub.rotation.x).not.toBe(locked);
      expect(local.body.rotation.z).toBeLessThan(0);
      local.reset();
      expect(local.body.rotation.z).toBe(0);
      drive(local, {});
      expect(rear.userData.hub.rotation.x).toBe(0);
      expect(scene.getObjectByName("tyre-mist")).toBeUndefined();
      local.setDriverNumber(1);
      blue.setDriverNumber(846);
      for (const peer of peers) {
        drive(peer, {});
        expect(paint(peer).geometry).toBe(paint(local).geometry);
        expect(paint(peer).material).not.toBe(paint(local).material);
        expect(front(peer).userData.hub.parent).toBe(front(peer));
      }
      // chassis +z faces forward, so the rider's left is +x. leaving the vehicle
      // must empty only that driver's seat, even though the two meshes are shared.
      for (const vehicle of ["gt", "sedan", "trail"]) {
        drive(blue, { vehicle });
        drive(red, { vehicle, walking: true });
        const rider = panel(blue, "Driver");
        expect(rider.visible).toBe(true);
        expect(panel(red, "Driver").visible).toBe(false);
        expect(panel(red, "Driver").geometry).toBe(rider.geometry);
        expect(rider.geometry.boundingBox.min.x).toBeGreaterThan(0);
        drive(blue, { vehicle }, 70);
        expect(rider.visible).toBe(false);
        drive(blue, { vehicle }, 10);
        expect(rider.visible).toBe(true);
      }
      drive(blue, {});
      drive(red, {});
      const bluePlate = plate(blue);
      const stock = plate(red);
      expect(plate(local).image.getContext("2d").lastText).toBe("0001");
      expect(bluePlate.image.getContext("2d").lastText).toBe("0846");
      expect(bluePlate).not.toBe(stock);
      const version = bluePlate.version;
      blue.setDriverNumber(846);
      expect(bluePlate.version).toBe(version);
      const track = { track: true, paint: "#2852db", speed: 6, steering: 0.3, brake: 1 };
      drive(blue, track);
      expect(paint(blue).material.color.getHex()).toBe(0x2852db);
      expect(blue.body.getObjectByName("gt-wing").visible).toBe(true);
      expect(panel(blue, "Brakelight").material.emissiveIntensity).toBe(4);
      expect(front(blue).userData.hub.rotation.x).toBeGreaterThan(0);
      for (const other of [local, red]) {
        expect(paint(other).material.color.getHex()).toBe(0xdc283a);
        expect(other.body.getObjectByName("gt-wing").visible).toBe(false);
        expect(panel(other, "Brakelight").material.emissiveIntensity).toBe(0.65);
        expect(front(other).userData.hub.rotation.x).toBe(0);
      }
      drive(blue, track, 90);
      expect(front(blue).visible).toBe(false);
      expect(front(red).visible).toBe(true);
      expect(paint(blue).visible).toBe(true);
      expect(paint(blue).material.color.getHex()).toBe(0x2852db);
      // a crash costs power, but the car looks the same.
      const intact = (car, vehicle) => {
        const shapes = () => car.body.children.map(({ geometry, position }) => [geometry, ...position.toArray()]);
        drive(car, { vehicle });
        const before = shapes();
        const vertices = [...paint(car).geometry.attributes.position.array];
        drive(car, { vehicle, damage: 1 });
        expect(shapes()).toEqual(before);
        shapes().forEach(([geometry], i) => expect(geometry).toBe(before[i][0]));
        expect([...paint(car).geometry.attributes.position.array]).toEqual(vertices);
      };
      for (const vehicle of ["gt", "sedan", "trail"]) for (const car of [local, blue]) intact(car, vehicle);
      // the picture knows the whole body, also while it leans in a bend with the brakes on. the box ends above the road.
      for (const vehicle of ["gt", "sedan", "trail"]) for (const longitudinal of [-11, 11]) {
        for (let i = 0; i < 40; i++) {
          moving.frame++;
          moving.count = 0;
          drive(local, { vehicle, longitudinal, lateral: 11, carX: 0.1 * i });
        }
        scene.updateMatrixWorld(true);
        const { min, max } = new T.Box3().setFromObject(local.body, true);
        expect([moving.count, moving.things[0].own]).toEqual([1, false]);
        for (const [i, axis] of ["x", "y", "z"].entries()) {
          const half = Math.abs(moving.boxes[5 * i]), centre = moving.boxes[4 * i + 3];
          expect(centre + half).toBeGreaterThan(max[axis]);
          if (axis !== "y") expect(centre - half).toBeLessThan(min[axis]);
          else expect(centre - half).toBeGreaterThan(0.04);
        }
      }
      moving.count = 0;
      drive(local, {});
      for (const vehicle of ["sedan", "trail"]) {
        drive(red, { vehicle });
        drive(blue, { vehicle, paint: "#2852db" });
        expect(plate(blue)).toBe(bluePlate);
        expect(plate(red)).toBe(stock);
        const shell = paint(blue);
        expect(shell.geometry).toBe(paint(red).geometry);
        expect(shell.material.color.getHex()).toBe(0x2852db);
        expect(paint(red).material.color.getHex()).toBe(0xdc283a);
        expect(shell.geometry.index.count / 3).toBeLessThan(dir ? 8500 : 17000);
        expect(panel(blue, "Glass").material).toBe(panel(red, "Glass").material);
        expect(panel(blue, "Brakelight").material).not.toBe(panel(red, "Brakelight").material);
        expect(front(blue).children.some((m) => m.material?.name === "Calliper")).toBe(true);
        expect(shell.material).not.toBe(paint(red).material);
      }
      blue.reset();
      // when the same slot is reused, refresh every model without allocating a new texture.
      blue.setDriverNumber(10001);
      expect(bluePlate.image.getContext("2d").lastText).toBe("10001");
      expect(plate(local).image.getContext("2d").lastText).toBe("0001");
      drive(blue, {});
      expect(plate(blue)).toBe(bluePlate);
      blue.setDriverNumber(undefined);
      expect(plate(blue)).toBe(stock);
      expect(front(blue).visible).toBe(true);
      expect(paint(blue).material.color.getHex()).toBe(0xdc283a);
      expect(blue.body.getObjectByName("gt-wing").visible).toBe(false);

      // nearby players use the base car until a local install and after removal.
      for (const { id, vehicle, paint: finish, fixedLivery } of characters) {
        const choice = { character: id, vehicle, paint: finish };
        drive(blue, choice);
        const fallback = blue.body;
        expect(fallback.getObjectByName("Eyes")).toBeUndefined();
        await packs.load(id, { install: true });
        drive(blue, choice);
        drive(local, choice);
        const eyes = blue.body.getObjectByName("Eyes") || blue.body.getObjectByName("Driver");
        if (eyes?.geometry) {
          expect(eyes.geometry).toBe((local.body.getObjectByName("Eyes") || local.body.getObjectByName("Driver")).geometry);
          const scale = eyes.scale.y, mount = eyes.position.y;
          const centre = (eyes.geometry.boundingBox.min.y + eyes.geometry.boundingBox.max.y) / 2;
          for (let frame = 1; frame < 400 && eyes.scale.y > scale * 0.101; frame++) drive(blue, choice);
          expect(eyes.scale.y).toBeCloseTo(scale * 0.1);
          expect(eyes.position.y).toBeCloseTo(mount + centre * scale * 0.9);
          const localEyes = local.body.getObjectByName("Eyes") || local.body.getObjectByName("Driver");
          expect(localEyes.scale.y).toBe(scale);
          expect(localEyes.position.y).toBe(mount);
        }
        expect(paint(blue).material.color.getHex()).toBe(fixedLivery ? 0xffffff : parseInt(finish.slice(1), 16));
        expect(blue.frame.custom).toBe(true);
        expect(blue.frame.length).toBeGreaterThan(0);
        expect(blue.frame.height).toBeGreaterThan(0);
        for (const wheel of [front(blue), blue.body.parent.children.find((node) => node.userData.hub && node.position.z < 0)]) {
          for (const mesh of wheel.userData.hub.children) {
            if (mesh.material?.name === "Rubber" && !mesh.material.map && !mesh.geometry.attributes.color) {
              expect(mesh.material.color.r).toBeLessThan(0.1);
            }
          }
        }
        if (fixedLivery) expect(blue.body.getObjectByName("driver-plate")).toBeUndefined();
        await packs.remove(id);
        drive(blue, choice);
        drive(local, choice);
        expect(blue.body).toBe(fallback);
        expect(local.body.getObjectByName("Eyes")).toBeUndefined();
      }
    } finally {
      if (previous === undefined) delete globalThis.document;
      else globalThis.document = previous;
    }
  });
}
