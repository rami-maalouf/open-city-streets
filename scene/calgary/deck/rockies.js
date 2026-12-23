import * as T from "./three.js";
import { mobile } from "./mobile.js";
import { light } from "./air.js";
import { prairie } from "./prairie.js";

// north to south within each row. rows run from the continental divide east
// across calgary and onto the plains. the playable area has its own finer mesh.
const columns = 1041,
  rows = 993;
export function relief(samples, compact) {
  if (samples.length !== columns * rows) throw Error("Invalid Calgary relief grid");
  const stride = compact ? 2 : 1;
  const band = compact ? 8 : 4;
  const width = (columns - 1) / stride + 1;
  const depth = Math.ceil(rows / band);
  const xyz = new Float32Array(width * depth * 3);
  const faces = new Array((width - 1) * (depth - 1) * 6);
  let at = 0;
  for (let i = 0; i < depth; i++) {
    for (let j = 0; j < width; j++) {
      const k = i * width + j,
        c = j * stride;
      // keep the highest sample in each band at its measured westing.
      let r = i * band;
      for (let b = r + 1; b < Math.min(rows, (i + 1) * band); b++) {
        if (samples[b * columns + c] > samples[r * columns + c]) r = b;
      }
      xyz[k * 3] = -104000 + c * 200;
      xyz[k * 3 + 1] = samples[r * columns + c] - 1040;
      xyz[k * 3 + 2] = 180000 - r * 250;
      if (!i || !j) continue;
      faces[at++] = k - width - 1;
      faces[at++] = k - width;
      faces[at++] = k - 1;
      faces[at++] = k - 1;
      faces[at++] = k - width;
      faces[at++] = k;
    }
  }
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  mesh.setIndex(faces);
  mesh.computeVertexNormals();
  return mesh;
}

function groundDetail(scene, material, snow) {
  const grass = scene.getObjectByName("grass")?.material.map;
  if (!grass) return;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.verge = { value: grass };
    shader.uniforms.snowCover = snow;
    shader.vertexShader =
      "varying vec2 ground;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n ground = position.xz;",
      );
    shader.fragmentShader =
      `
      varying vec2 ground;
      uniform sampler2D verge;
      uniform float snowCover;
    ` +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      vec3 base = texture2D(map, vMapUv).rgb;
      float distanceM = length(ground - cameraPosition.xz);
      float strength = (1. - smoothstep(50., 800., distanceM)) * smoothstep(8200., 12200., ground.y);
      if (strength > 0.) {
        vec3 soil = texture2D(verge, ground / 6.7).rgb;
        vec3 field = texture2D(verge, mat2(.6,.8,-.8,.6) * ground / 38.).rgb;
        float detail = clamp(.45 + dot(soil + field, vec3(.65)), .35, 1.8);
        vec3 grass = mix(base, vec3(.21,.196,.085), .62) * detail;
        base = mix(base, mix(grass, vec3(.76,.82,.88)*detail, snowCover), strength);
      }
      diffuseColor.rgb *= base;
    `,
      );
  };
}

export async function rockies(context) {
  const { scene, signal, terrain } = context;
  const response = await fetch(new URL("rockies.bin", import.meta.url), { signal });
  if (!response.ok) throw Error("Unable to load Calgary relief");
  const [samples, texture] = await Promise.all([
    response.arrayBuffer(),
    new T.TextureLoader().loadAsync(new URL("foothills.webp", import.meta.url).href),
  ]);
  const geometry = relief(new Uint16Array(samples), mobile);
  const plants = prairie(context);
  const snow = { value: 0 };
  groundDetail(scene, terrain.material, snow);
  const uniforms = {
    ...light,
    fields: { value: texture },
  };
  // project from the moving camera but keep the same depth as the sky. the
  // foreground terrain, aircraft and buildings always win the depth test.
  const material = new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    vertexShader: `
      varying vec3 terrain;
      varying vec3 incline;
      void main() {
        terrain = position;
        incline = normal;
        vec3 p = position - cameraPosition;
        // boost distant relief for wide driving lenses, leaving the foothills low.
        p.y += smoothstep(29000., 72000., position.z) * max(0., position.y - 210.) * 2.25;
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
        gl_Position = clip.xyww;
      }`,
    fragmentShader: `
      varying vec3 terrain;
      varying vec3 incline;
      #include <light>
      uniform sampler2D fields;
      float speck(vec2 p) {
        vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973));
        a += dot(a, a.yzx + 33.33);
        return fract((a.x + a.y) * a.z);
      }
      float noiseAt(vec2 p) {
        vec2 u = fract(p), a = floor(p);
        u = u * u * (3. - 2. * u);
        return mix(mix(speck(a), speck(a + vec2(1.,0.)), u.x),
                   mix(speck(a + vec2(0.,1.)), speck(a + 1.), u.x), u.y);
      }
      void main() {
        vec3 face = normalize(cross(dFdx(terrain), dFdy(terrain)));
        vec3 normal = normalize(mix(face, incline, .7));
        if (terrain.x > -20000. && terrain.x < 25000. && terrain.z > -22000. && terrain.z < 23000.) discard;
        float elevation = terrain.y + 1040.;
        vec2 strata = vec2(terrain.x + .47 * terrain.z, terrain.y - .13 * terrain.x);
        float fluting = noiseAt(strata / vec2(215., 90.)) - .5;
        float sunlit = clamp(dot(normal, sun) + .42 * fluting, 0., 1.);
        float crest = smoothstep(1450., 2130., elevation);
        // wind-scoured walls expose limestone between snow pockets.
        float slope = clamp(1. - normal.y, 0., 1.);
        float snow = smoothstep(2140., 2510., elevation - slope * 2100. - normal.x * 240. + fluting * 640.);
        vec3 pine = mix(vec3(.034,.055,.038), vec3(.075,.092,.075), smoothstep(1000.,1700.,elevation));
        vec3 colour = mix(pine, mix(vec3(.165,.16,.155), vec3(.84,.88,.93), snow), crest);
        vec2 uv = (vec2(132000.,100000.) - terrain.zx) / 200000.;
        vec3 land = pow(texture2D(fields, uv).rgb, vec3(2.2));
        float ranges = smoothstep(28500., 72500., terrain.z);
        colour = mix(land, colour, ranges) * (ambient(normal) + sunlight * mix(max(sun.y, 0.), sunlit, ranges));
        // the lens that makes the mountains taller also brings them nearer.
        highp vec3 way = terrain - cameraPosition;
        highp float far = length(way) * .5;
        vec3 through = exp(-far * (airThin + airThick * exp(-.5 * max(cameraPosition.y, 300.) / 1200.)));
        vec3 behind = clearSky(normalize(vec3(way.x, max(way.y, 0.), way.z)));
        float edge = max(smoothstep(86000.,104000.,abs(terrain.x)), smoothstep(49000.,68000.,-terrain.z));
        colour = mix(behind, colour, through * (1. - edge));
        gl_FragColor = vec4(colour,1.);
      }`,
  });
  const range = new T.Mesh(geometry, material);
  range.frustumCulled = false;
  range.name = "Canadian Rockies";
  range.renderOrder = 10001;
  scene.add(range);
  return {
    update(p, flight, hour, weather) {
      plants.update(p, flight, hour, weather);
      snow.value = Number(weather === "snow");
      range.visible = weather !== "rain" && weather !== "snow";
    },
    dispose() {
      scene.remove(range);
      plants.dispose();
      texture.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
