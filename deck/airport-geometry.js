import * as T from "./three.js";

// x points south, z points west. distances along a path are metres from its first point.
export function axis(a, b) {
  const x = b[0] - a[0],
    z = b[1] - a[1],
    length = Math.hypot(x, z);
  const dx = x / (length || 1),
    dz = z / (length || 1);
  function point(s, v = 0) {
    return [a[0] + s * dx - v * dz, a[1] + s * dz + v * dx];
  }
  return { point, length, angle: Math.atan2(-dx, -dz), dx, dz };
}

// batch pavement, facades and roofs by material. coordinates on horizontal surfaces
// are world-based so texture seams disappear across joining pavement sections.
export function layer(group, material, y, repeat = 1, cast = false) {
  const positions = [],
    uv = [],
    indices = [];
  function vertex([x, z], h, u, v) {
    positions.push(x, h, z);
    uv.push(u ?? x / repeat, v ?? z / repeat);
  }
  function quad(a, b, c, d, h = y, tex) {
    const i = positions.length / 3;
    for (const [j, p] of [a, b, c, d].entries()) vertex(p, h, tex?.[j][0], tex?.[j][1]);
    indices.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  function strip(line, s, v, length, width, tex) {
    const { point: p } = line;
    const l = v - width / 2,
      r = v + width / 2;
    quad(p(s, l), p(s + length, l), p(s + length, r), p(s, r), y, tex);
  }
  function polygon(points, h = y) {
    if (points.length < 3) return;
    const base = positions.length / 3;
    for (const pt of points) vertex(pt, h);
    const face = points.map(([x, z]) => new T.Vector2(x, z));
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(face, []))
      indices.push(base + c, base + b, base + a);
  }
  function wall(a, b, bottom, top, across = 1, high = 1, u = 0, v = 0) {
    const i = positions.length / 3;
    vertex(a, bottom, u, v + high);
    vertex(b, bottom, u + across, v + high);
    vertex(b, top, u + across, v);
    vertex(a, top, u, v);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function finish() {
    if (!indices.length) return;
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return { material, strip, polygon, wall, quad, finish };
}

export function equipment(group) {
  const boxes = [],
    lamps = [];
  function box([x, z], y, w, h, d, color, angle = 0) {
    boxes.push([x, y, z, w, h, d, color, angle]);
  }
  function light([x, z], y, color, size = 0.3) {
    lamps.push([x, y, z, size, size, size, color, 0]);
  }
  function instances(data, geometry, material, shadow) {
    const mesh = new T.InstancedMesh(geometry, material, data.length);
    const temp = new T.Object3D(),
      tint = new T.Color();
    data.forEach(([x, y, z, w, h, d, code, angle], i) => {
      temp.position.set(x, y, z);
      temp.scale.set(w, h, d);
      temp.rotation.y = angle;
      temp.updateMatrix();
      mesh.setMatrixAt(i, temp.matrix);
      mesh.setColorAt(i, tint.setHex(code));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    group.add(mesh);
  }
  function finish() {
    instances(boxes, new T.BoxGeometry(), new T.MeshStandardMaterial({ roughness: 0.69 }), true);
    // small physical bulbs remain legible at a distance, with a broader glow at twilight.
    const dark = { value: 0 };
    const bulbs = new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms: { dark },
      vertexShader: `
       varying vec2 offset;
       varying vec3 tint;
       uniform float dark;
       void main(){
         vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
         float range=length(p.xyz);
         float radius=length(instanceMatrix[0].xyz)*3.+range*mix(.001,.007,dark);
         p.xy+=position.xy*radius;
         offset=position.xy*2.;
         tint=instanceColor*(1.-smoothstep(1700.,5800.,range))*mix(.5,1.,dark);
         gl_Position=projectionMatrix*p;
       }`,
      fragmentShader: `
       varying vec2 offset;
       varying vec3 tint;
       uniform float dark;
       void main(){
         float d=dot(offset,offset);
         float gain=(1.-smoothstep(.01,.16,d))+dark*pow(max(0.,1.-d),6.)*.1;
         gl_FragColor=vec4(tint,gain*3.);
       }`,
    });
    instances(lamps, new T.PlaneGeometry(), bulbs, false);
    return (lights) => {
      dark.value = lights;
    };
  }
  return { box, light, finish };
}
