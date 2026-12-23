import { streetClearance, surfaceHeight } from "./spatial.js";
import * as T from "./three.js";
import { glows } from "./air.js";
import { known, smallThings } from "./furniture.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";
import { canvasMap, randomStream, streetName } from "./surfaces.js";

const up = new T.Vector3(0, 1, 0);
const steel = 0x9ba3a7,
  dark = 0x252b31;
const gravity = 9.81;
const tick = 1 / 120;

function bannerTexture() {
  const map = canvasMap(160, 384, (ctx, w, h) => {
    ctx.fillStyle = "#093273";
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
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
  });
  map.flipY = true;
  return map;
}

// the names of the streets around the player share one picture, white letters on the colour of
// the city. a sign knows its place in it, and only a new name goes to the graphics card. a sign
// that nobody can read yet is plain, so the picture has room for the names of any part of any city.
const columns = 2, rows = 16;
// metres from which a name can be read, and how many signs get theirs in one frame.
const legible = 260, written = 2;
function streetSigns(renderer) {
  const face = new T.PlaneGeometry(2.76, 0.6).translate(0, 5.92, 0.25), places = [];
  const height = mobile ? 128 : 192, width = Math.round(height * 4.6);
  let material, map, page, left = 0;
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
    material = new T.MeshStandardMaterial({ map, color: place.plate });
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
  function forget(item) {
    if (item.slot >= 0) places[item.slot].uses--;
    item.slot = -1;
  }
  return {
    // the face of a sign and its material. slot says which name an instance shows.
    parts(count) {
      if (!material) open();
      const geometry = face.clone(), slot = new T.InstancedBufferAttribute(new Float32Array(count).fill(-1), 1);
      geometry.setAttribute("slot", slot.setUsage(T.DynamicDrawUsage));
      return [geometry, material];
    },
    // a sign takes its name when the player comes near, a few signs in each frame. it keeps the
    // name a little longer, so a turn at the edge does not paint it again.
    read(item, away) {
      if (item.slot < 0 && away < legible && left > 0) {
        left--;
        item.slot = take(item.sign);
      } else if (away > legible + 60) forget(item);
    },
    forget,
    next: () => (left = written),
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

// the number of each kind in the files of the city. the first two are tall, and a driver sees them
// from afar. the others are small things of the pavement, see furniture.js.
export const furniture = [
  "lamp", "signal", "parking", "bollard", "bin", "hydrant", "bench", "rack", "bike", "moped",
  "newsbox", "postbox", "planter", "table", "chair", "board", "cart", "meter", "shelter", "generator",
];
// the height of a pavement, or of the ground in a park.
export const floor = (park) => (park ? 0.03 : 0.145);
const special = { lamp: "banner", signal: "twin-signal" };
export const designOf = (kind, detailed) => (detailed && special[kind]) || (kind === "lamp" || kind === "signal" ? kind : "things");

// the heads of a traffic light, from its place in the street.
export function signalHeads({ x, z, angle = 0, side, detailed }) {
  const yaw = angle + (side === -1 ? Math.PI : 0), dx = -Math.sin(yaw), dz = -Math.cos(yaw);
  const stand = new T.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  return prototype("signal", detailed).lenses.map((lens) => {
    const { x, y, z } = lens.applyMatrix4(stand);
    return { x, y, z, dx, dz };
  });
}

// draw the furniture of the streets around the player. one mesh holds all things of a design, so
// a full corner costs no more draws than an empty one. in each frame it takes those that the
// camera can see, and what stands close by from every side, because the mirrors look back.
const afar = 550, close = 60, shaded = 300;
const room = 768;
function street(scene, renderer) {
  const metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.58, roughness: 0.38 });
  const designs = new Map(), signs = streetSigns(renderer), things = smallThings(scene);
  function crowd(name, geometry, material, count = room) {
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.name = "street-" + name;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    return mesh;
  }
  function partsOf(made) {
    const parts = [[made.metal, metal]];
    if (made.panel) parts.push([made.panel, new T.MeshStandardMaterial({ map: bannerTexture() })]);
    return parts;
  }
  const made = new Map();
  function design(kind, detailed) {
    const key = designOf(kind, detailed);
    if (!made.has(key)) {
      const model = prototype(kind, detailed);
      made.set(key, { ...model, key, parts: partsOf(model) });
    }
    return made.get(key);
  }
  // the meshes of a design come with the first thing that needs them. a second set throws the
  // shadows, because these also fall into the picture from things beside it.
  function stock(model) {
    if (!designs.has(model)) {
      const meshes = model.parts.map((part) => crowd(model.key, ...part)), shades = model.parts.map((part) => crowd(model.key, ...part));
      for (const shade of shades) {
        shade.castShadow = true;
        shade.name += "-shadow";
        shade.onBeforeShadow = () => (shade.count = shade.userData.count);
        shade.onAfterShadow = () => (shade.count = 0);
      }
      designs.set(model, { meshes, shades, groups: new Set() });
      scene.add(...meshes, ...shades);
    }
    return designs.get(model);
  }
  let named;
  const put = (mesh, { at }) => mesh.count < mesh.instanceMatrix.count && at.toArray(mesh.instanceMatrix.array, mesh.count++ * 16);
  function send(mesh) {
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
    mesh.instanceMatrix.needsUpdate = mesh.count > 0;
  }
  const view = new T.Frustum(), ball = new T.Sphere(), lens = new T.Matrix4(), eye = new T.Vector2(), shone = new T.Vector2(Infinity, 0);
  let dirty = true;
  return {
    // one thing of each design, see index.furniture in scene/pack/scenery.mjs.
    samples(stock) {
      const group = new T.Object3D();
      const one = (name, ...part) => {
        const mesh = crowd(name, ...part, 1);
        mesh.castShadow = name !== "names";
        mesh.setMatrixAt(mesh.count++, lens.identity());
        group.add(mesh);
      };
      for (const kind in special) for (const detailed of [false, true]) {
        const key = designOf(kind, detailed);
        if (stock.includes(key)) for (const part of design(kind, detailed).parts) one(key, ...part);
      }
      if (stock.includes("things")) group.add(things.sample());
      if (stock.includes("names")) one("names", ...signs.parts(1));
      return group;
    },
    // the things of one cell, in a group for each design.
    build({ names, props }) {
      dirty = true;
      const groups = new Map(), small = [];
      for (let i = 0; i < props.count; i++) {
        const kind = furniture[props.kind[i]], x = props.x[i], z = props.z[i], tall = kind in special;
        if (!tall && !known(kind)) continue;
        // blender's xy ground becomes x,-z. the mast points toward the road. a small thing stands on
        // the pavement, or with detailed on the ground of a park.
        const yaw = props.angle[i] + (props.side[i] === -1 ? Math.PI : 0), base = tall ? 0 : floor(props.detailed[i]);
        const start = new T.Matrix4().makeRotationY(yaw).setPosition(x, base, z), item = { id: props.id[i], kind, x, z, start, at: start.clone() };
        if (!tall) {
          small.push(item);
          continue;
        }
        const model = design(kind, props.detailed[i]);
        if (!groups.has(model)) groups.set(model, { model, items: [], box: new T.Box3() });
        const { items, box } = groups.get(model);
        items.push(Object.assign(item, { design: model, sign: names[props.sign[i]], slot: -1 }));
        box.expandByPoint(ball.center.set(x, base, z));
      }
      for (const group of groups.values()) {
        stock(group.model).groups.add(group);
        group.ball = group.box.getBoundingSphere(new T.Sphere());
        // a thing that a car has hit flies a little.
        group.ball.radius += group.model.radius + 40;
      }
      things.add(small);
      return [...groups.values(), { items: small }];
    },
    remove(groups) {
      dirty = true;
      for (const group of groups) {
        if (!group.model) things.remove(group.items);
        else {
          designs.get(group.model).groups.delete(group);
          group.items.forEach(signs.forget);
        }
      }
    },
    // what a hit needs to know about a thing, and what follows when it has moved.
    solid: (item) => (item.design ??= things.body(item.kind)),
    moved: (item) => item.level && things.move(item),
    // without a camera everything around the place shows.
    show(pose, camera, flying) {
      eye.set(pose.x, pose.z);
      things.show(pose);
      if (camera) view.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      signs.next();
      if (named) named.count = 0;
      const shade = dirty || flying || shone.distanceTo(eye) > 6;
      if (shade) shone.copy(eye);
      dirty = false;
      for (const [{ radius }, { meshes, shades, groups }] of designs) {
        for (const mesh of meshes) mesh.count = 0;
        if (shade) for (const mesh of shades) mesh.count = 0;
        for (const group of groups) {
          const gone = Math.hypot(group.ball.center.x - eye.x, group.ball.center.z - eye.y) - group.ball.radius;
          if (gone > afar) {
            group.items.forEach(signs.forget);
            continue;
          }
          const seen = !camera || gone < close || view.intersectsSphere(group.ball);
          for (const item of group.items) {
            const [x, y, z] = [item.at.elements[12], item.at.elements[13], item.at.elements[14]], away = Math.hypot(x - eye.x, z - eye.y);
            if (shade && away < shaded) for (const mesh of shades) put(mesh, item);
            if (!seen || away > afar) continue;
            if (camera && away > close) {
              // the camera may still turn a little before this frame is drawn.
              ball.set(ball.center.set(x, y, z), 2 * radius + 0.06 * away);
              if (!view.intersectsSphere(ball)) continue;
            }
            for (const mesh of meshes) put(mesh, item);
            if (!item.sign) continue;
            if (!named) scene.add((named = crowd("names", ...signs.parts(room))));
            signs.read(item, away);
            named.geometry.attributes.slot.array[named.count] = item.slot;
            put(named, item);
          }
        }
        for (const mesh of meshes) send(mesh);
        if (!shade) continue;
        for (const mesh of shades) {
          send(mesh);
          mesh.userData.count = mesh.count;
          mesh.count = 0;
        }
      }
      if (!named) return;
      send(named);
      named.geometry.attributes.slot.needsUpdate = named.count > 0;
    },
  };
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
    rotationStep = new T.Quaternion();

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
    body.item.at.makeRotationFromQuaternion(body.rotation).setPosition(origin);
    return body.resting > 0.5;
  };
}

function particles(scene, random) {
  const capacity = 160;
  function batch(material) {
    const mesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), material, capacity);
    mesh.frustumCulled = false;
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
    sparks.instanceMatrix.needsUpdate = shards.instanceMatrix.needsUpdate = true;
    return live.length > 0;
  }
  function reset() {
    live.length = sparks.count = shards.count = 0;
  }
  return { burst, update, reset };
}

export function createProps(scene, life, renderer) {
  const { build, remove, show, samples, solid, moved } = street(scene, renderer);
  const random = randomStream(548);
  const effects = particles(scene, random);
  const clearance = streetClearance(life, { staticOnly: true, radius: 0.16 });
  const advance = motion(scene, effects.burst, clearance);
  // everything that stands here, by its number in the simulation. what a car knocked over
  // stays in broken while its street is away, with the place where it came to rest.
  const cells = new Map(), here = new Map(), broken = new Map();
  const supported = new Map(), moving = new Map();
  let last = "";

  function knock(item, push) {
    solid(item);
    moving.set(item.id, dislodge(item, ...push));
  }

  life.use({
    add(cell) {
      if (!cell.props) return;
      const groups = build(cell);
      cells.set(cell, groups);
      for (const item of groups.flatMap(({ items }) => items)) {
        here.set(item.id, item);
        const hit = broken.get(item.id);
        if (hit?.rest) item.at.copy(hit.rest);
        else if (hit) knock(item, hit.push);
      }
    },
    remove(cell) {
      const groups = cells.get(cell) ?? [];
      cells.delete(cell);
      for (const { id, at } of groups.flatMap(({ items }) => items)) {
        here.delete(id);
        moving.delete(id);
        supported.delete(id);
        if (broken.has(id)) broken.get(id).rest = at;
      }
      remove(groups);
    },
  });

  function sync(value) {
    if (value === last) return 0;
    last = value;
    if (!value) {
      for (const id of broken.keys()) {
        const item = here.get(id);
        if (!item) continue;
        item.at.copy(item.start);
        moved(item);
      }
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
      knock(item, push);
      effects.burst(item.x, 0.45, item.z, push[0], push[1], true);
    }
    return hits;
  }

  function update(pose, dt, camera) {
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
      moved(body.item);
    }
    show(pose, camera, moving.size > 0);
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
