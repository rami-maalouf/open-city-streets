// how far the sun reaches across the whole mapped district, and how much sky
// each place can see.
//
// the street shadow map follows the player and covers about two blocks. it
// fades out in flight, so every wall and road used to catch full sun there.
// this draws the city once from straight above as a height map. when the sun
// moves, a few full-screen passes sweep that map along its direction. each
// texel then holds the height below which its column stands in shade, and the
// average height around it. one texture read per pixel gives both answers.
import * as T from "./three.js";
import { haze } from "./air.js";
import { lean, sameRepeat, shadowCoord, shareNormalUv, worldPoint } from "./lean.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";

const margin = 180;
const steps = 10;
const tallest = 580;

const screen = "varying vec2 at;\nvoid main() { at = uv; gl_Position = vec4(position.xy,0.,1.); }";

// heights in metres. the camera looks down, so the highest surface wins.
// a stem is a shaft that carries something wider. a height map would fill the air
// under the CN Tower's pod down to the ground, and hide the shaft from the sun.
function heightMaterial(frame, stem) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    defines: stem ? { STEM: "" } : {},
    uniforms: { frame, stem: { value: stem ?? null } },
    vertexShader: `
      uniform vec4 frame;
      varying float high;
      varying vec2 spot;
      void main() {
        vec3 p = (modelMatrix * vec4(position,1.)).xyz;
        high = p.y;
        spot = p.xz;
        gl_Position = vec4((p.xz-frame.xy)*frame.zw*2.-1., .9-p.y*.0015, 1.);
      }`,
    fragmentShader: `
      varying float high;
      varying vec2 spot;
      uniform vec4 stem;
      void main() {
        #ifdef STEM
          if (high > stem.w && distance(spot,stem.xy) > stem.z) discard;
        #endif
        gl_FragColor = vec4(max(0.,high),0.,0.,1.);
      }`,
  });
}

function pass(uniforms, main) {
  const names = Object.keys(uniforms).map((name) => {
    const { value } = uniforms[name];
    return `uniform ${typeof value === "number" ? "float" : value?.isVector2 ? "vec2" : "sampler2D"} ${name};`;
  });
  return new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: screen,
    fragmentShader: `varying vec2 at;\n${names.join("\n")}\nvoid main() {\n${main}\n}`,
  });
}

function sweeper(renderer, model, district) {
  const [north, east, south, west] = district.bounds;
  const origin = new T.Vector2(north - margin, east - margin);
  const span = new T.Vector2(south - north, west - east).addScalar(margin * 2);
  const cell = Math.max(mobile ? 5 : 3, Math.max(span.x, span.y) / (mobile ? 1100 : 2048));
  const width = Math.ceil(span.x / cell), height = Math.ceil(span.y / cell);
  const buffer = (w, h, format, depthBuffer = false) =>
    new T.WebGLRenderTarget(w, h, {
      type: T.HalfFloatType,
      format,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      depthBuffer,
      generateMipmaps: false,
    });
  const heights = buffer(width, height, T.RedFormat, true);
  const around = buffer(Math.ceil(width / 8), Math.ceil(height / 8), T.RedFormat);
  const spare = buffer(around.width, around.height, T.RedFormat);
  const swept = [0, 1].map(() => buffer(width, height, T.RedFormat));
  const field = buffer(width, height, T.RGFormat);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const stage = new T.Scene();
  const sheet = new T.Mesh(new T.PlaneGeometry(2, 2));
  sheet.frustumCulled = false;
  stage.add(sheet);
  function draw(scene, target) {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(previous);
  }
  const texel = new T.Vector2(1 / width, 1 / height);
  const shrink = pass({ source: { value: null }, texel: { value: texel } }, `
    float sum = 0.;
    for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++)
      sum += texture2D(source, at + (vec2(i,j)*2.-3.)*texel).r;
    gl_FragColor = vec4(sum/16.,0.,0.,1.);`);
  const blur = pass({ source: { value: null }, along: { value: new T.Vector2() } }, `
    float sum = 0., total = 0.;
    for (int i = -4; i <= 4; i++) {
      float weight = exp(-.18*float(i*i));
      sum += texture2D(source, at + along*float(i)).r * weight;
      total += weight;
    }
    gl_FragColor = vec4(sum/total,0.,0.,1.);`);
  const step = pass({ source: { value: null }, jump: { value: new T.Vector2() }, drop: { value: 0 } }, `
    gl_FragColor = vec4(max(texture2D(source,at).r, texture2D(source,at+jump).r-drop),0.,0.,1.);`);
  const finish = pass({ source: { value: null }, around: { value: around.texture } }, `
    float shade = texture2D(source,at).r;
    // open ground casts nothing, not even on the lake just below it.
    gl_FragColor = vec4(shade < .5 ? -99. : shade, texture2D(around,at).r, 0., 1.);`);

  function capture() {
    const plan = new T.Scene();
    const frame = { value: new Float32Array([origin.x, origin.y, 1 / span.x, 1 / span.y]) };
    const paint = heightMaterial(frame);
    model.updateWorldMatrix(true, true);
    model.traverse((node) => {
      const { material } = node;
      if (!node.isMesh || node.isInstancedMesh || !material.isMeshStandardMaterial || material.transparent) return;
      const stem = material.name === "cnTower" && new Float32Array([...place.tower.slice(0, 2), 8, 300]);
      const copy = new T.Mesh(node.geometry, stem ? heightMaterial(frame, stem) : paint);
      copy.frustumCulled = copy.matrixAutoUpdate = false;
      copy.matrix.copy(node.matrixWorld);
      plan.add(copy);
    });
    draw(plan, heights);
    for (const { material } of plan.children) material.dispose();
    sheet.material = shrink;
    shrink.uniforms.source.value = heights.texture;
    draw(stage, around);
    sheet.material = blur;
    blur.uniforms.source.value = around.texture;
    blur.uniforms.along.value.set(1 / around.width, 0);
    draw(stage, spare);
    blur.uniforms.source.value = spare.texture;
    blur.uniforms.along.value.set(0, 1 / around.height);
    draw(stage, around);
  }

  function sweep(sun) {
    const flat = Math.max(1e-3, Math.hypot(sun.x, sun.z));
    const slope = Math.max(0.03, sun.y) / flat;
    // stop once the tallest tower's shadow has landed.
    const count = Math.min(steps, Math.max(1, Math.ceil(Math.log2(tallest / slope / cell))));
    let source = heights;
    sheet.material = step;
    for (let i = 0; i < count; i++) {
      const reach = cell * 2 ** i;
      step.uniforms.source.value = source.texture;
      step.uniforms.jump.value.set(((sun.x / flat) * reach) / span.x, ((sun.z / flat) * reach) / span.y);
      step.uniforms.drop.value = reach * slope;
      draw(stage, swept[i % 2]);
      source = swept[i % 2];
    }
    sheet.material = finish;
    finish.uniforms.source.value = source.texture;
    draw(stage, field);
  }
  capture();
  return { sweep, capture, texture: field.texture, origin, span };
}

// read the open ground in front of a wall, not the building behind it. a leaf or
// a wheel has no such side.
const lookup = (solid) => `
  vec3 daylightPoint = ${worldPoint};
  vec2 daylightAt = (daylightPoint.xz - daylightOrigin) / daylightSpan;
  ${solid ? "daylightAt += (nonPerturbedNormal*mat3(viewMatrix)).xz * 5. / daylightSpan;" : ""}
  vec2 daylightEdge = min(daylightAt, 1.-daylightAt);
  float mapped = smoothstep(0.,.02,min(daylightEdge.x,daylightEdge.y));
  // the street shadow map is sharper wherever it reaches.
  float beyond = mapped * daylightStrength * max(daylightShare, smoothstep(145.,185.,distance(daylightPoint.xz,daylightCentre)));
  float sunReach = 1.;
  if (beyond > 0.) {
    // compare the four nearest columns before blending them. blending the heights
    // first would draw every diagonal shadow as a staircase.
    vec2 cellAt = daylightAt * vec2(textureSize(daylightField,0)) - .5;
    ivec2 corner = ivec2(floor(cellAt));
    vec2 part = fract(cellAt);
    vec4 shade = vec4(
      texelFetch(daylightField,corner,0).r, texelFetch(daylightField,corner+ivec2(1,0),0).r,
      texelFetch(daylightField,corner+ivec2(0,1),0).r, texelFetch(daylightField,corner+ivec2(1,1),0).r);
    vec4 open = smoothstep(-3.,0.,daylightPoint.y-shade);
    sunReach -= beyond * (1.-mix(mix(open.x,open.y,part.x),mix(open.z,open.w,part.x),part.y));
  }
  // past the edge of the map everything counts as open ground, so no seam shows.
  float enclosed = smoothstep(-25.,72.,mapped*textureLod(daylightField,daylightAt,0.).g-daylightPoint.y);
`;

// the shadow map has nothing to add once a climb has faded it out.
const directional = T.ShaderChunk.lights_fragment_begin
  .replace("getDirectionalLightInfo( directionalLight, directLight );", "$&\n directLight.color *= sunReach;")
  .replace("directLight.visible && receiveShadow )", `directLight.visible && receiveShadow && directionalLightShadow.shadowIntensity > 0. && sunReach > 0.
    #ifndef USE_CLEARCOAT
      && dot( geometryNormal, directLight.direction ) > 0.
    #endif
  )`)
  .replace(...shadowCoord);
if (!directional.includes("sunReach") || directional.includes("vDirectionalShadowCoord")) {
  throw Error("three.js moved its directional light");
}

export function createDaylight(renderer, model, district, { hazeSun, hazeGlow }) {
  const supported = renderer.isWebGLRenderer && model &&
    ["EXT_color_buffer_float", "EXT_color_buffer_half_float"].some((name) => renderer.extensions.has(name));
  if (!supported) return { attach() {}, turn() {}, update() {} };
  const field = sweeper(renderer, model, district);
  const uniforms = {
    daylightField: { value: field.texture },
    daylightOrigin: { value: field.origin },
    daylightSpan: { value: field.span },
    daylightCentre: { value: new T.Vector2() },
    daylightShare: { value: 0 },
    daylightStrength: { value: 1 },
    skyShade: { value: 0 },
    hazeSun,
    hazeGlow,
  };
  const attached = new Set();
  function attach(root) {
    root.traverse((node) => {
      for (const material of [node.material ?? []].flat()) {
        if (!material.isMeshStandardMaterial || attached.has(material)) continue;
        attached.add(material);
        const { onBeforeCompile } = material;
        // a road works out both sets of coordinates by itself.
        const shared = sameRepeat(material) && !["asphalt", "white", "yellow"].includes(material.name);
        const key = material.customProgramCacheKey() + "-daylight" + (shared ? "-uv" : "");
        material.customProgramCacheKey = () => key;
        material.onBeforeCompile = (shader, context) => {
          onBeforeCompile.call(material, shader, context);
          Object.assign(shader.uniforms, uniforms);
          if (shared) shareNormalUv(shader, "vMapUv");
          lean(shader);
          shader.fragmentShader = `
            #define CITY_DAYLIGHT
            uniform sampler2D daylightField;
            uniform vec2 daylightOrigin;
            uniform vec2 daylightSpan;
            uniform vec2 daylightCentre;
            uniform float daylightShare;
            uniform float daylightStrength;
            uniform float skyShade;
          ` + shader.fragmentShader
            .replace("#include <lights_fragment_begin>", lookup(!shader.instancing) + directional)
            .replace("#include <aomap_fragment>", `#include <aomap_fragment>
              reflectedLight.indirectDiffuse *= 1. - enclosed * skyShade;
              reflectedLight.indirectSpecular *= 1. - enclosed * skyShade;`)
            .replace("#include <clipping_planes_pars_fragment>", `#include <clipping_planes_pars_fragment>
              #ifdef USE_FOG
              ${haze}
              #endif`)
            .replace("#include <fog_fragment>", `
              #ifdef USE_FOG
                // the tops of the towers stand clear of the thickest air.
                float thin = fogDensity * vFogDepth * (1.-.3*smoothstep(30.,280.,daylightPoint.y));
                gl_FragColor.rgb = mix(gl_FragColor.rgb,hazeColour(normalize(daylightPoint-cameraPosition)),1.-exp(-thin*thin));
              #endif`);
        };
        material.needsUpdate = true;
      }
    });
  }
  return {
    attach,
    turn: (sun) => field.sweep(sun),
    // share is how much of the street shadow map has faded out for the climb.
    update(centre, share, strength, sky) {
      uniforms.daylightCentre.value.set(centre.x, centre.z);
      uniforms.daylightShare.value = share;
      uniforms.daylightStrength.value = strength;
      uniforms.skyShade.value = sky;
    },
  };
}
