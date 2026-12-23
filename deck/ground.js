// the ground between the mapped streets, buildings and parks.
//
// ground.webp holds two shares of each five metre square: trees in green, from the
// 2023 lidar flight, and railway gravel in red. see scene/massing.py. the trees
// also tell a leafy street of houses, with its lawns, from the paved core.
import { cellHere, nowhere } from "./held-cells.js";
import { worldPoint } from "./lean.js";
import { variation } from "./street-finish.js";

// district bounds with the survey's 180 metre margin, x south and z west.
export const survey = { x: -8080, z: -3180, width: 8640, height: 5160 };

const point = `vec3 groundPoint = ${worldPoint};`;
const read = `
  vec2 groundAt = (groundPoint.xz - vec2(${survey.x}.,${survey.z}.)) / vec2(${survey.width}.,${survey.height}.);
  float patches = streetNoise(groundPoint.xz * .11);
  float mottle = streetNoise(groundPoint.xz * .42 + 7.);
  float leaf = smoothstep(.22,.62,texture2D(groundCover,groundAt).g + .3*(mottle-.5));
  // crowns hide the ground from the air. underneath, they only shade it.
  float above = leaf*smoothstep(15.,70.,cameraPosition.y);
  float under = 1.-.3*leaf;
  vec3 crown = vec3(.046,.074,.022) * (.5+1.15*mottle);
`;

export const yards = (cover, turf) => ({
  uniforms: { groundCover: { value: cover }, turf: { value: turf } },
  code: `
  uniform sampler2D groundCover, turf;
  ${variation}
  Look yardAt(vec3 groundPoint) {
    ${read}
    // a lawn ends at a clear edge up close, and far away at a soft one.
    float leafy = textureLod(groundCover,groundAt,3.5).g*(.35+1.3*patches) + .05*(mottle-.5);
    float pixel = max(fwidth(groundPoint.x),fwidth(groundPoint.z));
    float blur = mix(.012,.13,smoothstep(.1,3.,pixel));
    float lawn = smoothstep(.22-blur,.22+blur,leafy);
    float gravel = smoothstep(.25,.6,texture2D(groundCover,groundAt).r);
    vec3 grain = scan(WORN, groundPoint.xz/1.7);
    vec3 yard = mix(vec3(.125,.124,.123),vec3(.275,.262,.243),smoothstep(.3,.75,patches));
    yard *= clamp(grain.b*grain.b*4.,.72,1.3);
    vec3 blades = texture2D(turf,groundPoint.xz*.25).rgb;
    yard = mix(yard,blades*vec3(.34,.44,.19)*(.72+.56*patches),lawn);
    yard = mix(yard,vec3(.168,.152,.137)*(.8+.4*mottle)*(.55+1.8*blades.r),gravel);
    float firm = (1.-max(max(lawn,gravel),above))*(1.-smoothstep(.05,.16,pixel));
    return Look(mix(yard*under,crown,above),.9,0.,(grain.rg*2.-1.)*firm);
  }`,
});

export function parkland(shader, cover) {
  shader.uniforms.groundCover = { value: cover };
  shader.fragmentShader = "uniform sampler2D groundCover;\n" + variation + shader.fragmentShader.replace(
    "#include <normal_fragment_begin>",
    `${point}
    ${read}
    diffuseColor.rgb = mix(diffuseColor.rgb*(.8+.4*patches)*under,crown,above*.8);
    #include <normal_fragment_begin>`,
  );
}

// the regional image has eight metre pixels. below that, suggest crowns and
// roofs, and let them blend into their average before they can shimmer. the land is open where
// the real streets lie, see deck/held-cells.js.
export function suburbs(shader, held = nowhere) {
  Object.assign(shader.uniforms, held);
  shader.fragmentShader = variation + cellHere + shader.fragmentShader.replace(
    "#include <map_fragment>",
    `#include <map_fragment>
    ${point}
    if (cellHere(groundPoint.xz, 0.)) discard;
    // each octave fades as its patches approach the size of a pixel.
    float pixel = max(fwidth(groundPoint.x),fwidth(groundPoint.z));
    vec3 fade = 1.-smoothstep(vec3(4.,14.,60.),vec3(13.,48.,190.),vec3(pixel));
    vec3 swing = vec3(streetNoise(groundPoint.xz*.077),streetNoise(groundPoint.xz*.021),streetNoise(groundPoint.xz*.0053))-.5;
    float built = .5 + dot(swing*fade,vec3(1.05,1.,.9));
    float roof = fade.x*smoothstep(.70,.82,streetNoise(groundPoint.xz*.13+31.))*smoothstep(.4,.6,built);
    vec3 land = mix(vec3(.045,.068,.028),vec3(.185,.172,.158),smoothstep(.28,.72,built));
    // keep the roads, parks and yards that the map does record.
    diffuseColor.rgb = mix(diffuseColor.rgb,land,.72) + roof*vec3(.12,.10,.09);`,
  );
}
