import { place } from "./location.js";
import { farBodies } from "./far-cars.js";
import { trafficPaint } from "./wheels.js";
import { trafficFiles } from "./vehicle-options.js";
import { mobile } from "./mobile.js";
import { surfaceHeight } from "./spatial.js";
import * as T from "./three.js";
import { darkens } from "./air.js";
import { sendCrowd } from "./crowds.js";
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
  return darkens(new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
}

// a picture with some licence plates. every parked car wears one of them.
const plates = 24, columns = 4, plated = 128;
function licencePlates() {
  const map = canvasMap(256 * columns, (128 * plates) / columns, (ctx) => {
    for (let i = 0; i < plates; i++) {
      ctx.save();
      ctx.translate((i % columns) * 256, Math.floor(i / columns) * 128);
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
  return new T.MeshStandardMaterial({ map });
}

// cars that one view can show, and how many of them close by. a full parking lot has more than that.
const room = mobile ? 160 : 420, close = mobile ? 24 : 64;
// metres from which a body, the shade below it, its plate and all of its triangles show.
const range = mobile ? [200, 110, 55, 32] : [480, 240, 140, 55], reach = range.map((most) => most * most);
const colours = [0xf5f7ff, 0x53687a, 0xffffff, 0x1f2b37, 0xbac2c5, 0xeddfcc, 0x9f2924, 0x163c39, 0x30323b]
  .map((colour) => new T.Color(colour));

// all parked cars in a few draws: the two bodies, the same two for the distance, the shade below them and their
// plates. the card gets only the cars in view, and nothing as long as those stay the same.
function carPark(scene, sources) {
  const root = new T.Group();
  // deck/time.js gives the light of the lamps to what has this name.
  root.name = "parked-cars";
  scene.add(root);
  function crowd(geometry, material, room) {
    // it takes no part in the district's static shadow map, because every car can move.
    const mesh = new T.InstancedMesh(geometry, material, room);
    // a first colour makes room for all of them, and the shader reads them from the start.
    mesh.setColorAt(0, new T.Color());
    mesh.frustumCulled = mesh.visible = false;
    mesh.count = 0;
    root.add(mesh);
    return mesh;
  }
  const models = sources.slice(0, 2).map((source, i) => {
    const paint = trafficPaint(source), far = new T.BufferGeometry();
    Object.assign(far.attributes, source.geometry.attributes);
    far.setIndex(new T.BufferAttribute(new Uint16Array(Uint8Array.from(atob(farBodies[i]), (c) => c.charCodeAt(0)).buffer), 1));
    const bodies = [crowd(source.geometry, paint, close), crowd(far, paint, room)];
    for (const body of bodies) body.receiveShadow = true;
    // the plate of this body, from where the car stands.
    const plate = new T.PlaneGeometry(0.32, 0.16).rotateY(Math.PI);
    plate.translate(...source.parent.getObjectByName("Chassis").userData.plate);
    return { bodies, plate: plate.attributes };
  });
  const shade = crowd(new T.PlaneGeometry(3.05, 6.1).rotateX(-Math.PI / 2).translate(0, 0.016, 0), parkedShadow(), room);
  // a plate has only four corners, so all of them are one shape.
  const signs = new T.BufferGeometry(), corners = [["position", 3], ["normal", 3], ["uv", 2]].map(([name, size]) => {
    const list = new T.BufferAttribute(new Float32Array(plated * 4 * size), size);
    signs.setAttribute(name, list);
    return list;
  });
  signs.setIndex(Array.from({ length: plated }, (_, i) => [0, 2, 1, 2, 3, 1].map((k) => i * 4 + k)).flat());
  const licences = new T.Mesh(signs, licencePlates());
  licences.frustumCulled = licences.visible = false;
  root.add(licences);
  const [places, normals, pictures] = corners, point = new T.Vector3();
  function hang({ matrix, licence }, { position, normal, uv }, at) {
    for (let k = 0; k < 4; k++) {
      point.fromBufferAttribute(position, k).applyMatrix4(matrix).toArray(places.array, (at * 4 + k) * 3);
      point.fromBufferAttribute(normal, k).transformDirection(matrix).toArray(normals.array, (at * 4 + k) * 3);
      const row = Math.floor(licence / columns) + 1 - uv.getY(k);
      pictures.setXY(at * 4 + k, ((licence % columns) + uv.getX(k)) / columns, 1 - (row * columns) / plates);
    }
  }

  const lens = new T.Matrix4(), view = new T.Frustum(), ball = new T.Sphere(new T.Vector3(), 3.6);
  const crowds = [shade, ...models.flatMap(({ bodies }) => bodies)];
  // moved says that a car came, left or stands somewhere else.
  return function follow(cars, camera, moved) {
    camera.updateMatrixWorld();
    view.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = camera.position, near = [];
    let stale = moved;
    for (const car of cars.values()) {
      const away = (car.x - eye.x) ** 2 + (car.y - eye.y) ** 2 + (car.z - eye.z) ** 2;
      let seen = 0;
      if (away < reach[0]) {
        ball.center.set(car.x, car.y, car.z);
        if (view.intersectsSphere(ball)) while (away < reach[seen]) seen++;
      }
      stale ||= seen !== car.seen;
      car.seen = seen;
      car.away = away;
      if (seen) near.push(car);
    }
    if (!stale) return;
    // when there are too many, the ones far away stay out.
    if (near.length > close) near.sort((a, b) => a.away - b.away).splice(room);
    for (const mesh of crowds) mesh.count = 0;
    let hung = 0;
    for (const car of near) {
      const { seen, matrix, model, colour } = car, { bodies, plate } = models[model];
      const mesh = bodies[seen > 3 && bodies[0].count < close ? 0 : 1];
      mesh.setColorAt(mesh.count, colour);
      mesh.setMatrixAt(mesh.count++, matrix);
      if (seen > 1) shade.setMatrixAt(shade.count++, matrix);
      if (seen > 2 && hung < plated) hang(car, plate, hung++);
    }
    crowds.forEach(sendCrowd);
    licences.visible = hung > 0;
    signs.setDrawRange(0, hung * 6);
    for (const list of corners) {
      list.clearUpdateRanges();
      list.addUpdateRange(0, hung * 4 * list.itemSize);
      list.needsUpdate = hung > 0;
    }
  };
}

export function parkCars(scene, life, cars) {
  const show = carPark(scene, cars), groundAt = surfaceHeight(scene);
  // the discs that a camera, a walker or a lamp meets, three for each car.
  const circles = [], fleet = new Map();
  // the snapshot of the simulation has all cars that a crash moved, also those at rest.
  let snapshot = "", moved = new Map(), version, news = false;

  function park(id, x, z, angle) {
    const spine = [-1.27, 0, 1.27].map(() => [0, 0, 0.99]);
    const car = {
      id, spine, bay: [x, z], matrix: new T.Matrix4(), seen: 0,
      model: id % 4 ? 0 : 1, colour: colours[id % colours.length], licence: id % plates,
      stand() {
        const [u, v, heading] = moved.get(id) ?? [x, z, -angle];
        // a car in its own bay stands on the road.
        const y = Math.hypot(u - x, v - z) > 0.25 ? groundAt(u, v, 0.25) : 0;
        Object.assign(car, { x: u, y, z: v });
        car.matrix.makeRotationY(Math.PI - heading).setPosition(u, y + 0.018, v);
        for (let i = 0; i < 3; i++) {
          const d = (i - 1) * 1.27;
          spine[i][0] = u + Math.sin(heading) * d;
          spine[i][1] = v - Math.cos(heading) * d;
        }
        news = true;
      },
    };
    car.stand();
    circles.push(...spine);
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
        circles.splice(circles.indexOf(fleet.get(id).spine[0]), 3);
        fleet.delete(id);
        news = true;
      }
    },
  });

  // the camera and simulation keep all obstacle discs, also those of cars out of view.
  function follow(camera) {
    show(fleet, camera, news);
    news = false;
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
  return { sync, follow, circles, bay };
}

// the whole bonnet lies in this box: its middle and its half size in metres.
export const bonnet = [[0.26, 0.7, -1.36], [1, 0.26, 0.74]];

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
