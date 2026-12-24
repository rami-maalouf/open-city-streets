// the street lamps: their bulbs, and the pools of light that they lay on the ground.
//
// each cell of the city brings the lamps that stand in it, see scene/pack/lamps.mjs. a picture of
// the ground holds the pools. it shows four windows around the player, each wider and coarser
// than the one before, so the light is sharp close up, a plane sees the pools of a whole
// district, and a larger city never needs a larger picture. the graphics card draws them again
// when the player comes near an edge, when a cell comes or goes and when a lamp falls.
import * as T from "./three.js";
import { light } from "./air.js";
import { cellNumber } from "./cells.js";
import { mobile } from "./mobile.js";

// metres that each window shows from edge to edge, and pixels along its side.
export const spans = [512, 1280, 3200, 8192];
const side = mobile ? 512 : 1024;
// lamps that shine at once at most. those of the nearest cells come first.
const room = 4096;
// metres from a lamp to where its pool ends.
const reach = 20;
// numbers for each lamp of a cell: its place, its kind and the number of its pole.
export const row = 5;
export const kinds = { warm: 0, led: 1, deck: 2 };
export const tints = [[1, 0.76, 0.42], [1, 0.94, 0.85], [1, 0.76, 0.42]];
const rgb = (kind) => `vec3(${tints[kind].map((n) => n.toFixed(2))})`;

// the lamps of the cells that are here.
export function lampField() {
  const cells = new Map();
  return {
    // grows with every change.
    version: 0,
    add(x, z, rows) {
      cells.set(cellNumber(x, z), rows);
      this.version++;
    },
    remove(x, z) {
      if (cells.delete(cellNumber(x, z))) this.version++;
    },
    rows: () => cells.values(),
  };
}

// read the pools at a place on the ground: red from the street lamps, green from those of a deck
// above the street, and in blue how much of the red comes from cooler lamps.
export const poolsAt = `
#ifndef POOLS
#define POOLS
  uniform sampler2D lampPools;
  uniform highp mat4 lampWindows;
  vec3 poolsAt(vec2 place) {
    for (int i = 0; i < 4; i++) {
      vec2 spot = (place - lampWindows[i].xy) / lampWindows[i].z + .5;
      if (min(min(spot.x,spot.y),min(1.-spot.x,1.-spot.y)) > .002)
        return textureLod(lampPools, (spot + vec2(i & 1, i >> 1)) * .5, 0.).rgb;
    }
    return vec3(0.);
  }
  // the light that a lamp lays on the ground at its foot.
  const vec3 warmPool = vec3(1.84,1.09,.42), ledPool = vec3(1.57,1.49,1.22);
#endif
`;

function bulbs(geometry, brightness) {
  const halo = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { ...light, brightness },
      vertexShader: `
      #include <light>
      attribute vec4 lamp;
      varying vec2 vUv;
      varying float fade;
      varying vec3 bulb;
      void main() {
        vUv=uv;
        vec3 tint = lamp.w == ${kinds.led}. ? ${rgb(kinds.led)} : ${rgb(kinds.warm)};
        bulb=tint*tint*airTo(lamp.xyz).through;
        vec4 centre = viewMatrix * vec4(lamp.xyz,1.);
        float depth=-centre.z;
        // from the air preserve a small luminous core, attenuated by distance and weather.
        float d = length(centre.xyz);
        float aloft = smoothstep(28.,270.,cameraPosition.y);
        float ground = (1.-smoothstep(220.,1150.,d)) / (1.+.000022*d*d);
        // avoid a strip of overlapping lights when looking along the horizon.
        float elevation = abs(cameraPosition.y - lamp.y) / max(1.,d);
        float aerial = mix(.09,1.,smoothstep(.015,.24,elevation)) / (1.+.00037*d);
        fade = mix(ground,aerial,aloft) * smoothstep(0.,2.,depth);
        // keep the emitter just in front of its own housing while preserving occlusion.
        centre.xyz *= 1. - .30/max(1.,depth);
        // a lamp that does not show costs nothing.
        centre.xy += position.xy * max(5.6,depth*mix(.026,.014,aloft)) * step(.0005,fade);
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
        gl_FragColor=vec4(bulb,(core*24.+pow(glow,2.2)*1.4)*fade*brightness);
      }
    `,
    }),
  );
  halo.frustumCulled = halo.visible = false;
  halo.name = "lamp-glows";
  return halo;
}

// lay every pool flat into the window, whatever the camera of three.js is.
function pools(geometry) {
  const pane = { value: null };
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor,
    uniforms: { pane },
    vertexShader: `
      attribute vec4 lamp;
      uniform vec3 pane;
      varying vec2 way;
      varying vec3 kind;
      void main() {
        way = position.xy * 2.;
        kind = lamp.w == ${kinds.deck}. ? vec3(0.,1.,0.) : vec3(1.,0.,lamp.w);
        gl_Position = vec4((lamp.xz + way * ${reach}. - pane.xy) / pane.z * 2., 0., 1.);
      }
    `,
    fragmentShader: `
      varying vec2 way;
      varying vec3 kind;
      void main() {
        float r = length(way);
        float power = r < .28 ? mix(1.,.769,r/.28) : r < .62 ? mix(.769,.282,(r-.28)/.34) : max(0.,mix(.282,0.,(r-.62)/.38));
        gl_FragColor = vec4(kind * power, 1.);
      }
    `,
  }));
  mesh.frustumCulled = false;
  const scene = new T.Scene();
  scene.add(mesh);
  return { scene, pane };
}

export function streetLamps(scene, renderer, field) {
  const brightness = { value: 0 }, plane = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = plane.index;
  for (const name of ["position", "uv"]) geometry.setAttribute(name, plane.getAttribute(name));
  const lamps = new T.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("lamp", lamps);
  geometry.instanceCount = 0;
  const halo = bulbs(geometry, brightness);
  scene.add(halo);

  const target = new T.WebGLRenderTarget(side * 2, side * 2, { depthBuffer: false, generateMipmaps: false });
  target.scissorTest = true;
  const windows = spans.map((span) => new T.Vector3(Infinity, Infinity, span));
  // a column for each window. three.js sends a list again for every object, and a matrix only when it changes.
  const lampWindows = { value: new T.Matrix4() };
  const floor = pools(geometry), camera = new T.OrthographicCamera();
  halo.material.addEventListener("dispose", () => {
    target.dispose();
    floor.scene.children[0].material.dispose();
  });
  let count = 0, version, broken, seen = 0;

  // list the lamps that work. a pole that lies on the ground has none.
  function gather({ x, z }) {
    const dark = new Set(broken ? broken.split(";").map((pole) => Number(pole.split(",")[0])) : []);
    const cells = [...field.rows()], away = (rows) => Math.hypot(rows[0] - x, rows[2] - z);
    if (cells.reduce((sum, rows) => sum + rows.length / row, 0) > room) cells.sort((a, b) => away(a) - away(b));
    count = 0;
    for (const rows of cells) for (let i = 0; i < rows.length && count < room; i += row) {
      if (dark.has(rows[i + 4])) continue;
      for (let k = 0; k < 4; k++) lamps.array[count * 4 + k] = rows[i + k];
      count++;
    }
    lamps.clearUpdateRanges();
    lamps.addUpdateRange(0, count * 4);
    lamps.needsUpdate = true;
    seen++;
  }

  function draw(i) {
    const before = renderer.getRenderTarget(), [left, top] = [(i & 1) * side, (i >> 1) * side];
    windows[i].toArray(lampWindows.value.elements, i * 4);
    target.viewport.set(left, top, side, side);
    target.scissor.set(left, top, side, side);
    floor.pane.value = windows[i];
    renderer.setRenderTarget(target);
    renderer.render(floor.scene, camera);
    renderer.setRenderTarget(before);
  }

  return {
    halo, brightness,
    prepare: (pass) => pass(floor.scene.children, () => {
      geometry.instanceCount = 1;
      draw(0);
      geometry.instanceCount = 0;
    }),
    uniforms: { lampPools: { value: target.texture }, lampWindows },
    // grows whenever another set of lamps shines.
    get version() { return seen; },
    // the lamps that shine within a range, the nearest first, as [x, y, z, kind].
    near({ x, y, z }, range, most) {
      const found = [];
      for (let i = 0; i < count; i++) {
        const lamp = lamps.array.subarray(i * 4, i * 4 + 4);
        const distance = (lamp[0] - x) ** 2 + (lamp[1] - y) ** 2 + (lamp[2] - z) ** 2;
        if (distance < range ** 2) found.push({ lamp, distance });
      }
      return found.sort((a, b) => a.distance - b.distance).slice(0, most).map(({ lamp }) => lamp);
    },
    // raw names the poles that lie on the ground. place is where the player is.
    update(power, raw = "", place) {
      brightness.value = power;
      geometry.instanceCount = 0;
      halo.visible = false;
      if (!(power > 0)) return;
      const news = version !== field.version || broken !== raw;
      if (news) {
        version = field.version;
        broken = raw;
        gather(place);
      }
      geometry.instanceCount = count;
      halo.visible = count > 0;
      windows.forEach((pane, i) => {
        if (!news && Math.max(Math.abs(place.x - pane.x), Math.abs(place.z - pane.y)) < pane.z / 8) return;
        // a window moves in whole steps of its pixels, so no pool changes when it does.
        const step = (pane.z / side) * 8;
        pane.x = Math.round(place.x / step) * step;
        pane.y = Math.round(place.z / step) * step;
        draw(i);
      });
    },
  };
}
