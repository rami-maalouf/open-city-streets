// the ground between the mapped streets, buildings and parks.
//
// ground.webp holds two shares of each five metre square: trees in green, from the
// 2023 lidar flight, and railway gravel in red. see scene/massing.py. the trees
// also tell a leafy street of houses, with its lawns, from the paved core.
import { worldPoint } from "./lean.js";
import { variation } from "./street-finish.js";

// district bounds with the survey's 180 metre margin, x south and z west.
export const survey = { x: -3810, z: -3180, width: 4370, height: 5160 };

const point = `vec3 groundPoint = ${worldPoint};`;
const read = `
  vec2 groundAt = (groundPoint.xz - vec2(${survey.x}.,${survey.z}.)) / vec2(${survey.width}.,${survey.height}.);
  float patches = streetNoise(groundPoint.xz * .11);
  float mottle = streetNoise(groundPoint.xz * .42 + 7.);
  float leaf = smoothstep(.22,.62,texture2D(cover,groundAt).g + .3*(mottle-.5));
  // crowns hide the ground from the air. underneath, they only shade it.
  float above = leaf*smoothstep(15.,70.,cameraPosition.y);
  float under = 1.-.3*leaf;
  vec3 crown = vec3(.046,.074,.022) * (.5+1.15*mottle);
`;

// one mesh holds the sidewalks and, just under street level, everything else.
export function yards(shader, cover, turf) {
  Object.assign(shader.uniforms, { cover: { value: cover }, turf: { value: turf } });
  shader.fragmentShader = "uniform sampler2D cover;\nuniform sampler2D turf;\n" + shader.fragmentShader
    .replace("#include <normal_fragment_begin>", `${point}
    float loose = 0.;
    if (groundPoint.y < 0.) {
      ${read}
      // a lawn ends at a clear edge up close, and far away at a soft one.
      float leafy = textureLod(cover,groundAt,3.5).g*(.35+1.3*patches) + .05*(mottle-.5);
      float blur = mix(.012,.13,smoothstep(.1,3.,max(fwidth(groundPoint.x),fwidth(groundPoint.z))));
      float lawn = smoothstep(.22-blur,.22+blur,leafy);
      float gravel = smoothstep(.25,.6,texture2D(cover,groundAt).r);
      vec3 yard = mix(vec3(.125,.124,.123),vec3(.275,.262,.243),smoothstep(.3,.75,patches));
      yard *= clamp(dot(texture2D(map,vMapUv).rgb,vec3(1.1)),.72,1.3);
      vec3 blades = texture2D(turf,groundPoint.xz*.25).rgb;
      yard = mix(yard,blades*vec3(.34,.44,.19)*(.72+.56*patches),lawn);
      yard = mix(yard,vec3(.168,.152,.137)*(.8+.4*mottle)*(.55+1.8*blades.r),gravel);
      diffuseColor.rgb = mix(yard*under,crown,above);
      loose = max(max(lawn,gravel),above);
    }
    #include <normal_fragment_begin>`)
    // only paving has joints.
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
    normal = normalize(mix(normal,nonPerturbedNormal,loose));`);
}

export function parkland(shader, cover) {
  shader.uniforms.cover = { value: cover };
  shader.fragmentShader = "uniform sampler2D cover;\n" + variation + shader.fragmentShader.replace(
    "#include <normal_fragment_begin>",
    `${point}
    ${read}
    diffuseColor.rgb = mix(diffuseColor.rgb*(.8+.4*patches)*under,crown,above*.8);
    #include <normal_fragment_begin>`,
  );
}

// the regional image has eight metre pixels. below that, suggest crowns and
// roofs, and let them blend into their average before they can shimmer.
export function suburbs(shader) {
  shader.fragmentShader = variation + shader.fragmentShader.replace(
    "#include <map_fragment>",
    `#include <map_fragment>
    ${point}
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
