// one wind for everything that can bend: leaves, palms, flags and laundry.
//
// a shader writes `#include <wind>` and takes `uniforms: { ...wind }`. gusts are a
// pattern that travels over the city with the air, so a row of trees bends one after
// another. without live weather a light breeze blows, and rain brings a storm.
import { ShaderChunk, Vector2 } from "./three.js";

export const wind = {
  // which way the air moves and how hard it pushes. one is a fresh breeze.
  breeze: { value: new Vector2(0.2, 0.08) },
  // how far the pattern of the gusts has travelled, and the clock of the small motion.
  drift: { value: new Vector2() },
  flutter: { value: 0 },
};

// the pattern repeats after this many metres, the clock after this many seconds.
const lap = 1000, day = 200 * Math.PI;

ShaderChunk.wind = `
#ifndef WIND
#define WIND
  uniform vec2 breeze, drift;
  uniform float flutter;

  // the push of the air at a place, between nothing and twice its mean.
  float gust(vec2 ground) {
    vec2 p = (ground - drift) * ${((2 * Math.PI) / lap).toFixed(8)};
    float slow = sin(p.x * 10. + p.y * 5.) * sin(p.y * 10. - p.x * 3. + 1.3);
    return 1. + .5 * slow + .3 * sin(p.x * 25. - p.y * 15. + 2. * slow);
  }

  // how far a thing moves that stands on the ground and is this high. it leans with the
  // gust and swings back in its own time. a stiff one of that many metres bends by a tenth.
  vec2 bend(vec2 root, float high, float stiff, float phase) {
    float part = high * high / stiff * .1;
    float swing = .3 * sin(flutter * 1.7 + phase) + .13 * sin(flutter * 2.9 + phase * 1.7);
    return breeze * part * gust(root) * (1. + swing) + vec2(-breeze.y, breeze.x) * part * .3 * sin(flutter * 1.3 + phase * 2.);
  }
#endif
`;

const wanted = new Vector2();
const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)");
// move the air on. live is the wind of the weather station, or null.
export function blow(dt, live, sky) {
  if (live) wanted.set(live.x, live.z);
  else wanted.set(1.8, 0.7);
  // gusts of a storm are far stronger than the mean that a weather station reports.
  const speed = Math.max(sky === "rain" ? 9 : sky === "snow" ? 4 : 1.6, wanted.length());
  // for who wants less motion the air is weak, and everything in it takes its time.
  const calm = still.matches ? 0.25 : 1;
  wanted.normalize().multiplyScalar((speed / 8) * calm);
  const { breeze, drift, flutter } = wind;
  breeze.value.lerp(wanted, 1 - Math.exp(-dt / 2));
  drift.value.addScaledVector(breeze.value, 11 * dt);
  drift.value.set(drift.value.x % lap, drift.value.y % lap);
  flutter.value = (flutter.value + dt * calm * (0.8 + 0.5 * breeze.value.length())) % day;
}
