import { vehicleReflections } from "./vehicle-reflections.js";
import { carriageways } from "./carriageways.js";
import { attachTowerLighting } from "./cn-tower.js";
import { attachNightWindows } from "./night-windows.js";
import { playerLenses } from "./lenses.js";
import { place } from "./location.js";
import { offices } from "./skyline.js";
import { mobile } from "./mobile.js";
import * as T from "./three.js";
import { canvasMap, randomStream } from "./surfaces.js";
import { lot, wallTints, glazedTint, brickTint } from "./building-finish.js";
import { createDaylight } from "./daylight.js";
import { sight } from "./blocks.js";
import { light } from "./air.js";
import { createSky, dome } from "./sky.js";
import { mirrorSky } from "./glass.js";
import { worldPoint } from "./lean.js";

export const skyName = place.key + "-sky";

const radians = Math.PI / 180;
const latitude = place.latitude * radians;
const longitude = place.longitude;
const mix = (a, b, t) => a + (b - a) * t;
export function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// local mode uses the calendar day and utc offset. other modes repeat june 21.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF . x south, y up, z west.
export function sunlight(hour) {
  const solar = place.solar;
  const g = solar ? ((solar.day - 1 + (hour - 12) / 24) * Math.PI * 2) / 365 : 0;
  const declination = solar
    ? 0.006918 -
      0.399912 * Math.cos(g) +
      0.070257 * Math.sin(g) -
      0.006758 * Math.cos(2 * g) +
      0.000907 * Math.sin(2 * g) -
      0.002697 * Math.cos(3 * g) +
      0.00148 * Math.sin(3 * g)
    : 23.452 * radians;
  const equationOfTime = solar
    ? 229.18 *
      (0.000075 +
        0.001868 * Math.cos(g) -
        0.032077 * Math.sin(g) -
        0.014615 * Math.cos(2 * g) -
        0.040849 * Math.sin(2 * g))
    : -1.33;
  const offset = equationOfTime + 4 * longitude - 60 * (solar?.utcOffset ?? place.utcOffset ?? -4);
  const angle = (15 * hour + offset / 4 - 180) * radians;
  const noon = Math.cos(declination) * Math.cos(angle);
  const x = noon * Math.sin(latitude) - Math.cos(latitude) * Math.sin(declination);
  const y = noon * Math.cos(latitude) + Math.sin(latitude) * Math.sin(declination);
  const z = Math.cos(declination) * Math.sin(angle);
  const day = smooth(-0.12, 0.29, y);
  const twilight = smooth(-0.19, 0.035, y) * (1 - smooth(0.035, 0.34, y));
  const lights = 1 - smooth(-0.075, 0.12, y);
  return { x, y, z, day, twilight, lights };
}

// the sky behind everything. it is drawn last, so only open sky costs something.
function atmosphere(scene) {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: { ...light },
    vertexShader: `
      varying highp vec3 vDirection;
      void main() {
        vDirection = position;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      ${dome}
      varying highp vec3 vDirection;
      void main() {
        highp vec3 ray = normalize(vDirection);
        vec4 sky = wholeSky(ray, max(cameraPosition.y, 2.));
        // the sun itself, and across from it a full moon, where the clouds leave them open.
        float day = smoothstep(.0052, .0044, distance(ray, sun)), night = smoothstep(.0052, .0044, distance(ray, -sun));
        vec3 discs = min(sunlight * 300., vec3(300.)) * day + vec3(14., 13.5, 12.) * night * lamplight * (1. - overcast);
        gl_FragColor = vec4(sky.rgb + discs * (1. - sky.a) * step(0., ray.y), 1.);
      }
    `,
  });
  const box = new T.Mesh(new T.BoxGeometry(), material);
  box.frustumCulled = false;
  box.renderOrder = 10000;
  box.name = skyName;
  scene.background = null;
  scene.add(box);
  return material;
}

// one repeating night atlas per facade. four daylight tiles fit across it
// so the lamp patterns needn't repeat on every ninth storey.
function windows(name) {
  const lobby = ["stadiumglass", "entryglass", "rotunda", "door"].includes(name);
  const stone = name === "masonry";
  const house = name === "rowhouse";
  const front = offices[name];
  const random = randomStream(92 + name.charCodeAt(0));
  const cols = stone || front || house ? 32 : lobby ? 16 : 64;
  const rows = stone || front ? 32 : house ? 16 : lobby ? 8 : 36;
  const map = canvasMap(cols * 16, rows * 24, (ctx, w, h) => {
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, w, h);
    const office = front || name === "slate" || name === "facade";
    const tones = office
      ? ["#ffe7b6", "#fff3da", "#fffaf5", "#c6e1ff"]
      : ["#ffd691", "#fff0d0", "#ffe0b0", "#ffb568", "#e7f0ff"];
    // keep light inside the narrower sash windows of the stone towers.
    const gap = front?.side ?? (house ? 5.6 : stone ? 4.4 : lobby ? 1 : name === "sand" ? 3 : 1.5);
    const top = front?.top ?? (house ? 6 : stone ? 4 : lobby ? 2 : name === "balcony" ? 8 : 6);
    const height = (front?.end ?? (house ? 18.3 : stone ? 19.5 : name === "balcony" ? 16 : 23)) - top;
    const width = stone || front || house ? 16 - gap * 2 : 15.5 - gap;
    const glow = new Map();
    for (const tone of tones) {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, tone);
      grad.addColorStop(0.21, tone + "da");
      grad.addColorStop(1, tone + "54");
      glow.set(tone, grad);
    }
    for (let y = 0; y < h; y += 24) {
      // adjacent panes often belong to the same room or office.
      const chance = lobby ? 0.77 : 0.12 + random() * 0.46;
      let remaining = 0, tone;
      for (let x = 0; x < w; x += 16) {
        if (remaining-- <= 0) {
          remaining = Math.floor(random() * (office ? 4 : 2));
          tone = random() < chance ? tones[Math.floor(random() * tones.length)] : null;
        }
        if (!tone) continue;
        ctx.save();
        ctx.translate(x + gap, y + top);
        ctx.globalAlpha = 0.48 + 0.52 * random();
        ctx.fillStyle = glow.get(tone);
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#201e2694";
        if (random() < 0.39) ctx.fillRect(0, 0, width * 0.36, height);
        if (random() < 0.52) ctx.fillRect(0, 0, width, height * 0.33);
        ctx.fillStyle = "#100d16bb";
        ctx.fillRect(width * 0.49, 0, 0.6, height);
        ctx.fillRect(random() * width * 0.55, height * 0.66, width * 0.38, height * 0.34);
        ctx.restore();
      }
    }
  });
  map.repeat.set(0.25, 0.25);
  return map;
}

// facades share a mesh and restart their uvs at each wall. choose a different
// offset in the atlas per wall plane, keeping the windows on the daylight grid.
function varyWindows(material) {
  const tints = wallTints(material.name);
  const glazed = Boolean(tints);
  const tinted = glazed || material.name === "rowhouse";
  const office = offices[material.name];
  // walls of one kind differ only in their uniforms.
  const program = "windows/" + (glazed ? "glazed" : office ? "office" : tinted ? "brick" : "plain");
  material.customProgramCacheKey = () => program;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = "varying float occupancy;\n" + shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      float wall = floor(dot(normal, position) + .5) + floor(normal.x * 51.);
      vec3 seed = fract(sin(wall * vec3(.567,1.272,2.324)) * 4321.71);
      vEmissiveMapUv += floor(seed.xy * 4.) * .25;
      occupancy = mix(.48,1.32,seed.z) * (1.-smoothstep(.45,.9,abs(normal.y)));
      `,
    );
    if (tinted) {
      // read the building's number, then drop it so the texture keeps its precision.
      Object.assign(shader.uniforms, tints);
      const uniforms = glazed ? "uniform vec3 coolTint;\nuniform vec3 warmTint;\n" : "";
      shader.vertexShader = uniforms + "varying vec3 finishTint;\n" + shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
        ${lot}
        vMapUv.x -= lot * 64.;
        vEmissiveMapUv.x -= lot * 16.;
        finishTint = ${glazed ? glazedTint : brickTint};
        `,
      );
      shader.fragmentShader = "varying vec3 finishTint;\n" + shader.fragmentShader.replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        diffuseColor.rgb *= ${glazed ? "finishTint" : "mix(finishTint,vec3(1.),smoothstep(-.06,-.01,diffuseColor.b - diffuseColor.r))"};
        `,
      );
    }
    shader.fragmentShader = "varying float occupancy;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n totalEmissiveRadiance *= occupancy;",
    );
    if (glazed || office) mirrorSky(shader, material.name);
  };
}

// a single ground-space texture lights all pavement, even in flight.
// the lamp offsets match the meshes in props.js.
export function lampLocations(props) {
  const lamps = [];
  props.forEach(({ kind, x, z, angle = 0, side }, id) => {
    if (kind !== "lamp") return;
    const reach = side === -1 ? 3.36 : -3.36;
    lamps.push({ id, x: x + reach * Math.cos(angle), z: z - reach * Math.sin(angle) });
  });
  return lamps;
}

// match the pole spacing and outreach used by scene/gardiner.py.
export function deckLamps() {
  const lamps = [];
  for (const path of carriageways) {
    for (let i = 8; i < path.length - 5; i += 8) {
      const [x, z, y, width] = path[i];
      const [a, b] = path[i - 1], [u, v] = path[i + 1];
      const scale = (width - 3) / Math.hypot(u - a, v - b);
      lamps.push({ x: x - (v - b) * scale, z: z + (u - a) * scale, y: y + 8.26 });
    }
  }
  return lamps;
}

function streetLamps(scene, district) {
  const lamps = lampLocations(district.props || []);
  if (place.key === "toronto-drive") lamps.push(...deckLamps());
  const [north, east, south, west] = district.bounds;
  const size = mobile ? 1024 : 2048;
  const scale = size / (Math.max(west - east, south - north) + 64);
  const shift = new T.Vector2(north - 32, east - 32);
  const map = canvasMap(size, size, () => {});
  map.colorSpace = "";
  map.anisotropy = 1;
  map.generateMipmaps = false;
  const ctx = map.image.getContext("2d");
  const radius = 20 * scale;
  const tile = document.createElement("canvas");
  tile.width = tile.height = Math.ceil(radius * 2);
  const paint = tile.getContext("2d");
  const glow = paint.createRadialGradient(radius, radius, 0, radius, radius, radius);
  glow.addColorStop(0, "#fff");
  glow.addColorStop(0.28, "#ffffffc4");
  glow.addColorStop(0.62, "#ffffff48");
  glow.addColorStop(1, "#ffffff00");
  paint.fillStyle = glow;
  paint.fillRect(0, 0, tile.width, tile.height);

  // keep elevated light in a separate channel of the existing atlas.
  function tint(color) {
    const copy = document.createElement("canvas");
    copy.width = copy.height = tile.width;
    const pen = copy.getContext("2d");
    pen.drawImage(tile, 0, 0);
    pen.globalCompositeOperation = "source-in";
    pen.fillStyle = color;
    pen.fillRect(0, 0, tile.width, tile.height);
    return copy;
  }
  const streetTile = tint("#f00"), deckTile = tint("#0f0"), ledTile = tint("#f0f");
  const color = new T.Color();
  const halo = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { ...light, brightness: { value: 0 } },
      vertexShader: `
      #include <light>
      varying vec2 vUv;
      varying float fade;
      varying vec3 bulb;
      void main() {
        vUv=uv;
        bulb=instanceColor*instanceColor*airTo(instanceMatrix[3].xyz).through;
        vec4 centre = viewMatrix * instanceMatrix * vec4(0.,0.,0.,1.);
        float depth=-centre.z;
        // from the air preserve a small luminous core, attenuated by distance and weather.
        float d = length(centre.xyz);
        float aloft = smoothstep(28.,270.,cameraPosition.y);
        float ground = (1.-smoothstep(220.,1150.,d)) / (1.+.000022*d*d);
        // avoid a strip of overlapping lights when looking along the horizon.
        float elevation = abs(cameraPosition.y - instanceMatrix[3].y) / max(1.,d);
        float aerial = mix(.09,1.,smoothstep(.015,.24,elevation)) / (1.+.00037*d);
        fade = mix(ground,aerial,aloft) * smoothstep(0.,2.,depth);
        // keep the emitter just in front of its own housing while preserving occlusion.
        centre.xyz *= 1. - .30/max(1.,depth);
        centre.xy += position.xy * max(5.6,depth*mix(.026,.014,aloft));
        gl_Position=projectionMatrix*centre;
      }
    `,
      fragmentShader: `
      varying vec2 vUv;
      varying float fade;
      varying vec3 bulb;
      uniform float brightness;
      void main() {
        vec2 p=vUv*2.-1.;
        float r=length(p);
        float core=1.-smoothstep(.052,.137,length(p*vec2(.55,1.6)));
        float glow=pow(max(0.,1.-r),3.)*.64;
        glow+=.28*max(0.,1.-abs(p.x))*exp(-26.*abs(p.y));
        gl_FragColor=vec4(bulb,(core*9.+pow(glow,2.2)*1.4)*fade*brightness);
      }
    `,
    }),
    lamps.length,
  );
  halo.frustumCulled = false;
  halo.name = "lamp-glows";
  halo.material.addEventListener("dispose", () => map.dispose());
  scene.add(halo);
  const matrix = new T.Matrix4();
  let previous, intact;
  function sync(raw) {
    if (raw === previous) return;
    previous = raw;
    const dark = new Set(raw ? raw.split(";").map((row) => Number(row.split(",")[0])) : []);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = "lighter";
    halo.count = 0;
    for (const { id, x, z, y } of lamps) {
      if (dark.has(id)) continue;
      // group fixtures by block. blue records the share of cooler lamps in a pool.
      const block = Math.floor((x + z * 0.13) / 285) * 337 + Math.floor((z - x * 0.25) / 255);
      const led = !y && (Math.imul(block, 0x9e3779b1) >>> 0) < 0x50000000;
      const tile = y ? deckTile : led ? ledTile : streetTile;
      ctx.drawImage(tile, (x - shift.x) * scale - radius, (z - shift.y) * scale - radius);
      halo.setColorAt(halo.count, color.setRGB(1, led ? 0.94 : 0.76, led ? 0.85 : 0.42));
      halo.setMatrixAt(halo.count++, matrix.makeTranslation(x, y ?? 9.56, z));
    }
    halo.instanceMatrix.needsUpdate = true;
    if (halo.instanceColor) halo.instanceColor.needsUpdate = true;
    intact = halo.count;
    map.needsUpdate = true;
  }
  // upload the initial atlas and compile the halo shader at load time, so
  // opening the time control or entering twilight doesn't stall the first frame.
  sync("");
  return {
    halo,
    map,
    shift,
    scale: scale / size,
    update(brightness, broken) {
      if (brightness > 0) sync(broken);
      halo.count = brightness > 0 ? intact : 0;
      halo.material.uniforms.brightness.value = brightness;
    },
  };
}

// light the existing geometry so spill follows road textures, sidewalks and
// storefronts without a separate shadow-casting light for every pole.
function streetShader(material, uniforms) {
  // parked vehicles share this pass with the street. preserve their paint
  // mask, otherwise dark paint also tints their glass, wheels and lamps.
  const finish = material.onBeforeCompile;
  if (material.name === "Paint") material.defines = { ...material.defines, PLAYER_PAINT: 1 };
  const program = material.customProgramCacheKey() + "-street-spill";
  material.customProgramCacheKey = () => program;
  material.onBeforeCompile = (shader, renderer) => {
    finish.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const spill = `
      vec3 localPoint = ${worldPoint};
      if (dark > 0. && localPoint.y < 15.) {
        float level = 1.-smoothstep(2.,15.,localPoint.y);
        vec2 tex = (localPoint.xz-atlasOrigin) * atlasScale;
        vec3 pools = texture2D(lightAtlas,clamp(tex,0.,1.)).rgb;
        float deck = smoothstep(1.5,6.,localPoint.y);
        float pool = mix(pools.r*level,pools.g,deck);
        // normals are in view space. roofs catch more of the lamp than vertical panels.
        float overhead = max(0.,dot(normal,viewMatrix[1].xyz));
        float led = min(1.,pools.b / max(.02,pools.r)) * (1.-deck);
        vec3 lamp = mix(vec3(1.84,1.09,.42),vec3(1.57,1.49,1.22),led);
        #ifdef PLAYER_PAINT
        // the sill catches the same overhead light as the door. only the
        // ground pass receives wet asphalt glints and the car's own beams.
        totalEmissiveRadiance += diffuseColor.rgb * lamp * min(1.,pool) * (.037+.155*overhead) * dark;
        #else
        pool *= mix(1.,.17+.55*overhead,smoothstep(.16,.48,localPoint.y));
        vec2 diff = localPoint.xz - carPosition;
        float range = dot(diff,carForward);
        float across = abs(dot(diff,vec2(-carForward.y,carForward.x)));
        // the island aircraft has a longer, wider landing light on approach.
        range *= beamScale;
        across *= beamScale;
        float beam = beamStrength * smoothstep(1.8,4.2,range) * (1.-smoothstep(6.,39.,range));
        float stretch = max(0.,range);
        beam *= 1.-smoothstep(.45+.08*stretch,1.95+.22*stretch,abs(across-.68));
        float height = localPoint.y - roadHeight - range*roadGrade;
        beam *= (1.-smoothstep(.94,1.48+stretch*.024,height)) * smoothstep(-2.2,-.94,height);
        vec3 local = pool * lamp + beam * vec3(1.75,1.94,2.27);
        // reflect nearby lamps across the road plane using the existing street and deck atlas.
        vec3 eye = cameraPosition - localPoint;
        if (eye.y > .25 && eye.y < 30. && overhead > .75) {
          vec2 offset = eye.xz * (mix(9.56,8.26,deck) / eye.y);
          vec2 hit = (localPoint.xz - offset - atlasOrigin) * atlasScale;
          vec3 glints = texture2D(lightAtlas,clamp(hit,0.,1.)).rgb;
          float shine = pow(mix(glints.r,glints.g,deck),5.)*(1.-smoothstep(16.,60.,length(offset)));
          float cool = min(1.,glints.b / max(.02,glints.r)) * (1.-deck);
          local += mix(vec3(2.6,1.9,1.),vec3(2.3,2.22,1.96),cool)*shine;
        }
        if (range < -1.8 && range > -6. && abs(height) < .3) {
          float tail = smoothstep(1.8,2.9,-range)*(1.-smoothstep(2.9,6.,-range));
          local += vec3(1.85,.021,.012)*tail*tailGlow*(1.-smoothstep(.12,1.3,abs(across-.65)));
        }
        totalEmissiveRadiance += diffuseColor.rgb * local * dark;
        #endif
      }
    `;
    shader.fragmentShader =
      `
      uniform float dark;
      uniform sampler2D lightAtlas;
      uniform vec2 atlasOrigin;
      uniform float atlasScale;
      uniform vec2 carPosition;
      uniform vec2 carForward;
      uniform float roadHeight;
      uniform float roadGrade;
      uniform float beamScale;
      uniform float beamStrength;
      uniform float tailGlow;
    ` +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" + spill,
      );
  };
}

function cityLights(scene, district, city) {
  const lamps = streetLamps(scene, district);
  const player = scene.getObjectByName("player-car");
  const lenses = player && playerLenses(player);
  const painted = new WeakSet();
  const reflections = player && vehicleReflections(city.rooflines, lamps.halo);
  let lastRig, body;
  const uniforms = {
    lightAtlas: { value: lamps.map },
    atlasOrigin: { value: lamps.shift },
    atlasScale: { value: lamps.scale },
    carPosition: { value: new T.Vector2() },
    carForward: { value: new T.Vector2() },
    roadHeight: { value: 0 },
    roadGrade: { value: 0 },
    beamScale: { value: 1 },
    beamStrength: { value: 1 },
    tailGlow: { value: 0 },
    dark: { value: -1 },
  };
  const panes = new Map();
  const lit = new Map();
  const stores = new Map();
  const landmarkWindows = [];
  const fixed = new Set();
  const windowNames = [
    "facade", "slate", "sand", "balcony", "entryglass", "rotunda", "stadiumglass", "door", "masonry", "rowhouse",
  ];
  const base = [
    "wall",
    "asphalt",
    "gutter",
    "white",
    "yellow",
    "path",
    "brick",
    "rowhouse",
    "grass",
    "concrete",
    "hedge",
    "entryglass",
    "door",
  ];
  // signs, shops and windows follow the hour.
  function shine(lights) {
    for (const [m, intensity] of lit) m.emissiveIntensity = lights * intensity;
    for (const night of landmarkWindows) night.value = lights;
    for (const [m, day] of stores) m.emissiveIntensity = mix(day, 1.32, lights);
  }
  function add(node) {
    if (!node.isMesh || !node.material.isMeshStandardMaterial) return;
    const m = node.material;
    if (fixed.has(m)) return;
    fixed.add(m);
    const name = m.name;
    if (["gulfglass", "bayglass", "pyramidglass"].includes(name)) {
      landmarkWindows.push(attachNightWindows(m, name));
    } else if (offices[name] || windowNames.includes(name)) {
      if (!panes.has(name)) panes.set(name, windows(name));
      m.emissiveMap = panes.get(name);
      m.emissive.setHex(offices[name]?.light ?? 0xffffff);
      if (offices[name] || ["facade", "slate", "sand", "balcony", "masonry", "rowhouse"].includes(name)) varyWindows(m);
      lit.set(m, name === "entryglass" || name === "door" || name === "rotunda" ? 1.24 : 2.35);
    } else if (m.emissiveMap && [
      "shopfront", "bitondos", "mallwindow", "union", "cityPlaques", "learningCentre", "campusWindows", "palmGlass", "officeSigns",
    ].includes(name)) {
      stores.set(m, m.emissiveIntensity);
    } else if (m.map && (/^gate/.test(name) || ["rogers", "aquarium", "banner"].includes(name))) {
      m.emissiveMap = m.map;
      m.emissive.setHex(0xffffff);
      lit.set(m, 0.65);
    }
    if (name === "cnTower") attachTowerLighting(node, uniforms.dark);
    else if (
      base.includes(name) ||
      node.parent?.name.startsWith("parked-") ||
      node.parent?.name === "pedestrians" ||
      node.parent?.name === "raccoons" ||
      node.name.startsWith("street-")
    ) {
      streetShader(m, uniforms);
    }
    if (uniforms.dark.value >= 0) shine(uniforms.dark.value);
  }
  scene.traverse(add);
  city.dress(add);
  let outskirts = false;
  return (pose, lights, broken, flight) => {
    // flight creates the outlying buildings on demand with a clone of the facade.
    if (flight && !outskirts) {
      scene.traverse((node) => {
        if (node.isInstancedMesh && node.material.name === "facade") lit.set(node.material, 2.35);
        if (node.isMesh && node.material.name === "asphalt" && !fixed.has(node.material))
          streetShader(node.material, uniforms);
      });
      outskirts = true;
    }
    if (lights !== uniforms.dark.value) {
      uniforms.dark.value = lights;
      shine(lights);
    }
    lamps.update(lights, broken);
    if (player) {
      const active = player.children.find((node) => node.isGroup && node.visible);
      if (active !== lastRig) {
        lastRig = active;
        body = active?.getObjectByName("Chassis");
        const paint = body?.getObjectByName("Paint").material;
        if (paint && !painted.has(paint)) {
          streetShader(paint, uniforms);
          paint.needsUpdate = true;
          painted.add(paint);
        }
      }
      if (player.visible && !flight) reflections(body, player.position, pose.room === "garage");
      lenses(body, flight || pose.walking ? 0 : lights);
    }
    const heading = flight ? flight.heading : pose.carHeading;
    uniforms.carForward.value.set(Math.sin(heading), -Math.cos(heading));
    uniforms.carPosition.value.set(flight ? flight.x : pose.carX, flight ? flight.z : pose.carZ);
    uniforms.roadHeight.value = flight ? 0 : (pose.roadY ?? 0);
    uniforms.roadGrade.value = flight ? 0 : Math.tan(pose.roadPitch ?? 0);
    uniforms.beamScale.value = flight ? 0.47 : 1;
    uniforms.beamStrength.value = flight ? 1 - smooth(4, 28, flight.y) : pose.walking ? 0 : 1;
    uniforms.tailGlow.value =
      flight || pose.walking ? 0 : pose.brake > 0.02 || pose.impact > 0.08 ? 2.6 : 0.73;
  };
}

// clouds is a photograph of the whole sky. it only lends the clouds their shape. changed asks
// for another frame.
export function createTime(scene, renderer, clouds, district, city, changed) {
  // the lamp of three.js that stands for the sun. a white wall that faces it sends back
  // light.sunlight, so its strength is always the same.
  const sun = new T.DirectionalLight(0xffffff, Math.PI);
  sun.castShadow = true;
  const resolution = mobile ? 1536 : innerWidth < 700 ? 2048 : 4096;
  sun.shadow.mapSize.set(resolution, resolution);
  Object.assign(sun.shadow.camera, { left: -213, right: 213, bottom: -191, top: 191, near: 1, far: 1000 });
  sun.shadow.normalBias = 0.044;
  sun.shadow.bias = -0.00008;
  sun.shadow.radius = 1.5;
  scene.add(sun, sun.target);
  // the fog of three.js only switches the air on. air.js knows how thick it is.
  scene.fog = new T.FogExp2();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  light.cloudPicture.value = clouds;
  const sky = createSky(renderer);
  atmosphere(scene).addEventListener("dispose", () => {
    sky.dispose();
    clouds.dispose();
  });
  const lights = cityLights(scene, district, city);
  const reach = createDaylight(renderer, city, changed);
  // the city chooses what to draw. the weather has its say after the clock, and each camera
  // sees a different distance.
  const { onBeforeRender } = scene;
  scene.onBeforeRender = (...view) => {
    onBeforeRender.apply(scene, view);
    if (!light.indoors.value) sky.update();
    sun.color.copy(light.sunlight.value);
    light.airEnd.value = Math.max(1900, view[2].far);
  };
  const player = scene.getObjectByName("player-car");
  for (const node of scene.children) if (node !== player) reach.attach(node);
  city.dress(reach.attach);
  let airborne = false, stale = true;
  // draw the street shadow map again when a part of the city inside it comes or goes.
  const seen = new T.Matrix4();
  city.watch(({ box }) => {
    const { projectionMatrix, matrixWorldInverse } = sun.shadow.camera;
    stale ||= sight(seen.multiplyMatrices(projectionMatrix, matrixWorldInverse).elements, box, 0) > 0;
  });
  const shadowDirection = new T.Vector3();
  const desired = new T.Vector3();
  let lastHour, lastMode, lit;
  function update(pose, hour, flight, broken = "") {
    const { x, z } = flight || pose;
    if (lastHour !== hour || lastMode !== !!flight) {
      lastHour = hour;
      lastMode = !!flight;
      const s = sunlight(hour);
      lit = s.lights;
      light.sun.value.set(s.x, s.y, s.z);
      light.daylight.value = s.day;
      light.twilight.value = s.twilight;
      desired.set(s.x, Math.max(0.06, s.y), s.z).normalize();
    }
    // fade the small street shadow map before its moving edges are visible from above.
    const climb = flight ? smooth(70, 210, flight.y) : 0;
    sun.shadow.intensity = 1 - climb;
    const turned = (light.sun.value.y > -0.05 || !shadowDirection.y) && shadowDirection.distanceToSquared(desired) > 0.00022;
    if (
      (climb < 1 && Math.hypot(x - sun.target.position.x, z - sun.target.position.z) > 125) || turned
    ) {
      if (turned) reach.turn(desired);
      shadowDirection.copy(desired);
      sun.target.position.set(x, flight ? 0 : (pose.roadY ?? 0), z);
      sun.position.copy(sun.target.position).addScaledVector(desired, 520);
      stale = true;
    }
    // no part of the street shadow map is visible from cruising height.
    if (stale && climb < 1) {
      renderer.shadowMap.needsUpdate = true;
      stale = false;
    }
    reach.follow(flight || pose);
    reach.update(sun.target.position, climb, 1, mix(0.85, 0.62, climb));
    lights(pose, lit, broken, flight);
    if (flight && !airborne) {
      // the first take-off adds the outskirts and both airports.
      for (const node of scene.children) if (node !== player) reach.attach(node);
      airborne = true;
    }
    return lit;
  }
  return { update, attach: reach.attach, settle: reach.settle, dispose: reach.dispose };
}
