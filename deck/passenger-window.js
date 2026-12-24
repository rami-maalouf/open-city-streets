// the seat of a passenger behind the wing: the wall with its windows, the seat in front, the
// bins, and a pane with the scratches of many cleanings. every place in this room knows how
// much sky and how much land it sees through the windows, and the hour gives both their
// colours. the sun comes in by itself: its patches run over the wall when the aircraft turns.
import * as T from "./three.js";
import { light } from "./air.js";
import { rainOnGlass } from "./airliner-glass.js";
import { flyer } from "./airliner-ground.js";
import { mobile } from "./mobile.js";

// metres from the middle of the pane: x points into the room, y up and z to the tail.
const wide = 0.155, high = 0.205, curve = 3.4, bay = 0.53, room = 2.3;
const kinds = { wall: 0, seal: 1, seat: 2, far: 3, reveal: 4 };

// from the outer glass to the wall: how far into the room and how much wider than the window.
const reveal = [[-0.05, -0.012], [-0.012, -0.009]];
const seal = [[-0.012, -0.009], [-0.003, -0.0075], [0.002, -0.003], [0.003, 0.001]];
const frame = [[0.003, 0.001], [0.012, 0.004], [0.035, 0.012], [0.056, 0.022], [0.07, 0.034], [0.077, 0.048], [0.08, 0.066]];

function buildRoom(radius, above) {
  const points = [], faces = [], kind = [];
  // the body is a tube, so the wall leans over the passenger.
  const lean = (y) => Math.sqrt(radius ** 2 - above ** 2) - Math.sqrt(radius ** 2 - (y + above) ** 2);
  function sheet(rows, name, closed) {
    const first = points.length / 3, n = rows[0].length;
    for (const point of rows.flat()) {
      points.push(...point);
      kind.push(kinds[name]);
    }
    for (let i = 0; i + 1 < rows.length; i++)
      for (let k = closed ? 0 : 1; k < n; k++) {
        const a = first + i * n + (closed ? k : k - 1), b = first + i * n + (closed ? (k + 1) % n : k);
        faces.push(a, b, a + n, b, b + n, a + n);
      }
  }
  const soft = (v) => Math.sign(v) * Math.abs(v) ** (2 / curve);
  // most points go where the line turns, so that the corners stay round.
  function around(count) {
    const all = Array.from({ length: 1441 }, (_, i) => (i / 1440) * 2 * Math.PI), at = all.map((t) => [wide * soft(Math.cos(t)), high * soft(Math.sin(t))]);
    let sum = 0, last = Math.PI / 2;
    const way = at.map(([z, y], i) => {
      if (!i) return 0;
      const [u, v] = [z - at[i - 1][0], y - at[i - 1][1]], heading = Math.atan2(v, u), bend = Math.abs(Math.atan2(Math.sin(heading - last), Math.cos(heading - last)));
      last = heading;
      return (sum += Math.hypot(u, v) + bend / 3.4);
    });
    return Array.from({ length: count }, (_, i) => all[way.findIndex((w) => w >= (i / count) * sum)]);
  }
  const fine = around(mobile ? 64 : 96), plain = around(28);
  const ring = (z, [x, grow], turn = Math.abs(z + bay / 2) < bay ? fine : plain) => turn.map((t) => {
    const y = (high + grow) * soft(Math.sin(t));
    return [x + lean(y), y, z + (wide + grow) * soft(Math.cos(t))];
  });
  for (let k = -5; k <= 1; k++) {
    const z = k * bay, last = ring(z, frame.at(-1));
    sheet(reveal.map((step) => ring(z, step)), "reveal", true);
    sheet(seal.map((step) => ring(z, step)), "seal", true);
    // the frame ends in a panel that fills the way to the next window. two panels overlap by some
    // centimetres, and the nearest point goes into each corner, so that no light comes through.
    const half = bay / 2 + 0.02, edge = last.map(([, y, at]) => {
      const far = Math.min(half / Math.abs(at - z), (y > 0 ? 0.36 : 0.7) / Math.abs(y));
      return [y * far, z + (at - z) * far];
    });
    for (const y of [0.36, -0.7]) for (const at of [z - half, z + half]) {
      const off = edge.map((point) => Math.hypot(point[0] - y, point[1] - at));
      edge[off.indexOf(Math.min(...off))] = [y, at];
    }
    const panel = [0.3, 0.65, 1].map((share) => last.map(([, y, at], i) => {
      const up = y + (edge[i][0] - y) * share;
      return [0.08 + lean(up), up, at + (edge[i][1] - at) * share];
    }));
    sheet([...frame.map((step) => ring(z, step)), ...panel], "wall", true);
    // behind each joint lies a strip of the same wall, because two curved edges never meet
    // exactly. the eye looks along the wall and so it looks far behind an edge.
    sheet(Array.from({ length: 23 }, (_, i) => 0.36 - (i / 22) * 1.06).map((y) => [-0.07, 0.07].map((side) => [0.074 + lean(y), y, z - bay / 2 + side])), "wall");
  }
  // the bins over the window seat, and what else closes the room. it runs from the tail to the nose.
  const along = (profile, name) => sheet(profile.map(([x, y]) => [1, -0.6, -1.6, -2.8].map((z) => [x, y, z])), name);
  const top = 0.08 + lean(0.36);
  along([[top, 0.36], [top + 0.03, 0.4], [top + 0.14, 0.425], [0.52, 0.44], [0.58, 0.47], [0.6, 0.54], [0.57, 0.75]], "wall");
  // the floor ends behind the foot of the wall, and that foot stands further out in a wide body.
  const foot = 0.05 + lean(-0.7);
  along([[0.57, 0.75], [room, 0.8], [room, -0.9], [foot, -0.9], [foot, -0.64]], "far");
  sheet([-0.9, 0.8].map((y) => [[-0.2, y, -2.7], [room, y, -2.7]]), "far");
  sheet([0.8, -0.9].map((y) => [[-0.2, y, 0.95], [room, y, 0.95]]), "far");
  // the seat in front leans back a little.
  const cushion = [[0, 0], [0.55, 0.004], [0.86, -0.002], [0.96, -0.016], [1, -0.045], [0.97, -0.1]];
  sheet(cushion.map(([s, z]) => plain.toReversed().map((t) => {
    const y = -0.33 + 0.43 * s * soft(Math.sin(t));
    return [0.36 + 0.23 * s * soft(Math.cos(t)), y, -0.56 + z + 0.2 * y];
  })), "seat", true);

  const geometry = new T.BufferGeometry(), count = kind.length;
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  // send rays from every place and count which ones leave through a window, up and down.
  const seen = new Float32Array(count * 3), normal = geometry.attributes.normal, slope = above / radius, rays = 72;
  const face = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3();
  for (let i = 0; i < count; i++) {
    face.fromBufferAttribute(normal, i);
    side.set(face.y, face.z, face.x).cross(face).normalize();
    up.crossVectors(face, side);
    const [x, y, z] = points.slice(i * 3, i * 3 + 3);
    let sky = 0, land = 0;
    for (let j = 0; j < rays; j++) {
      const share = (j + 0.5) / rays, a = j * 2.3999632, u = Math.sqrt(share) * Math.cos(a), v = Math.sqrt(share) * Math.sin(a), w = Math.sqrt(1 - share);
      const out = [side.x * u + up.x * v + face.x * w, side.y * u + up.y * v + face.y * w, side.z * u + up.z * v + face.z * w];
      const speed = slope * out[1] - out[0], way = (x - slope * y) / speed;
      if (speed < 0.02) continue;
      const q = z + out[2] * way, across = q - bay * Math.round(q / bay);
      if (Math.abs(across / wide) ** curve + Math.abs((y + out[1] * way) / high) ** curve > 1) continue;
      if (out[1] > 0) sky++;
      else land++;
    }
    seen.set([sky / rays, land / rays, kind[i]], i * 3);
  }
  geometry.setAttribute("seen", new T.BufferAttribute(seen, 3));
  geometry.userData = { slope, lean };
  return geometry;
}

function buildPane({ slope, lean }) {
  const pane = new T.PlaneGeometry(2 * wide + 0.02, 2 * high + 0.02, 1, 8), { position } = pane.attributes;
  // it looks into the room.
  for (let i = 0; i < position.count; i++) position.setXYZ(i, lean(position.getY(i)), position.getY(i), -position.getX(i));
  pane.userData = { slope };
  return pane;
}

// hairs in all directions. red and green keep twice the angle of a hair, so that both ends
// are the same way, and blue keeps where hands and foreheads have been.
function scratches() {
  const size = mobile ? 512 : 1024, canvas = document.createElement("canvas"), c = canvas.getContext("2d");
  canvas.width = canvas.height = size;
  c.fillStyle = "rgb(128 128 0)";
  c.fillRect(0, 0, size, size);
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = size * (0.05 + 0.16 * Math.random() ** 2), smear = c.createRadialGradient(x, y, 0, x, y, r);
    smear.addColorStop(0, `rgb(0 0 ${30 + 60 * Math.random()})`);
    smear.addColorStop(1, "rgb(0 0 0)");
    c.fillStyle = smear;
    c.fillRect(0, 0, size, size);
  }
  c.globalCompositeOperation = "source-over";
  for (let i = 0; i < 2600; i++) {
    const a = Math.random() * Math.PI, x = Math.random() * size, y = Math.random() * size, long = size * (0.012 + 0.11 * Math.random() ** 3), bend = (Math.random() - 0.5) * 0.3 * long;
    const [u, v] = [Math.cos(a), Math.sin(a)];
    c.strokeStyle = `rgb(${127.5 + 127 * Math.cos(2 * a)} ${127.5 + 127 * Math.sin(2 * a)} 40 / ${0.25 + 0.7 * Math.random() ** 2})`;
    c.lineWidth = (0.5 + 0.8 * Math.random() ** 4) * (size / 1024);
    c.beginPath();
    c.moveTo(x - u * long, y - v * long);
    c.quadraticCurveTo(x - v * bend, y + u * bend, x + u * long, y + v * long);
    c.stroke();
  }
  const map = new T.CanvasTexture(canvas);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.flipY = false;
  map.anisotropy = 4;
  return map;
}

const shared = `
  uniform float slope;
  uniform vec3 sunAt, seatEye;
  // how far a place lies outside of the nearest window, in metres. x runs to the tail.
  float rim(vec2 p) {
    p.x -= ${bay} * floor(p.x / ${bay} + .5);
    vec2 q = abs(p) / vec2(${wide}, ${high});
    return (pow(pow(q.x, ${curve}) + pow(q.y, ${curve}), ${1 / curve}) - 1.) * ${wide};
  }`;

const place = `
  uniform highp sampler2D flyerShade;
  uniform highp mat3 flyerFrame;
  uniform vec3 flyerCentre, outside;
  flat varying float sunHere;
  // the room is nearer than the near plane, and nothing outside comes between it and the eye.
  void stand() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    gl_Position.z = (.004 * gl_Position.w - 1.) * gl_Position.w;
    // the wing and the engine throw their shadow on this window too.
    vec3 q = flyerFrame * (outside - flyerCentre);
    vec2 seen = textureLod(flyerShade, q.xy * .5 + .5, 3.).rg;
    sunHere = (1. - seen.g * step(q.z + .012, seen.r / max(seen.g, 1e-3) - 2.)) * step(0., sun.y + .06);
  }`;

const wallShader = (uniforms) => new T.ShaderMaterial({
  uniforms,
  vertexShader: `
    #include <common>
    #include <light>
    ${place}
    attribute vec3 seen;
    varying vec3 spot, face, matte;
    flat varying int kind;
    void main() {
      stand();
      spot = position;
      face = normal;
      kind = int(seen.z + .5);
      mat3 turned = mat3(modelMatrix);
      vec3 out_ = turned * vec3(-1., .2, 0.);
      vec3 tilt = max(vec3(-.3), dot(out_.xz, sunFlat) * skyTilt), sky = max(vec3(0.), skyAbove + skySide + tilt), land = max(vec3(0.), skyBelow + .6 * skySide + .5 * tilt);
      // light that went from wall to wall lights the rest, and at night the lamps over the bins do.
      vec3 inside = .045 * (sky + land) + .05 * sunlight * sunHere;
      inside = mix(inside, dot(inside, vec3(.21, .72, .07)) * vec3(1.06, 1., .9), .5);
      inside += lamplight * vec3(1., .72, .44) * .055 * exp(.9 * min(position.y, .4));
      matte = sky * seen.x + land * seen.y + inside * (.8 + .2 * normal.y);
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    ${shared}
    uniform mat4 modelMatrix;
    varying vec3 spot, face, matte;
    flat varying int kind;
    flat varying float sunHere;
    // the share of a ray that leaves the room through a window on this side or on the other.
    // the sun is half a degree wide, so the edge of its patch grows soft with the way.
    float leaves(vec3 ray, float soft, float grows) {
      float speed = slope * ray.y - ray.x, way = (spot.x - slope * spot.y) / speed;
      if (speed < .02) {
        if (ray.x < .05) return 0.;
        way = (${room.toFixed(1)} - spot.x) / ray.x;
      }
      if (way < 0.) return 1.;
      soft += grows * way;
      return (1. - smoothstep(-soft, soft, rim(spot.zy + ray.zy * way)));
    }
    void main() {
      vec3 up = normalize(face), eye = normalize(seatEye - spot);
      vec3 coat = vec3(.6, .575, .53);
      float rough = .5, dark = 1.;
      if (kind == ${kinds.wall}) {
        // fine grain, and the joint between two panels.
        vec3 q = spot * 900.;
        coat *= .97 + .03 * sin(q.x + 2. * sin(q.y)) * sin(q.y + 2. * sin(q.z)) * sin(q.z + 2. * sin(q.x));
        float joint = abs(fract(spot.z / ${bay}) - .5) * ${bay};
        // far along the wall such a line would look like a crack.
        dark = spot.y < .36 && spot.x > .05 ? 1. - .75 * (1. - smoothstep(.001, .003, joint)) * smoothstep(.06, .3, dot(up, eye)) * (1. - smoothstep(.7, 1.3, -spot.z)) : 1.;
      } else if (kind == ${kinds.seal}) coat = vec3(.02);
      else if (kind == ${kinds.reveal}) coat = vec3(.34, .335, .32);
      else if (kind == ${kinds.seat}) {
        coat = vec3(.12, .126, .145);
        // the table is folded up, with its latch above it.
        vec2 q = abs(spot.xy - vec2(.36, -.29)) - vec2(.155, .105);
        float board = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
        coat = mix(coat, vec3(.23, .23, .235), (1. - smoothstep(.019, .021, board)));
        dark = 1. - .8 * (1. - smoothstep(.001, .004, abs(board - .02))) - .5 * (1. - smoothstep(.001, .004, abs(spot.y + .06)));
        if (abs(spot.x - .36) < .018 && abs(spot.y + .15) < .02) coat = vec3(.3);
      } else coat = mix(vec3(.12, .13, .16), vec3(.45, .44, .41), smoothstep(-.2, .15, spot.y));
      float facing = max(0., dot(up, sunAt));
      float sunny = facing > 0. && sunHere * sunlight.r > 0. ? leaves(sunAt, .0012, .005) * sunHere : 0.;
      vec3 colour = coat * dark * (matte + .75 * sunlight * facing * sunny);
      // the windows shine on satin plastic, most of all along the wall.
      vec3 ray = reflect(-eye, up);
      float level = clamp(dot(up, eye), 0., 1.), fresnel = .04 + .5 * pow(1. - level, 5.);
      if (kind != ${kinds.far}) colour += fresnel * dark * leaves(ray, .05, .3) * skyLight(mat3(modelMatrix) * ray, rough) * .7;
      gl_FragColor = vec4(colour, 2.);
    }`,
});

const paneShader = (uniforms) => new T.ShaderMaterial({
  uniforms,
  transparent: true,
  depthWrite: false,
  premultipliedAlpha: true,
  vertexShader: `
    #include <common>
    #include <light>
    ${place}
    varying vec3 spot;
    varying vec4 screen;
    void main() {
      stand();
      spot = position;
      screen = gl_Position;
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    ${shared}
    ${rainOnGlass}
    uniform sampler2D hairs;
    uniform float time, airspeed;
    varying vec3 spot;
    varying vec4 screen;
    flat varying float sunHere;
    void main() {
      vec2 p = spot.zy;
      vec3 ray = normalize(spot - seatEye), sun_ = sunlight * sunHere * step(sunAt.x, 0.);
      // a hair sends the sun to the eye only when it lies across the way that the light must bend.
      vec2 bend = sunAt.zy - ray.zy;
      float far = dot(bend, bend) + 1e-5;
      vec3 mark = texture2D(hairs, p * 5.).rgb;
      vec2 hair = mark.rg * 2. - 1., twice = vec2(bend.x * bend.x - bend.y * bend.y, 2. * bend.x * bend.y) / far;
      float strong = length(hair), across = far * (.5 + .5 * dot(hair / max(strong, .02), twice));
      float glint = smoothstep(.06, .9, strong) * exp(-across / .0011) / (1. + 9. * far);
      float dust = .0022 / (.012 + far) * (.7 + 1.3 * mark.b);
      vec3 colour = sun_ * (.42 * glint + dust) + (skyAbove + skyBelow) * (.005 + .016 * mark.b + .024 * strong);
      // the small hole in the middle pane that lets the air through, with some frost around it.
      float hole = length(p - vec2(0., -.098)), frost = (1. - smoothstep(.002, .011, hole + .004 * mark.b));
      colour += (.035 * (skyAbove + skyBelow) + .02 * sun_) * frost;
      // at night the lit bins stand in the glass over the city.
      float rise = ray.y / max(-ray.x, .05);
      colour += lamplight * vec3(1., .72, .44) * .012 * smoothstep(.2, .34, rise) * (1. - smoothstep(.5, 1.1, rise)) * (.8 + .2 * (1. - smoothstep(.0, .02, abs(fract(ray.z / max(-ray.x, .05)) - .5))));
      float solid = .12 * frost;
      if (wetness > .02) {
        vec2 way = normalize(mix(vec2(0., -1.), vec2(1., -.16), smoothstep(4., 30., airspeed)));
        vec3 water = rainOn(p * 1.7, way, airspeed, time, 9.);
        if (water.z > 0.) {
          // the bent view comes from the last picture. the pane flies with the eye, so it stood in the same place there.
          vec2 at = screen.xy / screen.w * .5 + .5 - water.xy * vec2(.05, .09);
          vec3 view = textureLod(lastPicture, clamp(at, .01, .99), 1.).rgb;
          colour = mix(colour, view * (1.12 - .6 * dot(water.xy, water.xy)) + .1 * skyAbove * smoothstep(.2, 1., water.y), water.z);
          solid = max(solid, water.z * .92);
        }
      }
      // an eye that looks into the distance sees the rubber around the glass as a soft edge.
      float edge = max(smoothstep(-.016, -.002, rim(p)), .8 * (1. - smoothstep(.001, .0021, hole)));
      gl_FragColor = vec4(mix(colour, .012 * (skyAbove + skySide), edge), mix(solid, 1., edge));
    }`,
});

export function createPassengerWindow(camera, plane) {
  const look = new T.Object3D(), inside = new T.Object3D(), turned = new T.Quaternion(), rooms = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const own = {
    slope: { value: 0 }, sunAt: { value: new T.Vector3() }, seatEye: { value: new T.Vector3() }, outside: { value: new T.Vector3() },
    hairs: { value: null }, time: { value: 0 }, airspeed: { value: 0 },
  };
  const { flyerShade, flyerFrame, flyerCentre } = flyer;
  const uniforms = { ...light, flyerShade, flyerFrame, flyerCentre, ...own };
  const wall = new T.Mesh(undefined, wallShader(uniforms)), pane = new T.Mesh(undefined, paneShader(uniforms));
  // the wall hides a part of the city, so it goes first.
  wall.renderOrder = -9;
  pane.renderOrder = 8;
  wall.frustumCulled = pane.frustumCulled = false;
  inside.add(wall, pane);
  inside.visible = false;
  plane.add(inside);
  let elapsed = 0;

  function update(spec, pose, dt, yaw, pitch, zoom = 1) {
    const { fuselageRadius: radius, center, wing, type } = spec, highWing = wing[0][3] > center;
    // the wing of the dash hangs over the window, and a jet stands on it.
    const above = radius * (highWing ? 0.22 : 0.4), hull = radius * 0.94;
    if (!rooms.has(type)) {
      const geometry = buildRoom(hull, above);
      rooms.set(type, [geometry, buildPane(geometry.userData)]);
    }
    [wall.geometry, pane.geometry] = rooms.get(type);
    own.hairs.value ??= scratches();
    inside.visible = true;
    const portrait = Math.max(0, Math.min(1, (1.21 - camera.aspect) / 0.76)), forward = highWing ? 0.86 : 0.8;
    // the window is where the wall of the tube is at this height, two and a half metres behind the wing.
    inside.position.set(-Math.sqrt(hull ** 2 - above ** 2), center + above, wing[0][2] + (highWing ? 2.6 : 2.4) - 0.1);
    const eye = own.seatEye.value.set(0.1 + portrait * 0.15, 0.03, 0.15 + portrait * 0.08);
    elapsed += dt;
    const motion = reduced.matches ? 0 : Math.min(1, pose.speed / 62), rolls = pose.state === 1 || pose.state === 4;
    const sway = Math.sin(elapsed * 1.6) * 0.003 + Math.sin(elapsed * 2.7) * 0.0015;
    const shake = rolls ? (Math.sin(elapsed * 61) + Math.sin(elapsed * 37.3) * Math.sin(elapsed * 5.1)) * 0.0016 : 0;
    camera.position.copy(inside.position).add(eye).applyQuaternion(plane.quaternion).add(plane.position);
    camera.fov = Math.max(34, Math.min(89, (58 + portrait * 31) * zoom));
    camera.near = 0.32;
    look.rotation.set((highWing ? -0.08 : -0.2) + pitch + (sway + shake) * motion, Math.PI / 2 - forward - yaw, 0, "YXZ");
    camera.quaternion.copy(plane.quaternion).multiply(look.quaternion);

    own.slope.value = above / hull;
    own.outside.value.copy(inside.position).x -= 0.35;
    own.sunAt.value.copy(light.sun.value).applyQuaternion(turned.copy(plane.quaternion).invert());
    own.time.value = elapsed;
    own.airspeed.value = pose.speed;
  }
  update.hide = () => (inside.visible = false);
  return update;
}
