// the street lamps: their bulbs, and the pools of light that they lay on the ground. the windows
// of the shops light the pavement in front of them in the same way.
//
// each cell of the city brings the lamps that stand in it, see scene/pack/lamps.mjs. a picture of
// the ground holds the pools. it shows four windows around the player, each wider and coarser
// than the one before, so the light is sharp close up, a plane sees the pools of a whole
// district, and a larger city never needs a larger picture. the graphics card draws them again
// when the player comes near an edge, when a cell comes or goes and when a lamp falls.
import * as T from "./three.js";
import { light } from "./air.js";
import { cellDistance, cellNumber } from "./cells.js";
import { mobile } from "./mobile.js";

// metres that each window shows from edge to edge, and pixels along its side.
export const spans = [512, 1280, 3200, 8192];
const side = mobile ? 512 : 1024;
// lamps that shine at once at most. those of the nearest cells come first.
const room = 4096;
// metres from a lamp to where its pool ends.
const reach = 20;
// numbers for each lit window of a shop: its corner, its way along the wall, its power, and
// whether its lamps are cool. no window lights the ground of the two coarse pictures.
const pane = 6, sharp = 2;
// numbers for each lamp of a cell: its place, its kind and the number of its pole.
export const row = 5;
export const kinds = { warm: 0, led: 1, deck: 2 };
export const tints = [[1, 0.76, 0.42], [1, 0.94, 0.85], [1, 0.76, 0.42]];
const rgb = (kind) => `vec3(${tints[kind].map((n) => n.toFixed(2))})`;

// the lamps of the cells that are here.
export function lampField() {
  const cells = new Map(), shops = new Map();
  return {
    // grows with every change.
    version: 0,
    add(x, z, rows) {
      cells.set(cellNumber(x, z), rows);
      this.version++;
    },
    // a bridge stays in the scene when the streets below it unload.
    addFixed(rows) {
      cells.set(rows, rows);
      this.version++;
    },
    remove(x, z) {
      if (cells.delete(cellNumber(x, z))) this.version++;
    },
    // the lit windows of the shops in a file of the city. without them the file is gone.
    shine(file, rows) {
      if (rows) shops.set(file, rows);
      else shops.delete(file);
      this.version++;
    },
    rows: () => cells.values(),
    shops: () => [...shops.entries()],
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
  // a lamp shows fewer colours than the sun does, and a warm one shows the fewest.
  vec3 underLamp(vec3 colour, float cool) {
    return mix(vec3(dot(colour, vec3(.3,.6,.1))), colour, mix(.5,.6,cool));
  }
#endif
`;
// the picture of the pools, for everything that reads it.
export const lampMap = { lampPools: { value: null }, lampWindows: { value: new T.Matrix4() } };
// what the lamps send to a leaf so many metres above the ground, and the way to them. the pools grow towards the next lamp,
// which hangs about eight metres high. it shines down, so what stands above it gets little.
export const lampsAt = `
  ${poolsAt}
  // the part that a leaf sends back, against what it does by day: half its green is grey under a lamp.
  const vec3 leafUnderLamp = vec3(.67,.55,1.);
  vec3 lampsAt(vec3 at, float high, out vec3 way) {
    vec3 here = poolsAt(at.xz);
    vec2 more = vec2(poolsAt(at.xz + vec2(2.5, 0.)).r, poolsAt(at.xz + vec2(0., 2.5)).r) - here.r;
    way = normalize(vec3(more.x, .4 * here.r * clamp(1. - high / 8., -.6, 1.) + .002, more.y));
    return mix(warmPool, ledPool, min(1., here.b / max(.02, here.r))) * here.r
      * (1. + .4 * smoothstep(1., 5., high)) * (1. - smoothstep(6., 10.5, high));
  }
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

// a lit window is a bright rectangle that stands on the pavement, from its sill to the board
// with the name. the ground gets most of its light one step away from it.
function spills(geometry, uniforms) {
  const mesh = new T.Mesh(geometry, new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor,
    uniforms,
    vertexShader: `
      attribute vec4 shop;
      attribute vec2 shine;
      uniform vec3 pane;
      varying vec3 on;
      varying vec2 lamp;
      void main() {
        float wide = length(shop.zw);
        vec2 along = shop.zw / wide;
        on = vec3(mix(-4., wide + 4., position.x + .5), (position.y + .5) * 8., wide);
        lamp = shine;
        vec2 place = shop.xy + along * on.x + vec2(-along.y, along.x) * on.y;
        gl_Position = vec4((place - pane.xy) / pane.z * 2., 0., 1.);
      }
    `,
    fragmentShader: `
      varying vec3 on;
      varying vec2 lamp;
      // the share of the light of an endless window whose lower edge is at this height.
      float above(float height) {
        float far = length(vec2(on.y, height));
        return on.y / far * (atan((on.z - on.x) / far) + atan(on.x / far)) * .159;
      }
      void main() {
        float light = (above(.4) - above(3.)) * (1. - smoothstep(5., 8., on.y));
        gl_FragColor = vec4(vec3(1., 0., lamp.y) * light * lamp.x * 2.6, 1.);
      }
    `,
  }));
  mesh.frustumCulled = false;
  return mesh;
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
  const panes = new T.InstancedBufferGeometry(), list = new T.InstancedInterleavedBuffer(new Float32Array(room * pane), pane).setUsage(T.DynamicDrawUsage);
  panes.index = plane.index;
  panes.setAttribute("position", plane.getAttribute("position"));
  panes.setAttribute("shop", new T.InterleavedBufferAttribute(list, 4, 0));
  panes.setAttribute("shine", new T.InterleavedBufferAttribute(list, 2, 4));
  panes.instanceCount = 0;

  const target = new T.WebGLRenderTarget(side * 2, side * 2, { depthBuffer: false, generateMipmaps: false });
  target.scissorTest = true;
  const windows = spans.map((span) => new T.Vector3(Infinity, Infinity, span));
  // a column for each window. three.js sends a list again for every object, and a matrix only when it changes.
  const { lampPools, lampWindows } = lampMap;
  lampPools.value = target.texture;
  const floor = pools(geometry), camera = new T.OrthographicCamera();
  const spill = spills(panes, { pane: floor.pane });
  floor.scene.add(spill);
  halo.material.addEventListener("dispose", () => {
    target.dispose();
    for (const { material } of floor.scene.children) material.dispose();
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
    // the shops of the nearest cells, as many as there is room for.
    const files = field.shops(), off = ([file]) => cellDistance(file.x, file.z, x, z);
    panes.instanceCount = 0;
    for (const [, rows] of files.sort((a, b) => off(a) - off(b))) {
      const most = Math.min(rows.length / pane, room - panes.instanceCount);
      list.array.set(rows.subarray(0, most * pane), panes.instanceCount * pane);
      panes.instanceCount += most;
    }
    list.clearUpdateRanges();
    list.addUpdateRange(0, panes.instanceCount * pane);
    list.needsUpdate = true;
  }

  function draw(i) {
    const before = renderer.getRenderTarget(), [left, top] = [(i & 1) * side, (i >> 1) * side];
    windows[i].toArray(lampWindows.value.elements, i * 4);
    target.viewport.set(left, top, side, side);
    target.scissor.set(left, top, side, side);
    floor.pane.value = windows[i];
    spill.visible = i < sharp;
    renderer.setRenderTarget(target);
    renderer.render(floor.scene, camera);
    renderer.setRenderTarget(before);
  }

  return {
    halo, brightness,
    prepare: (pass) => pass(floor.scene.children, () => {
      const many = panes.instanceCount;
      geometry.instanceCount = panes.instanceCount = 1;
      draw(0);
      geometry.instanceCount = 0;
      panes.instanceCount = many;
    }),
    uniforms: lampMap,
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
