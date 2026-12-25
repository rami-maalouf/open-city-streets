import * as T from "./three.js";

// ropes and wires. most of them are thinner than a pixel, and then a tube of triangles breaks into dashes. here each one
// is a ribbon that faces the eye and never gets narrower than a pixel. it fades by as much as it was made wider.
// rows: [from, to, thickness, sag] in metres. a rope that sags hangs so far below the straight line in its middle.
export function strands(name, rows, look) {
  const steps = rows.some(([, , , sag]) => sag) ? 8 : 1,
    geometry = new T.InstancedBufferGeometry(),
    corners = [],
    faces = [];
  for (let i = 0; i <= steps; i++) corners.push(-1, i / steps, 0, 1, i / steps, 0);
  for (let i = 0; i < steps * 2; i += 2) faces.push(i, i + 1, i + 3, i, i + 3, i + 2);
  geometry.setAttribute("position", new T.Float32BufferAttribute(corners, 3));
  geometry.setAttribute("normal", new T.Float32BufferAttribute(corners, 3));
  geometry.setIndex(faces);
  geometry.setAttribute("from", new T.InstancedBufferAttribute(new Float32Array(rows.flatMap(([a]) => a.toArray())), 3));
  geometry.setAttribute("to", new T.InstancedBufferAttribute(new Float32Array(rows.flatMap(([, b]) => b.toArray())), 3));
  geometry.setAttribute("rope", new T.InstancedBufferAttribute(new Float32Array(rows.flatMap(([, , wide, sag = 0]) => [wide, sag])), 2));
  // the warm-up draws a stand-in of the mesh first, and three.js counts the rows only there.
  geometry.instanceCount = rows.length;
  geometry.boundingSphere = new T.Box3().setFromPoints(rows.flatMap(([a, b]) => [a, b])).getBoundingSphere(new T.Sphere());

  const high = { value: 1 },
    material = new T.MeshStandardMaterial({ name, roughness: 0.7, transparent: true, ...look });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.pictureHigh = high;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 from, to;\nattribute vec2 rope;\nuniform float pictureHigh;\nvarying float ropeShare;")
      .replace("#include <beginnormal_vertex>", `
        vec3 ropeAt = mix(from, to, position.y) - vec3(0., 4. * rope.y * position.y * (1. - position.y), 0.);
        vec3 ropeWay = to - from - vec3(0., 4. * rope.y * (1. - 2. * position.y), 0.);
        vec3 toEye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz - ropeAt;
        vec3 ropeSide = normalize(cross(ropeWay, toEye));
        float onePixel = 2.2 * length(toEye) / (projectionMatrix[1][1] * pictureHigh), ropeWide = max(rope.x, onePixel);
        ropeShare = rope.x / ropeWide;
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
