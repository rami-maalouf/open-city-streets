import * as T from "./three.js";
import { darkens } from "./air.js";
import { mobile } from "./mobile.js";
import { randomStream, canvasMap } from "./surfaces.js";

// each crown is a collection of angled sprays built from a photographed branch
export function plantTrees(scene, life, maps) {
  const random = randomStream(327);
  const vector = (x, y, z) => new T.Vector3(x, y, z);
  const up = vector(0, 1, 0);
  const points = [],
    coords = [],
    colours = [],
    indices = [],
    normals = [];
  const limbs = [];
  const forks = [];
  const origin = vector(0, 0, 0);
  const fork = vector(-0.08, 2.45, 0.12);
  function branch(from, to, radius, main = false) {
    const transform = new T.Object3D();
    transform.position.lerpVectors(from, to, 0.5);
    transform.quaternion.setFromUnitVectors(up, to.clone().sub(from).normalize());
    transform.scale.set(radius, to.distanceTo(from), radius);
    transform.updateMatrix();
    limbs.push(transform.matrix);
    if (main) forks.push(transform.matrix);
  }
  branch(origin, fork, 0.205, true);
  // stagger the branch junctions up a crooked trunk. the same three
  // leaders carry both levels of detail, so their silhouettes agree.
  const leaders = [vector(-0.58, 4.82, 0.47), vector(0.76, 4.51, 0.08), vector(-0.27, 4.16, -0.81)];
  for (const leader of leaders) branch(fork, leader, 0.105, true);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4,
      reach = 2.58 - i * i * 0.022;
    const centre = vector(Math.sin(a) * reach, 4.65 + i * 0.21 + random() * 1.22, Math.cos(a) * reach);
    const leader = leaders.reduce((x, y) => x.distanceToSquared(centre) < y.distanceToSquared(centre) ? x : y);
    const joint = fork.clone().lerp(leader, 0.34 + i * 0.066);
    const elbow = centre.clone().lerp(joint, 0.48).addScaledVector(up, i % 2 ? 0.24 : -0.12);
    elbow.x += random() * 0.6 - 0.3;
    elbow.z += random() * 0.6 - 0.3;
    branch(joint, elbow, 0.072 - i * 0.002, true);
    branch(elbow, centre, 0.041);
    branch(elbow, centre.clone().add(vector(0.7 * Math.sin(a + 1.6), -0.15, 0.7 * Math.cos(a + 1.6))), 0.032);
    for (let j = 0; j < 68; j++) {
      const axis = vector(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
      const p = centre.clone().addScaledVector(axis, random() ** 0.43 * 1.52);
      const size = 0.38 + random() * 0.38;
      const u = vector(Math.cos(j), random() - 0.5, Math.sin(j)).multiplyScalar(size * 0.67);
      const v = vector(random() - 0.5, random() * 0.9 + 0.16, random() - 0.5)
        .normalize()
        .multiplyScalar(size);
      const normal = p.clone().sub(centre).normalize().addScaledVector(up, 0.84).normalize();
      // bake a cooler underside and warmer sun-facing tips into the existing colours.
      const exposure = Math.min(1, Math.max(0, (p.y - 3.6) * 0.22 + 0.14 * normal.y));
      const brightness = (0.71 + random() * 0.52) * (0.62 + 0.48 * exposure);
      const k = points.length / 3;
      for (const [x, y] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        points.push(...p.clone().addScaledVector(u, x).addScaledVector(v, y).toArray());
        colours.push(brightness * (0.76 + 0.36 * exposure), brightness * 1.08, brightness * (1.02 - 0.25 * exposure));
        coords.push(x === -1 ? 0.005 : 0.46, y === -1 ? 0.94 : 0.02);
        normals.push(...normal.toArray());
      }
      indices.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  }
  const crown = new T.BufferGeometry();
  for (const [key, array, size] of [
    ["position", points, 3],
    ["normal", normals, 3],
    ["uv", coords, 2],
    ["color", colours, 3],
  ]) {
    crown.setAttribute(key, new T.Float32BufferAttribute(array, size));
  }
  crown.setIndex(indices);
  const foliage = new T.MeshStandardMaterial({
    map: maps.leaves,
    alphaMap: maps.opacity,
    alphaTest: 0.42,
    alphaToCoverage: true,
    side: T.DoubleSide,
    vertexColors: true,
    roughness: 0.94,
    emissive: 0x0b1005,
  });
  // the authored normals describe the volume of a branch, independent
  // of which side of an individual leaf card happens to face the viewer.
  foliage.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "#include <normal_fragment_begin>\nnormal *= faceDirection;",
    );
  };
  const bark = new T.MeshStandardMaterial({ map: maps.bark, color: 0x93816b });
  // bake the common branch transforms once on phones. each tree then needs
  // just one instance matrix, including when the distant branches are swapped in.
  const cylinder = new T.CylinderGeometry(0.57, 1, 1, 7);
  const trunk = mobile ? T.mergeGeometries(limbs.map((m) => cylinder.clone().applyMatrix4(m))) : cylinder;
  const distantTrunk = mobile
    ? T.mergeGeometries(forks.map((m) => new T.CylinderGeometry(0.57, 1, 1, 5, 1, true).applyMatrix4(m)))
    : trunk;
  const shade = canvasMap(128, 128, (ctx) => {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "#000b");
    gradient.addColorStop(0.2, "#0006");
    gradient.addColorStop(1, "#0000");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  });
  const patch = new T.PlaneGeometry(5, 5).rotateX(-Math.PI / 2);
  const shadow = darkens(new T.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }));
  // at distance, retain the crown outline with fewer, broader sprays.
  const sparse = new T.BufferGeometry();
  const farPoints = [];
  for (let i = 0; i < points.length; i += 12 * 6) {
    for (let j = 0; j < 12; j++) {
      const v = points[i + j],
        opposite = points[i + ((j + 6) % 12)];
      farPoints.push(v + 0.55 * (v - opposite));
    }
  }
  sparse.setAttribute("position", new T.Float32BufferAttribute(farPoints, 3));
  for (const [key, array, size] of [
    ["normal", normals, 3],
    ["uv", coords, 2],
    ["color", colours, 3],
  ]) {
    sparse.setAttribute(
      key,
      new T.Float32BufferAttribute(
        array.filter((_, i) => Math.floor(i / (4 * size)) % 6 === 0),
        size,
      ),
    );
  }
  sparse.setIndex(indices.slice(0, farPoints.length / 2));

  // a block at a time, so that three.js leaves out what is behind the camera.
  const cells = new Map(), blocks = new Set(), tree = new T.Object3D(), limb = new T.Matrix4();
  const span = 128;
  function plant(places) {
    const n = places.length, middle = (k) => places.reduce((sum, place) => sum + place[k], 0) / n;
    const leaves = new T.InstancedMesh(crown, foliage, n);
    const trunks = new T.InstancedMesh(trunk, bark, mobile ? n : n * limbs.length);
    const shadows = new T.InstancedMesh(patch, shadow, n);
    places.forEach(([x, z], i) => {
      // the same tree grows here on every visit.
      const random = randomStream((Math.imul(x * 100, 73856093) ^ Math.imul(z * 100, 19349663)) >>> 0);
      tree.position.set(x, -0.15, z);
      tree.rotation.y = random() * Math.PI * 2;
      const height = 0.82 + random() * 0.61;
      const spread = 0.55 + height * 0.55 + 0.22 * Math.sin(x * 13 + z * 7);
      tree.scale.set(spread, height, spread * (0.92 + 0.13 * Math.cos(z)));
      tree.updateMatrix();
      leaves.setMatrixAt(i, tree.matrix);
      leaves.setColorAt(i, new T.Color(0.82 + random() * 0.6, 0.82 + random() * 0.26, 0.72 + random() * 0.25));
      if (mobile) trunks.setMatrixAt(i, tree.matrix);
      else limbs.forEach((m, j) => trunks.setMatrixAt(i * limbs.length + j, limb.multiplyMatrices(tree.matrix, m)));
      tree.matrix.elements[13] = 0.166;
      shadows.setMatrixAt(i, tree.matrix);
    });
    leaves.castShadow = trunks.castShadow = true;
    leaves.receiveShadow = trunks.receiveShadow = true;
    return { u: middle(0), v: middle(1), leaves, trunks, shadows };
  }
  let eye = { x: 0, z: 0 }, lastX = Infinity, lastZ = Infinity;
  function choose({ u, v, leaves, trunks, shadows }) {
    const distance = Math.hypot(eye.x - u, eye.z - v);
    leaves.visible = distance < 570;
    const close = distance < (mobile ? 124 : 226);
    leaves.geometry = close ? crown : sparse;
    trunks.geometry = close ? trunk : distantTrunk;
    trunks.visible = shadows.visible = distance < 320;
  }
  life.use({
    *add(cell) {
      if (!cell.trees) return;
      const { count, x, z } = cell.trees, places = new Map(), here = [];
      cells.set(cell, here);
      for (let i = 0; i < count; i++) {
        const key = Math.floor(x[i] / span) + "," + Math.floor(z[i] / span);
        if (!places.has(key)) places.set(key, []);
        places.get(key).push([x[i], z[i]]);
      }
      for (const list of places.values()) {
        const block = plant(list);
        choose(block);
        scene.add(block.leaves, block.trunks, block.shadows);
        blocks.add(block);
        here.push(block);
        yield;
      }
    },
    remove(cell) {
      for (const block of cells.get(cell) ?? []) {
        blocks.delete(block);
        for (const mesh of [block.leaves, block.trunks, block.shadows]) mesh.removeFromParent().dispose();
      }
      cells.delete(cell);
    },
  });
  return {
    // show each block as finely as its distance asks for.
    follow({ x, z }) {
      if (Math.hypot(x - lastX, z - lastZ) < 12) return;
      eye = { x: (lastX = x), z: (lastZ = z) };
      blocks.forEach(choose);
    },
    // one tree, so that its shaders are ready before the first street has one.
    samples: () => new T.Object3D().add(...Object.values(plant([[0, 0]])).filter((part) => part.isMesh)),
  };
}
