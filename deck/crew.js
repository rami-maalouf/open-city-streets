// four original drivers of exact racing. each has a paint pattern, a badge and a piece of roof
// gear, all drawn in code on the body of their own car.
import * as T from "./three.js";

const crew = [
  {
    id: "pepper",
    name: "Pepper",
    paint: 0xd42a17,
    trim: 0xfff0cf,
    pattern: 1,
    icon: chilli,
    gear: chilliTopper,
  },
  {
    id: "marlow",
    name: "Marlow",
    paint: 0x0c7f86,
    trim: 0xf2d99c,
    pattern: 2,
    icon: whale,
    gear: surfboard,
  },
  {
    id: "biscuit",
    name: "Biscuit",
    paint: 0xeaa416,
    trim: 0x55290f,
    pattern: 3,
    icon: pup,
    gear: floppyEars,
  },
  {
    id: "nightjar",
    name: "Nightjar",
    paint: 0x25195c,
    trim: 0xc8bcff,
    pattern: 4,
    icon: moon,
    gear: moonAntenna,
  },
];

const member = (id) => crew.find((driver) => driver.id === id) ?? null;

const css = (hex) => "#" + hex.toString(16).padStart(6, "0");

// emblems are drawn in a 100 by 100 box.
function chilli(c, ink, ground) {
  c.fillStyle = ink;
  c.beginPath();
  c.moveTo(60, 28);
  c.bezierCurveTo(88, 38, 70, 86, 18, 80);
  c.bezierCurveTo(48, 70, 40, 34, 60, 28);
  c.fill();
  c.strokeStyle = "#2f7d32";
  c.lineWidth = 8;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(62, 30);
  c.quadraticCurveTo(62, 14, 78, 12);
  c.stroke();
}

function whale(c, ink, ground) {
  c.fillStyle = ink;
  c.beginPath();
  c.moveTo(14, 56);
  c.bezierCurveTo(18, 28, 66, 28, 70, 56);
  c.quadraticCurveTo(76, 54, 78, 38);
  c.quadraticCurveTo(84, 46, 92, 36);
  c.bezierCurveTo(94, 70, 66, 80, 46, 80);
  c.bezierCurveTo(26, 80, 14, 70, 14, 56);
  c.fill();
  c.fillStyle = ground;
  c.beginPath();
  c.arc(32, 55, 4, 0, 7);
  c.fill();
  c.strokeStyle = ink;
  c.lineWidth = 4;
  c.lineCap = "round";
  for (const x of [28, 52]) {
    c.beginPath();
    c.moveTo(40, 30);
    c.quadraticCurveTo(40, 12, x, 16);
    c.stroke();
  }
}

function pup(c, ink, ground) {
  c.fillStyle = ink;
  for (const side of [-1, 1]) {
    c.beginPath();
    c.ellipse(50 + side * 30, 46, 12, 26, -side * 0.45, 0, 7);
    c.fill();
  }
  c.beginPath();
  c.arc(50, 52, 27, 0, 7);
  c.fill();
  c.fillStyle = ground;
  for (const x of [40, 60]) {
    c.beginPath();
    c.arc(x, 46, 4.5, 0, 7);
    c.fill();
  }
  c.beginPath();
  c.ellipse(50, 63, 13, 10, 0, 0, 7);
  c.fill();
  c.fillStyle = ink;
  c.beginPath();
  c.ellipse(50, 60, 6, 4, 0, 0, 7);
  c.fill();
}

function moon(c, ink, ground) {
  c.fillStyle = ink;
  c.beginPath();
  c.arc(46, 52, 32, 0, 7);
  c.fill();
  c.fillStyle = ground;
  c.beginPath();
  c.arc(60, 40, 28, 0, 7);
  c.fill();
  c.fillStyle = ink;
  for (const [x, y, r] of [
    [72, 30, 9],
    [84, 56, 6],
  ]) {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const reach = i % 2 ? r * 0.34 : r;
      c.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
    }
    c.fill();
  }
}

function emblem(driver, width, height, named) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d");
  const light = "#fff8e8";
  const dark = css(driver.paint);
  const badge = named ? height * 0.66 : height * 0.96;
  c.save();
  c.translate((width - badge) / 2, named ? 0 : (height - badge) / 2);
  c.scale(badge / 100, badge / 100);
  c.fillStyle = light;
  c.beginPath();
  c.arc(50, 50, 49, 0, 7);
  c.fill();
  c.translate(8, 8);
  c.scale(0.84, 0.84);
  driver.icon(c, dark, light);
  c.restore();
  if (named) {
    c.font = `italic 900 ${Math.round(height * 0.27)}px Arial`;
    c.textAlign = "center";
    c.lineJoin = "round";
    c.lineWidth = height * 0.06;
    c.strokeStyle = dark;
    c.fillStyle = light;
    const name = driver.name.toUpperCase();
    c.strokeText(name, width / 2, height * 0.94, width * 0.96);
    c.fillText(name, width / 2, height * 0.94, width * 0.96);
  }
  return canvas;
}

const textures = new Map();
function decals(driver) {
  if (!textures.has(driver.id)) {
    const make = (canvas) => {
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      return map;
    };
    textures.set(driver.id, {
      side: make(emblem(driver, 512, 384, true)),
      top: make(emblem(driver, 256, 256, false)),
    });
  }
  return textures.get(driver.id);
}

// the shells have no texture coordinates. paint in the car's own space,
// where +x is the driver's left, +y is up and +z is the nose.
const paintShader = `
  #include <color_fragment>
  if (crewPattern > 0) {
    vec3 p = vCrew, n = normalize(vCrewNormal);
    float h = (p.y - crewBox.x) / crewBox.y;
    float shade = clamp(dot(diffuseColor.rgb, vec3(1.)) / max(dot(diffuse, vec3(1.)), .001), 0., 1.2);
    float side = smoothstep(.45, .72, abs(n.x));
    float mask = 0.;
    if (crewPattern == 1) {
      // a sash behind the door and a scatter of seeds along the sill.
      float lean = p.z + (p.y - crewBox.x) * .75 + .78;
      mask = max(crewEdge(abs(lean) - .16), crewEdge(abs(lean - .29) - .035));
      vec2 cell = vec2(p.z, p.y) / .15;
      cell.x += .5 * mod(floor(cell.y), 2.);
      float seed = length((fract(cell) - .5) * vec2(1.25, .9)) - .17;
      mask = max(mask, crewEdge(seed) * side * step(h, .33) * step(-.55, p.z));
    } else if (crewPattern == 2) {
      // a tide line all the way round.
      float tide = h - (.3 + .05 * sin(p.z * 6.));
      mask = max(crewEdge(tide), crewEdge(abs(tide - .075) - .014));
    } else if (crewPattern == 3) {
      // picnic gingham below the belt.
      vec2 weave = vec2(p.z + p.x, p.y) / .26;
      vec2 wide = max(fwidth(weave), vec2(.001));
      vec2 thread = clamp(.5 - abs(fract(weave) - .5) / wide + .25 / wide, 0., 1.);
      float check = .48 * thread.x + .48 * thread.y;
      mask = max(check * crewEdge(h - .34), crewEdge(abs(h - .37) - .012));
    } else {
      // four point stars over a dusk fade.
      vec2 cell = (n.y > .7 ? p.xz : vec2(p.z, p.y)) / .21;
      vec2 id = floor(cell);
      float chance = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);
      vec2 q = abs(fract(cell) - .5);
      float star = sqrt(q.x) + sqrt(q.y) - (.36 + .5 * fract(chance * 7.));
      mask = crewEdge(star) * step(.52, chance) * step(.22, h);
      mask = max(mask, crewEdge(abs(h - .2) - .016));
      diffuseColor.rgb *= mix(.45, 1., smoothstep(.1, .62, h));
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, crewTrim * shade, clamp(mask, 0., 1.));

    // one badge on each door, readable from that side, and one on the nose.
    float flip = p.x > 0. ? -1. : 1.;
    vec2 door = vec2(flip * (p.z - crewDoor.x) / crewDoor.z, (p.y - crewDoor.y) / crewDoor.w) + .5;
    vec4 badge = texture2D(crewSide, door);
    float inside = step(0., door.x) * step(door.x, 1.) * step(0., door.y) * step(door.y, 1.);
    diffuseColor.rgb = mix(diffuseColor.rgb, badge.rgb * shade, badge.a * inside * side);
    vec2 hood = vec2(-p.x / crewHood.y, (p.z - crewHood.x) / crewHood.z) + .5;
    badge = texture2D(crewTop, hood);
    inside = step(0., hood.x) * step(hood.x, 1.) * step(0., hood.y) * step(hood.y, 1.);
    diffuseColor.rgb = mix(diffuseColor.rgb, badge.rgb * shade, badge.a * inside * step(.55, n.y) * step(h, .8));
  }
`;

const matte = new Map();
function finish(color, glow = 0) {
  const key = color + ":" + glow;
  if (!matte.has(key)) {
    matte.set(
      key,
      new T.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.05, emissive: color, emissiveIntensity: glow }),
    );
  }
  return matte.get(key);
}

function piece(group, geometry, color, glow) {
  const mesh = new T.Mesh(geometry, finish(color, glow));
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// two feet that sit on the roof, so nothing looks like it floats.
function feet(group, roof, spread, height) {
  for (const z of [-spread, spread]) {
    const y = roof.at(0, z);
    const bar = piece(group, new T.BoxGeometry(0.62, 0.035, 0.06), 0x191c22);
    bar.position.set(0, y + height, z);
    for (const x of [-0.27, 0.27]) {
      const floor = roof.at(x, z);
      const leg = piece(group, new T.BoxGeometry(0.05, Math.max(0.03, y + height - floor), 0.07), 0x191c22);
      leg.position.set(x, (floor + y + height) / 2, z);
    }
  }
}

function chilliTopper(group, roof) {
  const curve = new T.CatmullRomCurve3(
    [
      [0, 0.17, -0.46],
      [0, 0.075, -0.25],
      [0, 0.1, 0.04],
      [0, 0.17, 0.25],
    ].map((p) => new T.Vector3(...p)),
  );
  const rings = 32,
    sides = 18;
  const body = new T.TubeGeometry(curve, rings, 0.15, sides);
  const at = body.attributes.position;
  const centre = new T.Vector3(),
    point = new T.Vector3();
  for (let i = 0; i <= rings; i++) {
    curve.getPointAt(i / rings, centre);
    const radius = 0.04 + 0.96 * Math.sin((i / rings) * Math.PI * 0.62);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      point.fromBufferAttribute(at, k).sub(centre).multiplyScalar(radius).add(centre);
      at.setXYZ(k, point.x, point.y, point.z);
    }
  }
  body.computeVertexNormals();
  const base = Math.max(roof.at(0, roof.z - 0.2), roof.at(0, roof.z), roof.at(0, roof.z + 0.2)) + 0.09;
  piece(group, body, 0xe0301a, 0.1).position.set(0, base, roof.z);
  const radius = 0.15 * (0.04 + 0.96 * Math.sin(Math.PI * 0.62));
  const shoulder = piece(group, new T.SphereGeometry(radius, 18, 12), 0xe0301a, 0.1);
  shoulder.position.set(0, base + 0.17, roof.z + 0.25);
  shoulder.scale.set(1, 1, 0.6);
  const stem = new T.TubeGeometry(
    new T.QuadraticBezierCurve3(
      new T.Vector3(0, 0.18, 0.31),
      new T.Vector3(0, 0.27, 0.36),
      new T.Vector3(0.06, 0.33, 0.29),
    ),
    12,
    0.033,
    8,
  );
  piece(group, stem, 0x35883a).position.set(0, base, roof.z);
  for (const z of [-0.12, 0.14]) {
    const y = roof.at(0, roof.z + z);
    const post = piece(group, new T.CylinderGeometry(0.025, 0.04, Math.max(0.05, base + 0.05 - y), 10), 0x191c22);
    post.position.set(0, (y + base + 0.05) / 2, roof.z + z);
  }
}

function surfboard(group, roof) {
  const rack = new T.Group();
  group.add(rack);
  feet(rack, { at: (x, z) => roof.at(x, roof.z + z) - roof.y }, 0.24, 0.07);
  rack.position.set(0, roof.y, roof.z);
  const height = 0.125;
  const board = piece(group, new T.SphereGeometry(1, 36, 18), 0xf2d99c);
  board.scale.set(0.27, 0.042, 0.94);
  board.position.set(0, roof.y + height, roof.z);
  const stripe = piece(group, new T.SphereGeometry(1, 24, 12), 0x0c7f86);
  stripe.scale.set(0.055, 0.047, 0.9);
  stripe.position.copy(board.position);
  const fin = piece(group, new T.ConeGeometry(0.11, 0.2, 4), 0xff6a3d);
  fin.scale.set(0.18, 1, 1);
  fin.rotation.x = -0.45;
  fin.position.set(0, roof.y + height + 0.11, roof.z - 0.62);
}

function floppyEars(group, roof) {
  for (const side of [-1, 1]) {
    // up off the roof, out, then flopping over the side window.
    const outline = (start, ...curves) => {
      const shape = new T.Shape();
      shape.moveTo(side * start[0], start[1]);
      for (const c of curves) shape.bezierCurveTo(side * c[0], c[1], side * c[2], c[3], side * c[4], c[5]);
      return shape;
    };
    const flap = outline(
      [-0.06, -0.03],
      [0.02, 0.26, 0.36, 0.28, 0.46, 0.04],
      [0.55, -0.14, 0.6, -0.36, 0.45, -0.39],
      [0.29, -0.42, 0.24, -0.17, 0.2, -0.03],
      [0.15, 0.05, 0.04, 0.02, -0.06, -0.03],
    );
    const inner = outline(
      [0.39, 0.01],
      [0.49, -0.15, 0.54, -0.32, 0.44, -0.34],
      [0.34, -0.36, 0.3, -0.17, 0.3, -0.03],
      [0.3, 0.04, 0.35, 0.06, 0.39, 0.01],
    );
    const y = roof.at(side * 0.26, roof.z) + 0.03;
    for (const [shape, color, depth, bevel] of [
      [flap, 0x6b3414, 0.07, 0.03],
      [inner, 0xe7a98a, 0.12, 0.012],
    ]) {
      const solid = new T.ExtrudeGeometry(shape, {
        depth,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 3,
        curveSegments: 20,
      });
      piece(group, solid, color).position.set(side * 0.26, y, roof.z - depth / 2);
    }
  }
}

function moonAntenna(group, roof) {
  const y = roof.at(0, roof.z - 0.15);
  const stalk = piece(group, new T.CylinderGeometry(0.013, 0.022, 0.27, 10), 0x191c22);
  stalk.position.set(0, y + 0.13, roof.z - 0.15);
  // a crescent that tapers to both tips, facing the chase camera.
  const shape = new T.Shape();
  const tip = 1.05,
    x = 0.21 * Math.cos(tip),
    y2 = 0.21 * Math.sin(tip);
  shape.absarc(0, 0, 0.21, tip, Math.PI * 2 - tip, false);
  shape.bezierCurveTo(-0.16, -0.17, -0.16, 0.17, x, y2);
  const crescent = new T.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 24,
  });
  const moonMesh = piece(group, crescent, 0xd9ceff, 0.55);
  moonMesh.position.set(0, y + 0.45, roof.z - 0.18);
  moonMesh.rotation.z = -0.35;
}

// find the outer skin from above, so gear sits on every roofline.
function roofline(body) {
  const shell = ["Paint", "Glass", "Trim"].map((key) => body.getObjectByName(key)).filter(Boolean);
  const ray = new T.Raycaster();
  const inverse = new T.Matrix4();
  const at = (x, z) => {
    // the car can stand anywhere on the map when its gear is built.
    body.updateWorldMatrix(true, true);
    ray.ray.origin.set(x, 4, z).applyMatrix4(body.matrixWorld);
    ray.ray.direction.set(0, -1, 0).transformDirection(body.matrixWorld);
    const hit = ray.intersectObjects(shell, false)[0];
    return hit ? hit.point.applyMatrix4(inverse.copy(body.matrixWorld).invert()).y : 0.6;
  };
  let z = -0.4,
    y = 0;
  for (let station = -1; station <= 0.21; station += 0.1) {
    const height = at(0, station);
    if (height > y + 0.004) {
      y = height;
      z = station;
    }
  }
  return { at, z, y };
}

// badge positions: door [along, height share, width, height], nose [along, width, length].
const places = {
  pepper: { door: [0.08, 0.4, 0.62, 0.47], hood: [1.5, 0.4, 0.4] },
  marlow: { door: [0.05, 0.35, 0.7, 0.45], hood: [1.6, 0.38, 0.4] },
  biscuit: { door: [0.05, 0.5, 0.6, 0.45], hood: [1.2, 0.55, 0.4] },
  nightjar: { door: [0.1, 0.36, 0.66, 0.44], hood: [1.7, 0.42, 0.44] },
};

// paint the pattern of a crew car on its body and put its gear on the roof.
export function dressCrew(model, body, paint) {
  const panel = body.getObjectByName("Paint");
  panel.geometry.computeBoundingBox();
  const { min, max } = panel.geometry.boundingBox;
  const place = places[model];
  const [doorZ, share, doorW, doorH] = place.door;
  const height = max.y - min.y;
  const uniforms = {
    crewPattern: { value: 0 },
    crewTrim: { value: new T.Color() },
    crewBox: { value: new T.Vector2(min.y, height) },
    crewDoor: { value: new T.Vector4(doorZ, min.y + height * share, doorW, doorH) },
    crewHood: { value: new T.Vector3(...place.hood) },
    crewSide: { value: null },
    crewTop: { value: null },
  };
  paint.customProgramCacheKey = () => "crew-paint";
  paint.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const shared = "varying vec3 vCrew, vCrewNormal;\n";
    shader.vertexShader =
      shared +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvCrew = position; vCrewNormal = normal;");
    shader.fragmentShader =
      shared +
      `uniform int crewPattern; uniform vec3 crewTrim, crewHood; uniform vec2 crewBox; uniform vec4 crewDoor;
      uniform sampler2D crewSide, crewTop;
      float crewEdge(float d) { return clamp(.5 - d / max(fwidth(d), .0001), 0., 1.); }\n` +
      shader.fragmentShader.replace("#include <color_fragment>", paintShader);
  };
  const driver = member(model);
  const { side, top } = decals(driver);
  uniforms.crewPattern.value = driver.pattern;
  uniforms.crewTrim.value.setHex(driver.trim);
  uniforms.crewSide.value = side;
  uniforms.crewTop.value = top;
  const gear = new T.Group();
  gear.name = "crew-gear";
  driver.gear(gear, roofline(body));
  body.add(gear);
  return gear;
}
