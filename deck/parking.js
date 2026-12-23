import { place } from "./location.js";
import { trafficPaint } from "./wheels.js";
import { trafficFiles } from "./vehicle-options.js";
import { mobile } from "./mobile.js";
import { surfaceHeight } from "./spatial.js";
import * as T from "./three.js";
import { darkens } from "./air.js";
import { carLoader } from "./vector.js";
import { canvasMap } from "./surfaces.js";

export function loadCars() {
  const loader = carLoader();
  return Promise.all(
    trafficFiles.map(async (name) => {
      const path = (mobile ? "mobile/" : "") + name;
      const { scene } = await loader.loadAsync(new URL(path, import.meta.url).href);
      const mesh = scene.getObjectByName("Mesh");
      mesh.geometry.computeBoundingBox();
      mesh.material.roughness = 0.42;
      mesh.material.envMapIntensity = 1.6;
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    }),
  );
}

// a moving contact patch is independent of the city's cached sunlight pass.
function parkedShadow() {
  const map = canvasMap(144, 288, (ctx, w, h) => {
    ctx.filter = "blur(9px)";
    ctx.fillStyle = "#000b";
    ctx.beginPath();
    ctx.roundRect(27, 44, w - 54, h - 88, 25);
    ctx.fill();
    ctx.filter = "blur(4px)";
    ctx.fillStyle = "#000d";
    ctx.beginPath();
    ctx.roundRect(35, 59, w - 70, h - 118, 19);
    ctx.fill();
    ctx.filter = "blur(2px)";
    for (const x of [35, 109]) {
      for (const y of [83, 211]) ctx.fillRect(x - 7, y - 12, 14, 24);
    }
  });
  map.flipY = true;
  return new T.Mesh(
    new T.PlaneGeometry(3.05, 6.1).rotateX(-Math.PI / 2),
    darkens(new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })),
  );
}

function parkedModel(source, licence, shade) {
  const group = new T.Object3D();
  const car = source.clone();
  // never bake a movable body into the district's static shadow map.
  car.castShadow = false;
  car.position.y = 0.018;
  const shadow = shade.clone();
  shadow.position.y = 0.034;
  const plate = licence.clone();
  plate.position.fromArray(source.parent.getObjectByName("Chassis").userData.plate);
  plate.position.y += car.position.y;
  plate.rotation.y = Math.PI;
  group.add(car, shadow, plate);
  return group;
}

// a picture with some licence plates. every parked car wears one of them.
const plates = 24;
function licencePlates() {
  const rows = plates / 4;
  const map = canvasMap(1024, 128 * rows, (ctx) => {
    for (let i = 0; i < plates; i++) {
      ctx.save();
      ctx.translate((i % 4) * 256, Math.floor(i / 4) * 128);
      const w = 256,
        h = 128;
      ctx.fillStyle = "#172735";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#f2f0e4";
      ctx.fillRect(6, 6, w - 12, h - 12);
      ctx.fillStyle = "#22457b";
      ctx.font = "bold 22px Arial";
      ctx.textAlign = "center";
      ctx.fillText(place.plate, 128, 30);
      ctx.font = "bold 60px Arial";
      const prefix = place.prefixes[i % place.prefixes.length];
      ctx.fillText(prefix + "  " + (100 + ((316 + 173 * i) % 900)), 128, 97, 226);
      ctx.restore();
    }
  });
  map.flipY = true;
  const material = new T.MeshStandardMaterial({ map });
  return Array.from({ length: plates }, (_, i) => {
    const shape = new T.PlaneGeometry(0.32, 0.16), { uv } = shape.attributes;
    for (let k = 0; k < uv.count; k++) {
      uv.setXY(k, ((i % 4) + uv.getX(k)) / 4, 1 - (Math.floor(i / 4) + 1 - uv.getY(k)) / rows);
    }
    return new T.Mesh(shape, material);
  });
}

export function parkCars(scene, life, cars) {
  const shade = parkedShadow(), licences = licencePlates();
  const colours = [0xf5f7ff, 0x53687a, 0xffffff, 0x1f2b37, 0xbac2c5, 0xeddfcc, 0x9f2924, 0x163c39, 0x30323b];
  // two bodies in every colour. all cars of a kind share their paint.
  const models = cars.slice(0, 2).map((car) => {
    const body = parkedModel(car, licences[0], shade);
    return colours.map((colour) => {
      const model = body.clone(), [painted] = model.children;
      model.name = "parked-sample";
      painted.material = trafficPaint(painted);
      painted.material.color.setHex(colour);
      return model;
    });
  });
  const groundAt = surfaceHeight(scene);
  // the discs that a camera, a walker or a lamp meets, three for each car.
  const circles = [], fleet = new Map();
  // the snapshot of the simulation has all cars that a crash moved, also those at rest.
  let snapshot = "", moved = new Map(), version;

  function park(id, x, z, angle) {
    const group = models[id % 4 ? 0 : 1][id % colours.length].clone();
    group.name = "parked-" + id;
    group.children[2].geometry = licences[id % plates].geometry;
    const spine = [-1.27, 0, 1.27].map(() => [0, 0, 0.99]);
    const car = {
      id, group, spine, bay: [x, z],
      stand() {
        const [u, v, heading] = moved.get(id) ?? [x, z, -angle];
        // a car in its own bay stands on the road.
        const y = Math.hypot(u - x, v - z) > 0.25 ? groundAt(u, v, 0.25) : 0;
        group.position.set(u, y, v);
        group.rotation.y = Math.PI - heading;
        for (let i = 0; i < 3; i++) {
          const d = (i - 1) * 1.27;
          spine[i][0] = u + Math.sin(heading) * d;
          spine[i][1] = v - Math.cos(heading) * d;
        }
      },
    };
    car.stand();
    circles.push(...spine);
    scene.add(group);
    fleet.set(id, car);
    return car;
  }

  life.use({
    *add({ parking }) {
      if (!parking) return;
      const { count, id, x, z, angle } = parking;
      for (let i = 0; i < count; i++) {
        park(id[i], x[i], z[i], angle[i]);
        yield;
      }
    },
    remove({ parking }) {
      for (const id of parking?.id ?? []) {
        const { group, spine } = fleet.get(id);
        circles.splice(circles.indexOf(spine[0]), 3);
        group.removeFromParent();
        fleet.delete(id);
      }
    },
  });

  // render from the current position, including after a collision or during replay.
  // the camera and simulation keep all obstacle discs even for distant cars.
  function detail(eye) {
    for (const { group } of fleet.values()) {
      const d2 = group.position.distanceToSquared(eye);
      group.visible = d2 < 240 ** 2;
      if (!group.visible) continue;
      const [, shadow, plate] = group.children;
      shadow.visible = d2 < 120 ** 2;
      plate.visible = d2 < 55 ** 2;
    }
  }

  function sync(parked = "") {
    if (parked === snapshot && version === groundAt.version) return;
    const last = moved;
    if (parked !== snapshot) {
      const rows = parked ? parked.split(";").map((row) => row.split(",").map(Number)) : [];
      moved = new Map(rows.filter((row) => row.length > 3 && row.every(Number.isFinite)).map(([id, ...at]) => [id, at]));
      snapshot = parked;
    }
    version = groundAt.version;
    for (const id of new Set([...last.keys(), ...moved.keys()])) fleet.get(id)?.stand();
  }
  // where a car stood at first.
  const bay = (id) => fleet.get(id)?.bay;
  return { sync, detail, circles, bay, samples: () => new T.Object3D().add(...models.flat()) };
}

// curved front panel in vehicle space so the reflections turn with the car
export function driverHood() {
  const mesh = new T.PlaneGeometry(1, 1, 112, 32);
  const points = mesh.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const t = points.getX(i) * 2;
    const s = points.getY(i) + 0.5;
    const edge = Math.abs(t);
    const crease = Math.exp(-((edge - 0.62 - 0.18 * s) ** 2) / 0.007);
    const arch = Math.exp(-((edge - 0.89) ** 2) / 0.009);
    const forward = 0.65 + s * (1.41 - 0.28 * edge ** 4);
    const height =
      0.91 -
      0.068 * s -
      0.127 * s ** 5 -
      0.09 * edge ** 4 +
      0.021 * crease +
      0.058 * arch -
      0.167 * edge ** 30;
    points.setXYZ(i, 0.26 + t * (0.97 - 0.06 * s), height, -forward);
  }
  mesh.computeVertexNormals();
  const paint = new T.MeshStandardMaterial({
    color: 0x3d566a,
    metalness: 0.86,
    roughness: 0.122,
    envMapIntensity: 1.36,
  });
  const hood = new T.Mesh(mesh, paint);
  hood.receiveShadow = true;
  return hood;
}
