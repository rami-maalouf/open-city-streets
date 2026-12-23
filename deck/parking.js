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

export function parkCars(scene, cars, positions) {
  const shade = parkedShadow();
  const rows = Math.max(1, Math.ceil(positions.length / 4));
  const plate = canvasMap(1024, 128 * rows, (ctx) => {
    for (let i = 0; i < positions.length; i++) {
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
  plate.flipY = true;
  const licence = new T.Mesh(new T.PlaneGeometry(0.32, 0.16), new T.MeshStandardMaterial({ map: plate }));
  const models = cars.map((car) => parkedModel(car, licence, shade));
  const colours = [0xf5f7ff, 0x53687a, 0xffffff, 0x1f2b37, 0xbac2c5, 0xeddfcc, 0x9f2924, 0x163c39, 0x30323b];
  const groundAt = surfaceHeight(scene);
  const circles = [];
  const fleet = positions.map(([x, z, angle], id) => {
    const suv = id % 4 === 0;
    const group = models[suv ? 1 : 0].clone();
    group.name = "parked-" + id;
    const car = group.children[0];
    car.material = trafficPaint(car);
    car.material.color.setHex(colours[id % colours.length]);
    // one texture atlas keeps distinct plates on all parked cars.
    const tag = group.children[2];
    tag.geometry = tag.geometry.clone();
    const uv = tag.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, ((id % 4) + uv.getX(i)) / 4, 1 - (Math.floor(id / 4) + 1 - uv.getY(i)) / rows);
    }
    scene.add(group);
    const spine = [
      [0, 0, 0.99],
      [0, 0, 0.99],
      [0, 0, 0.99],
    ];
    circles.push(...spine);
    let groundX = x,
      groundZ = z;
    function move(u, v, heading) {
      if (Math.hypot(u - groundX, v - groundZ) > 0.25) {
        groundX = u;
        groundZ = v;
        group.position.y = groundAt(u, v, 0.25);
      }
      group.position.x = u;
      group.position.z = v;
      group.rotation.y = Math.PI - heading;
      for (let i = 0; i < 3; i++) {
        const d = (i - 1) * 1.27;
        spine[i][0] = u + Math.sin(heading) * d;
        spine[i][1] = v - Math.cos(heading) * d;
      }
    }
    function restore() {
      groundX = x;
      groundZ = z;
      group.position.y = 0;
      move(x, z, -angle);
    }
    restore();
    return { group, move, restore };
  });

  // render from the current position, including after a collision or during replay.
  // the camera and simulation keep all obstacle discs even for distant cars.
  function detail(eye) {
    for (const { group } of fleet) {
      const d2 = group.position.distanceToSquared(eye);
      group.visible = d2 < 240 ** 2;
      if (!group.visible) continue;
      const [, shadow, plate] = group.children;
      shadow.visible = d2 < 120 ** 2;
      plate.visible = d2 < 55 ** 2;
    }
  }

  // the exported snapshot contains all displaced cars, including those at rest.
  let previous = "",
    displaced = new Set();
  function sync(parked) {
    if (parked === previous) return;
    previous = parked;
    const next = new Set();
    if (parked) {
      for (const row of parked.split(";")) {
        const [id, x, z, heading] = row.split(",").map(Number);
        if (!fleet[id] || !Number.isFinite(x + z + heading)) continue;
        fleet[id].move(x, z, heading);
        next.add(id);
      }
    }
    for (const id of displaced) if (!next.has(id)) fleet[id].restore();
    displaced = next;
  }

  // swap only the original three discs per parked car for live references.
  function cameraObstacles(obstacles) {
    const fixed = obstacles.filter(
      ([x, z, r]) => r !== 0.99 || !positions.some(([u, v]) => Math.hypot(x - u, z - v) < 1.29),
    );
    return { fixed, moving: circles };
  }
  return { sync, detail, cameraObstacles };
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
