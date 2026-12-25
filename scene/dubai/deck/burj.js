import { lineCode } from "./street-look.js";

// the skin of the burj khalifa: silver glass behind upright fins of polished steel, one at every joint of the glass. the
// fins stand out, so a wall that turns away from the eye becomes all steel. dark machine floors cut the tower six times.
// uv counts sixteen metres: along the wall, and up from the last setback, where the lights of the night stand.
export const burjGlass = {
  metalness: 0.78,
  roughness: 0.13,
  envMapIntensity: 1.5,
  onBeforeCompile(shader) {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 finAt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nfinAt = vec3(uv * 16., (modelMatrix * vec4(position, 1.)).y);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 finAt;
        ${lineCode}
        const float machines[6] = float[6](70., 158., 276., 404., 500., 564.);
        float dice(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 437.58); }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec2 px = fwidth(finAt.xz) + 1e-4, pane = floor(finAt.xz / vec2(1.4, 3.2));
        vec3 eye = normalize(vViewPosition), side = normalize(cross(normal, viewMatrix[1].xyz));
        float lean = dot(eye, side) / max(dot(eye, normal), .04), flank = min(.34 * abs(lean), 1.22);
        float way = -sign(lean * dot(side, dFdx(vViewPosition) * dFdx(finAt.x) + dFdy(vViewPosition) * dFdy(finAt.x)));
        float fins = stripes(finAt.x + .09 + max(way, 0.) * flank, 1.4, .18 + flank, px.x), sills = stripes(finAt.z, 3.2, .95, px.y);
        float machine = 0.;
        for (int i = 0; i < 6; i++) machine += cover(4.5 - abs(finAt.z - machines[i]), 9., px.y);
        // no two panes stand quite alike, so the sky breaks from one to the next.
        normal = normalize(normal + side * (dice(pane) - .5) * .03 * (1. - smoothstep(.3, 1., px.x)));
        normal = normalize(mix(normal, side * sign(lean), .8 * fins * flank / (flank + .18)));
        diffuseColor.rgb = mix(mix(mix(vec3(.36, .45, .5), vec3(.46, .5, .52), sills), vec3(.035), machine), vec3(.74, .76, .76), fins);
        roughnessFactor = mix(mix(mix(roughnessFactor, .3, sills), .8, machine), .36, fins);
        metalnessFactor = mix(metalnessFactor * (1. - machine), .5, fins);
        totalEmissiveRadiance += lamplight * vec3(1., .84, .58) * (fins * (.05 + .6 * exp(-finAt.y / 11.)) + .5 * smoothstep(690., 740., finAt.z));`);
  },
};
