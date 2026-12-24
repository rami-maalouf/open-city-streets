// glass towers mirror the sky they stand under, and the blocks across the street.
import { light } from "./air.js";
import { offices } from "./skyline.js";

// window grid per texture tile, the glazed part of one cell as fractions of it,
// how much light a pane returns head-on and the colour of its coating.
const cell = (style) => [
  [8, 8], [style.side / 16, 1 - style.side / 16, style.top / 24, style.end / 24],
];
const pane = (side, head) => [[16, 9], [side / 64, 62 / 64, head / 96, 94 / 96]];
const coatings = {
  facade: [...pane(5, 14), 0.24, [0.86, 1, 1.06]],
  slate: [...pane(5, 14), 0.28, [0.88, 0.98, 1.06]],
  sand: [...pane(11, 14), 0.13, [1, 1, 1]],
  balcony: [...pane(5, 23), 0.17, [0.92, 1, 1.03]],
  tdCentre: [...cell(offices.tdCentre), 0.07, [1, 0.95, 0.88]],
  commerceWest: [...cell(offices.commerceWest), 0.3, [0.96, 1, 1.04]],
  firstCanadian: [...cell(offices.firstCanadian), 0.13, [1, 1, 1]],
  scotiaPlaza: [...cell(offices.scotiaPlaza), 0.13, [1, 0.8, 0.74]],
  royalBank: [...cell(offices.royalBank), 0.6, [1, 0.88, 0.66]],
  brookfield: [...cell(offices.brookfield), 0.24, [0.9, 1, 1.04]],
};

// the sky and the blocks across the street, as a pane at this place shows them. detail
// is one near the player, and none where a pixel holds a whole house of that image.
export const mirror = `
  float blockSeed(vec2 p) {
    vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
    v += dot(v,v.yzx+33.33);
    return fract((v.x+v.y)*v.z);
  }
  vec3 cityMirror(vec3 from, vec3 ray, float tilt, float detail) {
    float level = max(.08,length(ray.xz));
    // looking down into the glass from the air shows the city's far side,
    // paler with every kilometre. a low floor only sees its own street.
    float drop = max(.004,-ray.y);
    float blocked = 1. - smoothstep(-.01, .01, ray.y);
    // look up the roofs one street away in the direction of the reflection.
    vec2 across = from.xz + ray.xz/level*44.;
    float roofs = roofsAt(across) * (.45+1.15*blockSeed(floor(across/21.)));
    float height = from.y+44.*ray.y/level;
    blocked *= exp(-from.y/drop*.0011);
    blocked = max(blocked,reachMapped(from.xz)*(1.-smoothstep(-2.,3.,height-roofs)));
    vec3 upward = normalize(vec3(ray.x,max(.02,ray.y),ray.z));
    vec3 open = skyLight(upward,.05);
    // a pane that stands just right shows the sun itself.
    float disc = smoothstep(.9988,.9997,dot(upward,sun));
    if (disc > 0.) open += sunlight * disc * 40. * sunReach(from + ray*5.);
    // pale and dark houses over there, with rows of windows above their shops.
    float house = .5+.95*blockSeed(floor(across/6.5)+5.);
    house *= mix(1.,.5,step(3.8,height)*step(.42,fract(height/3.3))*step(.45,fract((across.x-across.y)*.31)));
    house *= mix(.45,1.,step(3.4,abs(height-.4)));
    return min(mix(open,streetLight*(1.05+.6*tilt)*mix(1.,house,detail),blocked),vec3(14.));
  }
`;

export function mirrorSky(shader, name) {
  // a wall without a coating has no pane that mirrors.
  const [grid, opening, strength, tint] = coatings[name] ?? [[1, 1], [0, 0, 0, 0], 0, [1, 1, 1]];
  // the numbers of a coating are uniforms, so that every glass wall shares one shader.
  Object.assign(shader.uniforms, light, {
    paneGrid: { value: grid },
    paneEdge: { value: opening },
    paneStrength: { value: strength },
    paneTint: { value: tint },
  });
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
    #include <light>
    ${mirror}
    uniform vec2 paneGrid;
    uniform vec4 paneEdge;
    uniform float paneStrength;
    uniform vec3 paneTint;
    vec3 paneSeed(vec2 p) {
      vec3 v = fract(p.xyx * vec3(.1031,.1030,.0973));
      v += dot(v,v.yzx+33.33);
      return fract((v.xxy+v.yzz)*v.zyx);
    }
    // share of one pixel inside a strip, down to the plain average far away.
    float glazedShare(float p, float a, float b, float pixel) {
      float sharp = clamp((p-a)/pixel+.5,0.,1.) - clamp((p-b)/pixel+.5,0.,1.);
      return mix(sharp, b-a, smoothstep(.35,.9,pixel));
    }`)
    .replace("#include <map_fragment>", `
      vec2 paneAt = vMapUv * paneGrid;
      vec2 panePixel = max(fwidth(paneAt),vec2(.0001));
      float glazing = glazedShare(fract(paneAt.x),paneEdge.x,paneEdge.y,panePixel.x)
        * glazedShare(fract(paneAt.y),paneEdge.z,paneEdge.w,panePixel.y);
      #include <map_fragment>
      // most of what a pane shows is its reflection. calm the blinds behind it.
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.030,.048,.060),glazing*.5);`)
    .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
      if (glazing > .002) {
        vec3 view = inverseTransformDirection(geometryViewDir,viewMatrix);
        vec3 face = inverseTransformDirection(geometryNormal,viewMatrix);
        // no two panes hang quite true. fade that out before it can shimmer.
        float near = 1.-smoothstep(.12,.55,max(panePixel.x,panePixel.y));
        vec3 tilt = paneSeed(floor(paneAt)+17.)-.5;
        vec3 ray = reflect(-view,normalize(face+tilt*.03*near));
        vec3 image = cityMirror(cameraPosition - vViewPosition*mat3(viewMatrix), ray, tilt.x, near);
        float graze = pow(1.-clamp(dot(face,view),0.,1.),5.);
        reflectedLight.indirectSpecular += image * paneTint * glazing * mix(paneStrength,1.,graze);
      }`);
}
