// how far the sun reaches around the player, and how much sky each place can see.
//
// the street shadow map follows the player and covers about two blocks. it
// fades out in flight, so every wall and road used to catch full sun there.
// this draws the city from straight above as a height map. when the sun
// moves, a few full-screen passes sweep that map along its direction. each
// texel then holds the height below which its column stands in shade, and the
// average height around it. one texture read per pixel gives both answers.
//
// the map is a window of cells around the player. its textures repeat and every cell
// keeps its place in them, so moving on draws only the cells that are new, and the cost
// does not depend on the size of the city.
import * as T from "./three.js";
import { haze, light } from "./air.js";
import { cityView, rangeList, rangeMesh } from "./blocks.js";
import { cellNumber, cellOf, cellSize } from "./cells.js";
import { lean, sameRepeat, shadowCoord, shareNormalUv, worldPoint } from "./lean.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";

// cells along a side of the window, and texels along a side of a cell.
const across = 10, texels = mobile ? 104 : 168;
const size = across * texels, span = across * cellSize, texel = cellSize / texels;
const steps = 10;
const tallest = 580;

const screen = "varying vec2 at;\nvoid main() { at = uv; gl_Position = vec4(position.xy,0.,1.); }";

// heights in metres. the camera looks down, and the highest surface wins.
// a stem is a shaft that carries something wider. a height map would fill the air
// under the CN Tower's pod down to the ground, and hide the shaft from the sun.
function heightMaterial(stem) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: T.CustomBlending,
    blendEquation: T.MaxEquation,
    defines: stem ? { STEM: "" } : {},
    uniforms: { stem: { value: stem ?? null } },
    vertexShader: `
      varying vec3 point;
      void main() {
        point = position;
        gl_Position = projectionMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 point;
      uniform vec4 stem;
      void main() {
        #ifdef STEM
          if (point.y > stem.w && distance(point.xz,stem.xy) > stem.z) discard;
        #endif
        gl_FragColor = vec4(max(0.,point.y),0.,0.,1.);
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

// changed asks for another frame, because the work is spread over several.
function sweeper(renderer, city, changed) {
  const buffer = (side, format) => new T.WebGLRenderTarget(side, side, {
    type: T.HalfFloatType,
    format,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    wrapS: T.RepeatWrapping,
    wrapT: T.RepeatWrapping,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const heights = buffer(size, T.RedFormat);
  const around = buffer(size / 8, T.RedFormat), spare = buffer(size / 8, T.RedFormat);
  const swept = [0, 1].map(() => buffer(size, T.RedFormat));
  const field = buffer(size, T.RGFormat);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const stage = new T.Scene();
  const sheet = new T.Mesh(new T.PlaneGeometry(2, 2));
  sheet.frustumCulled = false;
  stage.add(sheet);
  function draw(scene, target, eye = camera) {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(scene, eye);
    renderer.setRenderTarget(previous);
  }
  const shrink = pass({ source: { value: heights.texture }, texel: { value: 1 / size } }, `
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
  // nothing beyond the window is known, and the texture shows the other side of it there.
  const step = pass({
    source: { value: null }, corner: { value: new T.Vector2() }, jump: { value: new T.Vector2() }, drop: { value: 0 },
  }, `
    vec2 to = fract(at-corner) + jump;
    float beyond = clamp(to,0.,1.) == to ? texture2D(source,at+jump).r-drop : 0.;
    gl_FragColor = vec4(max(texture2D(source,at).r,beyond),0.,0.,1.);`);
  const finish = pass({ source: { value: null }, around: { value: around.texture } }, `
    float shade = texture2D(source,at).r;
    // open ground casts nothing, not even on the lake just below it.
    gl_FragColor = vec4(shade < .5 ? -99. : shade, texture2D(around,at).r, 0., 1.);`);

  // small things on the street hide no sun, so only the base of each cell counts.
  const files = { list: [], version: 0 }, lists = [];
  const solid = rangeList(), shaft = rangeList();
  const look = cityView(files, lists), plan = new T.Scene(), above = new T.OrthographicCamera();
  // a copy that strays less than half a texel will do.
  const choose = (eye) => look(eye, 1 / 1.5);
  plan.add(rangeMesh(city.geometry, heightMaterial(), solid, choose));
  if (city.has("cnTower")) {
    const stem = new Float32Array([...place.tower.slice(0, 2), 8, 300]);
    plan.add(rangeMesh(city.geometry, heightMaterial(stem), shaft, choose));
  }
  city.dress(({ name, material }) => {
    const list = name === "cnTower" ? shaft : solid;
    if (!material.transparent) lists[city.ids.get(name)] = { near: list, far: list };
  });

  // the cell that each place in the texture shows.
  const drawn = new Int32Array(across * across).fill(-1);
  const slot = (n) => ((n % across) + across) % across;
  function capture(i, j) {
    // straight down on one cell. x runs along the width of the picture, z along its height.
    const s = 2 / cellSize;
    above.projectionMatrix.set(s, 0, 0, -1 - 2 * i, 0, 0, s, -1 - 2 * j, 0, -0.0015, 0, 0.9, 0, 0, 0, 1);
    for (const area of [heights.viewport, heights.scissor]) area.set(slot(i) * texels, slot(j) * texels, texels, texels);
    heights.scissorTest = true;
    draw(plan, heights, above);
  }

  // some cells of the height map are new. work out again what only depends on heights.
  function renewed() {
    sheet.material = shrink;
    draw(stage, around);
    sheet.material = blur;
    blur.uniforms.source.value = around.texture;
    blur.uniforms.along.value.set(8 / size, 0);
    draw(stage, spare);
    blur.uniforms.source.value = spare.texture;
    blur.uniforms.along.value.set(0, 8 / size);
    draw(stage, around);
  }

  const sun = new T.Vector3(0, 1, 0), origin = light.reachOrigin.value;
  let left = NaN, top = NaN, late = false, work;
  function* refresh() {
    const x = left, z = top, flat = Math.max(1e-3, Math.hypot(sun.x, sun.z));
    const slope = Math.max(0.03, sun.y) / flat, ax = sun.x / flat / span, az = sun.z / flat / span;
    let fresh = 0;
    for (let i = x; i < x + across; i++) for (let j = z; j < z + across; j++) {
      const at = slot(i) * across + slot(j), cell = cellNumber(i, j);
      if (drawn[at] === cell) continue;
      drawn[at] = cell;
      capture(i, j);
      if (++fresh % 4 === 0) yield;
    }
    if (fresh) {
      renewed();
      yield;
    }
    // stop once the tallest tower's shadow has landed.
    const count = Math.min(steps, Math.max(1, Math.ceil(Math.log2(tallest / slope / texel))));
    let source = heights;
    for (let i = 0; i < count; i++) {
      const reach = texel * 2 ** i;
      sheet.material = step;
      step.uniforms.source.value = source.texture;
      step.uniforms.corner.value.set(slot(x) / across, slot(z) / across);
      step.uniforms.jump.value.set(ax * reach, az * reach);
      step.uniforms.drop.value = reach * slope;
      draw(stage, swept[i % 2]);
      source = swept[i % 2];
      yield;
    }
    sheet.material = finish;
    finish.uniforms.source.value = source.texture;
    draw(stage, field);
    origin.set(x * cellSize, z * cellSize);
  }
  // a pass or two in each frame, or everything at once before the first picture.
  function advance(all) {
    do {
      if (!work) {
        if (!late) return;
        late = false;
        work = refresh();
      }
      if (work.next().done) work = null;
    } while (all);
    changed();
  }
  city.watch((file, here) => {
    if (file.kind !== "base") return;
    if (here) files.list.push(file);
    else files.list.splice(files.list.indexOf(file), 1);
    files.version++;
    // a wall may stand over the edge of its cell.
    const { box } = file;
    for (let i = cellOf(box[0]); i <= cellOf(box[3]); i++)
      for (let j = cellOf(box[2]); j <= cellOf(box[5]); j++) {
        const at = slot(i) * across + slot(j);
        if (drawn[at] === cellNumber(i, j)) drawn[at] = -1;
      }
    late = true;
  });
  return {
    advance,
    texture: field.texture,
    turn(direction) {
      sun.copy(direction);
      late = true;
    },
    // keep the player in the middle, but do not follow every step over an edge.
    follow({ x, z }) {
      const i = x / cellSize - across / 2, j = z / cellSize - across / 2;
      if (Math.abs(i - left) < 0.75 && Math.abs(j - top) < 0.75) return;
      left = Math.round(i);
      top = Math.round(j);
      late = true;
    },
    dispose() {
      for (const target of [heights, around, spare, ...swept, field]) target.dispose();
    },
  };
}

// read the open ground in front of a wall, not the building behind it. a leaf or
// a wheel has no such side.
const lookup = (solid) => `
  vec3 daylightPoint = ${worldPoint}, daylightFace = daylightPoint;
  ${solid ? "daylightFace.xz += (nonPerturbedNormal*mat3(viewMatrix)).xz * 5.;" : ""}
  // the street shadow map is sharper wherever it reaches.
  float beyond = max(daylightShare, smoothstep(145.,185.,distance(daylightPoint.xz,daylightCentre)));
  float sunlit = 1.;
  if (beyond > 0.) sunlit -= beyond * (1. - sunReach(daylightFace));
  float roofed = enclosed(daylightFace);
`;

// the shadow map has nothing to add once a climb has faded it out.
const directional = T.ShaderChunk.lights_fragment_begin
  .replace("getDirectionalLightInfo( directionalLight, directLight );", "$&\n directLight.color *= sunlit;")
  .replace("directLight.visible && receiveShadow )", `directLight.visible && receiveShadow && directionalLightShadow.shadowIntensity > 0. && sunlit > 0.
    #ifndef USE_CLEARCOAT
      && dot( geometryNormal, directLight.direction ) > 0.
    #endif
  )`)
  .replace(...shadowCoord);
if (!directional.includes("sunlit") || directional.includes("vDirectionalShadowCoord")) {
  throw Error("three.js moved its directional light");
}

export function createDaylight(renderer, city, changed) {
  const supported = renderer.isWebGLRenderer &&
    ["EXT_color_buffer_float", "EXT_color_buffer_half_float"].some((name) => renderer.extensions.has(name));
  if (!supported) return { attach() {}, turn() {}, follow() {}, update() {}, settle() {}, dispose() {} };
  const field = sweeper(renderer, city, changed);
  light.reachMap.value = field.texture;
  light.reachSpan.value.set(span, span);
  // the corner of the first cell of the map is the corner of the texture.
  light.reachStart.value.set(0, 0);
  const uniforms = {
    ...light,
    daylightCentre: { value: new T.Vector2() },
    daylightShare: { value: 0 },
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
            uniform vec2 daylightCentre;
            uniform float daylightShare;
          ` + shader.fragmentShader
            .replace("#include <common>", "$&\n#include <light>")
            .replace("#include <lights_fragment_begin>", lookup(!shader.instancing) + directional)
            .replace("#include <aomap_fragment>", `#include <aomap_fragment>
              reflectedLight.indirectDiffuse *= 1. - roofed;
              reflectedLight.indirectSpecular *= 1. - roofed;`)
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
    turn: field.turn,
    follow: field.follow,
    // finish all the work before the first picture.
    settle: () => field.advance(true),
    dispose: field.dispose,
    // share is how much of the street shadow map has faded out for the climb.
    update(centre, share, strength, sky) {
      field.advance();
      uniforms.daylightCentre.value.set(centre.x, centre.z);
      uniforms.daylightShare.value = share;
      light.reachStrength.value = strength;
      light.skyShade.value = sky;
    },
  };
}
