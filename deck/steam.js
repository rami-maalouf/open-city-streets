// the steam under new york. it comes out of some covers in the road and of the striped pipes that lead it over the
// heads of the people, and the wind takes it along the street. a little of the same rises from the food carts.
//
// the covers are those that the road draws, so nothing about them is in the files of the map. the graphics card moves
// the puffs: a plume is one set of small clouds that never changes, and only the list of the places does.
import { light } from "./air.js";
import { cellDistance, cellOf } from "./cells.js";
import { place } from "./location.js";
import { mobile } from "./mobile.js";
import { furniture, polesLike } from "./props.js";
import { dice } from "./street-map.js";
import { cities, coversOn } from "./street-surface.js";
import { canvasMap } from "./surfaces.js";
import * as T from "./three.js";
import { haze } from "./tyre-effects.js";
import { wind } from "./wind.js";

// one cover in so many lets steam out.
const leaks = 6;
// the mouth of a pipe, in metres above the road. deck/poles.js draws it.
export const mouth = 3.5;
// the hot plate of a cart, see deck/furniture.js.
const grill = 1.6;
const reach = mobile ? 150 : 260, most = mobile ? 8 : 20, puffs = mobile ? 10 : 16;
// so many puffs leave a mouth in one turn of the clock of the wind, see deck/wind.js.
const turns = 180 / (200 * Math.PI);

const vertexShader = `
  #include <light>
  #include <wind>
  // the place where it comes out, and how strong it is.
  attribute vec4 vent;
  attribute float puff;
  varying vec2 coord;
  varying vec4 tone;
  void main() {
    float own = fract(dot(vent.xz, vec2(.137, .731))), when = flutter * ${turns.toFixed(8)} + puff + own;
    float t = fract(when), dice = fract(sin(dot(vec3(puff, floor(when), own), vec3(127.1, 311.7, 74.7))) * 43758.5453);
    float spin = 6.2832 * dice, side = 6.2832 * fract(dice * 37.);
    // it shoots up and gets slow, while the wind takes hold of it.
    float force = vent.w * (.8 + .2 * sin(flutter * .4 + own * 6.28)), rise = 1. - (1. - t) * (1. - t);
    vec3 at = vent.xyz + vec3(cos(side), 0., sin(side)) * force * (.12 + .5 * t) * dice;
    at.y += force * (2.6 + 1.8 * dice) * rise;
    at.xz += breeze * gust(vent.xz) * 11. * t * t;
    float size = force * mix(.2, 1.9, sqrt(t)) * (.75 + .5 * dice);
    // it rolls over the road and does not sink into it.
    at.y = max(at.y, vent.y * step(1., vent.y) + .6 * size);
    // a puff in front of the lens would fill the picture, so it thins out there.
    float far = max(distance(at, cameraPosition), .01);
    float share = .62 * smoothstep(0., .08, t) * pow(1. - t, 1.3) * clamp(far / (1.7 * size) - .6, 0., 1.) * (1. - smoothstep(${(0.7 * reach).toFixed(1)}, ${reach.toFixed(1)}, far));
    // against the sun it glows.
    float against = max(0., dot(at - cameraPosition, sun) / far);
    vec3 lit = .92 * (ambient(vec3(0., .35, 0.), at) + sunlight * sunReach(at) * (.26 + .9 * pow(against, 5.)));
    // by night the lamps and the windows of the street shine into it.
    lit += lamplight * vec3(1., .8, .56) * (.08 + .24 * exp(-at.y / 4.));
    tone = vec4(air(lit, at), share);
    coord = .5 + .5 * position.xy;
    vec4 centre = viewMatrix * vec4(at, 1.);
    centre.xy += mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * position.xy * size * step(.004, share);
    gl_Position = projectionMatrix * centre;
  }`;
const fragmentShader = `
  uniform sampler2D cloud;
  varying vec2 coord;
  varying vec4 tone;
  void main() { gl_FragColor = vec4(tone.rgb, tone.a * texture2D(cloud, coord).a); }`;

function plume() {
  const geometry = new T.InstancedBufferGeometry(), corners = [], numbers = [], faces = [];
  for (let i = 0; i < puffs; i++) {
    corners.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
    for (let k = 0; k < 4; k++) numbers.push(i / puffs);
    faces.push(...[0, 1, 2, 0, 2, 3].map((k) => 4 * i + k));
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  geometry.setAttribute("puff", new T.Float32BufferAttribute(numbers, 1));
  geometry.setIndex(faces);
  geometry.setAttribute("vent", new T.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(T.DynamicDrawUsage));
  geometry.instanceCount = 0;
  return geometry;
}

// the covers of one cell that steam. the piece of a road next door brings its own.
export const steaming = ({ roads }, i, j, city = cities[place.key]) => roads(i, j).flatMap((row) => coversOn(city, row))
  .filter(({ x, z, roll }) => cellOf(x) === i && cellOf(z) === j && dice(roll, 5) % leaks === 0)
  .map(({ x, z, roll }) => [x, 0, z, 0.75 + (dice(roll, 6) % 100) / 200]);

export function raiseSteam(parent, ways, life, broken, texture = canvasMap) {
  const covers = new Map(), pipes = new Map(), eye = { x: Infinity, z: 0 };
  const mesh = new T.Mesh(plume(), new T.ShaderMaterial({
    name: "steam", transparent: true, depthWrite: false, vertexShader, fragmentShader,
    uniforms: { ...light, ...wind, cloud: { value: texture(128, 128, haze) } },
  }));
  mesh.name = "steam";
  mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  parent.add(mesh);
  life.use({
    add(cell) {
      const { props } = cell, row = (i, ...how) => [props?.id[i], props?.x[i], props?.z[i], ...how];
      // a pipe that lies on the road leaves a hole behind, and a cart that lies there cooks no more.
      const list = polesLike(cell, "stack").map((i) => row(i, mouth, 1.5, 1.2));
      for (let i = 0; i < (props?.count ?? 0); i++) if (furniture[props.kind[i]] === "cart") list.push(row(i, grill, 0.34, 0));
      if (!list.length) return;
      pipes.set(cell, list);
      eye.x = Infinity;
    },
    remove(cell) {
      if (pipes.delete(cell)) eye.x = Infinity;
    },
  });
  let fallen = 0;
  function gather() {
    const vents = [];
    for (const list of pipes.values()) for (const [id, x, z, high, strong, left] of list) vents.push(broken.has(id) ? [x, 0, z, left] : [x, high, z, strong]);
    for (const key of covers.keys()) if (cellDistance(...key.split(",").map(Number), eye.x, eye.z) > reach) covers.delete(key);
    let whole = true;
    for (let i = cellOf(eye.x - reach); i <= cellOf(eye.x + reach); i++) for (let j = cellOf(eye.z - reach); j <= cellOf(eye.z + reach); j++) {
      const key = i + "," + j;
      if (!ways.has(i, j)) whole = false;
      else if (!covers.has(key)) covers.set(key, steaming(ways, i, j));
      vents.push(...(covers.get(key) ?? []));
    }
    const near = vents.map((vent) => [Math.hypot(vent[0] - eye.x, vent[2] - eye.z), vent]).filter(([far]) => far < reach)
      .sort(([a], [b]) => a - b).slice(0, most), { vent } = mesh.geometry.attributes;
    near.forEach(([, row], i) => vent.array.set(row, i * 4));
    vent.needsUpdate = true;
    mesh.geometry.instanceCount = near.length;
    mesh.visible = near.length > 0;
    return whole;
  }
  return {
    follow({ x, z }) {
      if (Math.hypot(x - eye.x, z - eye.z) < 12 && fallen === broken.size) return;
      Object.assign(eye, { x, z });
      fallen = broken.size;
      // the streets may still be on their way.
      if (!gather()) eye.x = Infinity;
    },
    // so that the shader is ready before the first plume comes near.
    sample: () => new T.Mesh(mesh.geometry, mesh.material),
  };
}
