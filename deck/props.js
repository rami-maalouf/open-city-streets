import { streetClearance, surfaceHeight } from "./spatial.js";
import { unnamed } from "./street-name.js";
import * as T from "./three.js";
import { glows } from "./air.js";
import { sendCrowd } from "./crowds.js";
import { mobile } from "./mobile.js";
import { canvasMap, randomStream, streetName } from "./surfaces.js";

const up = new T.Vector3(0, 1, 0);
const steel = 0x9ba3a7,
  dark = 0x252b31;
const gravity = 9.81;
const tick = 1 / 120;

function signTexture(banner) {
  const map = canvasMap(banner ? 160 : 256, 384, (ctx, w, h) => {
    ctx.fillStyle = banner ? "#093273" : "#f3f7f0";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    if (banner) {
      ctx.fillStyle = "#006fb2";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, h);
      ctx.lineTo(w, h * 0.65);
      ctx.fill();
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(80, 75, 43, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#da2837";
      ctx.font = "bold 65px Georgia";
      ctx.fillText("T", 80, 98);
      ctx.translate(97, 240);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = "white";
      ctx.font = "bold 44px Arial";
      ctx.fillText("TORONTO", 0, 0);
    } else {
      ctx.strokeStyle = ctx.fillStyle = "#036038";
      ctx.lineWidth = 10;
      ctx.strokeRect(9, 9, w - 18, h - 18);
      ctx.beginPath();
      ctx.arc(128, 136, 97, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = "bold 175px Arial";
      ctx.fillText("P", 128, 195);
      ctx.font = "bold 36px Arial";
      ctx.fillText("PAY HERE", 128, 290);
      ctx.fillRect(42, 331, 172, 9);
      ctx.beginPath();
      ctx.moveTo(187, 313);
      ctx.lineTo(222, 335);
      ctx.lineTo(187, 357);
      ctx.fill();
    }
  });
  map.flipY = true;
  return map;
}

// the names of the streets around the player share one picture, white letters on blue. a sign
// knows its place in it, and only a new name goes to the graphics card. a sign that nobody can
// read yet is plain blue, so the picture has room for the names of any part of any city.
const columns = 2, rows = 16;
// metres from which a name can be read, and how many signs get theirs in one frame.
const legible = 260, written = 2;
function streetSigns(renderer) {
  const face = new T.PlaneGeometry(2.76, 0.6).translate(0, 5.92, 0.25), places = [];
  const height = mobile ? 128 : 192, width = Math.round(height * 4.6);
  let material, map, page;
  function open() {
    map = new T.DataTexture(null, columns * width, rows * height, T.RedFormat);
    // there is nothing to copy yet. three.js only sets the memory aside.
    map.source.dataReady = false;
    map.generateMipmaps = true;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.magFilter = T.LinearFilter;
    map.anisotropy = 8;
    map.flipY = true;
    map.needsUpdate = true;
    page = document.createElement("canvas");
    page.width = width;
    page.height = height;
    material = new T.MeshStandardMaterial({ map, color: 0x13558b });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float slot;")
        .replace("#include <uv_vertex>", `#include <uv_vertex>
          // the corner of the picture is empty.
          vMapUv = slot < 0.0 ? vec2(-1.0) : (vec2(mod(slot, ${columns}.0), floor(slot / ${columns}.0)) + vMapUv) / vec2(${columns}.0, ${rows}.0);`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>",
        "diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), texture2D(map, vMapUv).r);");
    };
  }
  function paint(name, i) {
    if (!material) open();
    streetName(page.getContext("2d"), name, width, height);
    const at = new T.Vector2((i % columns) * width, Math.floor(i / columns) * height);
    const picture = new T.CanvasTexture(page);
    renderer.copyTextureToTexture(picture, map, null, at);
    picture.dispose();
  }
  function take(name) {
    let i = places.findIndex((place) => place.name === name);
    if (i < 0) {
      i = places.findIndex(({ uses }) => !uses);
      if (i < 0) i = places.length;
      if (i >= columns * rows) return -1;
      places[i] = { name, uses: 0 };
      paint(name, i);
    }
    places[i].uses++;
    return i;
  }
  return {
    // a face and a material for some signs. they start without their names.
    parts(count) {
      if (!material) open();
      const geometry = face.clone();
      geometry.setAttribute("slot", new T.InstancedBufferAttribute(new Float32Array(count).fill(-1), 1));
      return [geometry, material];
    },
    // give the signs of a mesh their names, a few in each frame, or take the places back.
    write({ geometry: { attributes: { slot } }, userData: { names } }, near, most = written) {
      for (let i = 0; i < names.length; i++) if (near ? slot.array[i] < 0 && most-- > 0 : slot.array[i] >= 0) {
        if (!near) places[slot.array[i]].uses--;
        slot.array[i] = near ? take(names[i]) : -1;
        slot.needsUpdate = true;
      }
    },
  };
}

// each design shares a single metal mesh across the district. the signs have
// separate front and back faces so the lettering reads correctly both ways.
function prototype(kind, detailed) {
  const metal = [];
  const contacts = [];
  const rods = [];
  const lenses = [];
  let centre, panel;
  const offset = kind === "lamp" ? -0.58 : kind === "signal" ? -2.15 : 0;
  function add(shape, colour) {
    const rgb = new T.Color(colour);
    const colours = new Float32Array(shape.attributes.position.count * 3);
    for (let i = 0; i < colours.length; i += 3) rgb.toArray(colours, i);
    metal.push(shape.setAttribute("color", new T.Float32BufferAttribute(colours, 3)));
  }
  function tube(x, y, u, v, r, top = r, colour = steel) {
    const length = Math.hypot(u - x, v - y);
    rods.push({
      start: new T.Vector3(x - offset, y - centre, 0),
      delta: new T.Vector3(u - x, v - y, 0),
      radius: r,
    });
    const shape = new T.CylinderGeometry(top, r, length, detailed ? 10 : 7);
    shape.rotateZ(Math.atan2(x - u, v - y)).translate((x + u) / 2, (y + v) / 2, 0);
    add(shape, colour);
  }
  function plate(w, h, x, y, gap) {
    const front = new T.PlaneGeometry(w, h).translate(x, y, gap);
    const back = new T.PlaneGeometry(w, h).rotateY(Math.PI).translate(x, y, -gap);
    panel = T.mergeGeometries([front, back]);
  }
  // contact spheres use the local centre of mass as their origin.
  function support(x, y, radius, z = 0) {
    contacts.push({ local: new T.Vector3(x - offset, y - centre, z), radius });
  }
  if (kind === "lamp") {
    centre = 4.9;
    tube(0, 0, 0, 9.4, 0.12, 0.07);
    tube(0, 9.2, -3.32, 9.74, 0.067);
    add(new T.BoxGeometry(1.15, 0.18, 0.42).translate(-3.36, 9.71, 0), steel);
    add(new T.BoxGeometry(1, 0.04, 0.38).translate(-3.36, 9.61, 0), 0xf9f5de);
    if (detailed) {
      tube(0, 0, 0, 0.48, 0.205, 0.205, dark);
      tube(0, 8.15, -2.1, 9.64, 0.058);
      for (const h of [4.55, 6.55]) {
        tube(0, h, 0.96, h, 0.036, 0.036, dark);
        support(0.96, h, 0.04);
      }
      plate(0.78, 1.98, 0.52, 5.55, 0.001);
    }
    support(0, 0.16, detailed ? 0.2 : 0.12);
    for (const h of [2.4, 4.7, 7]) support(0, h, 0.12 - h * 0.005);
    support(0, 9.38, 0.075);
    support(-3.8, 9.7, 0.215);
    support(-2.9, 9.7, 0.215);
  } else if (kind === "signal") {
    centre = 5.05;
    tube(0, 0, 0, 7.45, 0.145, 0.08);
    tube(0, detailed ? 7.32 : 7.18, -7.3, 7.1, 0.11, 0.065);
    if (detailed) tube(0, 6.1, -4.5, 7.18, 0.075);
    support(0, 0.14, 0.15);
    for (const h of [2.4, 4.7, 7.4]) support(0, h, 0.12);
    for (const x of [-2.4, -4.8, -7.3]) support(x, 7.12, 0.11);
    add(new T.BoxGeometry(2.81, 0.65, 0.065).translate(0, 5.92, 0.207), steel);
    for (const x of [-1.35, 1.35]) support(x, 5.92, 0.32, 0.2);
    rods.push({
      start: new T.Vector3(-1.38 - offset, 5.92 - centre, 0.2),
      delta: new T.Vector3(2.76, 0, 0),
      radius: 0.26,
    });
    function head(x, y) {
      add(new T.BoxGeometry(0.74, 1.69, 0.26).translate(x, y, 0.22), dark);
      add(new T.BoxGeometry(0.43, 1.33, 0.12).translate(x, y, 0.38), 0xffae08);
      // dark lenses travel with the housing. traffic overlays the powered colours.
      const face = detailed ? 0.64 : 0.47;
      for (const dy of [-0.43, 0, 0.43]) {
        const lens = new T.CylinderGeometry(0.185, 0.185, face - 0.43, detailed ? 10 : 6);
        add(lens.rotateX(Math.PI / 2).translate(x, y + dy, (face + 0.43) / 2), 0x15181c);
      }
      lenses.push(new T.Vector3(x, y - 0.43, face));
      for (const dy of [-0.55, 0.55]) support(x, y + dy, 0.35, 0.31);
      rods.push({
        start: new T.Vector3(x - offset, y - 0.55 - centre, 0.31),
        delta: new T.Vector3(0, 1.1, 0),
        radius: 0.35,
      });
    }
    head(-6.6, 6.25);
    if (detailed) head(0, 4.6);
  } else if (kind === "parking") {
    centre = 1.98;
    tube(0, 0, 0, 3.5, 0.047);
    add(new T.BoxGeometry(0.48, 0.72, 0.03).translate(0, 3.13, 0), steel);
    plate(0.46, 0.7, 0, 3.13, 0.052);
    support(0, 0.05, 0.05);
    for (const x of [-0.21, 0.21]) {
      support(x, 2.81, 0.052);
      support(x, 3.45, 0.052);
    }
  } else {
    centre = 0.465;
    tube(0, 0, 0, 0.9, 0.12);
    tube(0, 0.84, 0, 0.93, 0.126, 0.126, 0xd5d8d8);
    tube(0, 0.74, 0, 0.79, 0.121, 0.121, 0xffb521);
    support(0, 0.12, 0.12);
    support(0, 0.81, 0.126);
  }
  return {
    metal: T.mergeGeometries(metal),
    panel,
    lenses,
    contacts,
    rods,
    radius: Math.max(...contacts.map(({ local, radius }) => local.length() + radius)),
    centre,
    balance: new T.Vector3(offset, centre, 0),
  };
}

// the number of each kind in the files of the city.
export const furniture = ["lamp", "signal", "parking", "bollard"];
const special = { lamp: "banner", signal: "twin-signal" };
export const designOf = (kind, detailed) => (detailed && special[kind]) || kind;

// the heads of a traffic light, from its place in the street.
export function signalHeads({ x, z, angle = 0, side, detailed }) {
  const yaw = angle + (side === -1 ? Math.PI : 0), dx = -Math.sin(yaw), dz = -Math.cos(yaw);
  const stand = new T.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  return prototype("signal", detailed).lenses.map((lens) => {
    const { x, y, z } = lens.applyMatrix4(stand);
    return { x, y, z, dx, dz };
  });
}

// draw the furniture of the streets around the player, a block at a time.
const block = 256;
function street(scene, renderer) {
  const metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.58, roughness: 0.38 });
  const designs = new Map(), signs = streetSigns(renderer);
  function design(kind, detailed) {
    const key = designOf(kind, detailed);
    if (!designs.has(key)) {
      const made = prototype(kind, detailed), parts = [[made.metal, metal]];
      if (made.panel) parts.push([made.panel, new T.MeshStandardMaterial({ map: signTexture(key === "banner") })]);
      designs.set(key, { ...made, key, parts });
    }
    return designs.get(key);
  }
  function batch(name, geometry, material, items) {
    const mesh = new T.InstancedMesh(geometry, material, items.length);
    mesh.name = name;
    mesh.receiveShadow = true;
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, item.start);
      item.copies.push({ mesh, i });
    });
    mesh.computeBoundingSphere();
    return mesh;
  }
  return {
    // one thing of each design, see index.furniture in scene/pack/scenery.mjs.
    samples(stock) {
      const group = new T.Object3D(), start = new T.Matrix4();
      const one = (name, ...parts) => group.add(batch("street-" + name, ...parts, [{ start, copies: [] }]));
      for (const kind of furniture) for (const detailed of [false, true]) {
        const key = designOf(kind, detailed);
        if (detailed === (key !== kind) && stock.includes(key)) for (const part of design(kind, detailed).parts) one(key, ...part);
      }
      if (stock.includes("names")) one("names", ...signs.parts(1));
      return group;
    },
    // write the names on the signs of a mesh when the player comes near.
    read: signs.write,
    // the things of one cell, as { items, meshes }.
    build({ names, props }) {
      const blocks = new Map(), items = [];
      for (let i = 0; i < props.count; i++) {
        const kind = furniture[props.kind[i]], x = props.x[i], z = props.z[i];
        const made = design(kind, props.detailed[i]);
        // blender's xy ground becomes x,-z. the mast points toward the road.
        const yaw = props.angle[i] + (props.side[i] === -1 ? Math.PI : 0);
        const base = kind === "parking" ? 0.15 : kind === "bollard" ? 0.16 : 0;
        const start = new T.Matrix4().makeRotationY(yaw).setPosition(x, base, z);
        const item = { id: props.id[i], kind, x, z, design: made, start, copies: [], sign: names[props.sign[i]] };
        const key = made.key + Math.floor(x / block) + "," + Math.floor(z / block);
        if (!blocks.has(key)) blocks.set(key, []);
        blocks.get(key).push(item);
        items.push(item);
      }
      const meshes = [];
      for (const list of blocks.values()) {
        const { key, parts } = list[0].design;
        for (const [geometry, material] of parts) {
          const mesh = batch("street-" + key, geometry, material, list);
          mesh.castShadow = true;
          meshes.push(mesh);
        }
        // a signal can have the name of its street.
        const named = list.filter(({ sign }) => sign && !unnamed.test(sign));
        if (!named.length) continue;
        const mesh = batch("street-names", ...signs.parts(named.length), named);
        mesh.userData.names = named.map(({ sign }) => sign);
        mesh.addEventListener("dispose", () => {
          signs.write(mesh, false);
          mesh.geometry.dispose();
        });
        meshes.push(mesh);
      }
      if (meshes.length) scene.add(...meshes);
      return { items, meshes };
    },
  };
}

function moveInstance(mesh, index, matrix, body) {
  mesh.setMatrixAt(index, matrix);
  mesh.instanceMatrix.needsUpdate = true;
  // a fast hit can throw the whole assembly outside its original batch bounds.
  if (body) {
    const bounds = mesh.boundingSphere;
    const reach = bounds.center.distanceTo(body.position) + body.item.design.radius;
    bounds.radius = Math.max(bounds.radius, reach);
  }
}

function place({ copies }, matrix, body) {
  for (const { mesh, i } of copies) moveInstance(mesh, i, matrix, body);
}

function dislodge(item, vx, vz, nx, nz) {
  const { kind, design, start } = item;
  const position = design.balance.clone().applyMatrix4(start);
  const rotation = new T.Quaternion().setFromRotationMatrix(start);
  // the collision normal points back to the car. older replays only store velocity.
  const velocity = new T.Vector3(vx, 0, vz);
  if (Number.isFinite(nx + nz) && nx * nx + nz * nz > 0) {
    const normal = new T.Vector3(nx, 0, nz).normalize();
    const closing = Math.max(0, -velocity.dot(normal));
    velocity.addScaledVector(normal, closing).clampLength(0, 0.25 * closing);
    velocity.addScaledVector(normal, -closing);
  }
  // a bumper impulse below the centre of mass sweeps the base forward first.
  // the long mast carries most of its inertia, the offset head also gives it yaw.
  const arm = design.balance.clone().negate();
  // an off-centre tear at the mounting bolts keeps a head-on hit from
  // balancing an inverted lamp exactly on its narrow arm.
  if (kind === "lamp" || kind === "signal") arm.z = 0.08;
  arm.applyQuaternion(rotation);
  arm.y += Math.min(0.64, design.centre * 0.6);
  const inverseInertia = 3 / (design.centre * design.centre);
  const speed = velocity.length();
  velocity.multiplyScalar(1.14 / (1 + arm.y ** 2 * inverseInertia));
  velocity.y = Math.min(5.5, 0.55 + speed * 0.2);
  const angular = new T.Vector3().crossVectors(arm, velocity).multiplyScalar(inverseInertia);
  angular.clampLength(0, 12);
  return {
    item,
    position,
    angular,
    velocity,
    rotation,
    inverseInertia,
    remainder: 0,
    age: 0,
    resting: 0,
    lastPosition: position.clone(),
    lastRotation: rotation.clone(),
    support: null,
    struck: false,
    axial: { lamp: 1.2, signal: 0.06, parking: 25 }[kind] ?? 0,
    contacts: design.contacts.map((point) => ({ ...point, x: Infinity, z: Infinity, ground: 0 })),
  };
}

// impulse at an end of the pole changes both its linear and angular velocity.
// short fixed-size substeps keep the rotating lamp head from tunnelling through the road.
function motion(scene, burst, clearance) {
  const groundAt = surfaceHeight(scene);
  const r = new T.Vector3(),
    axis = new T.Vector3(),
    tangent = new T.Vector3(),
    normal = new T.Vector3(),
    // street clearance writes x and z only. keep this normal horizontal
    // even if a simultaneous roof contact has a vertical component.
    wall = new T.Vector3(),
    before = new T.Vector3(),
    previous = new T.Vector3(),
    mast = new T.Vector3();
  const priorRotation = new T.Quaternion(),
    rotationStep = new T.Quaternion(),
    matrix = new T.Matrix4();

  function collide(body, localX, n) {
    const { velocity, angular, inverseInertia } = body;
    tangent.crossVectors(angular, r).add(velocity);
    const approach = -tangent.dot(n);
    if (approach <= 0) return;
    if (!body.struck && approach > 3 && body.age > 0.25) {
      const { x, y, z } = body.position;
      burst(x + r.x, y + r.y, z + r.z, velocity.x, velocity.z, false);
      body.struck = true;
    }
    // the long shaft is much easier to roll than to tip end over end.
    const lever = axis.crossVectors(r, n).dot(mast);
    const restitution = approach > 1 ? 0.23 : 0;
    const impulse =
      ((1 + restitution) * approach) /
      (1 + axis.lengthSq() * inverseInertia + body.axial * lever * lever);
    tangent.addScaledVector(n, approach);
    const friction = Math.min(
      (0.56 * impulse) / (tangent.length() || 1),
      1 / (1 + r.lengthSq() * inverseInertia + body.axial * localX ** 2),
    );
    tangent.multiplyScalar(-friction).addScaledVector(n, impulse);
    velocity.add(tangent);
    angular.addScaledVector(axis.crossVectors(r, tangent), inverseInertia);
    angular.addScaledVector(mast, body.axial * axis.dot(mast));
  }

  // closest point on each rod against three rounded sections of the car.
  // sampling just the ends would let the middle of a long pole cut through it.
  const base = new T.Vector3(), delta = new T.Vector3(), centre = new T.Vector3();
  function carContact(body, car) {
    const { position, rotation, item } = body;
    if (
      !Number.isFinite(car.carX + car.carZ + car.carHeading) ||
      car.carriageway ||
      (position.x - car.carX) ** 2 + (position.z - car.carZ) ** 2 > (item.design.radius + 3) ** 2
    ) return false;
    const dx = Math.sin(car.carHeading), dz = -Math.cos(car.carHeading);
    let contact = false;
    for (const rod of item.design.rods) {
      base.copy(rod.start).applyQuaternion(rotation);
      delta.copy(rod.delta).applyQuaternion(rotation);
      for (let i = -1; i <= 1; i++) {
        centre.set(car.carX + i * 1.26 * dx, i ? 0.23 : 0.53, car.carZ + i * 1.26 * dz);
        centre.sub(position);
        const t = Math.max(0, Math.min(1, (centre.dot(delta) - base.dot(delta)) / delta.lengthSq()));
        r.copy(base).addScaledVector(delta, t);
        normal.subVectors(r, centre);
        normal.y = Math.max(0, normal.y);
        const depth = 1 + rod.radius - normal.length();
        if (depth <= 0) continue;
        if (normal.lengthSq() < 1e-8) normal.copy(up);
        else normal.normalize();
        position.addScaledVector(normal, depth);
        collide(body, rod.start.x + rod.delta.x * t, normal);
        contact = true;
      }
    }
    return contact;
  }

  function step(body, dt, car) {
    const { position, velocity, angular, rotation } = body;
    previous.copy(position);
    priorRotation.copy(rotation);
    velocity.y -= gravity * dt;
    // quadratic drag limits the range and spin of fast launches.
    velocity.multiplyScalar(1 / (1 + 0.015 * velocity.length() * dt));
    position.addScaledVector(velocity, dt);
    const spin = angular.length();
    if (spin > 0.0001) {
      axis.copy(angular).multiplyScalar(1 / spin);
      rotation.premultiply(rotationStep.setFromAxisAngle(axis, spin * dt)).normalize();
      angular.multiplyScalar(1 / (1 + 0.065 * spin * dt));
    }
    mast.copy(up).applyQuaternion(rotation);
    let grounded = carContact(body, car);
    if (grounded) {
      const support = (body.support ??= {});
      support.x = car.carX;
      support.z = car.carZ;
      support.age = body.age;
    } else if (body.support && body.age - body.support.age >= 0.1) body.support = null;
    for (const point of body.contacts) {
      r.copy(point.local).applyQuaternion(rotation);
      // sweep each support so a fast-spinning end cannot cross a wall in one tick.
      before.copy(point.local).applyQuaternion(priorRotation).add(previous);
      const dx = position.x + r.x - before.x,
        dz = position.z + r.z - before.z;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.00001) {
        const safe = clearance(before.x, before.z, dx / distance, dz / distance, distance, wall);
        if (safe < distance) {
          const depth = -(dx * wall.x + dz * wall.z) * (1 - safe / distance);
          position.addScaledVector(wall, depth + 0.0001);
          collide(body, point.local.x, wall);
        }
      }
      const floor = position.y + r.y - point.radius;
      if (floor > 0.2) continue;
      const x = position.x + r.x,
        z = position.z + r.z;
      if (Math.hypot(x - point.x, z - point.z) > 0.4) {
        point.x = x;
        point.z = z;
        point.ground = groundAt(x, z);
      }
      if (floor >= point.ground) continue;
      grounded = true;
      position.y += point.ground - floor;
      collide(body, point.local.x, up);
    }
    if (grounded) {
      angular.multiplyScalar(Math.exp(-1.8 * dt));
      velocity.x *= Math.exp(-1.15 * dt);
      velocity.z *= Math.exp(-1.15 * dt);
    }
    body.age += dt;
    // measure actual travel instead of instantaneous velocities, which oscillate
    // as contact shifts between the head and foot of the pole.
    const chord = 4 * (1 - body.lastRotation.dot(rotation) ** 2);
    // allow a post wedged against masonry to sleep once it stops rocking.
    const wedged = body.age > 8;
    const tolerance = wedged ? 0.12 : 0.04;
    if (
      position.distanceToSquared(body.lastPosition) > tolerance ** 2 ||
      chord * body.item.design.radius ** 2 > tolerance ** 2
    ) {
      body.lastPosition.copy(position);
      body.lastRotation.copy(rotation);
      body.resting = 0;
    } else if (grounded && (position.y < 0.65 || wedged || body.support)) body.resting += dt;
  }

  return function advance(body, dt, car) {
    body.remainder += dt;
    while (body.remainder + 1e-10 >= tick && body.resting <= 0.5) {
      step(body, tick, car);
      body.remainder -= tick;
    }
    const origin = r.copy(body.item.design.balance).applyQuaternion(body.rotation).negate();
    origin.add(body.position);
    place(body.item, matrix.makeRotationFromQuaternion(body.rotation).setPosition(origin), body);
    return body.resting > 0.5;
  };
}

function particles(scene, random) {
  const capacity = 160;
  function batch(material) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), material, capacity);
    mesh.frustumCulled = mesh.visible = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  const sparks = batch(
    glows(new T.MeshBasicMaterial({
      color: new T.Color(0xffb349).multiplyScalar(6),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })),
  );
  const shards = batch(new T.MeshStandardMaterial({ color: 0x656e75, metalness: 0.5, roughness: 0.41 }));
  const live = [];
  const shape = new T.Object3D(),
    direction = new T.Vector3();
  function burst(x, y, z, vx, vz, debris) {
    for (let i = 0; i < (debris ? 25 : 13); i++) {
      if (live.length === capacity) live.shift();
      const spark = !debris || i > 5;
      const angle = random() * Math.PI * 2,
        speed = 1 + random() * (spark ? 6 : 3);
      live.push({
        spark,
        age: 0,
        life: spark ? 0.2 + random() * 0.5 : 2.3 + random(),
        position: new T.Vector3(x, y, z),
        velocity: new T.Vector3(
          vx * 0.24 + Math.cos(angle) * speed,
          random() * 5 + 0.8,
          vz * 0.24 + Math.sin(angle) * speed,
        ),
      });
    }
  }

  function update(dt) {
    if (!live.length) return false;
    sparks.count = shards.count = 0;
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i];
      p.age += dt;
      if (p.age >= p.life) {
        live.splice(i, 1);
        continue;
      }
      p.velocity.y -= gravity * dt;
      p.position.addScaledVector(p.velocity, dt);
      if (p.position.y < 0.045) {
        p.position.y = 0.045;
        p.velocity.y *= -0.3;
        p.velocity.x *= 0.68;
        p.velocity.z *= 0.68;
      }
      shape.position.copy(p.position);
      const size = Math.min(1, (p.life - p.age) * 4);
      if (p.spark) {
        shape.scale.set(0.023, 0.06 + 0.016 * p.velocity.length(), 0.023).multiplyScalar(size);
        shape.quaternion.setFromUnitVectors(up, direction.copy(p.velocity).normalize());
        shape.updateMatrix();
        sparks.setMatrixAt(sparks.count++, shape.matrix);
      } else {
        shape.scale.set(0.13, 0.051, 0.089).multiplyScalar(size);
        shape.rotation.set(p.age * 9, i, p.age * 14);
        shape.updateMatrix();
        shards.setMatrixAt(shards.count++, shape.matrix);
      }
    }
    sendCrowd(sparks);
    sendCrowd(shards);
    return live.length > 0;
  }
  function reset() {
    live.length = sparks.count = shards.count = 0;
    sparks.visible = shards.visible = false;
  }
  return { burst, update, reset };
}

export function createProps(scene, life, renderer) {
  const { build, samples, read } = street(scene, renderer);
  const random = randomStream(548);
  const effects = particles(scene, random);
  const clearance = streetClearance(life, { staticOnly: true, radius: 0.16 });
  const advance = motion(scene, effects.burst, clearance);
  // everything that stands here, by its number in the simulation. what a car knocked over
  // stays in broken while its street is away, with the place where it came to rest.
  const cells = new Map(), here = new Map(), broken = new Map();
  const supported = new Map(), moving = new Map();
  let last = "";

  life.use({
    add(cell) {
      if (!cell.props) return;
      const { items, meshes } = build(cell);
      cells.set(cell, { items, meshes });
      for (const item of items) {
        here.set(item.id, item);
        const hit = broken.get(item.id);
        if (hit?.rest) place(item, hit.rest);
        else if (hit) moving.set(item.id, dislodge(item, ...hit.push));
      }
    },
    remove(cell) {
      const { items, meshes } = cells.get(cell) ?? { items: [], meshes: [] };
      cells.delete(cell);
      for (const { id, copies: [{ mesh, i }] } of items) {
        here.delete(id);
        moving.delete(id);
        supported.delete(id);
        if (broken.has(id)) mesh.getMatrixAt(i, (broken.get(id).rest = new T.Matrix4()));
      }
      for (const mesh of meshes) mesh.removeFromParent().dispose();
    },
  });

  function sync(value) {
    if (value === last) return 0;
    last = value;
    if (!value) {
      for (const id of broken.keys()) if (here.has(id)) place(here.get(id), here.get(id).start);
      broken.clear();
      supported.clear();
      moving.clear();
      effects.reset();
      return 0;
    }
    let hits = 0;
    for (const row of value.split(";")) {
      const [id, ...push] = row.split(",").map(Number);
      if (broken.has(id) || !Number.isFinite(push[0] + push[1])) continue;
      broken.set(id, { push });
      hits++;
      const item = here.get(id);
      if (!item) continue;
      moving.set(id, dislodge(item, ...push));
      effects.burst(item.x, 0.45, item.z, push[0], push[1], true);
    }
    return hits;
  }

  function update(pose, dt) {
    for (const { meshes } of cells.values()) for (const mesh of meshes) {
      const lamp = mesh.name === "street-lamp";
      if (!lamp && mesh.name !== "street-names") continue;
      const { center, radius } = mesh.boundingSphere, away = Math.hypot(pose.x - center.x, pose.z - center.z) - radius;
      if (lamp) mesh.visible = away <= 550;
      // a sign keeps its name a little longer, so a turn at the edge does not paint it again.
      else if (away < legible || away > legible + 60) read(mesh, away < legible);
    }
    const elapsed = Math.min(0.1, Math.max(0, dt));
    // a lamp resting on the roof falls again when the driver pulls away.
    for (const [id, body] of supported) {
      if (Math.hypot(pose.carX - body.support.x, pose.carZ - body.support.z) < 0.15) continue;
      supported.delete(id);
      body.resting = 0;
      body.support = null;
      moving.set(id, body);
    }
    for (const [id, body] of moving) {
      if (advance(body, elapsed, pose)) {
        moving.delete(id);
        if (body.support) supported.set(id, body);
      }
    }
    return effects.update(elapsed) || moving.size > 0;
  }
  return {
    sync,
    update,
    samples,
    broken,
    get active() {
      return moving.size;
    },
  };
}
