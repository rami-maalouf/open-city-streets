import { splitWheels, trafficPaint } from "./wheels.js";
import { cellOf } from "./cells.js";
import { transfer } from "./traffic-contact.js";
import { reportImpact } from "./drive-controls.js";
import * as T from "./three.js";
import { darkens, glows } from "./air.js";
import { sendCrowd } from "./crowds.js";
import { aroundEye, follow } from "./motion.js";
import { place } from "./location.js";
import { lensGap } from "./poles.js";
import { canvasMap } from "./surfaces.js";
import { lampPosition, lensGlow } from "./lenses.js";
import { sunlight } from "./time.js";
import { gardinerFlow } from "./gardiner-flow.js";
import { trafficFlow } from "./traffic-flow.js";

// the low roof light and both front door decals share a single instanced draw.
function taxiTrim(batch) {
  const map = canvasMap(512, 256, (ctx) => {
    ctx.fillStyle = "#181b20";
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = "#fff5cd";
    ctx.fillRect(87, 9, 338, 90);
    ctx.fillStyle = "#ffbb38";
    for (const x of [11, 437]) ctx.fillRect(x, 9, 64, 90);
    ctx.fillStyle = "#10151c";
    ctx.textAlign = "center";
    ctx.font = "900 93px Arial";
    ctx.fillText("TAXI", 256, 87);
    ctx.font = "900 79px Arial";
    ctx.fillText("NYC", 203, 221);
    ctx.beginPath();
    ctx.arc(353, 192, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.clearRect(321, 159, 64, 16);
    ctx.clearRect(344, 174, 18, 52);
  });
  map.flipY = true;
  const light = new T.BoxGeometry(0.78, 0.21, 0.36);
  const { position, uv } = light.attributes;
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0) {
      position.setX(i, position.getX(i) * 0.85);
      position.setZ(i, position.getZ(i) * 0.62);
    }
    // only the front and rear faces carry lettering. sample black for the casing.
    if (Math.abs(light.attributes.normal.getZ(i))) uv.setY(i, 0.51 + uv.getY(i) * 0.48);
    else uv.setXY(i, 0.5, 0.55);
  }
  light.translate(0, 1.54, -0.24);
  const doors = [-1, 1].map((side) => {
    const decal = new T.PlaneGeometry(0.94, 0.235);
    const tex = decal.attributes.uv;
    for (let i = 0; i < tex.count; i++) tex.setY(i, 0.025 + tex.getY(i) * 0.45);
    return decal
      .rotateX(-0.06)
      .rotateY((side * Math.PI) / 2)
      .translate(side * 0.92, 0.63, 0.32);
  });
  return batch(
    T.mergeGeometries([light, ...doors]),
    new T.MeshBasicMaterial({ map, alphaTest: 0.5, toneMapped: false }),
  );
}

function plates() {
  const map = canvasMap(2048, 128, (ctx) => {
    for (let i = 0; i < 8; i++) {
      ctx.save();
      ctx.translate(i * 256, 0);
      ctx.fillStyle = "#183158";
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = "#f8f6ea";
      ctx.fillRect(5, 5, 246, 118);
      ctx.fillStyle = "#163364";
      ctx.textAlign = "center";
      ctx.font = "bold 22px Arial";
      ctx.fillText(place.plate, 128, 30);
      ctx.font = "bold 58px Arial";
      ctx.fillText(place.prefixes[i] + " " + (239 + 83 * i), 128, 95, 220);
      ctx.restore();
    }
  });
  map.flipY = true;
  const plate = new T.MeshBasicMaterial({ map });
  plate.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      "#include <uv_vertex>\nvMapUv.x=(vMapUv.x+mod(float(gl_InstanceID),8.))/8.;",
    );
  };
  return plate;
}

function pavement(shadow) {
  const map = canvasMap(96, 256, (ctx, w, h) => {
    if (shadow) {
      ctx.filter = "blur(4px)";
      ctx.fillStyle = "#000e";
      ctx.beginPath();
      ctx.roundRect(17, 33, 62, 190, 23);
      ctx.fill();
      ctx.filter = "blur(2px)";
      ctx.fillStyle = "#000e";
      for (const x of [18, 69]) for (const y of [64, 178]) ctx.fillRect(x, y, 9, 15);
    } else {
      for (const x of [35, 61]) {
        ctx.save();
        ctx.translate(x, 128);
        ctx.scale(0.33, 1);
        const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 127);
        fade.addColorStop(0, "#ffeeda43");
        fade.addColorStop(0.64, "#ffeeda17");
        fade.addColorStop(1, "#ffeeda00");
        ctx.fillStyle = fade;
        ctx.beginPath();
        ctx.moveTo(0, 210);
        ctx.lineTo(-121, -155);
        ctx.lineTo(121, -155);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  });
  map.flipY = true;
  return (shadow ? darkens : glows)(new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    ...(shadow ? {} : { blending: T.AdditiveBlending }),
  }));
}

const paints = [0xf3f6f8, 0x355682, 0xf3f0ea, 0x273949, 0x89817c, 0xa03939, 0xabadba, 0x2c2f34].map(
  (t) => new T.Color(t),
);
const crossover = [0xc12a30, 0x9aacbc, 0x272a30, 0xecdfba, 0x1b4263, 0xa2221d].map((t) => new T.Color(t));

// metres from which a lamp of a traffic light shows, and how many lights can show at once.
const lampSight = 420, lampRoom = 384;

export function createTraffic(scene, life, cars, services, broken) {
  let fleet = [];
  const streetCapacity = 32;
  const elevatedCapacity = place.key === "toronto-drive" ? 32 : 0;
  const expressway = elevatedCapacity && gardinerFlow(elevatedCapacity, place.regionMap?.lanes);
  // with room for a car that broke down and the truck that comes for it.
  const capacity = streetCapacity + elevatedCapacity + 2;
  const flow = trafficFlow(life, { capacity: streetCapacity, services, broken });
  const root = new T.Object3D();
  root.name = "traffic";
  const meshes = [];
  function batch(geometry, material, n = capacity) {
    const mesh = new T.InstancedMesh(geometry, material, n);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = material.isMeshStandardMaterial;
    // a first colour makes room for all of them, and the shader reads them from the start.
    mesh.setColorAt(0, new T.Color());
    root.add(mesh);
    meshes.push(mesh);
    return mesh;
  }
  const lensMaterial = new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false });
  const models = cars.map((car) => {
    const model = splitWheels(car);
    const paint = trafficPaint(car);
    const wheels = car.material.clone();
    model.shapes = model.parts.map((part, k) => batch(part, k ? wheels : paint));
    model.headlight = lampPosition(model.front, 1);
    model.taillight = lampPosition(model.rear, -1);
    model.indicator = lampPosition(model.rear, -1, 0.765);
    const { min, max } = new T.Box3().setFromBufferAttribute(car.geometry.attributes.position);
    model.roof = max.y;
    // what moves with the car, from just above the road up to a lamp on its roof: its middle and half of its size.
    model.box = [[0, 0.17 + max.y / 2, (min.z + max.z) / 2], [max.x + 0.06, 0.13 + max.y / 2, (max.z - min.z) / 2 + 0.08]];
    model.front = batch(model.front, lensMaterial);
    model.back = batch(model.rear, lensMaterial);
    return model;
  });
  const tag = batch(new T.PlaneGeometry(0.33, 0.165).rotateY(Math.PI), plates());
  const taxis = place.taxis && taxiTrim(batch);
  const yellow = taxis && new T.Color(0xffbe0a).multiplyScalar(1.22);
  const patch = batch(new T.PlaneGeometry(3.05, 6.1).rotateX(-Math.PI / 2), pavement(true));
  const spill = batch(new T.PlaneGeometry(5.7, 12).rotateX(-Math.PI / 2), pavement(false));
  const glow = batch(new T.PlaneGeometry(), lensGlow(), capacity * 4);
  const signalMesh = batch(
    new T.CylinderGeometry(0.148, 0.148, 0.014, 10).rotateX(Math.PI / 2),
    lensMaterial,
    lampRoom * 3,
  );
  const amber = batch(new T.BoxGeometry(0.095, 0.063, 0.039), lensMaterial);
  const amberLight = new T.Color(0xffa50d),
    amberPaint = new T.Color(0xf4ae1c);
  const red = new T.Color(0xff2824),
    green = new T.Color(0x26ffc9),
    off = new T.Color(0x2f2924);
  const obj = new T.Object3D(),
    local = new T.Object3D(),
    matrix = new T.Matrix4(),
    shift = new T.Matrix4();
  const frontColor = new T.Color(),
    backColor = new T.Color();
  const centre = new T.Vector3();
  function add(mesh, tint, x, y, z, angle = 0, scale = 1) {
    local.position.set(x, y, z);
    local.rotation.x = angle;
    local.scale.setScalar(scale);
    local.updateMatrix();
    matrix.multiplyMatrices(obj.matrix, local.matrix);
    mesh.setMatrixAt(mesh.count, matrix);
    if (tint) mesh.setColorAt(mesh.count, tint);
    mesh.count++;
  }
  let seconds = 0,
    count = 0,
    lastSignal = -1,
    lastBroken;
  function update(pose, dt, flight, hour, people, trams, closedRoad, camera) {
    seconds += dt;
    const streets = closedRoad ? [] : flow.update(pose, dt, flight, hour, people, trams);
    if (dt > 0)
      transfer(flight || pose.spectating || pose.replay ? null : pose, streets, dt, reportImpact);
    fleet = expressway && !closedRoad ? streets.concat(expressway(pose, dt, flight)) : streets;
    const { lights } = sunlight(hour);
    frontColor.setRGB(0.35 + 0.85 * lights, 0.4 + 0.82 * lights, 0.46 + 0.72 * lights);
    spill.material.opacity = lights;
    glow.material.uniforms.brightness.value = lights;
    tag.material.color.setScalar(0.33 - 0.18 * lights);
    for (const mesh of meshes) if (mesh !== signalMesh) mesh.count = 0;
    const signalTick = Math.floor(seconds * 10);
    if (lastSignal !== signalTick || lastBroken !== broken.size) {
      lastSignal = signalTick;
      lastBroken = broken.size;
      signalMesh.count = 0;
      const { x: eyeX, z: eyeZ } = flight || pose;
      for (const { x: i, z: j, signals } of life.over(eyeX - lampSight, eyeZ - lampSight, eyeX + lampSight, eyeZ + lampSight)) {
        for (let k = 0; k < (signals?.count ?? 0) && signalMesh.count < lampRoom * 3; k++) {
          const x = signals.x[k], z = signals.z[k];
          // the next cell has this light too, for the drivers who see it from there.
          if (cellOf(x) !== i || cellOf(z) !== j || broken.has(signals.prop[k])) continue;
          if ((x - eyeX) ** 2 + (z - eyeZ) ** 2 > lampSight ** 2) continue;
          const dx = signals.dx[k], dz = signals.dz[k], color = flow.color(signals.delay[k]);
          obj.position.set(x - 0.018 * dx, signals.y[k], z - 0.018 * dz);
          obj.rotation.set(0, Math.atan2(dx, dz), 0);
          obj.updateMatrix();
          // the mesh looks at the drivers, so its right is their left.
          const [left, high] = signals.flat[k] ? [lensGap, 0] : [0, lensGap];
          add(signalMesh, color === "green" ? green : off, 0, 0, 0);
          add(signalMesh, color === "amber" ? amberLight : off, left, high, 0);
          add(signalMesh, color === "red" ? red : off, 2 * left, 2 * high, 0);
        }
      }
      sendCrowd(signalMesh);
    }
    // the traffic batches span the city and cannot be culled as a unit. only
    // skip drawing, after movement and contacts. leave room for headlight spill.
    let width, height, marginX, marginY;
    const radius = lights > 0.01 ? 14.5 : 3.6;
    if (camera) {
      camera.updateMatrixWorld();
      width = 1 / camera.projectionMatrix.elements[0];
      height = 1 / camera.projectionMatrix.elements[5];
      marginX = radius * Math.hypot(1, width);
      marginY = radius * Math.hypot(1, height);
    }
    for (const c of fleet) {
      if (camera) {
        centre.set(c.x, (c.roadY ?? 0) + 0.8, c.z).applyMatrix4(camera.matrixWorldInverse);
        if (
          centre.z > radius ||
          Math.abs(centre.x) > marginX - centre.z * width ||
          Math.abs(centre.y) > marginY - centre.z * height
        )
          continue;
      }
      if (aroundEye(c.x, c.roadY ?? 0, c.z, c.dx, c.dz, 2.8, 1.35)) continue;
      const suv = c.style % 4 === 3;
      const taxi = taxis && !suv && c.style % 3 === 0;
      const m = models[Number(suv)];
      obj.position.set(c.x, (c.roadY ?? 0) + 0.018, c.z);
      obj.rotation.set(-(c.roadPitch ?? 0), Math.atan2(c.dx, c.dz) - (c.recovery?.angle ?? 0), 0, "YXZ");
      obj.updateMatrix();
      follow(c, obj.matrix, ...m.box);
      add(
        m.shapes[0],
        c.beacon ? amberPaint : suv ? crossover[Math.floor(c.style / 4)] : taxi ? yellow : paints[c.style % paints.length],
        0,
        0,
        0,
      );
      for (let i = 0; i < 2; i++) {
        local.position.set(0, m.radius, m.axles[i]);
        local.rotation.x = c.s / m.radius;
        local.scale.setScalar(1);
        local.updateMatrix();
        shift.makeTranslation(0, -m.radius, -m.axles[i]);
        matrix.multiplyMatrices(obj.matrix, local.matrix).multiply(shift);
        const wheels = m.shapes[i + 1];
        wheels.setMatrixAt(wheels.count++, matrix);
      }
      add(patch, null, 0, 0.017, 0);
      if (taxi) add(taxis, null, 0, 0, 0);
      add(tag, null, 0, m.plate[1], m.plate[2]);
      add(m.front, frontColor, 0, 0, 0);
      backColor.setRGB(c.braking ? 1 : 0.34 + 0.27 * lights, c.braking ? 0.027 : 0.004, 0.006);
      add(m.back, backColor, 0, 0, 0);
      if (lights > 0.01) {
        add(spill, null, 0, 0.025, 7.65);
        const { headlight, taillight } = m;
        for (const side of [-1, 1]) {
          add(glow, frontColor, side * headlight.x, headlight.y, headlight.z);
          add(glow, backColor, side * taillight.x, taillight.y, taillight.z);
        }
      }
      const blink = seconds % 0.82 < 0.41;
      if (c.indicator && blink) {
        const { x, y, z } = m.indicator;
        add(amber, amberLight, -c.indicator * x, y, z);
      }
      // a car in trouble blinks at all four corners, and a truck at work on its roof.
      if (c.hazard && blink)
        for (const side of [-1, 1])
          for (const { x, y, z } of [m.indicator, m.headlight]) {
            add(amber, amberLight, side * x * 1.08, y, z, 0, 2);
            if (lights > 0.01) add(glow, amberLight, side * x, y, z);
          }
      if (c.beacon)
        for (const side of [-1, 1]) {
          const on = (seconds * 2.6 + (side + 1) / 4) % 1 < 0.35;
          add(amber, on ? amberLight : off, side * 0.36, m.roof + 0.12, -0.1, 0, on ? 3.4 : 3);
          if (on && lights > 0.01) add(glow, amberLight, side * 0.36, m.roof + 0.12, -0.1, 0, 1.5);
        }
    }
    count = fleet.length;
    for (const mesh of meshes) if (mesh !== signalMesh) sendCrowd(mesh);
    return count > 0 || signalMesh.count > 0;
  }
  scene.add(root);
  function dispose() {
    scene.remove(root);
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      if (mesh.material.isMeshBasicMaterial) mesh.material.map?.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }
  return {
    update,
    dispose,
    signal: flow.signal,
    get seconds() {
      return flow.seconds;
    },
    obstacles: flow.obstacles,
    guests: flow.guests,
    flow,
    get fleet() {
      return fleet;
    },
    get count() {
      return count;
    },
  };
}
