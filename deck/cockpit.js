import * as T from "./three.js";
import { follow } from "./motion.js";
import { canvasMap, randomStream } from "./surfaces.js";
import { sunlight } from "./time.js";
import { cabinColours, cluster, dashboardGPS } from "./cockpit-displays.js";

const sides = [-1, 1];
const round = (x, y, z, edge) => new T.RoundedBoxGeometry(x, y, z, edge < 15 ? 1 : 2, edge);
const trim = (color, roughness, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.87 });

// dimensions in millimetres from the driver's eye. assemble each rigid part into
// a batch per finish so stitching, vent slats and buttons cost no extra draws.
function batch(parent) {
  const parts = new Map();
  function put(material, geometry, x, y, z, pitch = 0, yaw = 0, roll = 0) {
    if (!parts.has(material)) parts.set(material, []);
    geometry.rotateZ(roll).rotateX(pitch).rotateY(yaw).translate(x, y, z);
    parts.get(material).push(geometry.index ? geometry.toNonIndexed() : geometry);
  }
  function box(material, x, y, z, w, h, d, edge = 0, ...rotation) {
    put(material, edge ? round(w, h, d, edge) : new T.BoxGeometry(w, h, d), x, y, z, ...rotation);
  }
  function bar(material, a, b, w, d, edge) {
    const start = new T.Vector3(...a);
    const end = new T.Vector3(...b);
    const axis = end.clone().sub(start);
    const shape = round(w, axis.length(), d, edge);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize()));
    put(material, shape, ...start.lerp(end, 0.5).toArray());
  }
  function finish() {
    for (const [material, geometries] of parts) {
      const mesh = new T.Mesh(T.mergeGeometries(geometries), material);
      parent.add(mesh);
    }
  }
  return { put, box, bar, finish };
}

// a rounded face with planar uvs. keep screen pixels away from the bezel.
function screen(w, h, radius, left = 0, right = 1) {
  const xy = [0, 0, 0],
    uv = [(left + right) / 2, 0.5],
    index = [];
  for (let k = 0; k < 4; k++) {
    const dx = k === 0 || k === 3 ? 1 : -1;
    const dy = k < 2 ? 1 : -1;
    for (let j = 0; j <= 6; j++) {
      const a = ((k + j / 6) * Math.PI) / 2;
      const x = dx * (w / 2 - radius) + radius * Math.cos(a);
      const y = dy * (h / 2 - radius) + radius * Math.sin(a);
      xy.push(x, y, 0);
      uv.push(left + (right - left) * (0.5 + x / w), 0.5 + y / h);
      index.push(0, xy.length / 3 - 1, ((xy.length / 3 - 1) % 28) + 1);
    }
  }
  const face = new T.BufferGeometry();
  face.setAttribute("position", new T.Float32BufferAttribute(xy, 3));
  face.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  face.setIndex(index);
  face.computeVertexNormals();
  return face;
}

function leather(perforated) {
  const random = randomStream(6);
  const grain = canvasMap(256, 256, (c, w, h) => {
    const img = c.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 163 + random() * 89;
      img.data.set([v, v, v, 255], i);
    }
    c.putImageData(img, 0, 0);
    if (perforated) {
      for (let j = 0; j < 16; j++) {
        for (let i = 0; i < 12; i++) {
          const x = ((i + 0.25 + (j % 2) / 2) * w) / 12;
          c.fillStyle = "#ddd";
          c.beginPath();
          c.arc(x, j * 16 + 9, 4.5, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "#1b1b1b";
          c.beginPath();
          c.arc(x, j * 16 + 7, 4.5, 0, Math.PI * 2);
          c.fill();
        }
      }
    }
  });
  grain.repeat.set(perforated ? 18 : 5, 2);
  const material = trim(perforated ? 0x29292b : 0x262a33, perforated ? 0.61 : 0.77);
  material.map = material.bumpMap = grain;
  material.bumpScale = 0.00019;
  return material;
}

function cabinFrame({ box, bar, put }, m, mirror) {
  const centre = 320;
  // headlining, windshield rail, side glass frames and door cards
  box(m.hide, centre, 339, 570, 1650, 112, 2110, 54);
  box(m.black, centre, 295, -452, 1455, 105, 124, 39, -0.4);
  // the visor runs above a graduated ceramic dot band inside the windshield.
  const frit = canvasMap(128, 128, (ctx) => {
    for (let row = 0; row < 8; row++) {
      for (let j = 0; j < 8; j++) {
        ctx.beginPath();
        ctx.arc(8 + j * 16, row * 16 + 8, 2 + row, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  frit.repeat.x = 36;
  const edge = new T.MeshBasicMaterial({ map: frit, transparent: true, depthWrite: false });
  put(edge, new T.PlaneGeometry(1434, 61), centre, 264, -531, -0.72);
  for (const side of sides) {
    const x = centre + 820 * side;
    const front = [x, -319, -934];
    const back = [centre + side * 713, 297, -416];
    bar(m.black, front, back, 70, 89, 34);
    bar(m.pillar, [x, -305, -900], [back[0], 292, -384], 57, 94, 28);
    bar(m.pillar, back, [x, 291, 1540], 112, 112, 49);
    box(m.pillar, x, -23, 364, 86, 649, 133, 34);
    box(m.hide, centre + side * 348, 276, -403, 488, 51, 242, 24, -0.08);
    box(m.hide, x, -593, 130, 140, 630, 1830, 46);
    box(m.black, x, -285, 130, 73, 33, 1850, 12);
    box(m.metal, x - side * 64, -369, 149, 18, 14, 1680, 6);
    box(m.strip, x - side * 70, -381, 149, 8, 4, 1680);
    box(m.rubber, x - side * 62, -514, -115, 113, 73, 610, 31);
    box(m.black, x - side * 70, -437, -298, 33, 72, 205, 16);
    box(m.metal, x - side * 83, -431, -288, 20, 23, 155, 9, 0, -side * 0.11);
    box(m.pillar, x - side * 75, -374, -610, 21, 134, 210, 10);
    for (let i = 0; i < 20; i++) box(m.black, x - side * 86, -370, -689 + i * 8, 3, 92, 3);
    // mirrored side housings receive just the corresponding edge of the rear image
    const mx = x + side * 123;
    bar(m.black, [x, -265, -605], [mx, -178, -656], 54, 64, 22);
    box(m.paint, mx, -157, -658, 238, 134, 110, 51, 0, -side * 0.48);
    box(m.black, mx - side * 12, -154, -618, 237, 127, 72, 36, 0, -side * 0.48);
    const start = side < 0 ? 1 : 0.47;
    const glass = screen(213, 102, 37, start, start - 0.47);
    put(mirror, glass, mx - side * 26, -153, -581, 0, -side * 0.48);
  }
  box(m.black, centre, -958, 244, 1664, 241, 2368, 35);
  box(m.black, centre, -735, -728, 1588, 407, 246, 30);
  for (const side of sides) {
    box(m.black, centre + side * 778, -733, 380, 126, 552, 2250, 44);
    bar(m.pillar, [centre + side * 732, 260, 1359], [centre + side * 811, -291, 1515], 149, 208, 68);
    box(m.hide, centre + side * 817, -566, 1130, 133, 564, 820, 44);
  }
  box(m.hide, centre, -650, -55, 253, 270, 1070, 57);
  box(m.satin, centre, -562, -295, 238, 117, 593, 36);
  box(m.black, centre, -527, -321, 222, 58, 498, 21);
  box(m.hide, centre, -461, -309, 78, 112, 76, 30, 0.2);
  box(m.metal, centre, -421, -307, 92, 47, 101, 23, 0.2);
  box(m.black, centre, -412, -307, 91, 35, 100, 16, 0.2);
  box(m.hide, centre, -494, 205, 222, 100, 467, 43);
  box(m.hide, centre, -412, 1185, 1565, 486, 237, 67, -0.14);
  for (const x of [0, 654]) {
    box(m.hide, x, -399, 339, 518, 670, 212, 87, -0.18);
    box(m.hide, x, -44, 385, 308, 198, 202, 71);
    box(m.hide, x, -137, 1114, 286, 184, 183, 60);
    box(m.hide, x, -650, 34, 513, 180, 513, 87);
    for (const sign of sides) {
      box(m.rubber, x + sign * 177, -369, 203, 104, 531, 198, 50, -0.16, -sign * 0.27);
      box(m.satin, x + sign * 78, -133, 366, 22, 132, 22, 9);
    }
  }
  box(m.hide, centre, -505, 1510, 1610, 532, 263, 93);
  box(m.black, centre, 255, 1520, 1640, 167, 122, 34);
  // the housing is tilted towards the driver's left-hand seat.
  bar(m.black, [320, 278, -544], [280, 171, -525], 40, 32, 13);
  box(m.black, 273, 167, -531, 254, 85, 40, 19, 0.075, -0.23);
  const rear = screen(238, 66, 12, 1, 0);
  put(mirror, rear, 268, 165, -510, 0.075, -0.23);
  box(m.strip, 261, 126, -506, 9, 2, 4, 1, 0, -0.23);
}

function dashboard({ box, put }, m, gauges, gps) {
  box(m.hide, 321, -480, -879, 1670, 353, 291, 65);
  box(m.black, 310, -320, -1000, 1600, 31, 80, 14);
  // stepped leather hood, satin surround and recessed virtual cluster
  box(m.hide, 0, -340, -844, 458, 225, 289, 51, -0.04);
  box(m.black, 0, -339, -735, 440, 217, 91, 42, -0.23);
  box(m.satin, 0, -335, -696, 421, 169, 26, 12, -0.23);
  put(m.black, screen(418, 166, 15), 0, -332, -681, -0.23);
  put(gauges, screen(388, 144, 15), 0, -331, -679, -0.23);
  // the upper seam runs around the instrument binnacle and across the dash
  for (let i = -75; i < 187; i++) {
    if (Math.abs(i) < 33) box(m.yarn, i * 5.8, -224, -757, 3.9, 1.5, 1.7);
    else if (Math.abs(i) > 40) box(m.yarn, i * 5.8, -303.5, -823, 3.9, 1.5, 1.7);
  }
  // uninterrupted vent slot and backlit brushed trim across to the passenger door
  box(m.black, 320, -372, -721, 1584, 72, 67, 13);
  for (let i = 0; i < 5; i++) box(m.satin, 320, -348 - 12 * i, -688, 1540, 4, 14, 1.9, -0.16);
  for (const x of [-315, 646, 976]) {
    box(m.black, x, -375, -677, 75, 15, 30, 6);
    box(m.metal, x, -374, -660, 59, 7, 5, 2);
  }
  // taper the fascia into the door panels, then form the glove box below
  for (const x of [-434, 1074]) {
    box(m.black, x, -373, -701, 61, 77, 63, 14);
    box(m.metal, x, -373, -675, 49, 66, 12, 6);
    box(m.black, x, -373, -669, 41, 58, 9, 4);
  }
  box(m.metal, 320, -412, -692, 1561, 9, 27, 4);
  box(m.strip, 320, -423, -695, 1560, 4, 15);
  box(m.hide, 320, -532, -723, 1574, 209, 109, 32);
  box(m.black, 817, -547, -663, 499, 188, 33, 16);
  box(m.hide, 817, -549, -662, 496, 186, 38, 16);
  box(m.metal, 804, -478, -639, 116, 12, 20, 6);
  // offset the tilted centre screen towards the driver
  box(m.black, 393, -317, -660, 328, 194, 51, 23, -0.14, -0.24);
  put(m.metal, screen(320, 180, 16), 387, -313, -634, -0.14, -0.24);
  put(m.black, screen(317, 177, 15), 386.6, -312.8, -632.5, -0.14, -0.24);
  put(gps, screen(298, 159, 8), 386, -312.5, -631, -0.14, -0.24);
  box(m.black, 367, -447, -627, 314, 62, 74, 20, -0.22, -0.24);
  for (const side of sides) {
    const x = 356 + side * 110;
    const z = -578 + side * 27;
    put(m.metal, new T.CylinderGeometry(21, 21, 27, 36), x, -444, z, Math.PI / 2 - 0.22, -0.24);
    put(m.rubber, new T.CylinderGeometry(17, 17, 31, 36), x, -444, z, Math.PI / 2 - 0.22, -0.24);
    box(m.legend, x - 4, -432, z + 13, 1.5, 7, 4);
  }
  for (let i = -2; i <= 2; i++) {
    box(m.rubber, 354 + i * 30, -441, -584 + i * 7.4, 29, 28, 12, 4, -0.2, -0.24);
    box(m.legend, 352 + i * 30, -439, -578 + i * 7.4, 13, 3, 3, 1, -0.2, -0.24);
  }
}

function pedal(root, m, x, width) {
  const arm = new T.Object3D();
  arm.position.set(x, -590, -584);
  root.add(arm);
  const { box, finish } = batch(arm);
  box(m.black, 0, -54, 0, 24, 108, 16);
  box(m.satin, 0, -124, 0, width, 115, 18, 8);
  for (let i = 0; i < 6; i++) box(m.black, 0, -163 + i * 15, 10, width - 14, 5, 8);
  finish();
  return arm;
}

function wheelShape() {
  const rim = new T.TorusGeometry(186, 18, 24, 144);
  const p = rim.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const radius = Math.hypot(x, y);
    // flatten the base and swell the leather around the grips at ten and two.
    const grip = Math.exp(-(((y / radius - 0.31) / 0.21) ** 2));
    const section = 1 + 0.4 * grip;
    const scale = (186 - 6 * grip + section * (radius - 186)) / radius;
    p.setXYZ(i, x * scale, y * scale + 20 * Math.max(0, -y / radius) ** 12, p.getZ(i) * section);
  }
  rim.computeVertexNormals();
  return rim;
}

// a single strip lets the steering wheel keep one material when changing cars.
function wheelBadges() {
  const map = canvasMap(512, 128, (ctx) => {
    const disc = (radius, colour) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
    };
    const silver = "#d7dde0";
    ctx.translate(64, 64);
    disc(58, silver);
    disc(54, "#090e19");
    disc(39, silver);
    ctx.fillStyle = "#167ccc";
    for (const a of [0, Math.PI]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 37, a, a + Math.PI / 2);
      ctx.fill();
    }
    ctx.fillStyle = silver;
    ctx.font = "bold 12px Arial";
    ctx.textAlign = "center";
    ctx.fillText("B M W", 0, -40);
    ctx.translate(128, 0);
    disc(61, silver);
    disc(55, "#171922");
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = silver;
      ctx.beginPath();
      ctx.moveTo(0, -59);
      ctx.lineTo(10, 1);
      ctx.lineTo(-10, 1);
      ctx.fill();
      ctx.rotate(2 * Math.PI / 3);
    }
    ctx.translate(128, 0);
    ctx.fillStyle = "#e1b258";
    ctx.beginPath();
    ctx.moveTo(-47, -50);
    for (const [x, y] of [[0, -59], [47, -50], [43, 15], [29, 40], [0, 58], [-29, 40], [-43, 15]])
      ctx.lineTo(x, y);
    ctx.fill();
    ctx.fillStyle = "#0e1017";
    ctx.font = "bold 14px Arial";
    ctx.fillText("PORSCHE", 0, -34);
    for (const [x, y] of [[-40, -27], [2, 4]]) {
      ctx.fillRect(x, y, 38, 10);
      ctx.fillStyle = "#b41e29";
      ctx.fillRect(x, y + 11, 33, 12);
      ctx.fillStyle = "#0e1017";
    }
    disc(16, "#e1b258");
    disc(11, "#201817");
    ctx.translate(128, 0);
    disc(59, "#ffffff");
    disc(52, "#111827");
    ctx.fillStyle = "#ffffff";
    for (const x of [-18, 18]) {
      ctx.beginPath();
      ctx.arc(x, -9, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 3, 28, 0.37, Math.PI - 0.37);
    ctx.stroke();
  });
  map.flipY = true;
  map.repeat.x = 1 / 4;
  return new T.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.3, metalness: 0.5 });
}

function steeringWheel(root, body, m) {
  const group = new T.Object3D();
  group.name = "steering-column";
  group.position.set(0, -330, -472);
  group.rotation.x = -0.31;
  root.add(group);
  const wheel = new T.Object3D();
  wheel.name = "steering-rim";
  group.add(wheel);
  const { box, put, bar, finish } = batch(wheel);
  put(m.rim, wheelShape(), 0, 0, 0);
  put(m.strip, new T.TorusGeometry(186, 18.7, 24, 5, 0.067).rotateZ(Math.PI / 2 - 0.0335), 0, 0, 0);
  for (const side of sides) {
    for (let j = 1; j < 30; j++) {
      const a = side * 0.032 * j;
      box(m.yarn, 172 * Math.sin(a), 172 * Math.cos(a), 12.3, 4, 1.4, 2, 0, 0, 0, -a);
    }
    box(m.metal, side * 107, -3, -12, 148, 60, 24, 11, 0, 0, side * 0.14);
    box(m.black, side * 112, 0, -1, 119, 50, 22, 10, 0, 0, side * 0.14);
    for (const i of [-1, 0, 1]) {
      box(m.rubber, side * (118 + i * 24), 1 + i * 3, 10, 22, 35, 11, 4, 0, 0, side * 0.14);
      box(m.legend, side * (118 + i * 24), 1 + i * 3, 16, 8, 1.5, 1);
    }
    box(m.legend, side * 142, 4, 16, 1.5, 8, 1);
    bar(m.satin, [side * 43, -47, -13], [side * 19, -165, -7], 36, 28, 12);
    body.box(m.black, side * 177, -343, -553, 138, 24, 24, 10, 0, 0, side * 0.2);
    body.box(m.rubber, side * 247, -329, -553, 72, 31, 35, 8, 0, 0, side * 0.2);
    body.box(m.metal, side * 249, -328, -553, 5, 32, 36, 2, 0, 0, side * 0.2);
    body.box(m.satin, side * 161, -291, -554, 22, 105, 10, 4, -0.3, 0, -side * 0.21);
  }
  box(m.black, 0, -9, 2, 158, 133, 82, 40);
  box(m.hide, 0, -7, 17, 151, 126, 81, 41);
  put(m.badge, new T.PlaneGeometry(50, 50), 0, 22, 58.5);
  body.box(m.black, 0, -427, -608, 112, 98, 217, 49, -0.32);
  finish();
  return wheel;
}

// the whole cabin lies in this box: its middle and its half size in metres, from the eye.
export const bounds = [[0.32, -0.34, 0.3], [1.08, 0.745, 1.35]];
const shell = new T.Matrix4(), metre = new T.Vector3(1, 1, 1);

export function createCockpit(scene, camera, mapCanvas, mirrorMap) {
  const root = new T.Object3D();
  root.name = "driver-cockpit";
  // the cabin is a part of the own car.
  root.userData.own = true;
  root.visible = false;
  root.scale.setScalar(0.001);
  scene.add(root);
  const m = {
    badge: wheelBadges(),
    hide: leather(false),
    rim: leather(true),
    black: trim(0x0e1016, 0.67),
    rubber: trim(0x252830, 0.58),
    pillar: trim(0x343640, 0.86),
    metal: trim(0xb3bdc9, 0.28, 0.81),
    satin: trim(0x666b73, 0.36, 0.75),
    paint: trim(0x6788a3, 0.27, 0.57),
    strip: new T.MeshBasicMaterial({ color: 0x71ecdf, toneMapped: false }),
    legend: new T.MeshBasicMaterial({ color: 0xcce2f4, toneMapped: false }),
    yarn: trim(0xb7ac97, 0.83),
  };
  const mirror = mirrorMap ? new T.MeshBasicMaterial({ map: mirrorMap, toneMapped: false }) : m.satin;
  const gauges = cluster();
  const gps = dashboardGPS(mapCanvas);
  // dashboard light is baked into the finishes instead of adding lights to the city
  const backlit = [
    [m.badge, 0x7f92a9],
    [m.hide, 0x182438],
    [m.rim, 0x243244],
    [m.rubber, 0x1a2333],
    [m.black, 0x0b1020],
    [m.metal, 0x425570],
    [m.satin, 0x2e3b51],
    [m.pillar, 0x142237],
  ];
  for (const [material, colour] of backlit) {
    material.emissive.setHex(colour);
    material.emissiveMap = material.map;
  }
  const body = batch(root);
  cabinFrame(body, m, mirror);
  dashboard(body, m, gauges.material, gps.material);
  const wheel = steeringWheel(root, body, m);
  const accelerator = pedal(root, m, 105, 57);
  const brake = pedal(root, m, -43, 108);
  body.finish();
  let lastCabin, lastPaint;
  return {
    root,
    hide() {
      root.visible = false;
    },
    update(pose, hour) {
      const { y, nod, sway } = pose.lean;
      root.position.copy(camera.position);
      root.position.y += y;
      root.rotation.set((pose.roadPitch || 0) - nod, -pose.carHeading, -sway, "YXZ");
      root.visible = true;
      // letters on the displays stay sharp only when the picture knows how the cabin shakes before the eye.
      follow(root, shell.compose(root.position, root.quaternion, metre), ...bounds);
      if (lastPaint !== pose.paint) {
        lastPaint = pose.paint;
        m.paint.color.set(lastPaint || 0x6788a3);
      }
      wheel.rotation.z = pose.rack === undefined ? (-2.7 * pose.steering) / (1 + Math.abs(pose.speed) * 0.12) : -pose.rack * 6.2;
      accelerator.rotation.x = -0.34 + 0.29 * (pose.throttle || 0);
      brake.rotation.x = -0.34 + 0.29 * (pose.brake || 0);
      const night = sunlight(hour).lights;
      const accent = pose.character ? pose.paint : cabinColours[pose.vehicle] || cabinColours.sedan;
      if (lastCabin !== accent) {
        lastCabin = accent;
        const badge = pose.character ? 3 : pose.vehicle === "gt" ? 2 : pose.vehicle === "trail" ? 1 : 0;
        m.badge.map.offset.x = badge * m.badge.map.repeat.x;
        m.badge.color.set(pose.character ? accent : 0xffffff);
        m.strip.color.set(accent);
        m.yarn.color.set(accent);
        m.hide.color.setHex(
          pose.vehicle === "trail" ? 0x543937 : pose.vehicle === "gt" ? 0x27242a : 0x262a33,
        );
      }
      for (const [mat] of backlit) mat.emissiveIntensity = night * 0.68;
      gauges.update(pose, night, accent);
      gps.update(pose, hour, night, accent);
    },
  };
}
