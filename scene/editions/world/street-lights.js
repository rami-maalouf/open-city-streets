import * as T from "./three.js";
import { sendCrowd } from "./crowds.js";
import { lampLayout } from "./lamp-layout.js";

const span = 1536,
  pixels = 512,
  metres = span / pixels;
const scale = new T.Vector3();

function fixtures() {
  const mast = new T.CylinderGeometry(0.055, 0.105, 8.8, 6, 1, true).translate(0, 4.3, 0);
  const base = new T.CylinderGeometry(0.16, 0.19, 0.51, 6).translate(0, 0.25, 0);
  const arm = new T.CylinderGeometry(0.048, 0.065, 2.9, 6, 1, true).rotateZ(-1.365).translate(1.41, 8.91, 0);
  const head = new T.BoxGeometry(1.04, 0.155, 0.4).translate(2.82, 9.18, 0);
  return new T.InstancedMesh(
    T.mergeGeometries([mast, base, arm, head]),
    new T.MeshStandardMaterial({ color: 0x8a9298, roughness: 0.52, metalness: 0.26 }),
    512,
  );
}

function bulbs(darkness) {
  const mat = new T.ShaderMaterial({
    uniforms: { darkness },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec2 offset;
      varying vec3 tint;
      varying float fade;
      void main(){
        vec4 center = viewMatrix * instanceMatrix * vec4(0.,0.,0.,1.);
        float dist=length(center.xyz);
        fade=1.-smoothstep(390.,650.,dist);
        offset=position.xy*2.;
        tint=instanceColor;
        center.xy+=position.xy*max(4.4, dist*.026);
        gl_Position=projectionMatrix*center;
      }
    `,
    fragmentShader: `
      varying vec2 offset;
      varying vec3 tint;
      varying float fade;
      uniform float darkness;
      void main(){
        float core=1.-smoothstep(.055,.18,length(offset*vec2(.72,1.55)));
        float glow=pow(max(0.,1.-length(offset)),3.6);
        gl_FragColor=vec4(tint*tint,(core*9.+pow(glow,2.2)*.8)*fade*darkness);
      }
    `,
  });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, 2048);
  // enable the instance colour attribute before the first shader compilation.
  mesh.setColorAt(0, new T.Color(1, 1, 1));
  return mesh;
}

// project warm and cool light onto the existing pavement, preserving paint,
// camber and snow. blue carries the road level to avoid lighting a bridge
// from below. only differences within a single crossing matter here.
function pavement(asphalt, darkness) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = pixels;
  const ctx = canvas.getContext("2d", { alpha: false });
  const frame = ctx.createImageData(pixels, pixels);
  const texture = new T.CanvasTexture(canvas);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  const origin = new T.Vector2();
  const original = asphalt.onBeforeCompile,
    key = asphalt.customProgramCacheKey;
  asphalt.customProgramCacheKey = () => "regional-street-light";
  asphalt.onBeforeCompile = function (shader, renderer) {
    original.call(this, shader, renderer);
    Object.assign(shader.uniforms, {
      lampField: { value: texture },
      lampOrigin: { value: origin },
      lampDusk: darkness,
    });
    shader.vertexShader =
      "varying vec3 lampPoint;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        "#include <project_vertex>\n lampPoint=(modelMatrix*vec4(transformed,1.)).xyz;",
      );
    shader.fragmentShader =
      `
      varying vec3 lampPoint;
      uniform sampler2D lampField;
      uniform vec2 lampOrigin;
      uniform float lampDusk;
    ` +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
      #include <emissivemap_fragment>
      if(lampDusk>0.){
        vec2 field=(lampPoint.xz-lampOrigin)/${span}.0;
        vec3 pools=texture2D(lampField,field).rgb;
        float level=abs(fract(lampPoint.y*.015625-pools.b)-.5)*64.;
        float reach=1.-smoothstep(360.,620.,length(lampPoint-cameraPosition));
        float spill=reach*(1.-smoothstep(2.3,5.5,level));
        vec3 light=pools.r*vec3(1.50,.78,.28)+pools.g*vec3(1.26,1.07,.80);
        totalEmissiveRadiance+=diffuseColor.rgb*light*spill*lampDusk;
      }
    `,
      );
  };
  asphalt.needsUpdate = true;

  const bytes = frame.data;
  return {
    reset(x, z) {
      origin.set(x - span * 0.5, z - span * 0.5);
      bytes.fill(0);
    },
    stamp(x, y, z, amber, size) {
      const u = (x - origin.x) / metres - 0.5,
        v = (z - origin.y) / metres - 0.5;
      const r = 6 * size;
      const level = Math.round(255 * (y / 64 + 0.5 - Math.floor(y / 64 + 0.5)));
      for (let i = Math.ceil(u - r); i <= u + r; i++) {
        for (let j = Math.ceil(v - r); j <= v + r; j++) {
          const f = 1 - ((i - u) ** 2 + (j - v) ** 2) / (r * r);
          if (f <= 0) continue;
          const k = (j * pixels + i) * 4;
          const intensity = 255 * f * f * f;
          if (intensity < bytes[k] + bytes[k + 1]) continue;
          bytes[k] = amber ? intensity : 0;
          bytes[k + 1] = amber ? 0 : intensity;
          bytes[k + 2] = level;
          bytes[k + 3] = 255;
        }
      }
    },
    commit() {
      ctx.putImageData(frame, 0, 0);
      texture.needsUpdate = true;
    },
    dispose() {
      asphalt.onBeforeCompile = original;
      asphalt.customProgramCacheKey = key;
      asphalt.needsUpdate = true;
      texture.dispose();
    },
  };
}

export function createStreetLights({ scene, data, roads, height, asphalt }) {
  const darkness = { value: 0 };
  const poles = fixtures(),
    halo = bulbs(darkness);
  poles.name = "regional lamp posts";
  halo.name = "regional lamp glow";
  for (const part of [poles, halo]) {
    part.frustumCulled = false;
    part.count = 0;
    scene.add(part);
  }
  const field = pavement(asphalt, darkness);
  const lamps = lampLayout(data, roads, height);
  const cache = new Map();
  const matrix = new T.Matrix4(),
    amber = new T.Color(1, 0.76, 0.46),
    ivory = new T.Color(1, 0.944, 0.83);
  let cx = Infinity,
    cz = Infinity,
    pending = [];
  function move(x, z) {
    cx = x;
    cz = z;
    const nearby = new Set();
    pending = [];
    const i = Math.floor(x / 560),
      j = Math.floor(z / 560);
    for (let a = i - 2; a <= i + 2; a++)
      for (let b = j - 2; b <= j + 2; b++) {
        const chunk = roads.chunks.get(a * 4096 + b);
        if (!chunk || !chunk.refs.length) continue;
        const dx = Math.max(0, Math.abs(a * 560 + 280 - x) - 280),
          dz = Math.max(0, Math.abs(b * 560 + 280 - z) - 280);
        if (dx * dx + dz * dz > 800 ** 2) continue;
        nearby.add(chunk);
        if (!cache.has(chunk)) pending.push([chunk, dx * dx + dz * dz]);
      }
    pending.sort((a, b) => b[1] - a[1]);
    for (const chunk of cache.keys()) if (!nearby.has(chunk)) cache.delete(chunk);
  }
  function sync() {
    poles.count = halo.count = 0;
    field.reset(cx, cz);
    const nearby = [];
    for (const row of cache.values())
      for (const lamp of row) {
        const distance = (lamp.x - cx) ** 2 + (lamp.z - cz) ** 2;
        if (distance < 713 ** 2) nearby.push([distance, lamp]);
      }
    nearby.sort((a, b) => a[0] - b[0]);
    for (const [distance, p] of nearby) {
      if (halo.count === halo.instanceMatrix.count) break;
      const reach = 2.82 * p.size;
      const x = p.x - p.nx * reach,
        z = p.z - p.nz * reach;
      if (distance < 340 ** 2 && poles.count < poles.instanceMatrix.count) {
        matrix.makeRotationY(Math.atan2(p.nz, -p.nx)).scale(scale.setScalar(p.size));
        poles.setMatrixAt(poles.count++, matrix.setPosition(p.x, p.y, p.z));
      }
      halo.setMatrixAt(halo.count, matrix.makeTranslation(x, p.y + 9.04 * p.size, z));
      halo.setColorAt(halo.count++, p.amber ? amber : ivory);
      field.stamp(x, p.y, z, p.amber, p.size);
    }
    field.commit();
    sendCrowd(poles);
    sendCrowd(halo);
  }
  function update(camera, dark) {
    const { x, y, z } = camera.position;
    const close = roads.gap(x, z) > -740 && y - height(x, z) < 670;
    darkness.value = close ? dark : 0;
    poles.visible = close && poles.count > 0;
    halo.visible = close && dark > 0 && halo.count > 0;
    if (!close) return;
    const moved = (x - cx) ** 2 + (z - cz) ** 2 > 60 ** 2;
    if (moved) move(x, z);
    if (!moved && !pending.length) return;
    const deadline = performance.now() + 1.5;
    while (pending.length) {
      const [chunk] = pending.pop();
      cache.set(chunk, lamps(chunk));
      if (performance.now() > deadline) break;
    }
    sync();
  }
  return {
    update,
    // new roads have arrived, so the lamps are chosen again.
    renew: () => (cx = Infinity),
    dispose() {
      field.dispose();
      cache.clear();
      for (const part of [poles, halo]) {
        part.removeFromParent();
        part.geometry.dispose();
        part.material.dispose();
        part.dispose();
      }
    },
  };
}
