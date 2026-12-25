// the last steps between the light of the scene and the screen.
//
// the scene draws linear light into a target with fewer pixels than the screen. each
// frame looks between the samples of the frame before it, and the frames add up to one
// calm and sharp picture. `arrange` does the work of one sample once, so that `add`, which has
// to fill every pixel of the screen, has little to do. `shrink` and `soften` find everything
// that needs few pixels: the dark corners, the glow of bright things and what the eye is used
// to. `finish` sets the exposure and turns light into colours.
import * as T from "./three.js";
import { light } from "./air.js";
import { beneath, flyer, flyerFrom } from "./airliner-ground.js";
import { cloudRays } from "./clouds.js";
import { mobile } from "./mobile.js";
import { findMist, mist, mistTo } from "./mist.js";
import { across, capacity, down, follow, most, moving, nobody, rows, shade, spread } from "./motion.js";

// the scene has this share of the width and height of the screen. every picture looks at
// another point between its samples, and `rounds` of them fill the gaps.
const share = mobile ? 0.7 : 0.62, rounds = 16;
// an eye needs about this many seconds for most of the way into the light and into the dark.
const blinded = 0.25, opened = 0.8;

// light of any strength between nought and one, so that one very bright sample cannot
// outweigh its neighbours. the history keeps its root, which fits ten bits without steps.
const squeeze = `
  float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
  float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;

// the boxes that a place on the screen may show, and what the picture knows of each: see motion.js. place is where a
// sample is on the screen and in the depth, and w is one part of its distance in metres.
const boxes = `
  uniform highp sampler2D rides;
  uniform highp usampler2D tileRiders;
  // the nearest box, which is mostly the own car, fills much of the screen. plain numbers cost less than a texture.
  uniform int nearest;
  uniform highp vec4 nearestRides[${rows}];
  uvec4 ridersAt(highp vec2 at, int table) {
    return texelFetch(tileRiders, clamp(ivec2(at * vec2(${across}., ${down}.)), ivec2(0), ivec2(${across - 1}, ${down - 1})) + ivec2(0, table * ${down}), 0);
  }
  highp vec3 ride(int row, int from, highp vec4 place) {
    if (row == nearest) return vec3(dot(nearestRides[from], place), dot(nearestRides[from + 1], place), dot(nearestRides[from + 2], place));
    return vec3(dot(texelFetch(rides, ivec2(from, row), 0), place), dot(texelFetch(rides, ivec2(from + 1, row), 0), place), dot(texelFetch(rides, ivec2(from + 2, row), 0), place));
  }
  bool listed(uint rider) { return rider < ${nobody}u; }
  bool within(highp vec3 at) { at = abs(at); return max(at.x, max(at.y, at.z)) < 1.; }
  // the road around a car, which it makes dark.
  bool darkens(highp vec3 at, uint rider) { return (rider & 1u) > 0u && all(lessThan(vec3(abs(at.x), at.y, abs(at.z)), vec3(${shade.map((v) => v.toFixed(2))}))); }`;
// the corners of the boxes for a flight: the column of the shadow, the ground below, or the eye.
const aloftVertex = `
  uniform bool whole;
  uniform highp vec3 mistEye;
  uniform highp mat4 lens, flyerHome;
  uniform highp mat3 flyerFrame;
  uniform float flyerFar;
  uniform vec3 flyerCentre, flyerBody;
  uniform vec4 flyerWing;
  void main() {
    highp vec3 place = gl_InstanceID == 0
      ? inverse(flyerFrame) * vec3(1.05 * position.xy, position.z > 0. ? 1. : -flyerFar) + flyerCentre
      : vec3(position.x * (flyerWing.x + 12.), 9. * position.y - 5., position.z * (flyerBody.z + 12.));
    gl_Position = lens * (whole ? vec4(mistEye + position, 1.) : flyerHome * vec4(place, 1.));
    // nothing of a box is too near or too far.
    gl_Position.z = 0.;
  }`;
const samples = `
  // the tamed light of a sample. alpha: how far its neighbours are from it.
  layout(location = 0) out vec4 sampled;
  // the way from here to its place in the last picture.
  layout(location = 1) out highp vec2 way;
  uniform sampler2D light, corners, bright;
  uniform highp sampler2D depth, depthBefore;
  uniform highp vec4 frame;
  // how the samples of the last picture were shifted, and the nearest and the farthest that the lens sees.
  uniform highp vec2 shiftBefore, ends;
  // how many pictures ago the copy was made.
  uniform highp float age;
  uniform highp mat4 back, copied, unlens;
  ${boxes}
  #ifdef ALOFT
  #include <common>
  #include <light>
  uniform bool whole;
  ${beneath}
  ${mistTo}
  const ivec2 around[5] = ivec2[5](ivec2(0), ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
  #endif
  ${squeeze}
  // alpha holds the share of the light that a dark corner cannot take away.
  vec3 tame(vec4 c, float open) {
    float left = min(mix(open, 1., c.a), 1.);
    c.rgb = min(c.rgb, 400.);
    return c.rgb * (left / (1. + left * peak(c.rgb)));
  }
  float apart(vec3 a, vec3 b) { return peak(abs(a - b)); }
  // how well the last picture fits a thing that came from there: the difference to its distance, as a part of that.
  highp float misfit(highp vec3 from, highp float w) {
    ivec2 corner = ivec2(floor(from.xy / from.z * frame.xy + shiftBefore - .5));
    highp float least = 9.;
    for (int i = 0; i < 4 && from.z > 0.; i++) {
      highp float z = texelFetch(depthBefore, corner + ivec2(i & 1, i >> 1), 0).r;
      least = min(least, abs(((1. - z) / ends.x + z / ends.y) * from.z / w - 1.));
    }
    return least;
  }
  // how much light the copy leaves to a place of the street. where it shows something nearer, such as the dark underside
  // of a car that has gone on since, look around that.
  vec2 leftAt(vec2 at, highp float away) {
    highp float least = away * (.985 - .0006 * min(away, 200.));
    if (textureLod(bright, at, 0.).a > least) return textureLod(corners, at, 0.).rg;
    vec3 sum = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec2 p = at + (vec2(i & 1, i >> 1) * 3. - 1.5) / vec2(textureSize(bright, 0));
      sum += step(least, textureLod(bright, p, 0.).a) * vec3(textureLod(corners, p, 0.).rg, 1.);
    }
    return sum.z > 0. ? sum.xy / sum.z : vec2(1.);
  }
  #define beside(map, x, y) textureLodOffset(map, here, 0., ivec2(x, y))
  void main() {
    highp vec2 texel = 1. / frame.xy, here = gl_FragCoord.xy * texel;
    #ifdef ALOFT
    ivec2 mid = ivec2(gl_FragCoord.xy), edge = ivec2(frame.xy) - 1;
    highp float depths[5];
    depths[0] = texelFetch(depth, mid, 0).r;
    // the shadow of the own aircraft, whose skin knows its shade already and says so with an
    // alpha of two. the plain pass has done every other pixel.
    bool shaded = flyerThere > 0. && beneathReaches(vec3(here - frame.zw * texel, depths[0])), misty = false;
    if (!shaded && !whole) discard;
    highp float near = depths[0];
    vec2 to = vec2(0.);
    for (int i = 1; i < 5; i++) {
      depths[i] = texelFetch(depth, clamp(mid + around[i], ivec2(0), edge), 0).r;
      if (depths[i] < near) { near = depths[i]; to = vec2(around[i]); }
    }
    #else
    // follow the nearest thing around the sample, so that its edge moves with it.
    highp float near = beside(depth, 0, 0).r, z;
    vec2 to = vec2(0.);
    if ((z = beside(depth, 1, 0).r) < near) { near = z; to = vec2(1., 0.); }
    if ((z = beside(depth, -1, 0).r) < near) { near = z; to = vec2(-1., 0.); }
    if ((z = beside(depth, 0, 1).r) < near) { near = z; to = vec2(0., 1.); }
    if ((z = beside(depth, 0, -1).r) < near) { near = z; to = vec2(0., -1.); }
    #endif
    highp vec4 place = vec4(here + (to - frame.zw) * texel, near, 1.);
    highp vec3 was = (back * place).xyw, small = (copied * place).xyw, moved;
    highp float w = (unlens * place).w;
    uvec4 riders = ridersAt(here, 0);
    // the box that it moves with, and whether that or the road here is dark because of a car.
    int on = -1;
    bool dark = false, car = false;
    highp float fit = 0.;
    for (int i = 0; i < ${most} && listed(riders[i]); i++) {
      int row = int(riders[i] >> 1);
      highp vec3 at = ride(row, 0, place) / w;
      bool mine = within(at);
      // the darkness that a car makes on the road goes with the car.
      if (!mine && (dark || !darkens(at, riders[i]))) continue;
      highp vec3 rode = ride(row, 3, place);
      if (mine) {
        // a box also holds pieces of other things, such as of a car that touches this one or of somebody who lies on the
        // road. a place moves with the thing that the last picture shows where it came from. on a side that slides along
        // itself many ways look right, and then it is the car whose box ends near this place. from the own seat all is
        // the own car, but the wheel turns before the eye.
        bool body = (riders[i] & 1u) > 0u;
        highp float off = w < .5 ? misfit(rode, w) : 0., other = off - (body ? .02 * max(abs(at.x), max(abs(at.y), abs(at.z))) : 0.);
        if (on >= 0 && other >= fit) continue;
        fit = other;
        was = rode;
        on = row;
        car = body && w < .5;
      }
      moved = rode;
      dark = true;
    }
    // or it stands on the street, such as a car in a queue.
    if (on >= 0 && fit > 0. && was.z > 0.) {
      highp vec3 stood = (back * place).xyw;
      if (misfit(stood, w) < fit) {
        was = stood;
        on = -1;
        car = false;
      }
    }
    // where a thing that moves has stood before it in the last picture, that picture shows the thing and not this
    // place. what moves with a box trusts only the same box, and a step of less than a sample hides nothing.
    highp vec2 then = was.xy / was.z;
    riders = was.z > 0. ? ridersAt(then, 1) : uvec4(${nobody}u);
    if (listed(riders.x) && (int(riders.x >> 1) != on || listed(riders.y))) {
      ivec2 corner = ivec2(floor(then * frame.xy + shiftBefore - .5));
      highp float z = 1.;
      // a step wider than the four samples around it, because the filter of the past reads that far.
      for (int i = 0; i < 4; i++) z = min(z, texelFetch(depthBefore, corner + ivec2(i & 1, i >> 1) * 3 - 1, 0).r);
      // one part of its distance, as w is.
      highp float close = (1. - z) / ends.x + z / ends.y;
      if (close * was.z > 1.03 * w) {
        highp vec4 before = vec4(then, z, 1.);
        bool hidden = on >= 0;
        for (int i = 0; i < ${most} && listed(riders[i]); i++) {
          int row = int(riders[i] >> 1);
          if (!within(ride(row, 6, before) / close)) continue;
          highp vec3 gone = ride(row, 3, vec4(place.xy, z, 1.));
          hidden = row != on && length((gone.xy / gone.z - then) * frame.xy) > 1.;
          if (row == on || on < 0) break;
        }
        if (hidden) was.z = 0.;
      }
    }
    // what the street makes dark stands where the street is, and what a car makes dark goes with the car. the copy that
    // knows both may be one picture older than the last one.
    float open = small.z > 0. && on < 0 ? leftAt(small.xy / small.z, small.z / w).r : 1.;
    if (dark && moved.z > 0.) {
      vec2 there = place.xy + age * (moved.xy / moved.z - place.xy);
      open = max(open + (on < 0 ? leftAt(there, (1. + age * (moved.z - 1.)) / w) : textureLod(corners, there, 0.).rg).g - 1., 0.);
    }
    #ifdef ALOFT
    float jitter = grain(gl_FragCoord.xy), brightest = 0., darkest = 1.;
    highp vec3 places[5];
    vec4 veil[5];
    if (mistFar > 0.) {
      for (int i = 0; i < 5; i++) {
        ivec2 p = clamp(mid + around[i], ivec2(0), edge);
        highp vec4 at = unlens * vec4((vec2(p) + .5 - frame.zw) * texel, depths[i], 1.);
        places[i] = at.xyz / at.w;
        if (i == 0 && !(misty = mistReaches(places[0]))) break;
      }
      if (misty) mistTo(places, jitter, veil);
    }
    vec3 c = vec3(0.);
    float most = 0.;
    for (int i = 0; i < 5; i++) {
      ivec2 p = clamp(mid + around[i], ivec2(0), edge);
      vec4 s = texelFetch(light, p, 0);
      vec3 kept = vec3(min(mix(open, 1., s.a), 1.));
      if (shaded && s.a < 1.5) {
        vec2 left = beneath(vec3((vec2(p) + .5 - frame.zw) * texel, depths[i]), jitter + float(i) * .2);
        kept = keeps(clamp(s.a, 0., 1.), open, left);
        darkest = min(darkest, left.x);
        brightest = max(brightest, left.x);
      }
      vec3 rgb = min(s.rgb, 400.) * kept;
      if (misty) rgb = rgb * veil[i].a + veil[i].rgb;
      vec3 tamed = rgb / (1. + peak(rgb));
      if (i == 0) c = tamed;
      else most = max(most, apart(c, tamed));
    }
    // the edge of the shadow moves with the aircraft.
    if (on < 0 && brightest - darkest > .1) was = (flyerBack * place).xyw;
    way = was.z > 0. ? was.xy / was.z - place.xy : vec2(9.);
    #else
    way = was.z > 0. ? was.xy / was.z - place.xy : vec2(9.);
    vec3 c = tame(beside(light, 0, 0), open);
    float most = max(max(apart(c, tame(beside(light, 1, 0), open)), apart(c, tame(beside(light, -1, 0), open))),
      max(apart(c, tame(beside(light, 0, 1), open)), apart(c, tame(beside(light, 0, -1), open))));
    // in some pictures a thin letter falls between the samples. a car does not bend, so what the past knows of the
    // letter is right, as long as something as bright stands a little further away.
    if (car) {
      #define further(x, y) most = max(most, apart(c, tame(beside(light, x, y), open)))
      further(2, 0); further(-2, 0); further(0, 2); further(0, -2);
    }
    #endif
    sampled = vec4(c, sqrt(most));
  }`;

const gather = `
  uniform sampler2D sampled, past;
  uniform highp sampler2D way;
  uniform highp vec4 frame;
  uniform highp vec2 size;
  uniform float turn;
  // how many frames count, and how far the past may differ from now.
  const float memory = 7., slack = .8;
  ${squeeze}
  // the last picture through a sharp filter, so that moving it does not blur it.
  vec4 remember(highp vec2 uv) {
    highp vec2 p = uv * size - .5, c = floor(p);
    vec2 f = p - c, g = 1. - f, h = .5 * f * g, a = -h * g, b = -h * f, m = 1. + h;
    highp vec2 o = (c + .5 + (1. + g * g * (1.5 * g - 2.5)) / m) / size, l = (c - .5) / size, t = (c + 2.5) / size;
    vec4 mid = textureLod(past, o, 0.);
    vec3 n = textureLod(past, vec2(o.x, t.y), 0.).rgb, e = textureLod(past, vec2(t.x, o.y), 0.).rgb;
    vec3 s = textureLod(past, vec2(o.x, l.y), 0.).rgb, w = textureLod(past, vec2(l.x, o.y), 0.).rgb;
    vec3 sum = m.x * (mid.rgb * m.y + s * a.y + n * b.y) + m.y * (w * a.x + e * b.x);
    // it may not go beyond what it has read, or an edge gets darker with every frame.
    return vec4(clamp(sum + sum * h.x * h.y, min(mid.rgb, min(min(n, s), min(e, w))), max(mid.rgb, max(max(n, s), max(e, w)))), mid.a);
  }
  void main() {
    highp vec2 at = gl_FragCoord.xy / size, here = at * frame.xy + frame.zw;
    vec4 now = textureLod(sampled, here / frame.xy, 0.);
    highp vec2 go = texelFetch(way, ivec2(here), 0).xy, uv = at + go;
    vec2 d = fract(here) - .5;
    // a sample says most about the pixels beside it.
    float trust = exp(-3. * dot(d, d)), kept = 0., room = now.a * now.a;
    vec3 old = now.rgb;
    if (all(lessThan(abs(uv - .5), vec2(.5)))) {
      // a smooth place, such as most of the sky, has nothing to sharpen.
      go *= size;
      vec4 last = room < .012 * now.g + 2e-4 || dot(go, go) < 1e-4 ? textureLod(past, uv, 0.) : remember(uv);
      old = last.rgb * last.rgb;
      kept = last.a * memory;
      // keep only what the samples around the pixel allow. what was far from them has
      // little to say: something else stood there.
      vec3 off = old - now.rgb;
      float far = peak(abs(off)) / (room * slack + .002);
      if (far > 1.) {
        old = now.rgb + off / far;
        kept /= .8 + .2 * far;
      }
    }
    float weight = kept + trust;
    // a grain of one step carries on what ten bits for a colour and two for the count of the
    // frames cannot hold.
    gl_FragColor = vec4(sqrt(mix(old, now.rgb, trust / weight)), min(weight / memory, 1.))
      + (noise(gl_FragCoord.xy + 5.588238 * turn) - .5) / vec4(1023., 1023., 1023., 3.);
  }`;

// a soft curve like the one of a camera: the middle stays, the shade keeps its drawing and
// bright light bends into white. a bright colour loses a part of its colour on the way, but
// the evening sun on a wall stays golden. it is painted once into a table with a side for each
// of red, green and blue, counted by the root of tamed light. so a pixel needs one read.
const steps = 32;
const curve = `
  uniform float layer;
  ${squeeze}
  void main() {
    const vec3 seen = vec3(.2126, .7152, .0722);
    vec3 c = vec3(floor(gl_FragCoord.xy), layer) / ${steps - 1}.;
    c *= c;
    c /= max(1. - peak(c), .0025);
    float bright = max(dot(c, seen), 1e-5), curved = pow(bright, 1.6);
    vec3 own = pow(mix(vec3(bright), c, .86), vec3(1.6));
    own /= own + .26;
    own = mix(vec3(dot(own, seen)), own, 1.2);
    c = clamp(1.05 * mix(own, c * curved / ((curved + .26) * bright), .35 * smoothstep(.3, 1.5, bright)), 0., 1.);
    gl_FragColor = vec4(mix(1.055 * pow(c, vec3(1. / 2.4)) - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308)))), 1.);
  }`;

const eye = `
  uniform sampler2D glare;
  uniform highp mat4 copied;
  uniform highp vec2 size;
  uniform float lamplight;
  varying highp vec2 at, glow;
  varying highp vec4 sides;
  varying float gain;
  void main() {
    at = position.xy * .5 + .5;
    sides = at.xyxy + vec4(.5, .5, -.5, -.5) / size.xyxy;
    gl_Position = vec4(position.xy, 0., 1.);
    // where the soft glow of the last picture lies now. the view turns so little in the time
    // of a picture that a flat move is right, and it needs no division in a pixel.
    highp vec3 mid = (copied * vec4(.5, .5, 1., 1.)).xyw, off = (copied * vec4(at, 1., 1.)).xyw - mid;
    glow = (mid.xy + off.xy - mid.xy / mid.z * off.z) / mid.z;
    // open up in a deep street or a tunnel and close a little before a bright wall, but not
    // all the way: a dark place has to stay darker than a bright one.
    gain = exp2(clamp(.55 * (mix(-2.15, -4.6, lamplight) - texelFetch(glare, ivec2(0), 0).a), -.5, 1.3));
  }`;
const develop = `
  uniform sampler2D picture, glare;
  uniform mediump sampler3D table;
  uniform float turn;
  varying highp vec2 at, glow;
  varying highp vec4 sides;
  varying float gain;
  ${squeeze}
  void main() {
    // the picture was put together from fewer samples than pixels. raise what stands out
    // from its neighbours, but never above the brighter or below the darker side of them. a
    // read between four pixels is the middle of them, and one of the four is this pixel.
    vec3 c = textureLod(picture, at, 0.).rgb;
    vec2 round = (vec2(textureLod(picture, sides.xy, 0.).g, textureLod(picture, sides.zw, 0.).g) * 4. - c.g) / 3.;
    float low = min(round.x, round.y), high = max(round.x, round.y);
    float more = .68 * low / (high + .002), crisp = c.g + more / (1. - more) * (c.g - .5 * (low + high));
    c *= (clamp(crisp, min(low, c.g), max(high, c.g)) + .002) / (c.g + .002);
    c *= c;
    // add the glow, set the exposure and look up the colour.
    float dim = max(1. - peak(c), .0025);
    c = c * .9825 + textureLod(glare, glow, 0.).rgb * (.035 * dim);
    c = sqrt(c * (gain / (dim + gain * peak(c))));
    c = textureLod(table, c * ${(1 - 1 / 32).toFixed(5)} + ${(0.5 / 32).toFixed(6)}, 0.).rgb;
    #ifdef PAST
    c = film(c);
    #endif
    // half a step of grain hides the steps of a slow gradient.
    gl_FragColor = vec4(c + (noise(gl_FragCoord.xy + 5.588238 * turn) - .5) / 255., 1.);
  }`;

// the small pass writes two pictures at once. bright is the last picture and how far away
// each thing stands: its smaller and smaller copies make the glow, and wet roads mirror it. the distance of the own car is
// less than nought when it moves, so that its paint does not take its own lamps for a piece of the road beside it.
// corners is how much of the sky and of the street a place sees: first what stands still leaves of it, and then what
// moves.
const small = `
  layout(location = 0) out vec4 bright;
  layout(location = 1) out vec4 corners;
  uniform sampler2D picture, last, lastCorners;
  uniform highp sampler2D depth;
  uniform highp vec4 frame, lens;
  uniform highp vec2 ends;
  uniform highp mat4 older;
  uniform float turn;
  // which box is the own car.
  uniform int ownBox;
  varying vec2 at;
  ${squeeze}
  ${boxes}
  highp float deep(ivec2 p) { return texelFetch(depth, clamp(p, ivec2(0), ivec2(frame.xy) - 1), 0).r; }
  highp float far(highp float z) { return ends.x * ends.y / (ends.y - z * (ends.y - ends.x)); }
  highp float reach(ivec2 p) { return far(deep(p)); }
  highp vec4 spot(ivec2 p, highp float z) { return vec4((vec2(p) + .5 - frame.zw) / frame.xy, z, 1.); }
  vec3 place(vec2 p, float d) { return vec3((p / frame.xy * 2. - 1. + lens.zw) * lens.xy * d, d); }
  // what the street leaves of the light of a place, and what the things that move leave of it. on such a thing
  // everything counts as its own. riders are the things near the road around a car. a round looks to eight places, and
  // more rounds look between them.
  vec2 open(ivec2 mid, float d, bool own, uvec4 riders, int rounds) {
    if (d > 160.) return vec2(1.);
    vec2 here = vec2(mid) + .5;
    vec3 p = place(here, d);
    vec3 e = place(here + vec2(2., 0.), reach(mid + ivec2(2, 0))) - p, w = p - place(here - vec2(2., 0.), reach(mid - ivec2(2, 0)));
    vec3 n = place(here + vec2(0., 2.), reach(mid + ivec2(0, 2))) - p, s = p - place(here - vec2(0., 2.), reach(mid - ivec2(0, 2)));
    vec3 face = normalize(cross(abs(e.z) < abs(w.z) ? e : w, abs(n.z) < abs(s.z) ? n : s));
    if (dot(face, p) > 0.) face = -face;
    float phase = noise(gl_FragCoord.xy + 5.588238 * turn), size = clamp(.5 * frame.y / (lens.y * d) * .9, 3., 60.);
    vec2 sum = vec2(0.), arm = vec2(cos(phase * 6.2832), sin(phase * 6.2832));
    for (int part = 0; part < rounds; part++) {
      vec2 dark = vec2(0.);
      for (int i = 0; i < 8; i++) {
        float r = (float(i) + (float(part) + phase) / float(rounds)) / 8.;
        arm = mat2(-.737394, .675463, -.675463, -.737394) * arm;
        ivec2 q = mid + ivec2(arm * (r * r * size + 1.5));
        highp float z = deep(q), away = far(z);
        vec3 v = place(vec2(q) + .5, away) - p;
        float l2 = dot(v, v), up = dot(v, face), less = max(0., up - .012 * d * .1 - .02) / (l2 + .06) * max(0., 1. - l2 / 1.4);
        bool moves = own;
        // the wheels stand a little below the box of a car.
        if (less > 0.) for (int k = 0; k < ${most} && !moves && listed(riders[k]); k++) moves = within(ride(int(riders[k] >> 1), 0, spot(q, z)) * away * vec3(1., .9, 1.));
        dark += moves ? vec2(0., less) : vec2(less, 0.);
      }
      sum += clamp(1. - dark * .42, 0., 1.);
    }
    return sum / float(rounds);
  }
  // a few looks around in each picture add up, as long as the same thing stood there. z is the share of the old ones.
  vec3 kept(highp vec3 then, highp float away, float slack) {
    vec3 sum = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec2 p = then.xy / then.z + (vec2(i & 1, i >> 1) * 1.5 - .75) / vec2(textureSize(last, 0));
      sum += step(abs(textureLod(last, p, 0.).a - away), slack * abs(away)) * vec3(textureLod(lastCorners, p, 0.).rg, 1.);
    }
    return vec3(sum.xy / max(sum.z, 1.), .85 * min(sum.z, 1.));
  }
  void main() {
    vec2 texel = 1. / vec2(textureSize(picture, 0));
    vec3 c = vec3(0.);
    for (int i = 0; i < 4; i++) {
      vec3 s = textureLod(picture, at + texel * (vec2(i & 1, i >> 1) * 2. - 1.), 0.).rgb;
      c += .25 * s * s;
    }
    ivec2 mid = ivec2(at * frame.xy + frame.zw);
    highp float d = reach(mid);
    highp vec4 place = spot(mid, deep(mid));
    highp vec3 then = (older * place).xyw, moved = vec3(0.);
    // a car takes its darkness with it. two pictures lie between two copies.
    uvec4 riders = ridersAt(place.xy, 0);
    int on = -1;
    bool inside = false;
    for (int i = 0; i < ${most} && !inside && listed(riders[i]); i++) {
      int row = int(riders[i] >> 1);
      highp vec3 spot = ride(row, 0, place) * d;
      inside = within(spot);
      if (!inside && (on >= 0 || !darkens(spot, riders[i]))) continue;
      moved = ride(row, 3, place);
      on = row;
    }
    bool near = on >= 0, own = near && on == ownBox;
    if (near) moved = vec3(2. * moved.xy / moved.z - place.xy, 1.) * (2. * moved.z - 1.);
    float side = own && inside ? -1. : 1.;
    bright = vec4(min(c / max(1. - peak(c), .0025), vec3(40.)), side * min(d, 60000.));
    // a kerb that goes by under the own car lifts its shadow a little, and that is still the same shadow.
    vec3 stands = inside ? vec3(1.) : kept(then, d * then.z, .06), goes = near ? kept(moved, side * d * moved.z, own && !inside ? .15 : .06) : vec3(1.);
    // what no copy knows yet has only this picture, and one round would leave dark dots on things close to the eye.
    vec2 looks = open(mid, d, inside, near ? riders : uvec4(${nobody}u), min(stands.z, goes.z) > 0. || d > 16. ? 1 : 3);
    corners = vec4(mix(looks.r, stands.r, stands.z), mix(looks.g, goes.g, goes.z), 0., 1.);
  }`;
// the glow of bright things, from the smaller and smaller copies. the first copy still shows what stands where. it must
// not be in the glow, which is always a little old: at speed each bright line would stand a second time beside itself.
const halo = `
  uniform sampler2D last;
  varying vec2 at;
  varying highp float met;
  // a copy through a wide and soft filter, because it has few pixels.
  vec3 wide(int level) {
    vec2 size = vec2(textureSize(last, level)), p = at * size - .5, c = floor(p), f = p - c, g = 1. - f;
    vec2 a = g * g * g / 6., d = f * f * f / 6., b = 2. / 3. - f * f * (1. - .5 * f), s = a + b, u = 1. - s;
    vec4 o = vec4(c - .5 + b / s, c + 1.5 + d / u) / size.xyxy;
    float l = float(level);
    return s.y * (s.x * textureLod(last, o.xy, l).rgb + u.x * textureLod(last, o.zy, l).rgb)
      + u.y * (s.x * textureLod(last, o.xw, l).rgb + u.x * textureLod(last, o.zw, l).rgb);
  }
  void main() { gl_FragColor = vec4(.25 * wide(1) + .125 * wide(2) + .0625 * (wide(3) + wide(4)), met); }`;
// how bright the view is, for the eye. a mean of logarithms, so that one lamp or a piece of
// sky does not blind it. the road ahead counts most. the alpha of the glow remembers it.
const measure = `
  uniform sampler2D last, lastGlare;
  uniform highp vec2 pace;
  varying vec2 at;
  varying highp float met;
  void main() {
    at = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
    float sum = 0., total = 0.;
    for (int i = 0; i < 70; i++) {
      vec2 p = (vec2(i % 10, i / 10) + .5) / vec2(10., 7.), d = (p - vec2(.5, .34)) / vec2(.42, .24);
      float w = exp(-dot(d, d));
      sum += w * log2(max(dot(textureLod(last, p, 4.).rgb, vec3(.2126, .7152, .0722)), .002));
      total += w;
    }
    highp float was = texelFetch(lastGlare, ivec2(0), 0).a, now = sum / total;
    met = mix(was, now, now > was ? pace.x : pace.y);
  }`;

// a point between the samples, evenly spread over a few frames.
function shift(i, base) {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / base)) r += (f /= base) * (i % base);
  return r - 0.5;
}

// every picture of the scene has this format, also the one in the mirrors. a graphics driver
// builds all the shaders again for any other.
export const plain = { type: T.HalfFloatType };

export function createPicture(renderer) {
  const triangle = new T.BufferGeometry();
  triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const flat = new T.Camera();
  const passes = [];
  const everywhere = `
    varying vec2 at;
    void main() { at = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
  function pass(uniforms, fragmentShader, vertexShader = everywhere, { geometry = triangle, ...more } = {}) {
    const material = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, depthTest: false, depthWrite: false, ...more });
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    passes.push(mesh);
    return (target, camera = flat, layer = 0) => {
      renderer.setRenderTarget(target, layer);
      renderer.render(mesh, camera);
    };
  }
  const targets = [];
  const kept = (target) => {
    targets.push(target);
    return target;
  };
  const buffer = (filter, more) =>
    kept(new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, magFilter: filter, minFilter: filter, depthBuffer: false, ...more }));
  const tenBits = { internalFormat: "RGB10_A2", type: "UNSIGNED_INT_2_10_10_10_REV" };
  // the depth of the last picture stays for one more.
  const depths = [0, 1].map(() => new T.DepthTexture(1, 1, T.UnsignedIntType));
  const drawn = buffer(T.NearestFilter, { depthBuffer: true, depthTexture: depths[0] });
  const arranged = buffer(T.LinearFilter, { count: 2, type: undefined }), [sampled, way] = arranged.textures;
  sampled.internalFormat = "SRGB8_ALPHA8";
  Object.assign(way, { format: T.RGFormat, type: T.HalfFloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  const history = [0, 1].map(() => buffer(T.LinearFilter, tenBits));
  const copies = [0, 1].map(() => {
    const target = buffer(T.LinearFilter, { count: 2, type: undefined }), [bright, corners] = target.textures;
    Object.assign(bright, { type: T.HalfFloatType, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true });
    corners.format = T.RGFormat;
    return target;
  });
  const halos = [0, 1].map(() => buffer(T.LinearFilter));
  const heaps = [0, 1].map(() => {
    const target = buffer(T.LinearFilter, { count: 2 });
    Object.assign(target.textures[1], { format: T.RedFormat, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    return target;
  });
  const table = kept(new T.WebGL3DRenderTarget(steps, steps, steps, { magFilter: T.LinearFilter, minFilter: T.LinearFilter, depthBuffer: false }));
  Object.assign(table.texture, tenBits);

  // where each picture was taken from. a lens brings a place in the world onto the screen,
  // from nought to one.
  const pose = () => ({ lens: new T.Matrix4(), inverse: new T.Matrix4(), frame: new Float32Array(4), view: new Float32Array(4), ends: new T.Vector2() });
  const half = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  let now = pose(), last = pose();
  const copied = pose();

  const depth = { value: null }, frame = { value: null }, { turn: turned } = light;
  const between = { value: new T.Matrix4() }, unlens = { value: null }, ends = { value: null };
  // the boxes of the things that move, and the tiles that show them.
  const rides = new T.DataTexture(new Float32Array(capacity * rows * 4), rows, capacity, undefined, 1015);
  const tileRiders = new T.DataTexture(new Uint16Array(2 * across * down * most).fill(nobody), across, 2 * down, T.RGBAIntegerFormat, T.UnsignedShortType);
  // whole numbers cannot come from the empty picture that stands in for a texture without data.
  rides.needsUpdate = tileRiders.needsUpdate = true;
  const movers = { nearest: { value: -1 }, nearestRides: { value: new Float32Array(4 * rows) }, rides: { value: rides }, tileRiders: { value: tileRiders } };

  const given = {
    ...movers, light: { value: drawn.texture }, corners: { value: null }, bright: light.lastPicture, depth, depthBefore: { value: null }, frame,
    shiftBefore: { value: new T.Vector2() }, age: { value: 1 }, ends, back: { value: new T.Matrix4() }, copied: between, unlens,
  };
  const arrange = pass(given, samples, undefined, { glslVersion: "300 es" });
  // a flight needs more of this pass, but only where the shadow of the aircraft and the ground
  // close below it are. boxes around them pick these pixels. in a cloud the box stands around
  // the eye and picks all. until the shader is built, the plain pass goes on.
  let aloft, ready = false;
  const clip = new T.Matrix4(), flown = new T.Matrix4();
  const reach = { whole: { value: false }, lens: { value: clip }, flyerHome: { value: new T.Matrix4() } };
  function fly(fresh) {
    if (!aloft) {
      aloft = new T.Mesh(new T.InstancedBufferGeometry().copy(new T.BoxGeometry(2, 2, 2)), new T.ShaderMaterial({
        uniforms: { ...light, ...given, ...flyer, ...mist, ...reach },
        vertexShader: aloftVertex, fragmentShader: "#define ALOFT\n" + samples,
        glslVersion: "300 es", side: T.BackSide, depthTest: false, depthWrite: false,
      }));
      aloft.frustumCulled = false;
      renderer.compileAsync(aloft, flat).then(() => { ready = true; });
    }
    if (fresh) flown.copy(flyerFrom).invert();
    flyer.flyerLens.value.multiplyMatrices(flyerFrom, now.inverse);
    flyer.flyerBack.value.multiplyMatrices(last.lens, flown).multiply(flyer.flyerLens.value);
    reach.flyerHome.value.copy(flown.copy(flyerFrom).invert());
  }
  const past = { value: null }, picture = { value: null }, size = { value: new T.Vector2() };
  const add = pass({ sampled: { value: sampled }, way: { value: way }, past, frame, size, turn: turned }, gather);
  const source = {
    ...movers, picture, last: { value: null }, lastCorners: { value: null }, depth, frame: { value: null },
    lens: { value: null }, ends: { value: null }, older: { value: new T.Matrix4() }, turn: turned,
    ownBox: { value: -1 },
  };
  // a wet road mirrors the cars. the last copy is one picture old or two, and they stood somewhere else then.
  const spot = new T.Vector3(), stood = new T.Vector3(), seat = new T.Vector3();
  function findCars(age, camera) {
    const { ownPlace, ownStep, carPlaces: { value: places }, carSteps: { value: steps } } = light, far = places.map(() => 900);
    seat.setFromMatrixPosition(camera.matrixWorld);
    ownStep.value.setScalar(0);
    places.forEach((place) => place.setScalar(1e6));
    source.ownBox.value = -1;
    for (let b = 0; b < moving.count; b++) {
      const { own, now, before, older } = moving.things[b];
      if (own) source.ownBox.value = b;
      // the cabin around the driver is own too, but no road mirrors it.
      if (!moving.cars[b]) continue;
      spot.setFromMatrixPosition(now);
      stood.setFromMatrixPosition(age > 1 ? older : before);
      if (own) {
        ownPlace.value.copy(spot);
        ownStep.value.subVectors(spot, stood);
        continue;
      }
      const away = spot.distanceToSquared(seat);
      // the nearest comes first, and the last one falls out.
      for (let i = 0; i < far.length; i++) {
        if (away >= far[i]) continue;
        far.splice(i, 0, away);
        places.splice(i, 0, places.pop().copy(spot));
        steps.splice(i, 0, steps.pop().subVectors(spot, stood));
        far.pop();
        break;
      }
    }
  }
  const shrink = pass(source, small, everywhere, { glslVersion: "300 es" });
  const lit = { last: { value: null }, lastGlare: { value: null }, pace: { value: new T.Vector2() } }, soften = pass(lit, halo, measure);
  const glare = { value: null };
  const finish = pass({ picture, glare, table: { value: table.texture }, copied: between, size, turn: turned, lamplight: light.lamplight }, develop, eye);
  const ending = passes.at(-1);
  const before = { value: null }, beforeFar = { value: null }, beforeLens = { value: new T.Matrix4() }, squares = { value: 0 };
  const march = pass({ ...light, before, beforeFar, beforeLens, fresh: squares }, cloudRays.fragmentShader, cloudRays.vertexShader, { glslVersion: "300 es" });
  const layer = { value: 0 };
  let paint = pass({ layer }, curve);

  let turn = 0, width = 0, height = 0, scale = 1, part = 0, from, still = 0, clock = 0, copy = 0, heap = 0;
  function resize() {
    const { width: w, height: h } = renderer.domElement;
    if (w !== width || h !== height) {
      width = w;
      height = h;
      size.value.set(w, h);
      for (const target of history) target.setSize(w, h);
      for (const target of heaps) target.setSize(w >> 1, h >> 1);
      for (const target of [...copies, ...halos]) target.setSize(w >> 2, h >> 2);
      from = null;
    }
    part = share * scale;
    const x = Math.ceil(w * part), y = Math.ceil(h * part);
    for (const target of [drawn, arranged]) target.setSize(x, y);
    for (const each of depths) {
      each.dispose();
      Object.assign(each.image, { width: x, height: y });
    }
    still = 0;
  }

  // whether the camera has jumped: its step does not follow from the one before it, or it looks to another side. a slow
  // moment in between makes a step a few times longer, and that is no jump.
  const stands = new T.Vector3(), looks = new T.Vector3(), step = new T.Vector3(), was = new T.Vector3();
  function jumped({ matrixWorld: { elements: e } }) {
    // setFromMatrixColumn would hand the numbers on to fromArray, which also reads mixed lists. chrome then keeps the numbers
    // of nearly all matrices of the game as objects, and each frame takes a tenth of a millisecond longer.
    const pace = step.length(), same = was.copy(looks).dot(looks.set(e[8], e[9], e[10]));
    was.copy(stands);
    was.subVectors(stands.set(e[12], e[13], e[14]), was);
    const leap = step.distanceTo(was);
    step.copy(was);
    return leap > 2 + 2 * pace || same < 0.6;
  }

  // the small pictures of the last whole one.
  function make(taken, whole, fresh) {
    const time = performance.now(), passed = Math.min(0.1, (time - clock) / 1000);
    clock = time;
    if (fresh) lit.pace.value.set(1, 1);
    else lit.pace.value.set(1 - Math.exp(-passed / blinded), 1 - Math.exp(-passed / opened));
    [source.last.value, source.lastCorners.value] = copies[copy].textures;
    lit.lastGlare.value = halos[copy].texture;
    copy = 1 - copy;
    picture.value = whole.texture;
    source.frame.value = taken.frame;
    source.lens.value = taken.view;
    source.ends.value = taken.ends;
    source.older.value.multiplyMatrices(copied.lens, taken.inverse);
    shrink(copies[copy]);
    copied.lens.copy(taken.lens);
    [light.lastPicture.value, given.corners.value] = copies[copy].textures;
    lit.last.value = light.lastPicture.value;
    soften(halos[copy]);
    glare.value = halos[copy].texture;
    light.lastLens.value.copy(copied.lens);
  }

  const view = {
    // a slow device draws fewer pixels while it moves. the size of the screen stays.
    scale(value) {
      scale = value;
    },
    // whether the last pictures still add up and the eye still adapts. a scene at rest has
    // to be drawn until then.
    get settling() {
      return still < 6 * rounds;
    },
    // a first picture of nothing gets all passes ready.
    prepare: (pass) => pass(passes, () => {
      // a thing that moves within this one frame, because only what moves gets a box.
      const thing = {}, place = new T.Matrix4();
      for (const z of [0, 1]) follow(thing, place.makeTranslation(0, 0, z), [0, 0, 0], [1, 1, 1]);
      view.draw(new T.Scene(), new T.PerspectiveCamera());
    }),
    draw(scene, camera, busy = true) {
      if (share * scale !== part || renderer.domElement.width !== width || renderer.domElement.height !== height) resize();
      camera.updateMatrixWorld();
      // a jump to another place has nothing to do with the last picture. each call remembers where the camera is.
      const jump = jumped(camera), fresh = jump || from !== scene;
      still = busy || fresh ? 0 : still + 1;
      from = scene;
      if (paint) for (layer.value = 0; layer.value < steps; layer.value++) paint(table, flat, layer.value);
      paint = null;
      const { width: w, height: h } = drawn;
      const k = ++turn & 1, x = shift((turn % rounds) + 1, 2), y = shift((turn % rounds) + 1, 3);
      turned.value = turn % 64;
      [last, now] = [now, last];
      // the two small passes take turns, so that a frame has only one of them. they come
      // first, because nothing has to wait for them while the scene gets its corners.
      if (!fresh && k) make(last, history[1 - k]);

      const { elements } = camera.projectionMatrix;
      clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      now.lens.copy(clip).premultiply(half);
      now.inverse.copy(now.lens).invert();
      now.frame.set([w, h, x, y]);
      now.ends.set(camera.near, camera.far);
      // the scene shows the clouds where nothing stands before them.
      if ((fresh || !k) && light.cloudAmount.value > 0 && light.overcast.value < 0.9 && !light.indoors.value) {
        const { cloudLens, cloudPicture } = light;
        [before.value, beforeFar.value] = heaps[heap].textures;
        beforeLens.value.copy(cloudLens.value);
        if (fresh) beforeLens.value.multiplyScalar(0);
        cloudLens.value.copy(now.lens);
        squares.value = (turn >> 1) & 3;
        heap = 1 - heap;
        march(heaps[heap], camera);
        cloudPicture.value = heaps[heap].texture;
      }
      // what mirrors the last picture must not see one of another place.
      if (fresh) light.lastLens.value.multiplyScalar(0);
      elements[8] -= (2 * x) / w;
      elements[9] -= (2 * y) / h;
      now.view.set([1 / elements[0], 1 / elements[5], elements[8], elements[9]]);
      findCars(2 - k, camera);
      depth.value = drawn.depthTexture = depths[k];
      given.depthBefore.value = depths[1 - k];
      renderer.setRenderTarget(drawn);
      renderer.render(scene, camera);
      elements[8] += (2 * x) / w;
      elements[9] += (2 * y) / h;

      if (fresh) {
        renderer.setClearColor(0xffffff, 1);
        renderer.setRenderTarget(copies[copy]);
        renderer.clear();
        renderer.setClearColor(0, 0);
        renderer.setRenderTarget(history[1 - k]);
        renderer.clear();
        last.lens.copy(now.lens);
        copied.lens.copy(now.lens);
        given.corners.value = copies[copy].textures[1];
      }
      frame.value = now.frame;
      unlens.value = now.inverse;
      ends.value = now.ends;
      given.shiftBefore.value.set(last.frame[2], last.frame[3]);
      given.age.value = 2 - k;
      given.back.value.multiplyMatrices(last.lens, now.inverse);
      between.value.multiplyMatrices(copied.lens, now.inverse);
      const { nearest, nearestRides } = movers;
      if (moving.count || nearest.value >= 0) {
        nearest.value = spread(now, last, rides.image.data, tileRiders.image.data);
        nearestRides.value.set(rides.image.data.subarray(4 * rows * Math.max(nearest.value, 0)).subarray(0, 4 * rows));
        rides.needsUpdate = tileRiders.needsUpdate = true;
      }
      moving.count = 0;
      moving.frame++;
      const misty = findMist(camera);
      if (misty || flyer.flyerThere.value > 0) fly(fresh);
      if (!misty || !ready) arrange(arranged);
      if (ready && (misty || flyer.flyerThere.value > 0)) {
        reach.whole.value = misty;
        // the ground matters only when the aircraft is low.
        aloft.geometry.instanceCount = misty || reach.flyerHome.value.elements[13] > 60 ? 1 : 2;
        renderer.autoClear = false;
        renderer.setRenderTarget(arranged);
        renderer.render(aloft, flat);
        renderer.autoClear = true;
      }
      past.value = history[1 - k].texture;
      add(history[k]);
      // a new place has no copy for the glow and the eye.
      if (fresh) make(now, history[k], true);
      picture.value = history[k].texture;
      finish(null);
    },
    // the last pass, for a picture that is a film: deck/past-look.js adds its code. it reads how far things are.
    age(change) {
      change(ending.material, { depth, back: unlens, frame });
      return ending;
    },
    dispose() {
      for (const target of targets) target.dispose();
      for (const { material } of passes) material.dispose();
      triangle.dispose();
      for (const texture of [rides, tileRiders, ...depths]) texture.dispose();
      aloft?.geometry.dispose();
      aloft?.material.dispose();
    },
  };
  return view;
}
