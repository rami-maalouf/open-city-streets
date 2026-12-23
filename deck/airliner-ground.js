// what the own aircraft takes away from everything below it: the sun inside its shadow, and a
// part of the sky close under the body and the wings. picture.js asks for it while it puts a
// frame together. only there the place of every roof, tree and wave is known, and the alpha of
// each pixel says how much of its light comes from the sun.
import { Color, Matrix4, Vector3, Vector4 } from "./three.js";

export const flyer = {
  // whether an aircraft is there, and the share of the sun in the light on open ground, for
  // each colour. the light of the sky stays in a shadow, so it is blue.
  flyerThere: { value: 0 },
  flyerSun: { value: new Color() },
  // from the screen into the frame of the aircraft, and on into its picture from the sun.
  flyerLens: { value: new Matrix4() },
  // from the screen to where the same place under the aircraft was in the last frame.
  flyerBack: { value: new Matrix4() },
  flyerShade: { value: null },
  flyerFrame: { value: new Float32Array(9) },
  flyerCentre: { value: new Vector3() },
  // how far the shadow reaches, in the measure of that picture.
  flyerFar: { value: 0 },
  // height of the axis of the body, its radius, half of its length.
  flyerBody: { value: new Vector3() },
  // half of the span, the middle of the wing, half of its chord, its height.
  flyerWing: { value: new Vector4() },
};
// from the world into the frame of the aircraft.
export const flyerFrom = new Matrix4();

export const beneath = `
  uniform float flyerThere;
  uniform vec3 flyerSun;
  uniform highp mat4 flyerLens, flyerBack;
  uniform highp sampler2D flyerShade;
  uniform highp mat3 flyerFrame;
  uniform vec3 flyerCentre, flyerBody;
  uniform vec4 flyerWing;
  float across(float at, float far) { return at / sqrt(at * at + far * far); }
  highp vec3 fromFlyer(highp vec3 spot) {
    highp vec4 at = flyerLens * vec4(spot * 2. - 1., 1.);
    return at.xyz / at.w;
  }
  // whether a place on the screen lies in the shadow or close below. the sky is too far away.
  bool beneathReaches(highp vec3 spot) {
    highp vec3 place = fromFlyer(spot), q = flyerFrame * (place - flyerCentre);
    return spot.z < 1. && (max(abs(q.x), abs(q.y)) < 1.05 && q.z < 1.
      || abs(place.y + 5.) < 9. && abs(place.x) < flyerWing.x + 12. && abs(place.z) < flyerBody.z + 12.);
  }
  // the share of the sun that is gone, and the share of the sky that is left.
  vec2 beneath(highp vec3 spot, float noise) {
    highp vec3 place = fromFlyer(spot), q = flyerFrame * (place - flyerCentre);
    vec2 left = vec2(0., 1.);
    if (max(abs(q.x), abs(q.y)) < 1. && q.z < 1.) {
      // the sun is a disc, so the edge widens by a hundredth of the way.
      float size = float(textureSize(flyerShade, 0).x), scale = length(flyerFrame[0]);
      float blur = clamp(-q.z / scale * .0047, .015, 8.) * scale * .5 * size, a = 6.2831853 * noise;
      vec2 seen = textureLod(flyerShade, q.xy * .5 + .5 + vec2(cos(a), sin(a)) * sqrt(fract(noise * 7.)) * blur / size, max(1., log2(blur))).rg;
      left.x = seen.g * step(q.z + .002, seen.r / max(seen.g, 1e-3) - 2.);
    }
    // the sky that a long round body and a flat wing hide.
    float high = flyerBody.x - place.y, up = flyerWing.w - place.y;
    if (high > 0. && high < 14. && abs(place.x) < flyerWing.x + 12.) {
      high = max(high, flyerBody.y);
      up = max(up, .3);
      float d2 = high * high + place.x * place.x, d = sqrt(d2);
      float hidden = flyerBody.y * high / d2 * .5 * (across(place.z + flyerBody.z, d) - across(place.z - flyerBody.z, d));
      hidden += .25 * (across(place.z - flyerWing.y + flyerWing.z, up) - across(place.z - flyerWing.y - flyerWing.z, up))
        * (across(place.x + flyerWing.x, up) - across(place.x - flyerWing.x, up));
      left.y = 1. - min(.9, hidden);
    }
    return left;
  }
  // how much a surface keeps of each colour. sunny is the share of its light that comes from
  // the sun, and a surface that does not know it says one. open is what a corner hides.
  vec3 keeps(float sunny, float open, vec2 left) {
    float most = max(dot(flyerSun, vec3(.3333)), .01);
    vec3 own = min(min(sunny, most) * flyerSun / most, .97);
    return own * (1. - left.x) + (1. - own) * (sunny < .999 ? open * left.y : 1.);
  }`;
