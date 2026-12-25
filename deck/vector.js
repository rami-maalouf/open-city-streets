import * as T from "./three.js";
import { MeshoptDecoder } from "./meshopt.js";

// the cars are packed like the cells of the city, see deck/stream-worker.js.
export function carLoader() {
  return new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
}

// the glb contains one shaded shell and two linked pairs of wheels.
// all instances can share their glass, metal, tyres and vertex buffers.
const distant = new WeakMap();

// one small linear texture per compound for the whole grid. a slightly
// uneven rolling band on the slicks makes the speed visible from the nose.
// angled cuts on street tyres continue around the shoulders. use mip levels
// so these features fade smoothly at racing speed and across the grid.
const compounds = new Map();

function tyreTexture(slick) {
  if (compounds.has(slick)) return compounds.get(slick);
  const width = 128,
    height = 512;
  const data = new Uint8Array(width * height * 4);
  let seed = 0x7ab4a1;
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  for (let i = 0; i < width; i++) {
    const x = (i + 0.5) / width - 0.5;
    const edge = Math.abs(x);
    const belt = Math.min(1, Math.max(0, (0.4 - edge) * 16));
    const grain = noise() * 0.21;
    for (let j = 0; j < height; j++) {
      const angle = (j / height) * Math.PI * 2;
      const wear = grain + 0.094 * Math.sin(3 * angle + 7 * x) + 0.072 * Math.sin(8 * angle - 13 * x);
      let intensity = 0.66 + belt * wear + 0.18 * noise();
      if (!slick && edge < 0.383) {
        const rib = edge < 0.17 ? 0.28 : 0;
        const slot = Math.abs(Math.sin(angle * 24 + (edge * 1.14 + rib) * Math.PI));
        if (slot < 0.37) intensity *= 0.27 + slot;
      }
      const k = (i + j * width) * 4;
      const grey = Math.round(255 * Math.min(1, intensity));
      data[k] = data[k + 1] = data[k + 2] = grey;
      data[k + 3] = 255;
    }
  }
  const texture = new T.DataTexture(data, width, height);
  texture.generateMipmaps = true;
  texture.wrapT = T.RepeatWrapping;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.anisotropy = 2;
  texture.needsUpdate = true;
  compounds.set(slick, texture);
  return texture;
}

function simpleWheels(source, wheels, radius) {
  if (!distant.has(source)) {
    const geometry = T.mergeGeometries(
      wheels.map((pivot) => {
        const rubber = pivot.userData.hub.children.find((mesh) => mesh.material.name === "Rubber");
        const g = rubber.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const width = g.boundingBox.max.x - g.boundingBox.min.x;
        const { x, y, z } = pivot.position;
        return new T.CylinderGeometry(radius, radius, width, 20).rotateZ(Math.PI / 2).translate(x, y, z);
      }),
    );
    const material = new T.MeshStandardMaterial({ color: 0x202229, roughness: 0.72 });
    distant.set(source, new T.Mesh(geometry, material));
  }
  return distant.get(source).clone();
}

export function motor(source, tag, lettering, fixedLivery = false) {
  const body = source.getObjectByName("Chassis").clone();
  const { radius, plate } = body.userData;
  const paintPanel = body.getObjectByName("Paint");
  const paint = (paintPanel.material = paintPanel.material.clone());
  paint.envMapIntensity = 1.45;
  const driver = body.getObjectByName("Driver");
  const rear = body.getObjectByName("Brakelight");
  const lights = rear ? (rear.material = rear.material.clone()) : new T.MeshStandardMaterial();
  lights.color.setHex(fixedLivery ? 0xffffff : 0x720602);
  lights.emissive.setHex(0xff0a01);
  const glass = body.getObjectByName("Glass")?.material;
  if (glass && body.getObjectByName("Headlight")) {
    glass.transparent = true;
    glass.opacity = 0.748;
    glass.depthWrite = false;
  }
  function reflect(view) {
    for (const finish of [paint, glass]) {
      if (!finish || finish.envMap === view) continue;
      finish.envMap = view;
      finish.envMapIntensity = finish === paint ? 1.34 : 1.65;
      finish.needsUpdate = true;
    }
  }
  const wing = body.getObjectByName("Wing");
  if (wing) wing.name = "gt-wing";
  const ink = body.getObjectByName("Ink");
  if (ink) {
    ink.visible = Boolean(lettering);
    if (lettering) ink.material = lettering.body;
  }
  for (const mesh of body.children) mesh.receiveShadow = true;
  if (tag) {
    tag.position.fromArray(plate);
    body.add(tag);
  }
  // ordered across each axle from -x to +x. the driver looks towards +z.
  const wheels = ["RearR", "RearL", "FrontR", "FrontL"].map((key) => {
    const pivot = source.getObjectByName(key).clone();
    // negative scale is a mirror across the centre plane. keep the steer
    // angle independent of the decomposition used by the gltf reader.
    pivot.rotation.set(0, 0, 0);
    pivot.scale.set(Math.sign(pivot.position.x), 1, 1);
    const hub = new T.Group();
    for (const mesh of [...pivot.children]) {
      if (mesh.material.name === "Calliper") continue;
      if (mesh.material.name === "Rubber" && !mesh.material.map) {
        const rubber = mesh.material;
        rubber.map = tyreTexture(body.userData.slicks);
        if (body.userData.slicks) {
          rubber.roughnessMap = rubber.map;
          rubber.roughness = 1;
        }
        // the procedural tyres carry their black in vertex colours.
        const black = mesh.geometry.attributes.color ? 1 : 0.032;
        rubber.color.setScalar(1.46 * black);
      }
      if (mesh.material.name === "Lettering") mesh.material = lettering.side[pivot.position.x > 0 ? 1 : 0];
      hub.add(mesh);
    }
    pivot.userData.hub = hub;
    // keep the caliper on the upright.
    pivot.add(hub);
    return pivot;
  });
  const tyres = simpleWheels(source, wheels, radius);
  tyres.visible = false;
  const near = [...wheels, body.getObjectByName("Cockpit"), !fixedLivery && driver, lettering && ink].filter(Boolean);
  function distance(metres) {
    const far = metres > (tyres.visible ? 44 : 52);
    if (tyres.visible === far) return;
    tyres.visible = far;
    for (const part of near) part.visible = !far;
  }
  return { body, wheels, radius, paint, lights, wing, driver, tyres, distance, reflect };
}
