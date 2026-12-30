import * as T from "./three.js";
import { place } from "./location.js";
import { randomStream } from "./surfaces.js";
import { light } from "./air.js";
import { smooth } from "./time.js";
import { addLayer } from "./layers.js";
import { snowTracks } from "./snow-tracks.js";
import { worldPoint } from "./lean.js";
import { wind as air } from "./wind.js";

// flight weather follows the same ceiling even when the device skips 3d clouds.
export const cloudBase = 202, cloudTop = 356;

// the same volume moves past the camera in world space. each particle wraps
// behind a soft boundary so braking and looking around do not restart the storm.
function precipitation(count, uniforms) {
  const shader = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float weatherTime;
      uniform float snow;
      uniform vec2 breeze, blown;
      varying vec2 point;
      varying float opacity;
      void main() {
        vec3 seed = instanceMatrix[3].xyz;
        vec3 box = vec3(53., 28., 53.);
        float mass = fract(seed.z*12.17 + seed.y*9.1);
        float phase = weatherTime * (.7 + .5 * mass) + seed.z*42.;
        vec3 drift = vec3(1.4*blown.x + .67*sin(phase), -.97*weatherTime*(1.+mass), 1.4*blown.y + .46*cos(phase*1.18));
        // the wind of the leaves carries the drops along.
        vec3 velocity = vec3(1.84*breeze.x,-14.-mass*6.,1.84*breeze.y);
        vec3 delta = mix(vec3(blown.x,velocity.y*weatherTime,blown.y), drift, snow);
        vec3 relative = mod((seed+.5)*box + delta - cameraPosition,box)-box*.5;
        float depth = length(relative);
        vec3 centre = mat3(viewMatrix) * relative;
        opacity = (1.-smoothstep(19.,26.,depth)) * smoothstep(1.4,3.7,depth)
          * (1.-smoothstep(11.,14.,abs(relative.y))) * smoothstep(.0,.32,cameraPosition.y + relative.y);
        point = position.xy*2.;
        if (snow>.5) {
          centre.xy += point * (.009+mass*.019+.00098*depth);
          opacity *= (.43+.5*mass);
        } else {
          vec2 streak = (mat3(viewMatrix) * velocity).xy;
          vec2 span = vec2(streak.y,-streak.x);
          centre.xy += streak * point.y * .009 + normalize(span + .0001)*point.x*(.007+depth*.00082);
          opacity *= (.19+.24*mass);
        }
        gl_Position = projectionMatrix * vec4(centre,1.);
      }
    `,
    fragmentShader: `
      #include <light>
      varying vec2 point;
      varying float opacity;
      uniform float snow;
      void main() {
        float mask = 1.-smoothstep(.04,1.,dot(point,point));
        // a flake is white and gets light from all sides. a drop shows the sky upside down.
        vec3 frost = .5 * (skyAbove + skyBelow) + .25 * sunlight;
        gl_FragColor = vec4(mix(skyAbove * .85, frost, snow), mask * opacity);
      }
    `,
  });
  const swarm = new T.InstancedMesh(new T.PlaneGeometry(1, 1), shader, count);
  const random = randomStream(357),
    matrix = new T.Matrix4();
  for (let i = 0; i < count; i++) swarm.setMatrixAt(i, matrix.makeTranslation(random(), random(), random()));
  swarm.frustumCulled = false;
  swarm.renderOrder = 12;
  swarm.visible = false;
  swarm.name = "precipitation";
  return swarm;
}

// vary drift thickness at several scales instead of painting the streets white.
const grain = `
  float weatherHash(vec2 p) {
    vec3 v = fract(vec3(p.xyx) * vec3(.1031,.103,.0973));
    v += dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  float weatherNoise(vec2 p) {
    vec2 uv = fract(p);
    uv = uv*uv*(3.-2.*uv);
    vec2 base = floor(p);
    return mix(mix(weatherHash(base),weatherHash(base+vec2(1.,0.)),uv.x),
      mix(weatherHash(base+vec2(0.,1.)),weatherHash(base+vec2(1.)),uv.x),uv.y);
  }
  // each drop leaves a ring on standing water that grows and fades.
  vec2 rings(vec2 p, float time) {
    vec2 slope = vec2(0.);
    for (int i = 0; i < 2; i++) {
      p = p.yx * 1.37 + 5.2;
      vec2 cell = floor(p);
      float turn = time * 1.3 + weatherHash(cell) * 7., age = fract(turn);
      vec2 seed = cell + floor(turn) * .37;
      vec2 d = p - cell - .5 - (vec2(weatherHash(seed + 3.1), weatherHash(seed + 9.7)) - .5) * .5;
      float r = length(d), wave = r - age * .42;
      slope += d / max(r, .01) * sin(wave * 62.) * (1. - smoothstep(0., .08, abs(wave))) * (1. - age);
    }
    return slope;
  }
`;

const finish = `
  #ifdef STREET
    // the street draws its own water and says where it stands. each drop leaves a ring there.
    if (standing*falling>0.) {
      vec2 ring = standing * exp(-.05*length(vViewPosition)) * .16 * rings(${worldPoint}.xz*3.1,weatherTime);
      normal = normalize(normal + viewMatrix[0].xyz*ring.x + viewMatrix[2].xyz*ring.y);
    }
  if (snow>.5) {
  #else
  if (snow>.5 || rain>0.) {
  #endif
    float up = max(0.,dot(normal,viewMatrix[1].xyz));
    vec3 weatherWorld = ${worldPoint};
    vec2 surface = weatherWorld.xz;
    float drift = weatherNoise(surface*.48);
    float clump = weatherNoise(surface*3.8);
    float lumps = (.64*drift+.36*clump)-.5;
    if(snow>.5) {
      float cover = smoothstep(.45,.88,up);
      float detail = clamp(dot(diffuseColor.rgb,vec3(.29,.55,.16)),0.,.6);
      float grit = weatherNoise(surface*13.)-.5;
      float level = .57 + lumps*.35 + detail*.39 + grit*.047;
      #if defined(WHEEL_SNOW) || defined(PATH_SNOW) || defined(LAWN_SNOW)
        vec2 local = (surface - trackOrigin + vec2(clump,drift)*.12-.06) / trackSpan;
        float edge = max(abs(local.x-.5),abs(local.y-.5));
        vec2 wheels = (1.-smoothstep(.28,.48,edge))*texture2D(trackMap,local).rg;
      #endif
      #ifdef PATH_SNOW
        cover *= clamp(.72 + .35*lumps - .39*wheels.g,.12,1.);
      #endif
      #ifdef LAWN_SNOW
        cover *= 1.-.42*wheels.g;
      #endif
      #ifdef WHEEL_SNOW
      // an airfield is swept, and no wheel leaves a track there.
      if (swept>0.) cover *= clamp(.13+lumps*.46,.02,.42);
      else {
        float tracks = max(wheels.r,wheels.g);
        if(weatherWorld.y>.09) tracks=0.;
        float compressed = smoothstep(.0,1.,tracks+clamp(tracks*4.,0.,1.)*(lumps*.39+.037+grit*.25));
        cover *= clamp(.71 + lumps*.48 + grit*.08 - compressed*.65,.04,.99);
        level *= .95 + detail*.45;
        #ifdef PAINT_SNOW
          cover *= .36;
        #endif
        roughnessFactor = mix(roughnessFactor,.29,compressed);
      }
      #endif
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.87,.94,1.)*level,cover);
      roughnessFactor = mix(roughnessFactor,.87,cover);
      metalnessFactor *= 1.-cover;
    } else {
      // a film of water comes first and goes first.
      float damp = smoothstep(.35,.9,up) * min(1.,rain*1.8);
      #ifdef PAINT_SNOW
        diffuseColor.rgb *= 1.-.19*damp;
        roughnessFactor = mix(roughnessFactor,.3,damp);
      #else
        diffuseColor.rgb *= 1.-.32*damp;
        roughnessFactor = mix(roughnessFactor,.38,damp);
      #endif
    }
  }
`;

// the asphalt and the lines of an airfield. they run the shader of the roads.
const isAirfield = ({ name, polygonOffset }) => polygonOffset && ["asphalt", "white", "yellow"].includes(name);

function surfaceKind(node) {
  const material = node.material;
  if (!material?.isMeshStandardMaterial) return;
  if (isAirfield(material)) return "road";
  switch (material.name) {
    case "asphalt":
      return "road";
    case "white":
    case "yellow":
      return "paint";
    case "path":
      return "path";
    case "grass":
      return "lawn";
    case "roof":
    case "rooftop":
    case "roofing":
    case "roofedge":
    case "hedge":
    case "barriers":
    case "earth":
    case "scrub":
    case "track":
    case "verge":
    case "rim":
    case "concrete":
    case "gutter":
      return "cap";
  }
}

export function coat(shader, kind) {
  const flags = {
    path: "#define WET\n#define STREET\n#define PATH_SNOW",
    lawn: "#define LAWN_SNOW",
    road: "#define WET\n#define STREET\n#define WHEEL_SNOW\nuniform float swept;",
    paint: "#define WET\n#define WHEEL_SNOW\n#define PAINT_SNOW\nconst float swept = 0.;",
    cap: "",
  };
  shader.fragmentShader =
    `
    ${flags[kind]}
    uniform float snow;
    uniform float rain;
    uniform float falling;
    uniform float weatherTime;
    uniform vec2 trackOrigin;
    uniform float trackSpan;
    uniform sampler2D trackMap;
    ${grain}
  ` +
    shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      "#include <normal_fragment_maps>\n" + finish,
    ).replace("void main() {", "#include <seen>\nvoid main() {");
}

// the numbers of a surface that has the shader and stays dry.
export const noWeather = {
  ...light,
  trackOrigin: { value: [0, 0] },
  trackSpan: { value: 1 },
  trackMap: { value: null },
  weatherTime: { value: 0 },
  snow: { value: 0 },
  rain: { value: 0 },
  falling: { value: 0 },
};

export function createWeather(scene, renderer, city) {
  const compact = renderer.domElement.clientWidth < 700;
  const tracks = snowTracks(city.life, compact ? 512 : 768);
  const uniforms = {
    ...light,
    trackOrigin: { value: tracks.origin },
    trackSpan: { value: tracks.span },
    trackMap: { value: tracks.map },
    weatherTime: { value: 0 },
    snow: { value: 0 },
    rain: { value: 0 },
    falling: { value: 0 },
    breeze: air.breeze,
    // how far the wind has carried the drops.
    blown: { value: new T.Vector2() },
  };
  const particleCount = compact ? 9000 : 16500;
  const particles = precipitation(particleCount, uniforms);
  scene.add(particles);
  const saved = new Map();
  // compose with the lamp and headlight shader installed by the clock.
  function prepare(node) {
    const m = node.material;
    const kind = surfaceKind(node);
    if (!kind || saved.has(m)) return;
    const numbers = kind === "road" ? { ...uniforms, swept: { value: +isAirfield(m) } } : uniforms;
    saved.set(m, addLayer(m, kind, numbers, (shader) => coat(shader, kind)));
  }
  city.dress(prepare);
  // the rest of the scene, once it is there, or parts that come later.
  const dress = (parts = scene) => parts.traverse(prepare);
  let active, cover = 0, wet = 0;
  // the first weather of a visit is there at once. later ones arrive.
  const towards = (now, aim, seconds, dt) => {
    const next = active === undefined ? aim : now + (aim - now) * (1 - Math.exp(-dt / seconds));
    return Math.abs(next - aim) < 0.002 ? aim : next;
  };
  let cloudSession, drawClouds;
  function stopClouds() {
    cloudSession?.abort();
    cloudSession = drawClouds = undefined;
  }
  // sky.js works out the light from what this leaves in the shared light.
  function update(camera, dt, kind, flight, eye, wind) {
    if (active !== kind && active === "snow") tracks.reset();
    const snow = kind === "snow",
      rain = kind === "rain";
    const cloudy = snow || rain || kind === "overcast";
    cover = towards(cover, cloudy ? (snow || rain ? 0.98 : 0.86) : 0, 1.2, dt);
    // a road is wet within half a minute, and it needs minutes to dry.
    wet = snow ? 0 : towards(wet, +rain, rain ? 9 : 75, dt);
    active = kind;
    // a lookout is as high as an aircraft, but it stands below the clouds.
    const flying = flight && !flight.lookout;
    if (!flying || !cloudy) {
      if (cloudSession) stopClouds();
    } else if (!cloudSession && renderer.isWebGLRenderer && (navigator.deviceMemory ?? 8) > 2) {
      cloudSession = new AbortController();
      const { signal } = cloudSession;
      import("./flight-clouds.js").then(({ createFlightClouds }) => {
        if (!signal.aborted) drawClouds = createFlightClouds(scene, renderer, signal);
      }).catch(() => { /* keep the original weather if the optional module is unavailable */ });
    }
    const above = flying && cloudy ? smooth(cloudBase + 15, cloudTop, camera.position.y) : 0;
    drawClouds?.(camera, flight, dt, kind, wind);
    particles.count = Math.round(particleCount * (1 - above));
    particles.visible = (snow || rain) && particles.count > 0;
    uniforms.snow.value = +snow;
    uniforms.rain.value = light.wetness.value = wet;
    uniforms.falling.value = +rain;
    light.overcast.value = cover * (1 - above);
    // the clouds sail to the east. faster than in life, as the sun does.
    light.cloudDrift.value.y += dt * 14;
    light.snowfall.value = +snow;
    if (!cloudy) return false;
    if (particles.visible) {
      uniforms.weatherTime.value += dt;
      uniforms.blown.value.addScaledVector(air.breeze.value, 1.84 * dt);
    }
    if (snow && (!flight || flight.y < 80)) tracks.update(camera, flight ? null : eye, dt);
    return particles.visible;
  }
  function dispose() {
    stopClouds();
    light.overcast.value = light.wetness.value = light.snowfall.value = 0;
    for (const remove of saved.values()) remove();
    scene.remove(particles);
    particles.geometry.dispose();
    particles.material.dispose();
    particles.dispose();
    tracks.map.dispose();
  }
  return { update, dress, dispose };
}
