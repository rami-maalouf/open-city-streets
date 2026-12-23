import * as T from "./three.js";
import { light } from "./air.js";

// scene/cn_tower.py batches the whole landmark. uv stores the surface role and lamp gain.
// keep the standard material so sunlight, shadows, reflections and fog follow the city.
const varyings = `
  varying vec3 vTowerPoint;
  varying vec2 vTowerFace;
  varying vec2 vTowerSurface;
`;

const finish = `
  uniform float towerNight;
  const int concrete = 1, trim = 2, elevator = 3, radome = 4, steel = 5, glazing = 6;
  const int rim = 7, gantry = 8, flood = 9, shaft = 10, mast = 11, beacon = 12;

  // resolve a narrow muntin up close, then average its coverage as the plane pulls away.
  float seam(float x, float width) {
    float footprint = fwidth(x);
    float aa = min(.48, .5 * footprint + .001);
    float distanceToEdge = abs(fract(x + .5) - .5);
    return mix(1. - smoothstep(width - aa, width + aa, distanceToEdge),
               2. * width, smoothstep(.35, 1.1, footprint));
  }

  float towerNoise(vec2 p) {
    vec3 seed = fract(p.xyx * vec3(.1031, .1030, .0973));
    seed += dot(seed, seed.yzx + 33.33);
    return fract((seed.x + seed.y) * seed.z);
  }

  void shadeTower(inout vec3 surface, inout float finishRoughness, inout vec3 emission) {
    int kind = int(vTowerSurface.x + .5);
    float h = vTowerPoint.y;
    float angle = atan(vTowerPoint.z, vTowerPoint.x) / 6.283185307 + .5;
    float across = dot(vTowerPoint.xz, vec2(-vTowerFace.y, vTowerFace.x));
    float key = .55 + .45 * dot(vTowerFace, vec2(.905, .425));
    float bay = angle * 64.;
    float grain = .91 + .06 * towerNoise(floor(vec2(bay, h * 1.2))) + .045 * sin(.98 * h);
    vec3 stone = mix(vec3(.039,.047,.067), vec3(.154,.158,.188), key) * grain;
    vec3 ice = vec3(.165,.41,1.12);
    vec3 cobalt = vec3(.018,.092,.58);
    vec3 warm = vec3(1.,.72,.41);
    vec3 light = vec3(0.);
    surface = vec3(.74,.72,.68) * grain;
    if (kind == concrete) {
      float foot = exp(-.013 * h);
      float head = exp(-.009 * (336. - h));
      float beam = pow(abs(sin(.45 * across)), 3.);
      float joints = 1. - .086 * seam(h / 4., .035);
      surface *= joints;
      light = stone * (.42 + .4 * head) + cobalt * (.065 + .38 * foot + .49 * head) * (.35 + .65 * key);
      light += ice * (.032 + .54 * exp(-abs(h - 11.) * .039) + .24 * head) * beam;
      light += warm * exp(-abs(h - 8.) * .21) * .16;
      light *= (.95 + .05 * cos(1.15 * across)) * joints;
    } else if (kind == trim) {
      surface = vec3(.034,.044,.058);
      light = vec3(.011,.017,.033) * (.69 + key);
    } else if (kind == elevator) {
      float grid = (1. - .76 * seam(h * .5,.057)) * (1. - .66 * seam(h < 336. ? across * .72 : bay,.085));
      surface = vec3(.036,.084,.118) * grid;
      finishRoughness = .22;
      light = mix(cobalt, ice, .85 + .14 * cos(h * .067)) * grid;
    } else if (kind == radome) {
      float ribs = 1. - .27 * seam(bay * 1.5,.044);
      surface = vec3(.84,.84,.82) * ribs;
      light = mix(ice, vec3(.64,.86,1.34), .41 + .33 * cos(bay * 1.57)) * ribs;
    } else if (kind == steel) {
      surface = vec3(.32,.36,.4);
      finishRoughness = .39;
      light = stone * 1.45;
    } else if (kind == glazing) {
      float pane = bay * (h > 400. ? .5625 : 1.);
      float lit = towerNoise(vec2(floor(pane), floor(h / 4.)));
      float glass = 1. - .87 * seam(pane, .103);
      if (h < 6.) {
        // entrance glazing has narrow frames and a transom under the canopy.
        glass = (1. - .94 * seam(pane, .034)) * (1. - .93 * seam(h / 3.65, .018));
        lit *= .67;
      }
      surface = vec3(.03,.055,.082) * glass;
      finishRoughness = .16;
      light = (vec3(.012,.017,.03) + warm * lit * lit * .64 + ice * .035) * glass;
    } else if (kind == rim) {
      surface = vec3(.78,.8,.81);
      light = warm * 1.23;
    } else if (kind == gantry) {
      float arc = abs(fract(40. * angle + .5) - .5);
      surface = vec3(.35,.34,.32);
      light = stone * 1.15 + vec3(.44,.31,.16) * exp(-arc * arc * 24.) * smoothstep(355.,361.,h);
    } else if (kind == flood) {
      light = warm * 5.5;
    } else if (kind == shaft) {
      float pools = exp(-.036 * abs(h - 371.)) + .71 * exp(-.063 * abs(h - 439.));
      float edge = abs(across) / 4.;
      light = stone * .23 + mix(cobalt, ice, .29 * pools + .12 * edge) * (.21 + pools) * (.23 + .93 * key) * grain;
      light *= 1. - seam(h / 2.4,.021) * .15;
    } else if (kind == mast) {
      float wash = .42 + .24 * cos(.39 * h + 1.3) + .25 * (h - 456.) / 98.;
      surface = mix(vec3(.88,.85,.8), vec3(.61,.048,.031), step(.5,fract((h - 457.) / 13.)));
      light = (stone * .57 + mix(cobalt, ice,.41) * wash) * (.32 + .73 * key);
      light *= 1. - .42 * seam(h / 3.3,.065);
    } else if (kind == beacon) {
      surface = vec3(.82,.033,.004);
      light = vec3(2.6,.008,.002);
    }
    surface *= 1. - .85 * towerNight;
    emission += light * vTowerSurface.y * towerNight;
  }
`;

// a depth-tested halo keeps the red tip legible when the beacon is smaller than a pixel.
// only the light faces the viewer. the concrete and mast keep their real silhouettes.
function mastLight(night) {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { ...light, towerNight: night },
    vertexShader: `
      #include <light>
      varying float visibility;
      varying vec2 disc;
      void main() {
        vec4 p = modelViewMatrix * vec4(0.,0.,0.,1.);
        visibility = airTo(modelMatrix[3].xyz).through.r;
        disc = position.xy * 2.;
        p.xy += position.xy * clamp(-p.z * .026, 5., 38.);
        p.z += 1.15;
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      uniform float towerNight;
      varying float visibility;
      varying vec2 disc;
      void main() {
        float d = dot(disc, disc);
        float glow = 9. * exp(-125. * d) + .12 * exp(-13. * d);
        gl_FragColor = vec4(1., .012, .02, towerNight * visibility * glow);
      }
    `,
  });
  const tip = new T.Mesh(new T.PlaneGeometry(1, 1), material);
  tip.name = "cnTowerBeacon";
  tip.position.set(-209, 553, -357);
  return tip;
}

export function attachTowerLighting(tower, night) {
  tower.add(mastLight(night));
  const material = tower.material;
  material.customProgramCacheKey = () => "cn-tower";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.towerNight = night;
    shader.vertexShader = varyings + shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vTowerSurface = uv;
      vTowerPoint = position - vec3(-209., 0., -357.);
      vTowerFace = normal.xz / max(.0001, length(normal.xz));
      if (dot(vTowerPoint.xz, vTowerFace) < 0.) vTowerFace *= -1.;`,
    );
    shader.fragmentShader = varyings + finish + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      shadeTower(diffuseColor.rgb, roughnessFactor, totalEmissiveRadiance);`,
    );
  };
}
