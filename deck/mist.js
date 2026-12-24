// the cloud between the eye and the near things, while you fly through it.
//
// the layers of clouds.js and flight-clouds.js begin behind the own aircraft, because they are
// drawn as one sheet. this closes the gap in front of them: the cloud takes the tail, then the
// wings, and wisps pass between the eye and the cabin. picture.js asks for it while it puts a
// frame together, because only there everything has its place. outside of a cloud it costs nothing.
import { Vector2, Vector3 } from "./three.js";
import { cloudDepth, light } from "./air.js";
import { cloudForm } from "./clouds.js";
import { mobile } from "./mobile.js";
import { cloudBase, cloudTop } from "./weather.js";

// the layer of a fair day leaves this much room around the eye.
export const room = 150;

export const mist = {
  // how far the near cloud reaches, in metres. nought when there is none.
  mistFar: { value: 0 },
  // the foot and the top of the layer that is near.
  mistBand: { value: new Vector2() },
  mistEye: { value: new Vector3() },
  // the deck of a rainy day: its field, how far that has drifted, and how thick it is.
  mistField: { value: null },
  mistDrift: { value: new Vector2() },
  mistThick: { value: 0 },
  // the lamps that light the drops around them: place and strength, and their colour.
  mistLamps: { value: new Float32Array(16) },
  mistTints: { value: new Float32Array(12) },
};
// the room that the deck of a rainy day leaves. flight-clouds.js says it.
export const deck = { room: 0 };

// says whether there is any.
export function findMist(camera) {
  const eye = mist.mistEye.value.setFromMatrixPosition(camera.matrixWorld);
  const base = light.cloudHigh.value, fair = light.cloudAmount.value > 0 && light.overcast.value < 0.9;
  mist.mistFar.value = 0;
  for (const [there, low, high, far] of [[mist.mistThick.value > 0, cloudBase, cloudTop, deck.room], [fair, base, base + cloudDepth, room]]) {
    if (mist.mistFar.value || !there || eye.y < low - far || eye.y > high + far) continue;
    mist.mistFar.value = far;
    mist.mistBand.value.set(low, high);
  }
  return mist.mistFar.value > 0;
}

const steps = mobile ? 6 : 9;
export const mistTo = `
  uniform float mistFar, mistThick;
  uniform highp vec3 mistEye;
  uniform highp vec2 mistDrift, mistBand;
  uniform highp sampler3D mistField;
  uniform highp vec4 mistLamps[4];
  uniform vec3 mistTints[4];
  ${cloudForm}
  // the light of a small part of the cloud, and how much of a view it takes away in one metre.
  vec4 mistAt(highp vec3 p, float ahead) {
    // wisps of a few metres show how fast you are.
    float wisp = .3 + 1.4 * textureLod(cloudShape, p.xz / 260. + p.y * vec2(.0031, .0047), 1.).g;
    highp float low = (p.y - ${cloudBase}.) / ${cloudTop - cloudBase}.;
    if (mistThick > 0. && low > 0. && low < 1.) {
      vec2 part = textureLod(mistField, vec3(p.xz / 1600. + mistDrift, low), 0.).rg;
      float bright = .76 * part.g + .24 * low;
      return vec4(cloudShade * (.6 + .4 * bright) + cloudSun * bright, part.r * mistThick * wisp);
    }
    highp float high = p.y - cloudHigh;
    if (cloudAmount <= 0. || high < 0. || high > ${cloudDepth}.) return vec4(0.);
    highp vec2 q = p.xz + cloudDrift;
    float h = high / ${cloudDepth}., gathered = cloudGathered(p.xz), body = cloudBody(q, h, 0., gathered);
    if (body <= 0.) return vec4(0.);
    return vec4(cloudLight(q, h, 0., gathered, ahead), .03 * wisp * cloudThick(body, q, high, 0.) * (1. - smoothstep(.4, .9, overcast)));
  }
  // whether the way to a place comes into the layer before the mist ends.
  bool mistReaches(highp vec3 place) {
    highp float rise = normalize(place - mistEye).y * mistFar;
    return mistEye.y + max(rise, 0.) > mistBand.x && mistEye.y + min(rise, 0.) < mistBand.y;
  }
  // the cloud between the eye and five places around one pixel: its light, and in alpha what is
  // left of the view behind it. the cabin around the eye stays clear.
  void mistTo(highp vec3 places[5], float noise, out vec4 seen[5]) {
    highp vec3 ray = normalize(places[0] - mistEye);
    float ahead = cloudAhead(dot(ray, sun)), stride = mistFar / ${steps}., left = 1.;
    vec3 sum = vec3(0.);
    for (int k = 0; k < 5; k++) seen[k] = vec4(0., 0., 0., 1.);
    for (int i = 0; i < ${steps}; i++) {
      vec4 part = mistAt(mistEye + ray * (float(i) + noise) * stride, ahead);
      float gone = 1. - exp(-part.a * stride);
      sum += left * gone * part.rgb;
      left *= 1. - gone;
      for (int k = 0; k < 5; k++) seen[k] = mix(seen[k], vec4(sum, left), clamp((length(places[k] - mistEye) - 3.) / stride - float(i), 0., 1.));
    }
    // a lamp shines on every drop between here and there. the way of a ray past it is an arc.
    float far = min(length(places[0] - mistEye), mistFar), thick = -log(max(seen[0].a, .001)) / far;
    vec3 glow = vec3(0.);
    for (int i = 0; i < 4; i++) {
      if (mistLamps[i].w <= 0.) continue;
      highp vec3 way = mistLamps[i].xyz - mistEye;
      float along = dot(way, ray), off = sqrt(max(dot(way, way) - along * along, 0.) + .06);
      glow += mistTints[i] * mistLamps[i].w * (atan((far - along) / off) + atan(along / off)) / off * exp(-thick * (max(along, 0.) + off));
    }
    for (int k = 0; k < 5; k++) seen[k].rgb += glow * thick;
  }`;
