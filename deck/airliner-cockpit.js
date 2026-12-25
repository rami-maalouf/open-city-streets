// the flight deck: a room that scene/cockpit/build.py models, with the light that falls
// through its windows. the bake knows how much of the sky, of the ground and of its own lamps
// every place in the room sees. the hour gives them their colours, and the sun shines in by
// itself: its patches run over the boards when the aircraft turns.
import * as T from "./three.js";
import { light } from "./air.js";
import { createDisplays, displayShader } from "./airliner-displays.js";
import { rainOnGlass } from "./airliner-glass.js";
import { createShade } from "./airliner-shade.js";
import { runwayAhead } from "./flight-deck.js";
import { mobile } from "./mobile.js";
import { carLoader } from "./vector.js";

// where the head of the captain is in the room, and how far they look down.
export const pilot = { x: -0.53, down: 0.09 };

const pose = `
  attribute vec2 uv1, uv2;
  uniform mat4 parts[8];
  void posed(out vec3 place, out vec3 face) {
    mat4 part = parts[int(uv2.y * 8.)];
    place = (part * vec4(position, 1.)).xyz;
    face = mat3(part) * normal;
  }`;

// the labels are paint on one sheet: white in red, yellow in green and black in blue.
function sheet([width, height], paint) {
  const scale = mobile ? 0.5 : 1, canvas = document.createElement("canvas"), c = canvas.getContext("2d");
  canvas.width = width * scale;
  canvas.height = height * scale;
  c.scale(scale, scale);
  c.fillRect(0, 0, width, height);
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const [colour, spots, size, words] of paint) {
    c.fillStyle = { white: "#f00", yellow: "#0f0", black: "#00f" }[colour];
    if (words) {
      c.font = `600 ${size * 1.36}px "Arial Narrow", Arial, sans-serif`;
      const lines = words.split("\n");
      for (const [i, line] of lines.entries()) c.fillText(line, spots[0], spots[1] + (i - (lines.length - 1) / 2) * size * 1.32);
    } else {
      c.beginPath();
      for (let i = 0; i < spots.length; i += 2) c.lineTo(spots[i], spots[i + 1]);
      c.fill();
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.flipY = false;
  map.anisotropy = 8;
  return map;
}

// the four windows as planes: one for the glass and four around its edges.
function windowPlanes(windows) {
  const planes = [];
  for (const corners of windows) {
    const p = corners.map((c) => new T.Vector3(...c)), middle = p.reduce((sum, c) => sum.add(c), new T.Vector3()).divideScalar(4);
    const plane = (normal, at) => planes.push(new T.Vector4(...normal.normalize(), -normal.dot(at)));
    const out = p[1].clone().sub(p[0]).cross(p[3].clone().sub(p[0]));
    if (out.dot(middle) < 0) out.negate();
    plane(out, p[0]);
    for (let i = 0; i < 4; i++) {
      const edge = p[(i + 1) % 4].clone().sub(p[i]).cross(out);
      if (edge.dot(middle.clone().sub(p[i])) < 0) edge.negate();
      plane(edge, p[i]);
    }
  }
  return planes;
}

const roomShader = (uniforms) => new T.ShaderMaterial({
  uniforms,
  vertexShader: `
    #include <common>
    #include <light>
    ${pose}
    varying vec3 world, place, face, turned;
    varying vec2 ink, lit;
    flat varying int kind;
    varying vec3 fromSky, fromGround;
    // light that went from wall to wall has lost most of its blue. eyes that sit in the room see it brighter.
    vec3 settled(vec3 light) {
      light = max(vec3(0.), light);
      return 2.2 * mix(light, dot(light, vec3(.21, .72, .07)) * vec3(1.05, 1., .92), .6);
    }
    void main() {
      posed(place, face);
      ink = uv;
      lit = uv1;
      kind = int(uv2.x * 32.);
      turned = mat3(modelMatrix) * face;
      world = (modelMatrix * vec4(place, 1.)).xyz;
      // most of the light comes from ahead, where the windows are.
      vec3 ahead = normalize(mat3(modelMatrix) * vec3(0., .25, -1.));
      vec3 tilt = max(vec3(-.3), dot(ahead.xz, sunFlat) * skyTilt);
      fromSky = settled(skyAbove + skySide + tilt);
      fromGround = settled(skyBelow + .6 * skySide + .5 * tilt);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.);
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    ${displayShader}
    uniform sampler2D inkMap, litMap, shade;
    uniform mat3 shadeFrame;
    uniform vec3 shadeCentre, sunInside;
    uniform vec4 paint[32], panes[20];
    uniform vec2 gearLamps;
    uniform float alarm, sunBlur;
    uniform mat4 modelMatrix;
    varying vec3 world, place, face, turned;
    varying vec2 ink, lit;
    flat varying int kind;
    varying vec3 fromSky, fromGround;

    // the sun is half a degree wide, so the edge of its patch grows soft with the way from the window.
    float sunAt(vec3 at) {
      vec3 q = shadeFrame * (at + normalize(face) * .005 - shadeCentre);
      vec2 size = vec2(textureSize(shade, 0)), middle = (q.xy * .5 + .5) * size;
      float turn = 6.2831853 * grain(gl_FragCoord.xy), sum = 0.;
      for (int i = 0; i < 5; i++) {
        float a = turn + 2.3999632 * float(i);
        vec2 spot = middle + vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 5.) * sunBlur;
        sum += step(texelFetch(shade, ivec2(spot), 0).r, q.z + 2.005);
      }
      return sum * .2;
    }
    // the share of a ray that leaves through one of the windows.
    float windowAlong(vec3 from, vec3 ray, float soft) {
      float seen = 0.;
      for (int i = 0; i < 4; i++) {
        vec4 glass = panes[i * 5];
        float down = dot(glass.xyz, ray);
        if (down < .02) continue;
        vec4 at = vec4(from - ray * dot(glass, vec4(from, 1.)) / down, 1.);
        float share = 1.;
        for (int k = 1; k < 5; k++) share *= smoothstep(-soft, soft, dot(panes[i * 5 + k], at));
        seen = max(seen, share);
      }
      return seen;
    }

    void main() {
      vec4 coat = paint[kind];
      vec3 skin = coat.rgb, glow = vec3(0.);
      float rough = abs(coat.a), metal = step(coat.a, 0.), day = daylight;
      vec3 up = normalize(turned), eye = normalize(cameraPosition - world);
      vec3 seen = texture2D(litMap, lit).rgb;
      seen *= seen;

      // screens and lamps shine by day as well as they can, and softly at night.
      float strong = mix(.075, .5, day * day);
      if (kind >= 20 && kind < 25) glow = display(kind - 20, ink) * strong;
      else if (kind == 18) glow = spare(ink) * strong;
      else if (kind == 19) glow = stopwatch(ink) * strong;
      else {
        vec3 label = texture2D(inkMap, ink).rgb;
        if (kind == 17) glow = vec3(.08, .9, .3) * label.r * strong * .7;
        else if (kind == 16) glow = mix(vec3(1., .42, .02), vec3(1., .03, .02), step(.5, fract(floor(ink.x * 71.) * .618))) * label.r * alarm * (.2 + 3. * strong);
        else if (kind >= 25) glow = (kind == 25 ? vec3(.05, 1., .25) * gearLamps.x : vec3(1., .04, .02) * gearLamps.y) * (.12 + .5 * strong);
        else {
          skin = skin * max(0., 1. - label.r - label.g - label.b) + vec3(.62, .62, .58) * label.r + vec3(.68, .37, .008) * label.g + vec3(.007) * label.b;
          // the letters are lit from behind when it is dark outside.
          glow = vec3(.75, .85, 1.) * label.r * .11 * lamplight;
        }
        if (kind == 15) glow = vec3(1., .72, .42) * .5 * lamplight;
      }
      // wool, cloth and the grain of the soft cover.
      if (kind == 8 || kind == 7) {
        vec3 q = place * 160.;
        skin *= .72 + .28 * sin(q.x + 2. * sin(q.y)) * sin(q.y + 1.7 * sin(q.z)) * sin(q.z + 2.3 * sin(q.x));
      }

      vec3 matte = fromSky * seen.r + fromGround * seen.g + sunInside * (seen.r + seen.g) + vec3(1., .7, .4) * .09 * lamplight * seen.b;
      float facing = dot(up, sun), open = 0.;
      if (facing > 0. && sunlight.r > 0.) open = sunAt(place) * cloudReach(world);
      vec3 colour = skin * (1. - metal) * (matte + sunlight * max(0., facing) * open);

      vec3 base = mix(vec3(.04), skin, metal), ray = reflect(-eye, up);
      float level = clamp(dot(up, eye), .001, 1.);
      vec3 fresnel = base + (max(vec3(1. - rough), base) - base) * pow(1. - level, 5.);
      if (rough < .7) {
        float free = windowAlong(place, ray * mat3(modelMatrix), .02 + .3 * rough * rough);
        colour += fresnel * (skyLight(ray, rough) * free + matte * .3);
      }
      if (open > 0.) {
        float alpha = rough * rough, wide = alpha * alpha;
        vec3 middle = normalize(eye + sun);
        float peak = max(0., dot(up, middle)), slope = peak * peak * (wide - 1.) + 1.;
        colour += sunlight * open * facing * min(wide / (slope * slope) * .25 / mix(level * facing + .01, 1., alpha * .5 + .1), 40.) * fresnel;
      }
      // the room knows its own shade. picture.js reads that from an alpha of two.
      gl_FragColor = vec4(colour + glow, 2.);
    }`,
});

const glassShader = (uniforms) => new T.ShaderMaterial({
  uniforms,
  side: T.DoubleSide,
  transparent: true,
  depthWrite: false,
  premultipliedAlpha: true,
  vertexShader: `
    varying vec3 world;
    varying vec2 at;
    void main() {
      at = uv;
      world = (modelMatrix * vec4(position, 1.)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: `
    #include <common>
    #include <light>
    ${rainOnGlass}
    uniform float time, airspeed;
    uniform vec3 wipe;
    varying vec3 world;
    varying vec2 at;
    // how long ago the blade went over this place. it swings around a foot at the lower inner corner.
    float cleaned(vec2 p, float pane) {
      if (wipe.x <= 0. || mod(pane, 2.) > .5) return 9.;
      vec2 off = p - vec2(.055, -.02);
      float a = atan(off.x, off.y) / wipe.y, far = length(off);
      if (a < 0. || a > 1. || far > .52 || far < .1) return 9.;
      float first = acos(1. - 2. * a) * .15915494;
      return min(fract(wipe.z - first), fract(wipe.z + first)) * wipe.x;
    }
    void main() {
      vec3 eye = normalize(world - cameraPosition);
      float pane = floor(at.x * .5);
      vec2 p = vec2(at.x - 2. * pane, at.y);
      // old glass scatters the sun: a pale veil around it, with fine scratches.
      float towards = max(0., dot(eye, sun));
      float scratch = .6 + .4 * sin(dot(p, vec2(310., 170.)) + 5. * sin(p.y * 41.));
      vec3 veil = sunlight * (.012 * pow(towards, 6.) + .05 * scratch * pow(towards, 90.));
      vec4 colour = vec4(veil, 0.);
      if (wetness > .02) {
        vec2 way = normalize(mix(vec2(0., -1.), pane < .5 || pane > 1.5 ? vec2(.55, .8) : vec2(1., .25), smoothstep(4., 30., airspeed)));
        vec3 water = rainOn(p, way, airspeed, time, cleaned(p, pane));
        if (water.z > 0.) {
          // the bent view comes from the last picture.
          vec4 screen = lastLens * vec4(world, 1.);
          vec2 spot = screen.xy / screen.w * .5 + .5 - water.xy * vec2(.05, .09);
          vec3 view = textureLod(lastPicture, clamp(spot, .01, .99), 1.).rgb;
          float rim = dot(water.xy, water.xy);
          colour = vec4((view * (1.12 - .6 * rim) + .1 * skyAbove * smoothstep(.2, 1., water.y)) * water.z, water.z * .92);
        }
      }
      gl_FragColor = colour;
    }`,
});

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export function cockpit(plane, renderer) {
  const enclosure = new T.Object3D(), displays = createDisplays(), shade = createShade(renderer, pose);
  enclosure.visible = false;
  plane.add(enclosure);
  const towards = new T.Vector3(), lastSun = new T.Vector3(), turn = new T.Matrix4(), move = new T.Matrix4();
  const wind = { time: { value: 0 }, airspeed: { value: 0 }, wipe: { value: new T.Vector3() } };
  let room, glass, pivots, moved = "", flap = 0, elapsed = 0;

  (async () => {
    const at = (name) => new URL(name, import.meta.url).href;
    const [{ scene }, litMap] = await Promise.all([carLoader().loadAsync(at("cockpit.glb")), new T.TextureLoader().loadAsync(at("cockpit-light.webp"))]);
    const model = scene.getObjectByName("flight_deck"), { paint, sheet: size, labels, windows } = model.userData;
    pivots = JSON.parse(model.userData.pivots).map(([point, axis]) => [new T.Vector3(...point), new T.Vector3(...axis)]);
    litMap.flipY = false;
    litMap.generateMipmaps = false;
    litMap.minFilter = T.LinearFilter;
    const coats = JSON.parse(paint).map(([r, g, b, rough, metal]) => new T.Vector4(r, g, b, metal ? -rough : rough));
    while (coats.length < 32) coats.push(new T.Vector4());
    room = new T.Mesh(model.geometry, roomShader({
      ...light,
      ...displays.uniforms,
      inkMap: { value: sheet(size, JSON.parse(labels)) },
      litMap: { value: litMap },
      paint: { value: coats },
      panes: { value: windowPlanes(JSON.parse(windows)) },
      parts: { value: pivots.map(() => new T.Matrix4()) },
      shade: { value: null },
      shadeFrame: { value: new Float32Array(9) },
      shadeCentre: { value: new T.Vector3(0, -0.33, -0.2) },
      sunBlur: { value: mobile ? 1 : 2 },
      sunInside: { value: new T.Color() },
      gearLamps: { value: new T.Vector2() },
      alarm: { value: 0 },
    }));
    glass = new T.Mesh(scene.getObjectByName("glass").geometry, glassShader({ ...light, ...wind }));
    // the room hides half of the city, so it goes first.
    room.renderOrder = -9;
    glass.renderOrder = 8;
    room.frustumCulled = glass.frustumCulled = false;
    enclosure.add(room, glass);
  })();

  // turn a part around its pin, after a push along the way of the pin.
  function part(i, angle, push = 0) {
    const [point, axis] = pivots[i], m = room.material.uniforms.parts.value[i];
    m.makeTranslation(point.x + axis.x * push, point.y + axis.y * push, point.z + axis.z * push);
    m.multiply(turn.makeRotationAxis(axis, angle)).multiply(move.makeTranslation(-point.x, -point.y, -point.z));
  }

  return (visible, flight, dt, spec) => {
    enclosure.visible = visible;
    if (!visible || !room) return;
    enclosure.position.set(0, spec.center + (spec.cockpitHeight ?? 0.723), -spec.length / 2 + spec.cockpit);
    const { uniforms } = room.material, down = flight.gear >= 0.5;
    elapsed += dt;
    flap += clamp((down ? 0.55 + 0.45 * Number(flight.y < 90) : 0) - flap, -dt * 0.2, dt * 0.2);
    displays.update(flight, dt, { engines: spec.engines?.length === 2 ? 4 : 2, flap, runway: runwayAhead(flight) });

    for (const i of [1, 2]) part(i, -(flight.aileron ?? 0) * 0.75, (flight.elevator ?? 0) * 0.055);
    part(3, 0.5 - flight.throttle * 0.62);
    part(4, flap * 0.7);
    part(5, down ? 0.42 : 0);
    // the wipers swing when it rains and rest beside the post.
    const raining = light.wetness.value > 0.3 && light.snowfall.value < 0.5 && flight.y < 600, beat = 1.15, reach = 1.02;
    wind.wipe.value.set(raining ? beat : 0, reach, (elapsed / beat) % 1);
    const swing = raining ? reach * (0.5 - 0.5 * Math.cos((2 * Math.PI * elapsed) / beat)) : 0;
    part(6, swing);
    part(7, -swing);
    wind.time.value = elapsed;
    wind.airspeed.value = flight.speed;
    glass.visible = light.wetness.value > 0.02 || light.sunlight.value.r > 0.02;

    uniforms.gearLamps.value.set(Number(flight.gear > 0.97), Number(flight.gear > 0.03 && flight.gear < 0.97));
    uniforms.alarm.value = Number(flight.state === 3 || flight.state === 5);

    towards.copy(light.sun.value).applyQuaternion(turnedBack.copy(plane.quaternion).invert());
    // the sun that comes in lights the rest of the room from the seats and the floor.
    const enters = 0.07 * clamp(0.55 * Math.abs(towards.x) - 0.75 * towards.z + 0.2);
    uniforms.sunInside.value.copy(light.sunlight.value).multiplyScalar(enters);
    const key = [flight.aileron, flight.elevator, flight.throttle, flap, swing].map((v) => Math.round((v ?? 0) * 60)).join();
    if (light.sunlight.value.r > 0 && (key !== moved || lastSun.distanceToSquared(towards) > 1.2e-5)) {
      shade.cast(room, towards, 1.85);
      lastSun.copy(towards);
      moved = key;
    }
  };
}
const turnedBack = new T.Quaternion();
