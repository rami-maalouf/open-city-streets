// the aircraft as the sun sees it. one small picture gives the shadow that the wings throw
// on the body and the shape of the shadow on the ground. taken from many sides once, the
// same picture tells how much sky and how much ground every point of the skin can see.
import * as T from "./three.js";
import { vertexPose, shadeRead } from "./airliner-skin.js";
import { mobile } from "./mobile.js";

// two centimetres of skin for each point: a passenger sees these shadows from close by.
const size = mobile ? 1024 : 2048;

const target = (width, height, format, mipmaps) => new T.WebGLRenderTarget(width, height, {
  type: T.HalfFloatType,
  format,
  minFilter: mipmaps ? T.LinearMipmapLinearFilter : T.LinearFilter,
  magFilter: T.LinearFilter,
  generateMipmaps: mipmaps,
  depthBuffer: format === T.RGFormat,
});

// turn the picture so that it looks along one direction, and fit the whole aircraft in it.
function aim(uniforms, towards, reach) {
  const side = new T.Vector3(...(Math.abs(towards.y) > 0.9 ? [1, 0, 0] : [0, 1, 0])).cross(towards).normalize();
  const up = new T.Vector3().crossVectors(towards, side);
  for (const [i, axis] of [side, up, towards].entries()) {
    for (let k = 0; k < 3; k++) uniforms.shadeFrame.value[k * 3 + i] = axis.getComponent(k) / reach;
  }
}

// pose is the function of the shader that puts the parts of a model where they are now.
export function createShade(renderer, pose = vertexPose) {
  const able = renderer.isWebGLRenderer &&
    ["EXT_color_buffer_float", "EXT_color_buffer_half_float"].some((name) => renderer.extensions.has(name));
  if (!able) return { cast() {}, open() {}, prepare() {} };
  const picture = target(size, size, T.RGFormat, true), rough = 512, wide = 256;
  const stage = new T.Scene(), camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  function draw(object, into, clear = true) {
    const before = renderer.getRenderTarget(), autoClear = renderer.autoClear;
    renderer.autoClear = clear;
    renderer.setRenderTarget(into);
    stage.add(object);
    renderer.render(stage, camera);
    stage.remove(object);
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
  }
  const outline = (uniforms) => new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      ${pose}
      uniform mat3 shadeFrame;
      uniform vec3 shadeCentre;
      varying float near;
      void main() {
        vec3 place, face;
        posed(place, face);
        vec3 q = shadeFrame * (place - shadeCentre);
        near = q.z + 2.;
        gl_Position = vec4(q.xy, -q.z, 1.);
      }`,
    fragmentShader: "varying float near;\nvoid main() { gl_FragColor = vec4(near, 1., 0., 1.); }",
  });
  // it adds up what each vertex sees in the picture near. tall says how many rows the sum has.
  const count = (uniforms, near, tall) => new T.ShaderMaterial({
    uniforms: { ...uniforms, shade: { value: near }, from: { value: new T.Vector3() }, tall: { value: tall } },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    premultipliedAlpha: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      ${vertexPose}
      ${shadeRead}
      uniform vec3 from;
      uniform float tall;
      varying vec4 seen;
      void main() {
        vec3 place, face;
        posed(place, face);
        float share = max(0., dot(normalize(face), from));
        float free = share > 0. ? share * ownShade(place, face) : 0.;
        seen = from.y > 0. ? vec4(free, 0., share, 0.) : vec4(0., free, 0., share);
        vec2 texel = vec2(gl_VertexID % ${wide}, gl_VertexID / ${wide}) + .5;
        gl_Position = vec4(texel / vec2(${wide}., tall) * 2. - 1., 0., 1.);
        gl_PointSize = 1.;
      }`,
    fragmentShader: "varying vec4 seen;\nvoid main() { gl_FragColor = seen; }",
  });
  // the same points for a picture of this kind.
  function copy(geometry, kind, material, [start, count] = [0, Infinity]) {
    const own = new T.BufferGeometry();
    for (const [name, list] of Object.entries(geometry.attributes)) own.setAttribute(name, list);
    if (kind === T.Mesh) own.setIndex(geometry.index);
    own.setDrawRange(start, count);
    const object = new kind(own, material);
    object.frustumCulled = false;
    return object;
  }
  const known = new WeakMap();

  // the picture from the sun, whose direction is given in the frame of the aircraft.
  function cast(mesh, towards, reach, start = 0, count = Infinity) {
    const { uniforms } = mesh.material;
    if (!known.has(mesh)) known.set(mesh, copy(mesh.geometry, T.Mesh, outline(uniforms)));
    aim(uniforms, towards, reach);
    known.get(mesh).geometry.setDrawRange(start, count);
    draw(known.get(mesh), picture);
    uniforms.shade.value = picture.texture;
  }

  // every vertex owns one texel. add up the sky and the ground that it sees from all sides.
  function open(geometry, range, uniforms, reach) {
    const sum = target(wide, Math.ceil(geometry.attributes.position.count / wide), T.RGBAFormat, false);
    const near = target(rough, rough, T.RGFormat, false), solid = copy(geometry, T.Mesh, outline(uniforms), range);
    const points = copy(geometry, T.Points, count(uniforms, near.texture, sum.height));
    const sides = mobile ? 40 : 72, from = points.material.uniforms.from.value, kept = uniforms.shadeFrame.value.slice();
    for (let i = 0; i < sides; i++) {
      const y = 1 - (2 * i + 1) / sides, flat = Math.sqrt(1 - y * y), turn = i * 2.3999632;
      from.set(flat * Math.cos(turn), y, flat * Math.sin(turn));
      aim(uniforms, from, reach);
      draw(solid, near);
      draw(points, sum, !i);
    }
    uniforms.shadeFrame.value.set(kept);
    for (const thing of [near, solid.material, points.material]) thing.dispose();
    return sum.texture;
  }

  // the card builds both shaders beside the running game. these samples keep them for all types.
  let samples;
  async function prepare() {
    if (samples) return;
    samples = new T.Scene();
    const corner = new T.BufferGeometry();
    for (const name of ["position", "normal"]) corner.setAttribute(name, new T.Float32BufferAttribute(3, 3));
    samples.add(copy(corner, T.Mesh, outline({})), copy(corner, T.Points, count({}, null, 1)));
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(picture);
    const built = renderer.compileAsync(samples, camera);
    renderer.setRenderTarget(before);
    await built;
  }
  return { cast, open, prepare };
}
