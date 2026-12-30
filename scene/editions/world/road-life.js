import { follow, giveWay, sight, views } from "./give-way.js";
import * as T from "./three.js";
import { darkens } from "./air.js";
import { sendCrowd } from "./crowds.js";
import { aroundEye } from "./motion.js";
import { splitWheels } from "./wheels.js";
import { inTown } from "./lamp-layout.js";
import { openRoad } from "./open-road.js";
import { place } from "./location.js";
import { lifted, roofed } from "./decks.js";
import { canvasMap } from "./surfaces.js";
import { sunlight } from "./time.js";

const dubai = place.key === "dubai-drive",
  ny = place.key === "midtown-drive",
  sf = place.key === "sf-drive",
  calgary = place.key === "calgary-drive",
  toronto = place.key === "toronto-drive",
  northAmerica = ny || sf || calgary || toronto;
const arabic = {
  "Burj Khalifa": "برج خليفة",
  "Dubai Mall": "دبي مول",
  "Dubai Creek": "خور دبي",
  "Business Bay": "الخليج التجاري",
  "Dubai International": "مطار دبي الدولي",
  "Jumeirah Beach": "شاطئ جميرا",
  "Dubai Marina": "مرسى دبي",
  "Palm Jumeirah": "نخلة جميرا",
  "Port Rashid": "ميناء راشد",
  "Jebel Ali": "جبل علي",
  Beirut: "بيروت",
  Berdawni: "البردوني",
  "Our Lady of Zahlé": "سيدة زحلة",
  Jounieh: "جونية",
  Byblos: "جبيل",
  Batroun: "البترون",
  Tripoli: "طرابلس",
  Bsharri: "بشرّي",
  Faraya: "فاريا",
  Chtoura: "شتورا",
  Zahle: "زحلة",
  Anjar: "عنجر",
  Baalbek: "بعلبك",
  Hermel: "الهرمل",
  Aley: "عاليه",
  Sidon: "صيدا",
  "Sidon Sea Castle": "قلعة صيدا البحرية",
  "Old Sidon": "صيدا القديمة",
  "Our Lady of Mantara": "سيدة المنطرة",
  "Kassir Sweets": "حلويات القصير",
  "Temple of Eshmun": "معبد أشمون",
  Tyre: "صور",
};

// a single atlas keeps all destination boards in one draw call.
function roadSigns(places) {
  const rows = Math.ceil(places.length / 4);
  const map = canvasMap(1536, rows * 128, (c) => {
    places.forEach(([name], i) => {
      c.save();
      c.translate((i % 4) * 384, Math.floor(i / 4) * 128);
      c.textBaseline = "middle";
      c.textAlign = "center";
      c.fillStyle = northAmerica ? "#075f47" : dubai ? "#0c488d" : "#125a94";
      c.fillRect(0, 0, 384, 128);
      c.strokeStyle = "#f8f7e7";
      c.lineWidth = 4;
      c.strokeRect(6, 6, 372, 116);
      c.fillStyle = c.strokeStyle;
      c.font = "bold 38px Arial";
      c.fillText(name, 224, calgary ? 67 : northAmerica ? 58 : 84, 279);
      if (!northAmerica) {
        c.font = "bold 32px Arial";
        c.fillText(arabic[name] ?? (dubai ? "دبي" : "لبنان"), 224, 38, 271);
      } else {
        c.font = "bold 16px Arial";
        if (!calgary) c.fillText(toronto ? "ONTARIO" : sf ? "BAY  AREA" : "NEW  YORK", 224, 95);
      }
      c.beginPath();
      c.moveTo(47, 94);
      c.lineTo(47, 33);
      c.moveTo(25, 55);
      c.lineTo(47, 33);
      c.lineTo(69, 55);
      c.lineWidth = 9;
      c.stroke();
      c.restore();
    });
  });
  const material = new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, roughness: 0.68 });
  return { material, rows, map };
}

function canopy() {
  const geometry = new T.SphereGeometry(1, 13, 9);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i),
      y = vertices.getY(i),
      z = vertices.getZ(i);
    const r = 1 + 0.12 * Math.sin(x * 9 + z * 4) * Math.cos(y * 7 + z * 3) + 0.08 * Math.cos(y * 12 - z * 5);
    vertices.setXYZ(i, x * r * (1 - 0.12 * y), Math.max(-0.78, y * r), z * r);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function palm() {
  const points = [];
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4,
      dx = Math.cos(a),
      dz = Math.sin(a),
      reach = 1.2 + (1.6 * (i % 5)) / 4;
    function leaf(t, w) {
      const along = t * reach;
      return [dx * along + dz * w, t * (4 - reach * 0.62) - t * t * 2.95, dz * along - dx * w];
    }
    for (let j = 0; j < 5; j++) {
      const a = j / 5,
        b = a + 0.2;
      const wa = Math.sin(a * Math.PI) * 0.38,
        wb = Math.sin(b * Math.PI) * 0.38;
      points.push(
        ...leaf(a, wa),
        ...leaf(a, -wa),
        ...leaf(b, wb),
        ...leaf(b, wb),
        ...leaf(a, -wa),
        ...leaf(b, -wb),
      );
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function projection(s, x, z) {
  return Math.min(s.length, Math.max(0, (x - s.x) * s.dx + (z - s.z) * s.dz));
}
function dist2(s, x, z) {
  const d = projection(s, x, z);
  return (x - s.x - s.dx * d) ** 2 + (z - s.z - s.dz * d) ** 2;
}
function airportClearance(data) {
  const strips = data.airports.flatMap((a) =>
    a.runways.map(([, , x, z, u, v]) => {
      const d = Math.hypot(u - x, v - z);
      return { x, z, length: d, dx: (u - x) / d, dz: (v - z) / d };
    }),
  );
  return (x, z) =>
    data.airports.some((a) =>
      [a.gate, a.access].some((p) => p && (x - p[0]) ** 2 + (z - p[1]) ** 2 < 230 ** 2),
    ) || strips.some((s) => dist2(s, x, z) < 205 ** 2);
}

// on a highway in open country the traffic is fast, and a driver sees it from far away.
const near = 370, distant = 880;

// use the same local segment references as the street renderer. exact shared
// vertices allow cars to cross short way boundaries without crossing medians.
function neighborhood(pose, roads, data, clear) {
  const open = !!place.openRoad?.(pose.street, pose.z), reach = open ? distant : near;
  const graph = new Map(),
    segments = new Map(),
    blocks = [];
  const i = Math.floor(pose.x / 560),
    j = Math.floor(pose.z / 560);
  const span = open ? 2 : 1;
  for (let a = i - span; a <= i + span; a++)
    for (let b = j - span; b <= j + span; b++) {
      const chunk = roads.chunks.get(a * 4096 + b);
      if (!chunk) continue;
      for (const block of chunk.blocks)
        if ((block[0] - pose.x) ** 2 + (block[1] - pose.z) ** 2 < 285 ** 2) blocks.push(block);
      const refs = chunk.refs;
      for (let q = 0; q < refs.length; q += 2) {
        const r = refs[q],
          k = refs[q + 1],
          id = r * 1000000 + k;
        if (segments.has(id)) continue;
        const [name, width, layer, one, line] = data.roads.at(r);
        const x = line[k],
          z = line[k + 1],
          u = line[k + 2],
          v = line[k + 3];
        if (
          Math.max(x, u) < pose.x - reach ||
          Math.min(x, u) > pose.x + reach ||
          Math.max(z, v) < pose.z - reach ||
          Math.min(z, v) > pose.z + reach
        )
          continue;
        const length = Math.hypot(u - x, v - z);
        if (length < 0.05) continue;
        const s = {
          r,
          k,
          id,
          name,
          width,
          layer,
          bridge: sf && roads.highways?.replaces(r, k),
          // a ramp, a bridge or a tunnel, and a stretch of road with a roof.
          lifted: lifted(data.roads.at(r), k),
          deep: roads.rise(r, k, 0.5) < roofed,
          trafficSpeed: roads.neighborhoods?.trafficSpeed(r),
          one,
          x,
          z,
          length,
          dx: (u - x) / length,
          dz: (v - z) / length,
        };
        s.distance = dist2(s, pose.x, pose.z);
        s.open = openRoad(data.roads.at(r), z);
        if (s.distance > (s.open ? reach : near) ** 2) continue;
        segments.set(id, s);
        if (width < 5.1) continue;
        function connect(start, end, dir) {
          if (!graph.has(start)) graph.set(start, []);
          const lane = { s, end, dir, dx: s.dx * dir, dz: s.dz * dir };
          graph.get(start).push(lane);
          if (dir === 1) s.forward = lane;
          else s.reverse = lane;
        }
        const start = x + "," + z,
          end = u + "," + v;
        connect(start, end, 1);
        if (!one) connect(end, start, -1);
      }
    }
  // an aircraft needs its runway for itself, and not the tunnel below it.
  const available = (x, z, deep) => roads.gap(x, z) > 6 && (deep || !clear(x, z));
  return { near: [...segments.values()].sort((a, b) => a.distance - b.distance), graph, blocks, available, open };
}

function continuation(lane, graph) {
  // each car asks several times in a frame, and the answer changes only with the streets around the player.
  if (lane.graph === graph) return lane.next;
  let next,
    score = -0.45;
  for (const other of graph.get(lane.end) ?? []) {
    if (other.s.id === lane.s.id) continue;
    const straight = lane.dx * other.dx + lane.dz * other.dz;
    const quality =
      straight + (other.s.name === lane.s.name ? 0.16 : 0) - Math.abs(other.s.width - lane.s.width) * 0.015;
    if (quality > score) {
      next = other;
      score = quality;
    }
  }
  lane.graph = graph;
  return (lane.next = next);
}

export function createRoadLife({ scene, data, height, roads, cars, signal }) {
  const root = new T.Group();
  root.name = "regional street life";
  root.visible = false;
  scene.add(root);
  const clear = airportClearance(data);
  const atlas = roadSigns(data.places);
  const metal = new T.MeshStandardMaterial({ roughness: 0.68 });
  const leaf = new T.MeshStandardMaterial({ roughness: 0.88, side: T.DoubleSide });
  const lamps = new T.MeshBasicMaterial({ toneMapped: false });
  const unit = new T.Object3D(),
    color = new T.Color();
  // so many cars drive around the player, and as many can still be on their way in a tunnel that the player has just left.
  const crowd = place.openRoad ? 40 : 16, capacity = 2 * crowd;
  function batch(geometry, material, n) {
    const mesh = new T.InstancedMesh(geometry, material, n);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  const posts = batch(new T.CylinderGeometry(0.42, 0.56, 1, 7), metal, 330);
  const bars = batch(new T.BoxGeometry(), metal, 300);
  const bulbs = batch(new T.BoxGeometry(), lamps, 120);
  const pool = canvasMap(96, 96, (c) => {
    const glow = c.createRadialGradient(48, 48, 0, 48, 48, 47);
    glow.addColorStop(0, "#fff7dca8");
    glow.addColorStop(0.46, "#fff3d555");
    glow.addColorStop(1, "#fff3d500");
    c.fillStyle = glow;
    c.fillRect(0, 0, 96, 96);
  });
  const pools = batch(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: pool,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    120,
  );
  const crowns = batch(dubai ? palm() : canopy(), leaf, 160);
  // it has its parts from the start, so the card prepares the shader that the first sign needs.
  const panels = (points, uv) => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    return geometry;
  };
  const boards = new T.Mesh(panels([], []), atlas.material);
  boards.frustumCulled = false;
  root.add(boards);
  // a car is its body and the lenses of both ends, which are pieces of the body that shine.
  const lens = new T.MeshBasicMaterial({
    side: T.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const models = cars.map((car) => {
    const { front, rear } = splitWheels(car);
    return [batch(car.geometry, car.material, capacity), batch(front, lens, capacity), batch(rear, lens, capacity)];
  });
  const fleet = models.flat();
  const patch = canvasMap(64, 128, (c) => {
    c.fillStyle = "#000d";
    c.filter = "blur(5px)";
    c.fillRect(9, 10, 46, 109);
  });
  const contact = batch(
    new T.PlaneGeometry(2.95, 5.9).rotateX(-Math.PI / 2),
    darkens(new T.MeshBasicMaterial({ map: patch, transparent: true, depthWrite: false })),
    capacity,
  );
  function put(mesh, x, y, z, w, h, d, yaw, tint, pitch = 0, roll = 0) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    unit.position.set(x, y, z);
    unit.scale.set(w, h, d);
    unit.rotation.set(pitch, yaw, roll, "YXZ");
    unit.updateMatrix();
    mesh.setMatrixAt(mesh.count, unit.matrix);
    if (tint != null) mesh.setColorAt(mesh.count, color.setHex(tint));
    mesh.count++;
  }

  function decorate({ near, blocks, available }) {
    const fixed = [posts, bars, bulbs, crowns, pools];
    for (const mesh of fixed) mesh.count = 0;
    const vertices = [],
      uv = [];
    function panel(x, y, z, dx, dz, w, h, id) {
      const u = (id % 4) / 4,
        v = Math.floor(id / 4) / atlas.rows;
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [1, 1],
        [0, 1],
        [0, 0],
      ]) {
        vertices.push(x + (a - 0.5) * w * dz, y + b * h, z - (a - 0.5) * w * dx);
        uv.push(u + (0.004 + 0.992 * a) / 4, v + (0.99 - 0.98 * b) / atlas.rows);
      }
    }
    const sites = [], signed = new Set();
    let signs = 0;
    for (const s of near) {
      if (s.distance > 270 ** 2 || sites.length >= 165) break;
      if (s.layer || s.lifted || s.bridge || roads.neighborhoods?.residential(s.r, s.k) || s.width < 5.1) continue;
      // in the foothills the highway has open shoulders.
      if (place.openRoad?.(s.name, s.z)) continue;
      const { dx, dz, width } = s;
      const yaw = Math.atan2(-dx, -dz);
      const start = ((s.id * 13) % 23) + 4;
      for (let d = start; d < s.length - 1 && sites.length < 165; d += 20) {
        const seed = (s.id * 73 + Math.floor(d) * 7919) % 65521;
        const side = s.one ? 1 : seed % 2 ? 1 : -1;
        const direction = seed % 4 === 0 && width > 8 && signs < 10;
        const offset = (width / 2 + (direction ? 3.45 : 1.55)) * side;
        const x = s.x + d * dx - dz * offset,
          z = s.z + d * dz + dx * offset;
        if ((x - poseX) ** 2 + (z - poseZ) ** 2 > 270 ** 2 || !available(x, z)) continue;
        if (roads.neighborhoods?.reserved?.(x, z)) continue;
        if (sites.some((p) => (x - p[0]) ** 2 + (z - p[1]) ** 2 < 9 ** 2)) continue;
        // nothing stands on another road, below a bridge or in the open way to a tunnel.
        if (near.some((t) => t !== s && !t.deep && dist2(t, x, z) < (t.bridge ? 14 : t.width / 2 + (t.lifted ? 2 : 1)) ** 2)) continue;
        if (
          blocks.some(([u, v, w, l, , a]) => {
            const c = Math.cos(a),
              b = Math.sin(a);
            return (
              Math.abs((x - u) * c + (z - v) * b) < w / 2 + 0.35 &&
              Math.abs((z - v) * c - (x - u) * b) < l / 2 + 0.35
            );
          })
        )
          continue;
        const y = height(x, z);
        sites.push([x, z]);
        if (direction) {
          let target = -1,
            best = Infinity;
          data.places.forEach(([, a, b], i) => {
            const dist = Math.hypot(a - x, b - z);
            if (dist > 280 && dist < best && ((a - x) * dx + (b - z) * dz) * side > dist * 0.94) {
              best = dist;
              target = i;
            }
          });
          if (toronto && signed.has(target)) continue;
          if (target >= 0) {
            signed.add(target);
            const base = 2.55;
            for (const q of [-1.64, 1.64])
              put(posts, x + dz * q, y + 1.8, z - dx * q, 0.135, 3.6, 0.135, 0, 0x75818a);
            put(bars, x, y + base + 0.9, z, 5.44, 1.85, 0.12, yaw, 0xa3abad);
            // from behind it is bare metal, and two rails hold it.
            for (const up of [0.42, 1.38])
              put(bars, x + dx * side * 0.1, y + base + up, z + dz * side * 0.1, 5.2, 0.13, 0.1, yaw, 0x788184);
            panel(
              x - dx * side * 0.075,
              y + base,
              z - dz * side * 0.075,
              -dx * side,
              -dz * side,
              5.4,
              1.8,
              target,
            );
            signs++;
            continue;
          }
        }
        if (!toronto && seed % 3 !== 0 && bulbs.count < 110 && inTown(roads, x, z)) {
          const h = width > 11 ? 9.4 : 7.2;
          const paint = ny ? 0x505963 : 0x93a1a5;
          put(posts, x, y + h * 0.5, z, 0.157, h, 0.157, 0, paint);
          put(posts, x, y + 0.49, z, 0.27, 0.98, 0.27, 0, paint);
          put(bars, x + dz * side, y + h, z - dx * side, 2.2, 0.097, 0.097, yaw, paint);
          const a = x + dz * side * 1.95,
            b = z - dx * side * 1.95;
          put(bars, a, y + h - 0.016, b, 0.76, 0.145, 0.33, yaw, 0x53636e);
          put(bulbs, a, y + h - 0.105, b, 0.61, 0.08, 0.29, yaw, ny ? 0xffdaa0 : 0xffedca);
          const px = a + dz * side * 1.6,
            pz = b - dx * side * 1.6;
          const slope = height(px + dx, pz + dz) - height(px - dx, pz - dz);
          put(pools, px, height(px, pz) + 0.154, pz, h, 1, h * 1.55, yaw, null, Math.atan2(slope, 2));
        } else if (dubai || (width < 14 && !place.land && !toronto)) {
          // the land grows its own trees where the satellite sees them.
          const h = (dubai ? 6.2 : 3.9) + (seed % 17) * 0.109;
          put(posts, x, y + h * 0.5, z, 0.31, h, 0.31, 0, 0x79624a);
          const scale = dubai ? 1 : 1.7 + (seed % 11) * 0.07;
          put(
            crowns,
            x,
            y + h,
            z,
            scale,
            scale * 1.2,
            scale,
            seed,
            [0x577037, 0x445e33, 0x738446, 0x4b673d][seed % 4],
          );
        }
      }
    }
    boards.geometry.dispose();
    boards.geometry = panels(vertices, uv);
    fixed.forEach(sendCrowd);
  }

  let local,
    poseX,
    poseZ,
    serial = 0,
    tick = 0,
    mine = [];
  const vehicles = [];
  const colours = [0xe1e2e6, 0x314657, 0x65798c, 0xb5b7bd, ny ? 0xffbb23 : 0xf7efda, 0x5d6770, 0xf7fbff];
  // on a highway one car in four drives in the lane beside the right one, and it is faster.
  const passes = (id) => id % 4 === 0;
  function point(lane, d, id) {
    const { s, dir, dx, dz } = lane;
    const t = dir === 1 ? d : s.length - d, lanes = Math.max(1, Math.round((s.width - 1.8) / 3.5));
    const offset = s.open ? ((lanes - 1) / 2 - (lanes > 1 && passes(id))) * 3.6 : Math.min(3.3, s.width * 0.24) * (s.one && s.width < 6.4 ? 0 : 1);
    return { x: s.x + t * s.dx - dz * offset, z: s.z + t * s.dz + dx * offset };
  }
  function cruise(lane, d, id) {
    const s = lane.s;
    if (s.open) return (passes(id) ? 33 : 29) * (0.95 + 0.02 * (id % 5));
    const pace = s.trafficSpeed ?? (s.width > 13 ? 19 : s.width > 8 ? 13 : 9);
    const factor = 0.88 + 0.05 * (id % 5);
    // brake on the approach so traffic enters tight bends at the target speed.
    const remaining = s.length - d;
    if (roads.neighborhoods && !s.trafficSpeed && remaining < 32) {
      const next = continuation(lane, local.graph)?.s.trafficSpeed;
      if (next) return Math.min(pace * factor, Math.sqrt((next * factor) ** 2 + 7 * remaining));
    }
    return pace * factor;
  }
  // how high it stands, and how far that is from the ground.
  function stand(v) {
    v.y = roads.paving(v.on, v.x, v.z);
    v.rise = v.y - height(v.x, v.z);
    return v;
  }
  function car(lane, d) {
    const id = ++serial, v = stand({ ...point(lane, d, id), id, lane, on: lane.s, d, speed: cruise(lane, d, id), yaw: Math.atan2(lane.dx, lane.dz) });
    // it comes so fast that it can still stop behind the player.
    v.speed = allowed(v);
    return v;
  }
  // on a highway the cars are spread over all of the road that a driver sees. a new one comes in at its far end.
  function fill(pose, target, initial) {
    const share = target / ((4 * distant) / 62), count = [0, 0];
    for (const v of vehicles) count[+(v.lane.dz > 0)]++;
    for (const s of local.near.filter((s) => s.open).sort((a, b) => (Math.imul(a.id + serial, 0x9e3779b1) >>> 8) - (Math.imul(b.id + serial, 0x9e3779b1) >>> 8)))
      for (let d = (s.id % 47) + 1; d < s.length; d += 62) {
        const p = point(s.forward, d, serial + 1), away = Math.hypot(p.x - pose.x, p.z - pose.z), side = +(s.dz > 0);
        if (count[side] >= target / 2 || away > distant - 20 || away < (initial ? 26 : distant - 260) || !local.available(p.x, p.z)) continue;
        if (initial && (Math.imul((serial + 1) * 31 + s.id + Math.floor(d), 0x7feb352d) >>> 0) / 2 ** 32 > share) continue;
        if (vehicles.some((v) => (v.x - p.x) ** 2 + (v.z - p.z) ** 2 < 36 ** 2)) continue;
        count[side]++;
        vehicles.push(car(s.forward, d));
      }
  }
  // nobody in the street sees the cars of a tunnel, and nobody in the tunnel those of the street. so each of the two has its own.
  function populate(pose, target, initial, below) {
    if (local.open) return fill(pose, Math.min(crowd, Math.round(2.4 * target)), initial);
    let many = 0;
    for (const v of vehicles) if (v.lane.s.deep === below) many++;
    for (const s of local.near) {
      if (many >= target || s.distance > 245 ** 2) break;
      if (!s.forward || s.deep !== below) continue;
      for (const lane of [s.forward, s.reverse]) {
        if (!lane) continue;
        for (let d = (s.id % 17) + 1; d < s.length && many < target; d += 62) {
          const p = point(lane, d, serial + 1);
          const range = (p.x - pose.x) ** 2 + (p.z - pose.z) ** 2;
          if (range < (initial ? 22 : 92) ** 2 || range > 250 ** 2 || !local.available(p.x, p.z, s.deep)) continue;
          if (vehicles.some((v) => v.lane.s.deep === below && (v.x - p.x) ** 2 + (v.z - p.z) ** 2 < 17 ** 2)) continue;
          vehicles.push(car(lane, d));
          many++;
        }
      }
    }
  }
  // somebody on the road, as the traffic sees them.
  const body = (x, z, y, heading, speed) => ({ x, z, y, rise: y - height(x, z), speed, lane: { dx: Math.sin(heading), dz: -Math.cos(heading) } });
  // how fast it may drive, with the player and with every other car.
  function allowed(v) {
    const { open, graph } = local, far = sight(v.speed, open), seen = views(v, far, (lane) => continuation(lane, graph), point);
    let speed = cruise(v.lane, v.d, v.id);
    const mind = (other) => {
      for (const { view, from } of seen) speed = Math.min(speed, follow(view, other, open, from));
    };
    mine.forEach(mind);
    for (const other of vehicles) {
      if (other === v) continue;
      if ((other.x - v.x) ** 2 + (other.z - v.z) ** 2 < far ** 2) mind(other);
      if (other.id < v.id) speed = Math.min(speed, giveWay(v, other));
    }
    return speed;
  }
  function advance(v, dt, player) {
    const speed = allowed(v);
    v.braking = speed < v.speed - 0.7;
    v.speed += Math.max(-7 * dt, Math.min(2.5 * dt, speed - v.speed));
    v.d += dt * v.speed;
    while (v.d > v.lane.s.length) {
      v.d -= v.lane.s.length;
      v.last = v.lane.s;
      v.lane = continuation(v.lane, local.graph);
      if (!v.lane) return false;
    }
    const p = point(v.lane, v.d, v.id);
    const angle = Math.atan2(v.lane.dx, v.lane.dz) - v.yaw;
    const ease = 1 - Math.exp(-dt * 9);
    v.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * ease;
    v.x += (p.x - v.x) * ease;
    v.z += (p.z - v.z) * ease;
    // it comes a little after the point that it follows, so at first it is still on the piece of road before this one. it
    // stands there with all four wheels, and its springs take the edge between the two.
    const behind = v.d + (v.x - p.x) * v.lane.dx + (v.z - p.z) * v.lane.dz < 0;
    v.on = (behind && v.last) || v.lane.s;
    stand(v);
    const lean = (a, b) => Math.atan2(roads.paving(v.on, v.x + a, v.z + b) - roads.paving(v.on, v.x - a, v.z - b), 2);
    const settle = (now, to) => (now == null ? to : now + (to - now) * ease);
    v.pitch = settle(v.pitch, lean(Math.sin(v.yaw), Math.cos(v.yaw)));
    v.roll = settle(v.roll, lean(Math.cos(v.yaw), -Math.sin(v.yaw)));
    return (v.x - player.x) ** 2 + (v.z - player.z) ** 2 < (local.open ? distant : 285) ** 2 && local.available(v.x, v.z, v.lane.s.deep);
  }
  function draw(v, dark) {
    const { id, x, z, yaw, roll } = v, pitch = -v.pitch, y = v.y + 0.04;
    const dx = Math.sin(yaw),
      dz = Math.cos(yaw);
    if (aroundEye(x, y, z, dx, dz, 2.8, 1.35)) return;
    const suv = id % 5 === 0, night = dark > 0.2;
    const [body, front, rear] = models[+suv];
    put(body, x, y, z, 1, 1, 1, yaw, suv ? 0xffffff : colours[id % colours.length], pitch, roll);
    put(front, x, y, z, 1, 1, 1, yaw, night ? 0xfff9d5 : 0x90989b, pitch, roll);
    put(rear, x, y, z, 1, 1, 1, yaw, v.braking ? 0xff3422 : night ? 0xfa2d18 : 0x962335, pitch, roll);
    put(contact, x, y + 0.02, z, 1, 1, 1, yaw, null, pitch, roll);
  }
  signal?.addEventListener(
    "abort",
    () => {
      root.removeFromParent();
      for (const child of root.children) {
        if (child.isInstancedMesh) child.dispose();
        if (fleet.includes(child)) continue;
        child.geometry.dispose();
        child.material.dispose();
      }
      lens.dispose();
      patch.dispose();
      pool.dispose();
      atlas.map.dispose();
    },
    { once: true },
  );
  let stale = false;
  function update(pose, dt, hour, flight, activity) {
    const player = pose && body(pose.x, pose.z, pose.roadY, pose.heading, pose.speed), below = player?.rise < roofed;
    root.visible =
      !!pose &&
      !signal?.aborted &&
      !flight &&
      !pose.room &&
      roads.gap(pose.x, pose.z) > 0 &&
      (below || !clear(pose.x, pose.z));
    if (!root.visible) {
      local = null;
      vehicles.length = 0;
      return;
    }
    const distance = local ? Math.hypot(pose.x - poseX, pose.z - poseZ) : Infinity;
    const initial = distance > 240;
    if (distance > 65 || stale) {
      stale = false;
      if (initial) vehicles.length = 0;
      poseX = pose.x;
      poseZ = pose.z;
      local = neighborhood(pose, roads, data, clear);
      decorate(local);
      tick = 0;
    }
    // the player, and the car that stays on the road when they get out.
    mine = pose.walking ? [player, body(pose.carX, pose.carZ, pose.carY, pose.carHeading, 0)] : [player];
    const dark = sunlight(hour).lights;
    lamps.color.setScalar(0.4 + dark * 3.2);
    pools.visible = dark > 0.04 && pools.count > 0;
    pools.material.opacity = dark * 0.22;
    atlas.material.emissiveIntensity = 0.1 + dark * (0.42 + 0.2 * (activity?.walking ?? 1));
    tick -= dt;
    // keep the lamps and roadside signs when a race closes the streets.
    if (activity?.traffic === 0) {
      vehicles.length = 0;
      tick = 0;
    } else if (tick <= 0) {
      const target = Math.min(16, Math.max(0, Math.round(14 * (activity?.traffic ?? 1))));
      populate(pose, target, initial, below);
      tick = 0.82;
    }
    const moving = [...fleet, contact];
    for (const mesh of moving) mesh.count = 0;
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      if (!advance(v, Math.min(0.1, Math.max(0, dt)), player)) {
        vehicles.splice(i, 1);
        continue;
      }
      draw(v, dark);
    }
    moving.forEach(sendCrowd);
  }
  // more roads have arrived.
  update.renew = () => (stale = true);
  return update;
}
