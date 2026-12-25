// the five screens of the flight deck, the spare instrument and the clocks.
//
// one picture holds what stands still: dials, words and digits. the shader moves the rest, so a
// screen follows the aircraft as smoothly as the view above it and nothing is painted in flight.
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { mobile } from "./mobile.js";

// five cells of 384 by 512: flight, map, engines, systems, and the last one with the compass and the digits.
const cell = 384, high = 512, scale = mobile ? 0.5 : 1;
const white = "#e8f1f4", green = "#46f08c", cyan = "#4fd6ff", amber = "#ffb02e";

function paint(c, { jet, engines, runway }) {
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.clearRect(0, 0, 5 * cell, high);
  c.lineCap = "round";
  const say = (x, y, words, size, colour = white, align = "center") => {
    c.fillStyle = colour;
    c.font = `600 ${size}px "Arial Narrow", Arial, sans-serif`;
    c.textAlign = align;
    c.fillText(words, x, y);
  };
  const line = (points, colour = white, wide = 3) => {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.strokeStyle = colour;
    c.lineWidth = wide;
    c.stroke();
  };
  const arc = (x, y, r, from, to, colour = white, wide = 3) => {
    c.beginPath();
    c.arc(x, y, r, from, to);
    c.strokeStyle = colour;
    c.lineWidth = wide;
    c.stroke();
  };
  const box = (x, y, w, h, colour, wide = 2.5) => line([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], colour, wide);
  const page = (n, draw) => { c.save(); c.translate(n * cell, 0); draw(); c.restore(); };

  // flight: the wings of the aircraft, the scale of the bank and the frames of the two numbers.
  page(0, () => {
    say(62, 26, "KT", 19, cyan);
    say(192, 26, "HDG SEL      ALT", 19, green);
    say(330, 26, "FT", 19, cyan);
    for (const t of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const a = (t / 180 - 0.5) * Math.PI, r = t % 30 ? 98 : 104;
      line([[192 + 90 * Math.cos(a), 158 + 90 * Math.sin(a)], [192 + r * Math.cos(a), 158 + r * Math.sin(a)]], white, 2.5);
    }
    for (const s of [-1, 1]) {
      line([[192 + s * 76, 158], [192 + s * 34, 158], [192 + s * 34, 170]], "#0a0a0a", 10);
      line([[192 + s * 76, 158], [192 + s * 34, 158], [192 + s * 34, 170]], "#ffd429", 5.5);
    }
    box(188, 154, 8, 8, "#ffd429", 4);
    line([[192, 300], [184, 286], [200, 286], [192, 300]], "#ffd429", 3);
    say(340, 326, "FPM", 17, cyan);
    say(42, 326, "GS", 17, cyan);
    say(192, 494, "NAV 1", 17, green);
  });
  // the map: rings around the aircraft, and the name of the runway ahead.
  page(1, () => {
    arc(192, 340, 81, 0, 7, "#4c6470", 2);
    say(18, 28, "HDG", 19, cyan, "left");
    say(366, 28, runway, 23, green, "right");
    say(366, 84, "NM", 18, cyan, "right");
    say(18, 494, "WX  OFF", 18, cyan, "left");
    say(366, 494, "TERR", 18, green, "right");
    line([[192, 322], [192, 364]], "#ffd429", 5);
    line([[172, 340], [212, 340]], "#ffd429", 5);
    line([[183, 361], [201, 361]], "#ffd429", 5);
  });
  // one row of dials for each number of the engines.
  page(2, () => {
    const names = jet ? ["N1 %", "EGT °C", "N2 %"] : ["TRQ %", "PROP RPM", "ITT °C"], size = Math.min(62, 150 / engines);
    for (const [row, name] of names.entries()) {
      const y = 92 + row * 128;
      say(192, y - size - 4, name, 17, cyan);
      for (let i = 0; i < engines; i++) {
        const x = ((i + 0.5) / engines) * 384;
        arc(x, y, size, 2.62, 6.0, white, 3);
        arc(x, y, size, 6.02, 6.28, amber, 3);
        arc(x, y, size, 6.3, 6.55, "#ff4238", 4);
      }
    }
    line([[20, 432], [364, 432]], "#4c6470", 2);
    say(20, 462, "FUEL", 18, cyan, "left");
    say(192, 462, "2 640     LBS     2 610", 20, green);
    say(20, 494, "OIL", 18, cyan, "left");
    say(192, 494, "68 PSI      71 PSI", 20, green);
  });
  // the page of the systems: electrics above, the flaps and the hydraulics below.
  page(3, () => {
    say(192, 28, jet ? "SYSTEMS" : "ELECTRICAL", 20, green);
    box(120, 9, 144, 26, green, 2);
    for (const [x, name, rows] of [[70, "BATT", 3], [192, "DC GEN", 2], [314, "AC GEN", 3]]) {
      say(x, 66, name, 18);
      box(x - 48, 76, 96, rows * 26, "#8fa3ad", 2);
      for (let k = 0; k < rows; k++) {
        say(x - 40, 96 + k * 26, ["MAIN", "AUX", "STBY"][k], 14, "#9fb4bd", "left");
        say(x + 42, 96 + k * 26, [`${27 + (x % 3)}.${k + 3}`, "+12", "28.0"][k], 18, green, "right");
      }
    }
    for (const [x, name] of [[70, "ESS"], [192, "TRU"], [314, "MAIN"]]) {
      say(x, 196, name, 16);
      box(x - 48, 204, 96, 30, "#8fa3ad", 2);
      say(x, 226, "28.1   28.0", 17, green);
    }
    line([[20, 262], [364, 262]], "#4c6470", 2);
    say(76, 292, "FLAPS", 18);
    arc(76, 366, 50, -1.57, 1.2, white, 3);
    for (const [k, name] of ["0", "5", "10", "15", "35"].entries()) {
      const a = -1.57 + k * 0.69;
      say(76 + 68 * Math.cos(a), 372 + 68 * Math.sin(a), name, 15);
    }
    say(268, 292, "HYD PRESS          QTY", 17);
    for (let k = 0; k < 6; k++) {
      const x = 176 + k * 33;
      line([[x, 310], [x, 430]], "#4c6470", 2);
      line([[x + 7, 430], [x + 7, 340 + ((k * 37) % 40)]], green, 8);
      say(x + 7, 452, String((k % 3) + 1), 15);
    }
    say(192, 494, "DOORS  CLOSED", 18, green);
  });
  // the compass, seen from above with north at the top, and the digits below it.
  page(4, () => {
    c.translate(192, 192);
    for (let k = 0; k < 72; k++) {
      line([[0, -186], [0, k % 2 ? -176 : -168]], white, k % 2 ? 2 : 3.5);
      if (k % 6 === 0) say(0, -138, ["N", 3, 6, "E", 12, 15, "S", 21, 24, "W", 30, 33][k / 6], 32, k % 18 ? white : green);
      c.rotate(Math.PI / 36);
    }
    c.translate(-192, -192);
    c.fillStyle = "#fff";
    c.font = '700 62px "Arial", sans-serif';
    c.textAlign = "center";
    for (const [i, digit] of [..."0123456789-"].entries()) c.fillText(digit, 17 + i * 34, 496, 31);
  });
}

const still = { x: 0, z: 0 };
export function createDisplays() {
  const map = canvasMap(5 * cell * scale, high * scale, () => {});
  map.premultiplyAlpha = true;
  const uniforms = {
    screens: { value: map },
    // knots, feet, heading in degrees and climb in feet a minute.
    going: { value: new T.Vector4() },
    // pitch and bank, the power of the engines and the flaps from nought to one.
    attitude: { value: new T.Vector4() },
    // the runway: how far to the right and ahead in nautical miles, and its bearing from the nose.
    target: { value: new T.Vector3() },
    // the wind in knots, to the right and ahead.
    drift: { value: new T.Vector2() },
    engines: { value: 2 },
    jetScale: { value: 0 },
    elapsed: { value: 0 },
  };
  let painted = "";
  return {
    uniforms,
    update({ speed, y, heading, verticalSpeed, pitch, bank, throttle, jet, wind }, dt, { engines, flap, runway }) {
      const key = [jet, engines, runway.name].join();
      if (key !== painted) {
        paint(map.image.getContext("2d"), { jet, engines, runway: runway.name });
        map.needsUpdate = true;
        painted = key;
      }
      uniforms.going.value.set(speed * 1.94384, y * 3.28084, ((((90 + (heading * 180) / Math.PI) % 360) + 360) % 360), verticalSpeed * 196.85);
      uniforms.attitude.value.set(pitch, bank, throttle, flap);
      uniforms.target.value.set(runway.right / 1852, runway.ahead / 1852, runway.bearing);
      const s = Math.sin(heading), c = Math.cos(heading), { x, z } = wind ?? still;
      uniforms.drift.value.set(x * c + z * s, x * s - z * c).multiplyScalar(1.94384);
      uniforms.engines.value = engines;
      uniforms.jetScale.value = Number(jet);
      uniforms.elapsed.value += dt;
    },
  };
}

export const displayShader = `
  uniform sampler2D screens;
  uniform vec4 going, attitude;
  uniform vec3 target;
  uniform vec2 drift;
  uniform float engines, jetScale, elapsed;
  // light of its own: the blue of the sky, the earth, and the green of the numbers.
  const vec3 heaven = vec3(.018, .2, .62), earth = vec3(.17, .065, .012), lime = vec3(.06, .86, .26);

  float inside(vec2 p, vec2 half_, float w) {
    vec2 d = 1. - smoothstep(half_ - w, half_ + w, abs(p));
    return d.x * d.y;
  }
  float stroke(vec2 p, vec2 a, vec2 b, float wide, float w) {
    vec2 way = b - a, off = p - a;
    return 1. - smoothstep(wide - w, wide + w, length(off - way * clamp(dot(off, way) / dot(way, way), 0., 1.)));
  }
  vec4 page(int n, vec2 at) {
    vec2 size = vec2(5., 1.);
    return textureGrad(screens, (vec2(float(n), 0.) + clamp(at, .002, .998)) / size, dFdx(at) / size, dFdy(at) / size);
  }
  // a number that ends at the right, by the height of its digits. the last ones can stay noughts.
  float number(vec2 p, vec2 right, float size, float value, float least) {
    vec2 q = vec2((right.x - p.x) / (size * .56), (p.y - right.y) / size);
    if (q.y < 0. || q.y > 1. || q.x < 0. || q.x > 6.) return 0.;
    float n = floor(q.x), whole = abs(floor(value + .5)), rest = floor(whole / pow(10., n) + .001), digit = mod(rest, 10.);
    if (rest < 1. && n >= least) {
      // the sign stands before the first digit.
      if (value > -.5 || (n > least && floor(whole / pow(10., n - 1.) + .001) < 1.)) return 0.;
      digit = 10.;
    }
    vec2 at = vec2((digit + 1. - fract(q.x)) * 34., 502. - q.y * 58.) / vec2(384., 512.);
    vec2 grow = vec2(34. / (size * .56 * 384.), 58. / (size * 512.));
    vec2 size5 = vec2(5., 1.);
    return textureGrad(screens, (vec2(4., 0.) + at) / size5, dFdx(p) * grow / size5, dFdy(p) * grow / size5).a;
  }
  vec3 horizon(vec2 p, float perRadian, float w) {
    float c = cos(attitude.y), s = sin(attitude.y);
    vec2 q = vec2(p.x * c + p.y * s, p.y * c - p.x * s + attitude.x * perRadian);
    vec3 view = mix(earth, heaven, smoothstep(-w, w, q.y));
    float step_ = .0872665 * perRadian, k = floor(q.y / step_ + .5), wide = mod(k, 2.) < .5 ? .1 : .05;
    float rung = abs(k) < .5 ? 1. : inside(vec2(q.x, 0.), vec2(wide, 1.), w) * step(abs(k), 7.);
    return mix(view, vec3(.9), rung * (1. - smoothstep(.0025, .0025 + w * 1.5, abs(q.y - k * step_))));
  }
  // a strip of numbers that slides past a window: its place, the value, the height of one unit and the step of the numbers.
  float strip(vec2 p, float right, float value, float unit, float each, float size, float w) {
    float middle = .925, here = value + (p.y - middle) / unit, n = floor(here / each + .5) * each;
    float half_ = floor(here / each * 2. + .5) * each * .5;
    float ticks = inside(vec2(p.x - right - .02, (here - half_) * unit), vec2(.012, .002), w);
    return n < 0. ? 0. : max(ticks, number(p, vec2(right, middle + (n - value) * unit - size * .5), size, n, 1.));
  }
  vec3 compass(vec2 p, float radius, float w) {
    if (length(p) > radius) return vec3(0.);
    float a = radians(going.z), c = cos(a), s = sin(a);
    vec2 q = vec2(p.x * c + p.y * s, p.y * c - p.x * s) / radius;
    return page(4, vec2(.5, .375) + q * vec2(.5, -.375)).rgb;
  }

  // at counts from the lower left corner. the picture is one wide and four thirds high.
  vec3 display(int n, vec2 at) {
    vec2 p = vec2(at.x, at.y * 1.3333);
    float w = max(length(fwidth(p)) * .5, .001);
    vec3 show = vec3(.0022, .0028, .0036);
    if (n == 0 || n == 4) {
      show = mix(show, horizon(p - vec2(.5, .922), .95, w), inside(p - vec2(.5, .922), vec2(.245, .3), w));
      show += vec3(.012, .017, .021) * (inside(p - vec2(.115, .922), vec2(.112, .3), w) + inside(p - vec2(.885, .922), vec2(.112, .3), w));
      show += .8 * strip(p, .165, going.x, .0075, 20., .062, w) * step(p.x, .23) * step(abs(p.y - .922), .3);
      show += .8 * strip(p, .945, going.y, .00072, 200., .052, w) * step(.775, p.x) * step(abs(p.y - .922), .3);
      show += compass(p - vec2(.5, .1), .44, w) * smoothstep(.0, .06, p.y) * .85;
      vec4 art = page(0, vec2(at.x, 1. - at.y));
      show = show * (1. - art.a) + art.rgb;
      // the two numbers that you fly by.
      for (int k = 0; k < 2; k++) {
        vec2 middle = vec2(k == 0 ? .115 : .872, .922), half_ = vec2(k == 0 ? .115 : .128, .064);
        show = mix(show, vec3(.8), inside(p - middle, half_ + .006, w));
        show = mix(show, vec3(.001), inside(p - middle, half_, w));
        show = mix(show, lime, number(p, middle + vec2(half_.x - .012, -.046), k == 0 ? .1 : .088, k == 0 ? going.x : max(0., going.y), 1.));
      }
      show = mix(show, vec3(.001), inside(p - vec2(.5, .575), vec2(.085, .036), w));
      show = mix(show, lime, number(p, vec2(.571, .545), .064, mod(going.z + .5, 360.), 3.));
      show = mix(show, lime, number(p, vec2(.98, .42), .055, floor(going.w / 10. + .5) * 10., 1.));
      show = mix(show, lime, number(p, vec2(.19, .42), .055, going.x, 1.));
      // a pointer below the scale tells the bank.
      vec2 tip = vec2(sin(-attitude.y), cos(attitude.y)), side = vec2(tip.y, -tip.x), q = p - vec2(.5, .922);
      float along = dot(q, tip), off = abs(dot(q, side));
      show = mix(show, vec3(.95), smoothstep(-w, w, .232 - along - off * 1.4) * smoothstep(.2 - w, .2 + w, along));
    } else if (n == 1) {
      vec2 q = p - vec2(.5, .448);
      show += compass(q, .43, w) * .75;
      float far = length(target.xy), range = far > 9. ? 20. : far > 4. ? 10. : 5., per = .36 / range;
      vec2 spot = target.xy * per, way = vec2(sin(target.z), cos(target.z));
      float shown = 1. - smoothstep(.355, .36, length(q));
      // the way to the runway, dashed, and the runway itself.
      float t = dot(q - spot, -way);
      show = mix(show, vec3(.05, .62, .95), shown * stroke(q, spot, spot - way * 5. * per, .0025, w) * step(.4, fract(t * 22.)));
      show = mix(show, vec3(.95), shown * stroke(q, spot, spot + way * max(.055, .66 * per), .0075, w));
      show = mix(show, vec3(.95, .12, .82), shown * stroke(q, vec2(0., .05), spot, .0022, w) * .8);
      vec4 art = page(1, vec2(at.x, 1. - at.y));
      show = show * (1. - art.a) + art.rgb;
      show = mix(show, lime, number(p, vec2(.36, 1.245), .066, mod(going.z + .5, 360.), 3.));
      // one digit behind the point.
      show = mix(show, lime, number(p, vec2(.80, 1.11), .066, floor(far), 1.) + number(p, vec2(.862, 1.11), .066, floor(fract(far) * 10.), 1.)
        + inside(p - vec2(.812, 1.119), vec2(.005), w));
      // an arrow that flies with the wind, and its knots.
      float blows = length(drift);
      if (blows > .5) {
        vec2 way = drift / blows, q = p - vec2(.12, 1.09), tip = way * .075, side = vec2(-way.y, way.x) * .03;
        show = mix(show, vec3(.95), max(stroke(q, -tip, tip, .008, w), max(stroke(q, tip, tip * .4 + side, .008, w), stroke(q, tip, tip * .4 - side, .008, w))));
        show = mix(show, lime, number(p, vec2(.33, 1.06), .066, blows, 1.));
      }
    } else if (n == 2) {
      vec4 art = page(2, vec2(at.x, 1. - at.y));
      show = show * (1. - art.a) + art.rgb;
      float i = floor(at.x * engines), size = min(62., 150. / engines) / 384., power = attitude.z * (.985 + .012 * i);
      for (int row = 0; row < 3; row++) {
        vec2 middle = vec2((i + .5) / engines, (512. - 92. - 128. * float(row)) / 384.);
        float share = row == 0 ? mix(.06, .9, power) : row == 1 ? mix(.55, .88, sqrt(power)) : mix(.42, .84, power);
        float value = share * (row == 0 ? 112. : jetScale > .5 ? (row == 1 ? 920. : 112.) : (row == 1 ? 1160. : 920.));
        float a = 2.62 + 3.9 * share;
        vec2 tip = vec2(cos(a), -sin(a)) * size;
        show = mix(show, vec3(.95), stroke(p - middle, tip * .42, tip * .96, .0055, w));
        float digits = row == 0 || (jetScale > .5 && row == 2) ? 1.62 : 2.25;
        show = mix(show, lime, number(p, middle + size * vec2(digits * .3, -.42), size * .62, value, 1.));
      }
    } else {
      vec4 art = page(3, vec2(at.x, 1. - at.y));
      show = show * (1. - art.a) + art.rgb;
      float a = -1.57 + 2.76 * attitude.w;
      vec2 middle = vec2(76., 512. - 366.) / 384., tip = vec2(cos(a), -sin(a)) * .125;
      show = mix(show, lime, stroke(p - middle, vec2(0.), tip, .006, w));
    }
    return show;
  }
  vec3 spare(vec2 at) {
    vec2 p = at - vec2(.5);
    float w = max(length(fwidth(p)) * .5, .002);
    vec3 show = horizon(p, 1.1, w);
    show = mix(show, vec3(.95, .7, .05), max(inside(vec2(abs(p.x) - .2, p.y), vec2(.09, .014), w), inside(p, vec2(.016), w)));
    show = mix(show, vec3(.002), step(.36, p.y));
    return mix(show, lime, number(at, vec2(.95, .875), .11, max(0., going.y), 1.));
  }
  // minutes and seconds since you sat down.
  vec3 stopwatch(vec2 at) {
    float w = max(length(fwidth(at)) * .5, .002);
    float digits = number(at, vec2(.46, .4), .26, floor(elapsed / 60.), 2.) + number(at, vec2(.84, .4), .26, floor(mod(elapsed, 60.)), 2.)
      + inside(vec2(at.x - .5, abs(at.y - .52) - .06), vec2(.015), w);
    return vec3(.002) + vec3(.5, .8, .9) * digits;
  }
`;
