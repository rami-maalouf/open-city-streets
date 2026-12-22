import * as T from "../../deck/three.js";
import { carLoader, motor } from "../../deck/vector.js";
import compressedCar from "../../deck/vector-gt.glb";

function studio() {
  const c = document.createElement("canvas");
  c.width = 1536;
  c.height = 768;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 768);
  for (const [v, col] of [
    [0, "#f9f8f7"],
    [0.19, "#464859"],
    [0.41, "#232734"],
    [0.48, "#2b313b"],
    [0.5, "#121318"],
    [0.535, "#2e3032"],
    [0.6, "#5c5f61"],
    [1, "#7e7f81"],
  ])
    grad.addColorStop(v, col);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1536, 768);
  for (let [x, y, w, h] of [
    [50, 180, 365, 154],
    [470, 280, 145, 86],
    [760, 195, 318, 55],
    [1210, 130, 270, 164],
    [640, 315, 530, 8],
    [1380, 310, 16, 60],
  ]) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, y, w, h);
  }
  for (let [x, y, w, h] of [
    [990, 289, 275, 74],
    [274, 296, 204, 74],
    [65, 328, 277, 41],
    [525, 84, 363, 221],
    [1367, 336, 169, 41],
    [0, 338, 105, 39],
  ]) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, "rgba(232,239,255,.0)");
    g.addColorStop(0.954, "rgba(232,239,255,.72)");
    g.addColorStop(1, "rgba(232,239,255,.0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  const tex = new T.CanvasTexture(c);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}
function shade(wheels) {
  const c = document.createElement("canvas");
  c.width = 800;
  c.height = 1120;
  const ctx = c.getContext("2d");
  const spot = (x, y, rx, ry, opacity) => {
    ctx.save();
    ctx.translate(400 + 200 * x, 560 + 200 * y);
    ctx.scale(200 * rx, 200 * ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (let [k, v] of [
      [0, 1],
      [0.4, 0.91],
      [0.65, 0.57],
      [0.85, 0.14],
      [1, 0],
    ])
      g.addColorStop(k, "rgba(10,9,8," + opacity * v + ")");
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  spot(0.04, -0.085, 1.56, 2.42, 0.44);
  spot(0, -0.035, 1.29, 2.29, 0.97);
  for (let w of wheels) {
    const { x, z } = w.position;
    spot(x * 0.82, z, 0.5, 0.72, 0.95);
    spot(x, z, 0.32, 0.38, 0.94);
    spot(x, z, 0.227, 0.21, 1);
    spot(x, z, 0.21, 0.14, 1);
  }
  const obj = new T.Mesh(
    new T.PlaneGeometry(4, 5.6),
    new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  obj.rotation.x = -Math.PI / 2;
  obj.position.y = -0.005;
  obj.renderOrder = -1;
  return obj;
}


const initialAngle = -0.977;

async function loadCar() {
  const data = Uint8Array.fromBase64 ? Uint8Array.fromBase64(compressedCar) : decode(compressedCar);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  const bytes = await new Response(stream).arrayBuffer();
  return carLoader().parseAsync(bytes, "");
}

function decode(value) {
  const raw = atob(value);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function buildScene(scene, model) {
  const { body, wheels, paint, lights, wing } = motor(model.scene, new T.Object3D());

  paint.metalness = 0.72;
  paint.roughness = 0.225;
  body.getObjectByName("Driver").visible = false;
  paint.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      "float carmine = smoothstep(.18, .61, diffuse.r - max(diffuse.g, diffuse.b)); outgoingLight=mix(outgoingLight*1.06, pow(max(outgoingLight,vec3(0.)),vec3(1.04,1.43,1.39))*vec3(1.22,.87,.81), carmine);\n#include <opaque_fragment>",
    );
  };
  for (let wheel of wheels)
    wheel.traverse((obj) => {
      if (obj.material?.name === "Rim") {
        obj.material.metalness = 0.56;
        obj.material.roughness = 0.29;
        obj.material.color.set(0xd9dce0);
        obj.material.envMapIntensity = 1.2;
      }
      if (obj.material?.name === "Calliper") {
        obj.material.emissive.set(0x640402);
      }
    });
  body.traverse((obj) => {
    if (obj.material?.name === "Glass") {
      obj.material.opacity = 0.84;
      obj.material.envMapIntensity = 1.4;
    }
  });
  wing.visible = false;
  paint.color.set("#dc283a");
  lights.emissiveIntensity = 0.65;
  const group = new T.Group();
  group.add(body, ...wheels);
  scene.add(group);
  scene.add(shade(wheels));
  scene.environment = studio();
  scene.environmentIntensity = 0.95;
  scene.add(new T.HemisphereLight(0xffffff, 0xffedd7, 0.53));
  const direct = (c, i, x, y, z) => {
    const l = new T.DirectionalLight(c, i);
    l.position.set(x, y, z);
    scene.add(l);
  };
  direct(0xfff4ec, 1.45, -4, 6, 3);
  direct(0xf2f8ff, 1.4, 2, 4, -5);
  group.updateMatrixWorld(true);
  const points = [];
  group.traverseVisible((obj) => {
    if (!obj.isMesh) return;
    const p = obj.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 10)
      points.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(obj.matrixWorld));
  });

  return { paint, points };
}

export async function mount(container) {
  const frame = document.createElement("div");
  frame.style.cssText = "width:100%;height:100%;position:relative;";
  const poster = container.querySelector("img");
  frame.append(poster);
  container.append(frame);
  let renderer, model;
  try {
    renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
    model = await loadCar();
  } catch (err) {
    console.warn("Showing the Vector GT still.", err);
    renderer?.dispose();
    return {
      interactive: false,
      turn() {},
      reset() {},
      setColor() {},
      dispose() {
        frame.remove();
      },
    };
  }
  const canvas = renderer.domElement;
  canvas.style.cssText =
    "position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab;";
  canvas.tabIndex = 0;
  canvas.setAttribute(
    "aria-label",
    "Vector GT. Drag or use left and right arrows to rotate. Home resets the view.",
  );
  frame.append(canvas);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(13, 2, 0.05, 34);
  const { paint, points } = buildScene(scene, model);
  let sweep = 0,
    theta = initialAngle,
    width = 0,
    height = 0;
  // fit the actual silhouette, including the roofline, at any rotation.
  function render() {
    if (!width || !height) return;
    // the tour orbits independently of the user's chosen angle.
    const azimuth = theta - 1.55 * sweep;
    const distance = 8.16 - 1.35 * sweep;
    camera.position.set(distance * Math.sin(azimuth), 1.58 + 0.42 * sweep, distance * Math.cos(azimuth));
    camera.lookAt(0, 0.52, 0);
    camera.updateMatrixWorld();
    camera.aspect = width / height;
    let l = 10,
      r = -10,
      b = 10,
      t = -10;
    const v = new T.Vector3();
    for (const p of points) {
      v.copy(p).applyMatrix4(camera.matrixWorldInverse);
      const x = -v.x / v.z,
        y = -v.y / v.z;
      l = Math.min(l, x);
      r = Math.max(r, x);
      b = Math.min(b, y);
      t = Math.max(t, y);
    }
    let span = Math.max((r - l) / camera.aspect / 0.955, (t - b) / 0.89, 0.465 / camera.aspect);
    camera.fov = (360 / Math.PI) * Math.atan(span / 2);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] = (l + r) / (span * camera.aspect);
    camera.projectionMatrix.elements[9] = (t + b) / span + 0.035;
    renderer.render(scene, camera);

    if (!canvas.dataset.ready) {
      canvas.dataset.ready = "true";
      poster.hidden = true;
      poster.style.display = "none";
    }
  }
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let pointer = null,
    previousX = 0,
    previousTime = 0,
    velocity = 0,
    goal = theta;
  let raf = 0,
    visible = true,
    lastFrame = 0,
    disposed = false;
  const controller = new AbortController();
  const on = (element, type, fn) => element.addEventListener(type, fn, { signal: controller.signal });
  function schedule() {
    if (!raf && !disposed && visible && !document.hidden && width && height)
      raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    raf = 0;
    const dt = Math.max(0.001, Math.min(0.05, (now - lastFrame) / 1000));
    lastFrame = now;
    if (pointer === null && !motion.matches && Math.abs(velocity) > 0.015) {
      goal += velocity * dt;
      velocity *= Math.exp(-6 * dt);
    }
    const delta = goal - theta;
    const moving = Math.abs(delta) > 0.00004;
    if (moving) {
      theta += delta * (motion.matches || pointer !== null ? 1 : 1 - Math.exp(-15 * dt));
      render();
    }
    if (moving || (pointer === null && Math.abs(velocity) > 0.015)) schedule();
  }
  function turn(radians) {
    if (!Number.isFinite(radians)) return;
    velocity = 0;
    goal += radians;
    schedule();
  }
  function reset() {
    goal = initialAngle + 2 * Math.PI * Math.round((theta - initialAngle) / (2 * Math.PI));
    velocity = 0;
    schedule();
  }
  on(canvas, "pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({ preventScroll: true });
    pointer = e.pointerId;
    previousX = e.clientX;
    previousTime = e.timeStamp;
    goal = theta;
    velocity = 0;
    canvas.style.cursor = "grabbing";
  });
  on(canvas, "pointermove", (e) => {
    if (e.pointerId !== pointer || !width) return;
    const delta = (-(e.clientX - previousX) * 5.4) / width;
    const elapsed = Math.max(8, e.timeStamp - previousTime);
    const speed = (delta * 1000) / elapsed;
    velocity = 0.65 * velocity + 0.35 * Math.max(-4, Math.min(speed, 4));
    previousX = e.clientX;
    previousTime = e.timeStamp;
    goal += delta;
    schedule();
  });
  function release(e) {
    if (e.pointerId !== pointer) return;
    pointer = null;
    if (motion.matches || e.timeStamp - previousTime > 80 || e.type === "pointercancel") velocity = 0;
    canvas.style.cursor = "grab";
    schedule();
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) on(canvas, type, release);
  on(canvas, "keydown", (e) => {
    if (e.key === "ArrowLeft") turn(Math.PI / 8);
    else if (e.key === "ArrowRight") turn(-Math.PI / 8);
    else if (e.key === "Home") reset();
    else return;
    e.preventDefault();
  });
  function resize() {
    width = frame.clientWidth;
    height = frame.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(
      Math.min(2, devicePixelRatio, 3100 / width, Math.sqrt(4200000 / (width * height))),
    );
    renderer.setSize(width, height, false);
    render();
    schedule();
  }
  const sizes = new ResizeObserver(resize);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
  });
  on(document, "visibilitychange", schedule);
  on(motion, "change", () => {
    velocity = 0;
    schedule();
  });
  on(canvas, "webglcontextlost", () => {
    poster.style.display = "block";
    poster.hidden = false;
    delete canvas.dataset.ready;
    visible = false;
  });
  on(canvas, "webglcontextrestored", () => {
    visible = true;
    resize();
  });
  sizes.observe(frame);
  visibility.observe(frame);

  return {
    interactive: true,
    turn,
    reset,
    setProgress(value) {
      if (value === sweep || disposed) return;
      sweep = value;
      render();
    },
    setColor(hex) {
      paint.color.set(hex);
      render();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      controller.abort();
      cancelAnimationFrame(raf);
      sizes.disconnect();
      visibility.disconnect();
      const resources = new Set([scene.environment]);
      scene.traverse((object) => {
        if (!object.isMesh) return;
        resources.add(object.geometry);
        resources.add(object.material);
        for (const item of Object.values(object.material)) if (item?.isTexture) resources.add(item);
      });
      for (const resource of resources) {
        resource.dispose();
        resource.image?.close?.();
      }
      renderer.dispose();
      frame.remove();
    },
  };
}
