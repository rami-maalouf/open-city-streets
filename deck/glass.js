// glass towers mirror the sky they stand under, and the blocks across the street.
import { skyLight } from "./air.js";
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
  royalBank: [...cell(offices.royalBank), 0.5, [1, 0.64, 0.2]],
  brookfield: [...cell(offices.brookfield), 0.24, [0.9, 1, 1.04]],
};

export function mirrorSky(shader, name, air) {
  const [grid, opening, strength, tint] = coatings[name];
  // the numbers of a coating are uniforms, so that every glass wall shares one shader.
  Object.assign(shader.uniforms, air, {
    paneGrid: { value: grid },
    paneEdge: { value: opening },
    paneStrength: { value: strength },
    paneTint: { value: tint },
  });
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
    uniform sampler2D clouds;
    uniform vec3 sunDirection;
    uniform float daylight;
    uniform float twilight;
    uniform float overcast;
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
    }
    vec3 skyAlong(vec3 ray) {
      ${skyLight}
      if (overcast > 0.) {
        vec3 bank = mix(vec3(.05,.07,.12),vec3(.58,.65,.72),daylight);
        sky = mix(min(sky,vec3(1.)),bank*(.55+.45*horizon),.92*overcast);
      }
      return sky;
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
        float level = max(.08,length(ray.xz));
        // looking down into the glass from the air shows the city's far side,
        // paler with every kilometre. a low floor only sees its own street.
        float drop = max(.004,-ray.y);
        float blocked = smoothstep(.01,-.01,ray.y);
        float sunlit = 1.;
        #ifdef CITY_DAYLIGHT
          // look up the roofs one street away in the direction of the reflection.
          vec2 across = daylightPoint.xz + ray.xz/level*44.;
          float roofs = textureLod(daylightField,(across-daylightOrigin)/daylightSpan,0.).g;
          roofs *= .45+1.15*paneSeed(floor(across/21.)).x;
          float height = daylightPoint.y+44.*ray.y/level;
          blocked *= exp(-daylightPoint.y/drop*.0011);
          blocked = max(blocked,mapped*(1.-smoothstep(-2.,3.,height-roofs)));
          sunlit = sunReach;
        #endif
        vec3 open = skyAlong(normalize(vec3(ray.x,max(.02,ray.y),ray.z)));
        vec3 street = vec3(.115,.130,.150)*(.08+daylight)*(.8+.5*tilt.x) + twilight*vec3(.09,.045,.028);
        vec3 image = min(mix(open,street,blocked),vec3(14.));
        float graze = pow(1.-clamp(dot(face,view),0.,1.),5.);
        reflectedLight.indirectSpecular += image * paneTint * glazing * mix(paneStrength,1.,graze);
      }`);
}
