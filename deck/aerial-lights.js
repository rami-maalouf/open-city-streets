import * as T from "./three.js";
import { light } from "./air.js";
import { cellHere, nowhere } from "./held-cells.js";

// kilometre-scale tiles keep the cost independent of the size of the country.
// each source registers its local cells once, on the first flight after dusk.
const span = 2800;
const palette = [
  [0.94, 0.52, 0.21],
  [0.81, 0.69, 0.48],
  [1.65, 1.03, 0.42],
  [1.49, 1.32, 1.03],
  [0.4, 0.25, 0.11],
  [0.25, 0.285, 0.32],
];

function cityGlow(range, held) {
  return new T.ShaderMaterial({
    uniforms: { ...light, ...held, night: { value: 0 }, reach: { value: range }, pixels: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      #include <light>
      ${cellHere}
      attribute vec4 radiance;
      varying vec3 lamp;
      varying float footprint;
      uniform float night, reach, pixels;
      void main(){
        vec4 center = modelViewMatrix*vec4(position,1.);
        float d = max(1.,length(center.xyz));
        float elevation = abs(cameraPosition.y-position.y)/d;
        // dissolve from the detailed fixtures. reduce overlap at grazing angles.
        float visible = smoothstep(380.,650.,d) * (1.-smoothstep(.76*reach,reach,d));
        float angle = mix(.075,1.,smoothstep(.012,.22,elevation));
        float attenuation = angle/(1.+.00022*d+.000000032*d*d);

        // distant towns can sit level with the cockpit. retain small, warm
        // cores on rising ground without boosting towers on the coastal plain.
        float hill = smoothstep(20.,320.,radiance.w);
        float distant = smoothstep(2200.,8500.,d);
        float beacon = 1./(1.+.00024*d+.000000022*d*d);
        float relief = distant*(.055+.90*hill);
        float lift = relief*max(0.,beacon-attenuation);
        // soften the brightest highways where several lamps share a pixel.
        vec3 distantColor = radiance.rgb * vec3(1.,.92,.76) / (1.+.14*radiance.r);
        // a wide cockpit or portrait view projects more lights onto each pixel.
        float focus = min(1.,.5*projectionMatrix[1][1]);
        lamp = (radiance.rgb*attenuation + distantColor*lift) * visible * night * mix(1.,focus,distant);
        lamp = lamp*lamp * airTo((modelMatrix*vec4(position,1.)).xyz).through;
        // the luminous core stays small. reflected light spreads further on
        // nearby roads and fades into a narrow strand towards the horizon.
        footprint = 7. + 32. * (1.-smoothstep(620.,4700.,d));
        gl_PointSize = footprint*pixels;
        gl_Position = projectionMatrix*center;
        // the streets that are here have lamps of their own.
        if (cellHere((modelMatrix*vec4(position,1.)).xz, 0.)) gl_Position = vec4(2.,2.,2.,1.);
      }
    `,
    fragmentShader: `
      varying vec3 lamp;
      varying float footprint;
      void main(){
        vec2 p = gl_PointCoord*2.-1.;
        float r = dot(p,p);
        float pixels = r*footprint*footprint;
        float glow = 2.6 * exp(-.49*pixels) + .1 * exp(-.09*pixels) + .012*exp(-4.*r);
        gl_FragColor = vec4(lamp*glow,1.);
      }
    `,
  });
}

function build(tile, material) {
  const positions = [],
    colors = [];
  function emit(x, y, z, type, ground = 0) {
    // stable variation even after the tile has been streamed out and back.
    const seed = Math.imul(Math.round(x * 5), 73856093) ^ Math.imul(Math.round(z * 5), 19349663);
    const variance = (seed >>> 0) / 4294967296;
    const power = 0.35 + 1.43 * variance * variance;
    const [r, g, b] = palette[type];
    positions.push(x, y, z);
    colors.push(power * r, power * g, power * b, ground);
  }
  for (const cell of tile.cells) cell(emit);
  if (!positions.length) return null;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("radiance", new T.Float32BufferAttribute(colors, 4));
  const points = new T.Points(geometry, material);
  // a lamp keeps its size on the screen, whatever the picture is drawn with.
  points.onBeforeRender = (renderer) => {
    const { height } = renderer.getRenderTarget() ?? renderer.domElement;
    material.uniforms.pixels.value = Math.max(0.5, height / 1350);
  };
  return points;
}

export function createAerialLights(parent, survey, range = 28000, held = nowhere) {
  const group = new T.Group();
  group.name = "flight lights";
  group.visible = false;
  parent.add(group);
  const material = cityGlow(range, held);
  let tiles,
    pending = [],
    cx = Infinity,
    cz = Infinity;

  function register(x, z, cell) {
    const i = Math.floor(x / span),
      j = Math.floor(z / span);
    const key = i * 4096 + j;
    if (!tiles.has(key)) tiles.set(key, { x: (i + 0.5) * span, z: (j + 0.5) * span, cells: [] });
    const tile = tiles.get(key);
    tile.cells.push(cell);
    if (tile.mesh) release(tile);
    else tile.mesh = undefined;
  }
  function release(tile) {
    tile.mesh.removeFromParent();
    tile.mesh.geometry.dispose();
    tile.mesh = undefined;
  }
  function schedule(x, z) {
    cx = x;
    cz = z;
    pending = [];
    for (const tile of tiles.values()) {
      tile.distance = (tile.x - x) ** 2 + (tile.z - z) ** 2;
      if (tile.distance < (range + span) ** 2) {
        if (tile.mesh === undefined) pending.push(tile);
      } else if (tile.mesh && tile.distance > (range + 2 * span) ** 2) release(tile);
    }
    pending.sort((a, b) => b.distance - a.distance);
  }
  return {
    // more of the country has arrived. before the first flight nothing is registered yet.
    join(more) {
      if (!tiles) return;
      more(register);
      cx = Infinity;
    },
    update(pose, dark) {
      group.visible = !!pose && dark > 0;
      if (!group.visible) return;
      material.uniforms.night.value = dark;
      if (!tiles) {
        tiles = new Map();
        // regional roads are in memory. the toronto survey arrives asynchronously.
        survey(register)
          ?.then(() => {
            cx = Infinity;
          })
          .catch((error) => console.warn("Flight lighting unavailable", error));
      }
      if ((cx - pose.x) ** 2 + (cz - pose.z) ** 2 > 760 ** 2) schedule(pose.x, pose.z);
      if (!pending.length) return;
      const deadline = performance.now() + 2;
      while (pending.length) {
        const tile = pending.pop();
        tile.mesh = build(tile, material);
        if (tile.mesh) group.add(tile.mesh);
        if (performance.now() >= deadline) break;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const tile of tiles?.values() ?? []) if (tile.mesh) release(tile);
      material.dispose();
    },
  };
}
