import * as T from "./three.js";

// the traffic mesh is a single draw when parked. the first uv component
// marks painted panels (1), front lamps (-1) and rear lamps (-2). the
// second identifies the static shell (0) or one of four rolling wheels.
export function splitWheels(source) {
  const { geometry } = source;
  const { radius, axles, track, plate } = source.parent.getObjectByName("Chassis").userData;
  const { uv } = geometry.attributes;
  const buckets = Array.from({ length: 7 }, () => []);
  const ids = geometry.index.array;
  for (let i = 0; i < ids.length; i += 3) {
    const vertex = ids[i];
    const finish = uv.getX(vertex);
    const part = finish < 0 ? 4 - finish : Math.round(uv.getY(vertex) * 4);
    buckets[part].push(vertex, ids[i + 1], ids[i + 2]);
  }
  function indexed(indices) {
    const piece = new T.BufferGeometry().setIndex(indices);
    for (const [name, attribute] of Object.entries(geometry.attributes)) piece.setAttribute(name, attribute);
    return piece;
  }
  const [body, rl, rr, fl, fr, front, rear] = buckets;
  return {
    radius,
    axles,
    track,
    plate,
    parts: [indexed(body), indexed(rl.concat(rr)), indexed(fl.concat(fr))],
    front: indexed(front),
    rear: indexed(rear),
  };
}

// the moving and parked fleets use the same paint mask. keep vertex
// shading on the enamel and protect glass, chrome and rubber from both
// material colour and per-instance colour.
export function trafficPaint(car) {
  const paint = car.material.clone();
  paint.envMapIntensity = 1.52;
  paint.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying float enamel;\n" +
      shader.vertexShader.replace(
        "#include <color_vertex>",
        `#include <color_vertex>
      enamel = step(.5, uv.x);
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb = mix(color.rgb, vColor.rgb, enamel);
      #endif`,
      );
    shader.fragmentShader =
      "varying float enamel;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          "diffuseColor.rgb = mix(vec3(1.),diffuseColor.rgb,enamel) * vColor.rgb;",
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
        // the glazing has a cool vertex tint. leave rubber and trim matte.
        float glazing = (1. - enamel) * smoothstep(.018,.04,vColor.b - vColor.r);
        roughnessFactor = mix(roughnessFactor,.24,enamel);
        roughnessFactor = mix(roughnessFactor,.115,glazing);`,
        )
        .replace(
          "#include <lights_fragment_maps>",
          `#include <lights_fragment_maps>
        radiance *= 1. + .48 * enamel + 1.72 * glazing;`,
        );
  };
  return paint;
}
