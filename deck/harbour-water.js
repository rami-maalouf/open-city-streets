import * as T from "./three.js";
import { light } from "./air.js";
import { cityView, rangeList, rangeMesh } from "./blocks.js";
import { mobile } from "./mobile.js";

// the distant skyline moves slowly across the water. capture only the tall
// facades into a north-facing strip, reusing their geometry and night lights.
function skyline(scene, renderer, city) {
  const mirror = new T.Scene();
  mirror.fog = scene.fog;
  const sun = new T.DirectionalLight(0xffffff, Math.PI);
  mirror.add(sun, sun.target);
  const size = mobile ? 80 : 144;
  const target = new T.WebGLRenderTarget(size * 4, size, { type: T.HalfFloatType });
  const eye = new T.PerspectiveCamera(53.13, 4, 1, 5000);
  const lists = [], look = cityView(city.files, lists);
  for (const name of ["wall", "facade", "tower", "cnTower", "firstCanadian", "scotiaPlaza", "tdCentre", "glass"]) {
    if (!city.has(name)) continue;
    const list = rangeList();
    lists[city.ids.get(name)] = { near: list, far: list };
    mirror.add(rangeMesh(city.geometry, city.surface(name).material, list,
      (camera) => look(camera, camera.projectionMatrix.elements[5] * size / 2)));
  }
  eye.rotation.y = Math.PI / 2;
  let lastHour;
  return {
    texture: target.texture,
    update(position, hour) {
      const { x, y, z } = position;
      const height = -2.44 - y;
      if (Math.abs(hour - lastHour) < 0.12 && Math.abs(eye.position.y - height) < 2 &&
        Math.hypot(x - eye.position.x, z - eye.position.z) < (mobile ? 18 : 9)) return;
      lastHour = hour;
      eye.position.set(x, height, z);
      sun.color.copy(light.sunlight.value);
      sun.position.copy(light.sun.value);
      const prior = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      const shadows = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.needsUpdate = false;
      try {
        renderer.setRenderTarget(target);
        renderer.setClearAlpha(0);
        renderer.render(mirror, eye);
      } finally {
        renderer.setRenderTarget(prior);
        renderer.setClearAlpha(alpha);
        renderer.shadowMap.needsUpdate = shadows;
      }
    },
    dispose: () => target.dispose(),
  };
}

// the airborne lake is drawn at sky depth. at the helm we need a true
// waterline to occlude submerged hulls, with ripples measured in metres.
export function harbourWater(scene, renderer, city) {
  const reflection = skyline(scene, renderer, city);
  const uniforms = {
    ...light,
    city: { value: reflection.texture },
    waves: { value: scene.getObjectByName("lake").material.normalMap },
    seconds: { value: 0 }, rough: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 surface;
      void main() {
        surface = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(surface, 1.);
      }`,
    fragmentShader: `
      #include <common>
      #include <light>
      uniform sampler2D waves, city;
      uniform float seconds, rough;
      varying vec3 surface;
      void main() {
        vec2 p = surface.xz;
        vec3 delta = cameraPosition - surface;
        float dist = length(delta);
        vec3 eye = delta / dist;
        vec2 flow = vec2(.024, -.037) * seconds;
        vec2 a = texture2D(waves, p * vec2(.054, .038) + flow).rg - .5;
        vec2 b = texture2D(waves, p.yx * vec2(.019, .015) - flow.yx * .53).gr - .5;
        vec2 c = texture2D(waves, p * .0056 + flow * .26).rg - .5;
        vec2 tilt = (.72 * a + .51 * b + .33 * c) * (1. + rough * .6);
        vec3 n = normalize(vec3(tilt.x, 1., tilt.y));
        vec3 ray = reflect(-eye, n);
        float fresnel = .02 + .98 * pow(1. - clamp(dot(eye, n), 0., 1.), 5.);
        // small waves that the picture cannot show widen the mirror image.
        vec3 reflected = skyLight(normalize(vec3(ray.x, abs(ray.y) + .02, ray.z)), .1 + .16 * rough + .1 * smoothstep(60., 900., dist));
        // the reflection camera covers +/-2 horizontally, +/-0.5 vertically at unit depth.
        vec2 uv = .5 + (vec2(.25 * eye.z, eye.y) + vec2(.05 * tilt.y, .57 * tilt.x)) / max(.02, eye.x);
        if (eye.x > .0 && all(lessThan(abs(uv - .5), vec2(.5)))) {
          vec4 towers = texture2D(city, uv);
          reflected = mix(reflected, towers.rgb, .9 * towers.a);
        }
        // light that goes in comes back dark and green.
        vec3 water = (skyAbove + sunlight * max(sun.y, 0.)) * vec3(.010, .042, .052) * (.9 + .34 * b.y + .25 * dot(n, sun));
        vec3 colour = mix(water, reflected, fresnel);
        float facing = max(0., dot(ray, sun));
        colour += sunlight * (pow(facing, 620.) * 9. + .5 * pow(facing, 58.)) * (1. - .93 * rough);
        gl_FragColor = vec4(air(colour, surface), 1.);
      }`,
  });
  const plane = new T.PlaneGeometry(8400, 8400, 32, 32).rotateX(-Math.PI / 2);
  const lake = new T.Mesh(plane, material);
  lake.position.set(740, -1.22, -1500);
  lake.userData.update = (time, kind, position, hour) => {
    reflection.update(position, hour);
    uniforms.seconds.value = time;
    uniforms.rough.value = kind === "clear" ? 0 : kind === "overcast" ? 0.46 : 1;
  };
  lake.userData.dispose = () => {
    reflection.dispose();
    plane.dispose();
    material.dispose();
  };
  return lake;
}
