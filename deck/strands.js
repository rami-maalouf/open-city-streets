import * as T from "./three.js";

// the numbers of one rope: both ends, how thick it is, and how far its middle hangs below the straight line, in metres.
export const strand = 8;

// ropes and wires. most of them are thinner than a pixel, and then a tube of triangles breaks into dashes. here each one
// is a ribbon that faces the eye and never gets narrower than a pixel. it fades by as much as it was made wider, and
// before it is so far away. rows holds one rope after the other. ropes that hang down need some steps.
export function strands(name, rows, look, { steps = 1, far = 1e6 } = {}) {
  const geometry = new T.InstancedBufferGeometry(), corners = [], faces = [];
  for (let i = 0; i <= steps; i++) corners.push(-1, i / steps, 0, 1, i / steps, 0);
  for (let i = 0; i < steps * 2; i += 2) faces.push(i, i + 1, i + 3, i, i + 3, i + 2);
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(corners, 3));
  geometry.setIndex(faces);
  const data = new T.InstancedInterleavedBuffer(rows, strand);
  geometry.setAttribute("from", new T.InterleavedBufferAttribute(data, 3, 0));
  geometry.setAttribute("to", new T.InterleavedBufferAttribute(data, 3, 3));
  geometry.setAttribute("rope", new T.InterleavedBufferAttribute(data, 2, 6));
  // the warm-up draws a stand-in of the mesh first, and three.js counts the rows only there.
  geometry.instanceCount = data.count;
  const ends = Array.from({ length: data.count * 2 }, (_, i) => new T.Vector3().fromArray(rows, Math.floor(i / 2) * strand + (i % 2) * 3));
  geometry.boundingSphere = new T.Box3().setFromPoints(ends).getBoundingSphere(new T.Sphere());

  const high = { value: 1 },
    material = new T.MeshStandardMaterial({ name, roughness: 0.7, transparent: true, ...look });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.pictureHigh = high;
    shader.uniforms.ropeFar = { value: far };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 from, to;\nattribute vec2 rope;\nuniform float pictureHigh, ropeFar;\nvarying float ropeShare;")
      .replace("#include <beginnormal_vertex>", `
        vec3 ropeAt = mix(from, to, position.y) - vec3(0., 4. * rope.y * position.y * (1. - position.y), 0.);
        vec3 ropeWay = to - from - vec3(0., 4. * rope.y * (1. - 2. * position.y), 0.);
        vec3 toEye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - ropeAt;
        vec3 ropeSide = cross(ropeWay, toEye);
        ropeSide /= max(length(ropeSide), 1e-5);
        float onePixel = 2.2 * length(toEye) / (projectionMatrix[1][1] * pictureHigh), ropeWide = max(rope.x, onePixel);
        ropeShare = rope.x / ropeWide * (1. - smoothstep(.75 * ropeFar, ropeFar, length(toEye)));
        vec3 objectNormal = normalize(ropeSide * position.x + normalize(toEye) * .8);`)
      .replace("#include <begin_vertex>", "vec3 transformed = ropeAt + ropeSide * position.x * ropeWide * .5;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float ropeShare;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= ropeShare;");
  };
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.onBeforeRender = (renderer) => (high.value = (renderer.getRenderTarget() ?? renderer.domElement).height);
  return mesh;
}
