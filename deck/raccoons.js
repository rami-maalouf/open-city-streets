import * as T from "./three.js";
import { darkens } from "./air.js";
import { canvasMap, randomStream } from "./surfaces.js";

const capacity = 32;
const tau = Math.PI * 2;
const hip = 0.26;
const mask = 0x29252a, silver = 0xb8b2a7, cream = 0xfff7e5, coal = 0x151519;
const tones = [0xfff9ef, 0xe3e4ea, 0xffead5, 0xdbd0c8].map((rgb) => new T.Color(rgb));

// one small grain texture for the whole population. align the guard hairs with
// the spine and tail, and comb them away from the nose on the cheeks.
function furMap() {
  const random = randomStream(329);
  return canvasMap(128, 128, (ctx, w, h) => {
    ctx.fillStyle = "#d2d2d2";
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 3800; i++) {
      const x = random() * w, y = random() * h;
      ctx.strokeStyle = random() < 0.42 ? "#15171963" : "#ffffff9e";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + random() * 2 - 1, y + 1 + random() * 7);
      ctx.stroke();
    }
  });
}

// loft sections around the vertical axis, or along the spine for the coat
// and tail. paint each marking directly into the shared vertex colours.
function shape() {
  const vertices = [], colors = [], indices = [], uv = [];
  const ink = new T.Color();
  function loft(sides, rows, axial = false) {
    const radius = Math.max(...rows.map(([, w, d]) => Math.max(w, d)));
    const repeats = Math.ceil(tau * radius * 4);
    let distance = 0;
    rows.forEach(([height, width, depth, offset, color, centre = 0, snout = 0], j) => {
      const h = typeof height === "function" ? height(0) : height;
      if (j) {
        const [prev, w, d] = rows[j - 1];
        distance += Math.hypot(h - (typeof prev === "function" ? prev(0) : prev), width - w, depth - d);
      }
      for (let i = 0; i <= sides; i++) {
        const t = (i / sides + (axial ? 0 : 0.5)) * tau, x = Math.sin(t), z = Math.cos(t);
        const side = centre + width * x;
        if (axial) vertices.push(side, offset - depth * z, height);
        else {
          const y = typeof height === "function" ? height(Math.abs(x)) : height;
          vertices.push(side, y, offset + depth * z + snout * Math.max(0, z) ** 9);
        }
        uv.push(i / sides * repeats, distance * 4);
        ink.setHex(typeof color === "function" ? color(Math.abs(x), z) : color);
        colors.push(ink.r, ink.g, ink.b);
        if (!i || !j) continue;
        const d = vertices.length / 3 - 1, b = d - sides - 1;
        indices.push(b - 1, b, d - 1, b, d, d - 1);
      }
    });
  }
  function oval(color, x, y, z, w, h, d, sides = 8) {
    loft(sides, [-1, -0.6, 0, 0.6, 1].map((s) => {
      const r = Math.sqrt(1 - s * s);
      return [y + s * h, w * r, d * r, z, color, x];
    }));
  }
  function finish() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return { loft, oval, finish };
}

function face() {
  const { loft, oval, finish } = shape();
  const grey = 0x877e73;
  const cheek = (x, z) => z < -0.08 ? grey : x > 0.78 ? mask : cream;
  const band = (x, z) => z < -0.08 ? grey : x < 0.15 ? silver : mask;
  const brow = (x, z) => z < 0.15 ? grey : x < 0.21 ? 0x665d53 : cream;
  const stripe = (height) => (x) => height - 0.025 * x ** 3 + 0.006 * Math.sin(x * Math.PI);
  loft(24, [
    [-0.088, 0, 0, 0.02, silver],
    [-0.066, 0.087, 0.07, 0.009, silver, 0, 0.048],
    [-0.048, 0.117, 0.085, 0, cream, 0, 0.055],
    [(x) => -0.031 - 0.013 * x ** 3, 0.128, 0.092, 0, cheek, 0, 0.049],
    [stripe(-0.016), 0.126, 0.095, 0, cheek, 0, 0.042],
    [stripe(-0.005), 0.119, 0.094, 0, band, 0, 0.026],
    [stripe(0.012), 0.109, 0.094, 0, band, 0, 0.01],
    [stripe(0.022), 0.104, 0.092, 0, band],
    [stripe(0.029), 0.101, 0.091, 0, brow],
    [stripe(0.043), 0.092, 0.084, 0, brow],
    [0.053, 0.087, 0.08, 0, grey],
    [0.077, 0.063, 0.063, -0.008, grey],
    [0.089, 0, 0, -0.02, silver],
  ]);
  for (const side of [-1, 1]) {
    loft(10, [
      [0.032, 0.038, 0.026, -0.012, grey, 0.065 * side],
      [0.075, 0.042, 0.023, -0.022, cream, 0.077 * side],
      [0.105, 0.03, 0.018, -0.026, cream, 0.086 * side],
      [0.118, 0.015, 0.012, -0.029, silver, 0.089 * side],
      [0.122, 0, 0, -0.03, silver, 0.09 * side],
    ]);
    oval(mask, 0.081 * side, 0.08, -0.006, 0.028, 0.032, 0.012);
    oval(0x0b0807, 0.049 * side, 0.011, 0.084, 0.015, 0.013, 0.011);
    oval(0xffeed4, 0.046 * side, 0.015, 0.094, 0.0033, 0.003, 0.002, 5);
    for (let j = 0; j < 3; j++) {
      const y = -0.051 + j * 0.008;
      loft(3, [
        [0.096, 0.0016, 0.0016, y, grey, 0.036 * side],
        [0.129, 0.0009, 0.0009, y - 0.003, cream, 0.084 * side],
        [0.146, 0.0002, 0.0002, y - 0.022 + j * 0.01, cream, 0.122 * side],
      ], true);
    }
  }
  oval(coal, 0, -0.028, 0.141, 0.023, 0.017, 0.015);
  oval(0x655e58, -0.003, -0.02, 0.153, 0.009, 0.002, 0.002);
  return finish();
}

function model() {
  const coat = shape(), tail = shape(), leg = shape(), paw = shape();
  const fur = (x, z) => z < -0.78 ? 0x675f5b : z > 0.69 ? 0x7a726b : x > 0.86 ? silver : 0x968e84;
  coat.loft(16, [
    [-0.268, 0, 0, -0.025, mask],
    [-0.247, 0.083, 0.096, -0.004, fur],
    [-0.194, 0.131, 0.143, 0.008, fur],
    [-0.113, 0.145, 0.157, 0.015, fur],
    [-0.028, 0.141, 0.149, 0.008, fur],
    [0.083, 0.122, 0.125, 0.004, fur],
    [0.151, 0.102, 0.113, 0.011, fur],
    [0.205, 0.084, 0.093, 0.017, silver],
    [0.237, 0, 0, 0.022, 0x817561],
  ], true);
  const rings = [[-0.446, 0, 0, -0.07, coal]];
  for (let i = 0; i < 10; i++) {
    const t = i / 10;
    const radius = 0.034 + 0.028 * Math.sin(t * Math.PI) + 0.014 * t;
    for (const edge of [0, 0.85]) {
      const u = t + edge / 10;
      rings.push([-0.43 + u * 0.43, radius, radius, -0.075 - 0.065 * Math.sin(u * 4.2), i % 2 ? silver : mask]);
    }
  }
  tail.loft(10, rings, true);
  leg.loft(8, [
    [-0.209, 0.022, 0.024, 0, coal],
    [-0.136, 0.026, 0.035, -0.016, mask],
    [-0.087, 0.035, 0.043, -0.009, 0x493f38],
    [-0.05, 0.045, 0.053, 0.003, 0x897c6b],
    [0.008, 0.048, 0.057, 0.006, 0x998f7c],
    [0.049, 0.024, 0.04, 0, silver],
  ]);
  paw.oval(coal, 0, 0, 0.013, 0.027, 0.019, 0.046, 6);
  for (const side of [-1, 0, 1]) {
    const tip = 0.069 - 0.005 * Math.abs(side);
    paw.loft(5, [
      [0.029, 0.01, 0.01, -0.008, coal, 0.012 * side],
      [tip - 0.006, 0.008, 0.009, -0.008, mask, 0.014 * side],
      [tip, 0, 0, -0.008, mask, 0.014 * side],
    ], true);
  }
  return {
    coat: coat.finish(), face: face(), tail: tail.finish(), leg: leg.finish(), paw: paw.finish(),
  };
}

function shadow() {
  const g = new T.PlaneGeometry(0.68, 1.25, 10, 10).rotateX(-Math.PI / 2);
  const uv = g.attributes.uv, color = [];
  for (let i = 0; i < uv.count; i++) {
    const r = (uv.getX(i) - 0.5) ** 2 + (uv.getY(i) - 0.5) ** 2;
    color.push(0, 0, 0, 0.77 * Math.max(0, 1 - r * 4) ** 3);
  }
  return g.setAttribute("color", new T.Float32BufferAttribute(color, 4));
}

export function createRaccoons(scene) {
  const fur = new T.MeshStandardMaterial({ map: furMap(), vertexColors: true, roughness: 0.9, envMapIntensity: 0.54 });
  const shade = darkens(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  const group = new T.Group(), batches = {};
  group.name = "raccoons";
  for (const [name, geometry] of Object.entries({ ...model(), shadow: shadow() })) {
    const limbs = name === "leg" || name === "paw";
    const mesh = new T.InstancedMesh(geometry, name === "shadow" ? shade : fur, limbs ? 4 * capacity : capacity);
    mesh.name = "raccoon-" + name;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = name !== "shadow";
    // a first colour makes room for all of them, and the shader reads them from the start.
    if (name !== "shadow") mesh.setColorAt(0, new T.Color());
    group.add(mesh);
    batches[name] = mesh;
  }
  scene.add(group);
  const root = new T.Object3D(), joint = new T.Object3D(), matrix = new T.Matrix4();
  function part(mesh, color, x, y, z, pitch = 0, yaw = 0, roll = 0, width = 1, length = 1) {
    joint.position.set(x, y, z);
    joint.rotation.set(pitch, yaw, roll, "YXZ");
    joint.scale.set(width, length, width);
    joint.updateMatrix();
    matrix.multiplyMatrices(root.matrix, joint.matrix);
    mesh.setMatrixAt(mesh.count, matrix);
    if (color) mesh.setColorAt(mesh.count, color);
    mesh.count++;
  }
  function pose(p) {
    const { x, y, z, scale, yaw, gait, motion, alert, sniff, time, style, fall } = p;
    const phase = time * 3.3 + (style % 91);
    const bob = 0.003 * Math.sin(phase) + 0.018 * motion * Math.sin(gait * 2);
    const tuck = fall ? Math.abs(Math.sin(fall.roll)) : 0;
    root.position.set(x, y, z);
    root.scale.setScalar(scale);
    root.rotation.set(0, yaw, 0);
    root.updateMatrix();
    part(batches.shadow, null, 0, 0.008, -0.058, 0, 0, 0, fall ? 1 / (1 + fall.height) : 1);
    root.position.y += fall ? fall.height : (hip + bob) * scale;
    if (fall) root.rotation.set(fall.pitch, yaw, fall.roll, "YXZ");
    root.updateMatrix();
    const tint = tones[style % tones.length];
    part(batches.coat, tint, 0, 0, 0, 0.13 * sniff - 0.09 * alert);
    part(batches.face, tint, 0, 0.014 + 0.063 * alert - 0.097 * sniff, 0.249,
      0.16 - 0.32 * alert + sniff * (0.65 + 0.1 * Math.sin(phase * 4)),
      0.25 * Math.sin(phase * 0.62) * (1 - tuck), 0.08 * Math.sin(phase));
    part(batches.tail, tint, 0, -0.014, -0.213, 0.13 + motion * 0.35 + 0.115 * Math.sin(phase),
      0.36 * Math.cos(phase * 0.65) * (1 - tuck) + motion * 0.1 * Math.sin(gait));
    // diagonal pairs swing together at a trot. solve each hip against the
    // foot so breathing and body bounce never lift a planted paw.
    for (const end of [-1, 1]) for (const side of [-1, 1]) {
      const front = end > 0;
      const angle = gait + (side === end ? 0 : Math.PI) + (front ? 0 : 0.48 * (1 - motion));
      const stride = 0.126 * Math.min(1, motion * 2.6) * Math.sin(angle);
      const lift = 0.064 * motion * Math.max(0, Math.cos(angle)) ** 2;
      const down = fall ? 0.209 - 0.119 * tuck - 0.015 * Math.sin(Math.PI * tuck) : 0.209 + bob - lift;
      const footX = side * ((front ? 0.069 : 0.089) - 0.016 * tuck), footZ = end * 0.155;
      const pitch = -Math.atan2(stride, down);
      part(batches.leg, tint, footX, -0.032, footZ, pitch, 0, 0, front ? 0.93 : 1.23, Math.hypot(down, stride) / 0.209);
      part(batches.paw, tint, footX, -0.032 - down, footZ + stride, -lift * 4, side * 0.1);
    }
  }
  function draw(animals) {
    for (const mesh of group.children) mesh.count = 0;
    for (let i = 0; i < Math.min(capacity, animals.length); i++) pose(animals[i]);
    for (const mesh of group.children) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }
  function dispose() {
    scene.remove(group);
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    fur.map.dispose();
    fur.dispose();
    shade.dispose();
  }
  return { draw, dispose };
}
