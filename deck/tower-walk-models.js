// the ledge outside the pod, and what a person on it wears. the pod itself comes with the city.
import * as T from "./three.js";
import { follow } from "./motion.js";
import { around, axis, clamp, ledge, slope } from "./tower-walk-path.js";

const up = new T.Vector3(0, 1, 0), spot = new T.Vector3();
const suit = 0xd9541f, dark = 0x1b1e24, strap = 0xb3121f;

const paint = (color, roughness, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });

// cloth falls in soft folds, and its threads catch a little light.
function fabric(color, folds) {
  const material = paint(color, 0.86);
  material.customProgramCacheKey = () => "tower-cloth" + folds;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 worn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nworn = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 worn;
        float crease(vec3 p) {
          float a = sin(p.y * 31. + 3. * sin(p.x * 17. + p.z * 9.)), b = sin(p.y * 19. - p.x * 23. + 2. * sin(p.z * 27. + p.y * 11.));
          return .5 * a + .5 * b * a;
        }`)
      .replace("#include <map_fragment>", `diffuseColor.rgb *= .86 + .14 * crease(worn);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        const float near_ = .004;
        float flat_ = crease(worn);
        vec3 fold = vec3(crease(worn + vec3(near_, 0., 0.)), crease(worn + vec3(0., near_, 0.)), crease(worn + vec3(0., 0., near_))) - flat_;
        normal = normalize(normal - ${folds.toFixed(2)} * (viewMatrix * vec4(fold, 0.)).xyz);`);
  };
  return material;
}

// a steel grate. its bars are thinner than a pixel a few metres away, so the shader knows how much of each pixel
// they cover, and how much more their sides hide from an eye that looks through them at an angle.
function grating(night) {
  const material = new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25, transparent: true, depthWrite: false });
  material.customProgramCacheKey = () => "tower-grate";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.night = night;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying highp vec3 plate, sight;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        plate = position;
        sight = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float night;
        varying highp vec3 plate, sight;
        // how much of a pixel lies on bars that fill the first part of every step of one.
        float filled(highp float x, float part) { return floor(x) * part + min(fract(x), part); }
        float bars(highp float x, float part, float pixel) {
          part = min(part, 1.);
          pixel = max(pixel, .002);
          return (filled(x + .5 * pixel, part) - filled(x - .5 * pixel, part)) / pixel;
        }`)
      .replace("#include <map_fragment>", `
        highp float far = length(plate.xz);
        highp vec2 out_ = plate.xz / far, along = vec2(-out_.y, out_.x);
        // in metres: one step of the bars that point outwards and of the rings that hold them.
        const float every = 1. / 3600.;
        float gap = 6.2831853 * far * every, ring = .1, deep = .034;
        vec2 pixelX = dFdx(plate.xz), pixelY = dFdy(plate.xz);
        vec2 slant = deep * sight.xz / max(.02, abs(sight.y));
        float a = atan(out_.y, out_.x) / 6.2831853 / every, b = far / ring;
        float pa = (abs(dot(pixelX, along)) + abs(dot(pixelY, along))) / gap;
        float pb = (abs(dot(pixelX, out_)) + abs(dot(pixelY, out_))) / ring;
        float sa = dot(slant, along) / gap, sb = dot(slant, out_) / ring * .4;
        float topA = bars(a, .15, pa), topB = bars(b, .075, pb);
        float allA = bars(a + max(0., sa), .15 + abs(sa), pa), allB = bars(b + max(0., sb), .075 + abs(sb), pb);
        float top = 1. - (1. - topA) * (1. - topB), all = 1. - (1. - allA) * (1. - allB);
        if (all < .004) discard;
        float lid = clamp(top / all, 0., 1.);
        diffuseColor = vec4(mix(vec3(.075, .08, .09), vec3(.37, .385, .4), lid), all);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        // the lamps of the kerb shine flat over the bars.
        totalEmissiveRadiance += night * vec3(1., .7, .42) * mix(.012, .05, lid) * exp(-1.1 * (far - ${ledge.grate}));`);
  };
  return material;
}

// turn a line of [radius, height] around the tower. every part of it is a flat band, because edges of steel are sharp.
function lathe(points, count = 180) {
  const places = [], normals = [], uvs = [], index = [];
  for (let n = 1; n < points.length; n++) {
    const [r, y] = points[n - 1], [s, v] = points[n], long = Math.hypot(s - r, v - y);
    for (let i = 0; i <= count; i++) {
      const a = (i / count) * 2 * Math.PI, c = Math.cos(a), d = Math.sin(a), at = places.length / 3;
      places.push(c * r, y, d * r, c * s, v, d * s);
      for (let k = 0; k < 2; k++) normals.push((c * (y - v)) / long, (s - r) / long, (d * (y - v)) / long);
      uvs.push(i, 0, i, 1);
      if (i < count) index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
    }
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(places, 3));
  shape.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  shape.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  shape.setIndex(index);
  return shape;
}

// a ring with a square section.
const hoop = (r, s, y, v) => lathe([[r, v], [s, v], [s, y], [r, y], [r, v]]);

export function createLedge() {
  const group = new T.Group(), night = { value: 0 };
  group.name = "tower-walk";
  group.position.set(axis[0], 0, axis[1]);
  const { floor, wall, kerb, grate, lip, rail, railHeight } = ledge;
  const steel = paint(0x9aa1a6, 0.5, 0.35), frame = paint(0x4d545b, 0.55, 0.4);
  const plate = new T.Mesh(lathe([[kerb - 0.35, floor], [grate, floor], [grate, floor - 0.14], [kerb - 0.1, floor - 0.2]]), steel);
  const edge = new T.Mesh(T.mergeGeometries([
    hoop(lip - 0.05, lip + 0.03, floor - 0.15, floor + 0.035),
    // the rail that the walkers hang from, and the ring that carries it.
    hoop(rail - 0.05, rail + 0.05, railHeight - 0.02, railHeight + 0.16),
  ]), frame);
  const mesh = new T.Mesh(lathe([[grate, floor], [lip - 0.05, floor]]), grating(night));
  mesh.renderOrder = 4;
  group.add(plate, edge, mesh);

  // one arm of each kind goes around the tower.
  function repeat(count, pieces, material, half = 0) {
    const shape = T.mergeGeometries(pieces), list = new T.InstancedMesh(shape, material, count), m = new T.Matrix4();
    for (let i = 0; i < count; i++) list.setMatrixAt(i, m.makeRotationY(((i + half) / count) * 2 * Math.PI));
    list.frustumCulled = false;
    group.add(list);
  }
  const beam = (from, to, wide, high) => {
    const [r, y] = from, long = Math.hypot(to[0] - r, to[1] - y);
    return new T.BoxGeometry(long, high, wide).rotateZ(Math.atan2(to[1] - y, to[0] - r)).translate((r + to[0]) / 2, (y + to[1]) / 2, 0);
  };
  repeat(48, [beam([kerb, floor - 0.16], [lip, floor - 0.1], 0.06, 0.09), beam([kerb + 0.3, floor - 0.95], [lip - 0.4, floor - 0.16], 0.05, 0.07)], frame);
  repeat(24, [beam([wall - 0.3, railHeight + 0.24], [rail + 0.12, railHeight + 0.2], 0.12, 0.12), beam([wall - 0.2, railHeight - 0.75], [rail - 0.7, railHeight + 0.16], 0.07, 0.07)], frame, 0.5);
  // the red warning lamps of the roof are flat panes. from here you see them close, so each one gets a case and two legs.
  repeat(4, [
    new T.BoxGeometry(0.3, 1.02, 1.1).translate(19.31, 361.33, 0),
    ...[-0.36, 0.36].map((side) => new T.BoxGeometry(0.07, 0.6, 0.07).translate(19.24, 360.6, side)),
  ], frame, -0.53 / (Math.PI / 2));
  const glow = new T.MeshBasicMaterial({ color: 0x20242a });
  repeat(96, [new T.BoxGeometry(0.03, 0.035, 0.34).translate(grate - 0.02, floor + 0.018, 0)], glow);
  const day = new T.Color(0x3a3f45), lit = new T.Color(2.4, 1.6, 0.9);
  return {
    group,
    light(darkness) {
      night.value = darkness;
      glow.color.lerpColors(day, lit, darkness);
    },
    dispose() {
      group.removeFromParent();
      group.traverse((part) => {
        part.geometry?.dispose();
        part.material?.dispose();
        part.dispose?.();
      });
    },
  };
}

// a tube through a few moving points. its rings turn with the line.
function cord(material, radius, steps, sides = 8) {
  const count = (steps + 1) * (sides + 1), places = new Float32Array(3 * count), normals = new Float32Array(3 * count);
  const uvs = new Float32Array(2 * count), index = [];
  for (let i = 0; i <= steps; i++) for (let k = 0; k <= sides; k++) {
    uvs.set([k / sides, i / steps], 2 * (i * (sides + 1) + k));
    if (i < steps && k < sides) {
      const a = i * (sides + 1) + k, b = a + sides + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.BufferAttribute(places, 3).setUsage(T.DynamicDrawUsage));
  shape.setAttribute("normal", new T.BufferAttribute(normals, 3).setUsage(T.DynamicDrawUsage));
  shape.setAttribute("uv", new T.BufferAttribute(uvs, 2));
  shape.setIndex(index);
  const mesh = new T.Mesh(shape, material);
  mesh.frustumCulled = false;
  const here = new T.Vector3(), way = new T.Vector3(), side = new T.Vector3(), over = new T.Vector3();
  // at says where the line is for a share of its length.
  mesh.userData.lay = (at, flat = 1, closed = false) => {
    for (let i = 0; i <= steps; i++) {
      at(i / steps, here);
      at(closed ? i / steps + 0.01 : Math.min(1, i / steps + 0.01), way);
      at(closed ? i / steps + 0.99 : Math.max(0, i / steps - 0.01), side);
      way.sub(side).normalize();
      // a loop lies flat, and its line may point to any side.
      if (closed) side.set(0, 0, 1);
      else side.set(1, 0, 0).addScaledVector(way, -way.x).normalize();
      over.crossVectors(way, side);
      for (let k = 0; k <= sides; k++) {
        const turn = (k / sides) * 2 * Math.PI, c = Math.cos(turn), s = Math.sin(turn), n = 3 * (i * (sides + 1) + k);
        for (let j = 0; j < 3; j++) {
          const out = side.getComponent(j) * c + over.getComponent(j) * s;
          normals[n + j] = out;
          places[n + j] = here.getComponent(j) + (side.getComponent(j) * c + over.getComponent(j) * s * flat) * radius;
        }
      }
    }
    shape.attributes.position.needsUpdate = shape.attributes.normal.needsUpdate = true;
  };
  return mesh;
}

// two strands turned around each other, in the colours of a climbing rope.
function ropeSkin() {
  const material = paint(0xffffff, 0.85);
  material.customProgramCacheKey = () => "tower-rope";
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 strand;").replace("#include <begin_vertex>", "#include <begin_vertex>\nstrand = uv;");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 strand;").replace("#include <map_fragment>", `
      vec2 braid = vec2(strand.x * 6. + strand.y * 210., strand.x * 6. - strand.y * 210.);
      vec2 soft = fwidth(braid) + .02, tuck = smoothstep(vec2(0.), soft + .3, abs(fract(braid) - .5));
      float fleck = step(.8, fract(braid.x / 6.)) * (1. - smoothstep(.4, 1.4, soft.x));
      diffuseColor.rgb = mix(vec3(.78, .76, .7), vec3(.75, .1, .04), fleck) * mix(.5, 1., tuck.x * tuck.y);`);
  };
  return material;
}

function carabiner() {
  const group = new T.Group();
  const body = cord(paint(0xe0a11c, 0.28, 0.75), 0.0058, 48, 10);
  // wide at the top and narrow below, like the letter d.
  body.userData.lay((t, to) => {
    const a = (t % 1) * 2 * Math.PI, x = Math.cos(a), y = Math.sin(a);
    return to.set(Math.sign(x) * Math.sqrt(Math.abs(x)) * (0.025 + 0.004 * y), 0.062 * y, 0);
  }, 1, true);
  const gate = new T.Mesh(new T.CylinderGeometry(0.0078, 0.0078, 0.036, 14).translate(-0.0195, 0.004, 0), paint(0xb9bec4, 0.3, 0.8));
  group.add(body, gate);
  return group;
}

// a part of a body between two joints. it is round, and thicker at the top.
function limb(material, top, bottom, long) {
  const shape = new T.SphereGeometry(1, 18, 13), at = shape.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i), wide = y > 0 ? top : bottom;
    at.setXYZ(i, at.getX(i) * wide, y * wide - (y > 0 ? 0 : long), at.getZ(i) * wide);
  }
  shape.computeVertexNormals();
  return new T.Mesh(shape, material);
}

const thigh = 0.46, shin = 0.45;
// what a walker sees of their own body: a jacket, the harness, two legs and a pair of dark shoes.
function createBody() {
  const group = new T.Group();
  const cloth = fabric(suit, 1.6), black = paint(dark, 0.7), sole = paint(0xd8d5cc, 0.8), web = paint(strap, 0.75), metal = paint(0xb9bec4, 0.3, 0.8);
  const jacket = new T.Mesh(new T.SphereGeometry(1, 28, 18).scale(0.17, 0.25, 0.1).translate(0, 1.05, 0.2), cloth);
  const belt = new T.Mesh(new T.TorusGeometry(0.155, 0.02, 8, 36).rotateX(Math.PI / 2).scale(1.02, 1.6, 0.68).translate(0, 0.98, 0.18), black);
  const zip = new T.Mesh(new T.BoxGeometry(0.012, 0.3, 0.01).rotateX(-0.1).translate(0, 1.1, 0.1), black);
  const ring = new T.Mesh(new T.TorusGeometry(0.022, 0.0045, 8, 20).translate(0, 1.13, 0.085), metal);
  group.add(jacket, belt, zip, ring);
  const legs = [-1, 1].map((side) => {
    const upper = limb(cloth, 0.088, 0.066, thigh), lower = limb(cloth, 0.066, 0.056, shin), foot = new T.Group();
    const loop = new T.Mesh(new T.TorusGeometry(0.086, 0.013, 8, 28).rotateX(Math.PI / 2).scale(1, 1.7, 1).translate(0, -0.15, 0), black);
    upper.add(loop);
    // a shoe is an egg that somebody has pressed on the floor.
    const shoe = new T.SphereGeometry(1, 24, 16), at = shoe.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i);
      at.setXYZ(i, x * (0.052 - 0.007 * z), 0.028 + Math.max(-0.12, y) * (0.062 + 0.022 * z), -0.055 + z * 0.145);
    }
    shoe.computeVertexNormals();
    const rubber = new T.CylinderGeometry(1, 1, 0.026, 28).scale(0.056, 1, 0.15).translate(0, 0.013, -0.055);
    foot.add(new T.Mesh(shoe, black), new T.Mesh(rubber, sole));
    for (let i = 0; i < 4; i++) foot.add(new T.Mesh(new T.BoxGeometry(0.046 - i * 0.003, 0.006, 0.009).rotateX(0.32).translate(0, 0.081 - i * 0.0095, -0.075 - i * 0.022), sole));
    group.add(upper, lower, foot);
    return { side, upper, lower, foot };
  });
  const hip = new T.Vector3(), knee = new T.Vector3(), ankle = new T.Vector3(), line = new T.Vector3(), front = new T.Vector3();
  function stretch(part, from, to) {
    part.position.copy(from);
    part.quaternion.setFromUnitVectors(up, line.subVectors(from, to).normalize());
  }
  group.userData.pose = (p) => {
    // the feet go along the rim, also when the body looks somewhere else.
    const way = Math.PI / 2 - p.body, reach = clamp(p.speed / 0.7, 0, 1) * Math.min(0.45, 0.27 + 0.035 * p.speed);
    const bob = 0.012 * Math.cos(2 * p.stride) * clamp(p.speed, 0, 1);
    for (const { side, upper, lower, foot } of legs) {
      const phase = p.stride + (side > 0 ? 0 : Math.PI);
      const along = reach * Math.cos(phase), lift = 0.1 * Math.max(0, -Math.sin(phase)) * clamp(p.speed / 0.7, 0, 1);
      hip.set(side * 0.095, 0.95 + bob, 0.16);
      ankle.set(side * 0.1 + Math.sin(way) * along, 0.09 + lift, 0.0 - Math.cos(way) * along);
      const far = Math.min(thigh + shin - 0.004, line.subVectors(ankle, hip).length());
      line.normalize();
      // the knee bends to the front.
      const a = (thigh * thigh - shin * shin + far * far) / (2 * far), h = Math.sqrt(Math.max(0, thigh * thigh - a * a));
      front.set(0, 0, -1).addScaledVector(line, line.z).normalize();
      knee.copy(hip).addScaledVector(line, a).addScaledVector(front, h);
      ankle.copy(hip).addScaledVector(line, far);
      stretch(upper, hip, knee);
      stretch(lower, knee, ankle);
      foot.position.set(ankle.x, ankle.y - 0.09, ankle.z);
      foot.rotation.set(-2.2 * lift, side * -0.12, 0);
    }
  };
  return group;
}

export function createGear() {
  const group = new T.Group();
  const web = paint(strap, 0.8), body = createBody(), hook = carabiner();
  const trolley = new T.Mesh(T.mergeGeometries([
    new T.BoxGeometry(0.2, 0.16, 0.024).translate(0, -0.02, 0.075), new T.BoxGeometry(0.2, 0.16, 0.024).translate(0, -0.02, -0.075),
    new T.BoxGeometry(0.1, 0.05, 0.17).translate(0, -0.1, 0),
    ...[-0.06, 0.06].map((x) => new T.CylinderGeometry(0.03, 0.03, 0.2, 16).rotateX(Math.PI / 2).translate(x, 0.02, 0)),
  ]), paint(0xc9a227, 0.45, 0.4));
  const rope = cord(ropeSkin(), 0.0062, 26), lanyard = cord(web, 0.0085, 16);
  group.add(body, trolley, rope, lanyard, hook);
  const rail = new T.Vector3(), chest = new T.Vector3(), clip = new T.Vector3(), middle = new T.Vector3(), out = new T.Vector3(), beside = new T.Vector3();
  const tip = new T.Quaternion(), spin = new T.Quaternion(), swing = new T.Vector3(), box = [0.6, 1.1, 0.6], centre = [0, 0.9, 0];
  let drag = 0;
  const bow = (a, b, c) => (t, to) => {
    const u = 1 - t;
    return to.set(0, 0, 0).addScaledVector(a, u * u).addScaledVector(b, 2 * u * t).addScaledVector(c, t * t);
  };
  return {
    group, body, chest, tip,
    // gust is how hard the wind pushes now.
    update(p, dt, seen, gust) {
      const lean = slope(p), sway = Math.sin(p.time * 1.7) * 0.6 + Math.sin(p.time * 2.9 + 1) * 0.4;
      out.set(Math.sin(p.angle), 0, -Math.cos(p.angle));
      beside.set(Math.cos(p.angle), 0, Math.sin(p.angle));
      tip.setFromAxisAngle(swing.crossVectors(up, out).normalize(), lean);
      body.position.set(p.x, ledge.floor, p.z);
      body.quaternion.copy(tip).multiply(spin.setFromAxisAngle(up, -(p.angle + p.body)));
      body.visible = seen;
      if (seen) body.userData.pose(p);
      body.updateMatrixWorld();
      // the trolley rolls behind the walker, and the rope pulls it along.
      drag += (clamp(p.way, -1, 1) * 0.3 - drag) * (1 - Math.exp(-dt * 3));
      const [x, z] = around(p.angle + (0.78 - drag) / ledge.rail, ledge.rail);
      rail.set(x, ledge.railHeight - 0.1, z);
      trolley.position.set(x, ledge.railHeight, z);
      trolley.rotation.y = -(p.angle + (0.78 - drag) / ledge.rail);
      chest.set(0, 1.13, 0.075).applyMatrix4(body.matrixWorld);
      // the hook hangs in front of the face, a little to the right. a body that leans pulls the rope tight.
      const loose = 1 - Math.min(1, p.lean * 1.6);
      clip.lerpVectors(rail, chest, 0.76).addScaledVector(out, 0.36 * loose).addScaledVector(beside, 0.24 * loose + (0.012 + 0.02 * gust) * sway * loose);
      middle.lerpVectors(rail, clip, 0.55).addScaledVector(out, 0.12 * loose).addScaledVector(beside, (0.05 + 0.05 * gust) * sway * loose);
      swing.subVectors(rail, clip).normalize();
      hook.position.copy(clip).addScaledVector(swing, -0.05);
      hook.quaternion.setFromUnitVectors(up, swing).multiply(spin.setFromAxisAngle(up, -p.angle + 0.45 + 0.1 * sway * loose));
      rope.userData.lay(bow(rail, middle, clip));
      const end = spot.copy(clip).addScaledVector(swing, -0.105).clone();
      middle.lerpVectors(end, chest, 0.5).addScaledVector(out, 0.11 * loose).addScaledVector(up, -0.06 * loose);
      lanyard.userData.lay(bow(end, middle, chest), 0.28);
      if (seen) follow(body, body.matrixWorld, centre, box);
    },
    dispose() {
      group.removeFromParent();
      group.traverse((part) => {
        part.geometry?.dispose();
        part.material?.dispose();
      });
    },
  };
}
