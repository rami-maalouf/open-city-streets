import * as T from "../three.js";

// one signed decimetre sample at each vertex, then one canopy density
// per square. the survey runs from west to east, opposite to world z.
export function readTerrain(data, bytes) {
  const {
    bounds: [north, east, south, west],
    step,
  } = data;
  const rows = (south - north) / step,
    cols = (west - east) / step;
  const count = (rows + 1) * (cols + 1);
  if (bytes.byteLength !== count * 2 + rows * cols) throw Error("Incomplete GTA elevation survey");
  const grid = new Int16Array(bytes, 0, count);
  const density = new Uint8Array(bytes, count * 2);
  const cover = (x, z) => {
    const i = Math.floor((x - north) / step),
      j = Math.floor((west - z) / step);
    return i >= 0 && i < rows && j >= 0 && j < cols ? density[i * cols + j] : 0;
  };
  return { height: relief(data, grid), cover };
}

// the diagonal from north-east to south-west is shared by the mesh, the
// wheels and the grade in logic/src/ground.rs. z runs west, columns east.
function relief({ bounds: [north, east, south, west], step }, grid) {
  const rows = (south - north) / step,
    cols = (west - east) / step;
  return (x, z) => {
    const a = Math.min(rows, Math.max(0, (x - north) / step));
    const b = Math.min(cols, Math.max(0, (z - east) / step));
    const i = Math.min(rows - 1, Math.floor(a)),
      j = Math.min(cols - 1, Math.floor(b));
    const u = a - i,
      v = b - j;
    const k = i * (cols + 1) + cols - j;
    return (
      0.1 *
      (u >= v
        ? grid[k] * (1 - u) + grid[k + cols + 1] * (u - v) + grid[k + cols] * v
        : grid[k] * (1 - v) + grid[k - 1] * (v - u) + grid[k + cols] * u)
    );
  };
}

// the terrain follows the camera in whole grid steps. keep only the nearby
// triangles on the card. the existing district has its own paving and water.
export function land(scene, { bounds, core, step }, height, picture, grass) {
  const [north, east, south, west] = bounds,
    side = 56;
  const geometry = new T.PlaneGeometry(1, 1, side, side);
  const map = new T.Texture(picture);
  map.colorSpace = T.SRGBColorSpace;
  map.flipY = false;
  map.needsUpdate = true;
  const material = new T.MeshStandardMaterial({ map, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.turf = { value: grass };
    shader.uniforms.districtBounds = { value: new T.Vector4(...core) };
    shader.vertexShader =
      "varying vec2 spot;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nspot = position.xz;");
    shader.fragmentShader =
      "varying vec2 spot; uniform sampler2D turf; uniform vec4 districtBounds;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
        if (all(greaterThan(spot, districtBounds.xy)) && all(lessThan(spot, districtBounds.zw))) discard;
        #include <map_fragment>
        float dry = smoothstep(-.03,.04,diffuseColor.g-diffuseColor.b);
        vec3 detail = texture2D(turf, spot / 11.5).rgb;
        float fade = 1. - smoothstep(85.,450.,length(vViewPosition));
        diffuseColor.rgb *= 1. + dry * fade * clamp(2.8 * (detail.g - .2), -.32, .4);
      `,
      );
  };
  const floor = new T.Mesh(geometry, material);
  floor.receiveShadow = true;
  scene.add(floor);
  let lastX, lastZ;
  function update(p) {
    const startX = (Math.floor(p.x / step) - side / 2) * step;
    const startZ = (Math.floor(p.z / step) + side / 2) * step;
    if (startX === lastX && startZ === lastZ) return;
    lastX = startX;
    lastZ = startZ;
    const { position, uv } = geometry.attributes;
    for (let i = 0; i <= side; i++) {
      const x = startX + i * step;
      for (let j = 0; j <= side; j++) {
        const z = startZ - j * step,
          k = i * (side + 1) + j;
        position.setXYZ(k, x, height(x, z) - 0.23, z);
        uv.setXY(k, (west - z) / (west - east), (x - north) / (south - north));
      }
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    position.needsUpdate = uv.needsUpdate = true;
  }
  return {
    update,
    hide: (hidden) => {
      floor.visible = !hidden;
    },
    dispose() {
      floor.removeFromParent();
      map.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
