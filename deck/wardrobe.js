// who walks in this city, and what they wear.
import { bodies } from "./people/cast.js";
import { randomStream } from "./surfaces.js";

// the bodies that this city needs. each one is a download, so nobody comes along unseen.
export const cast = ["w01", "w03", "w05", "w08", "w12", "w13", "w15", "w17", "w31", "w22",
  "m01", "m04", "m06", "m08", "m09", "m11", "m14", "m16", "m31", "m36", "m52", "b02"];

const channel = (hex, at) => {
  const v = parseInt(hex.slice(at, at + 2), 16) / 255;
  return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
};
const colours = (list) => list.split(" ").map((hex) => [0, 2, 4].map((at) => channel(hex, at)));
const tops = colours("f2efe9 d9d4c8 8f9296 3a3d42 1f2126 23304a 3f5d86 8fb0cf 6f2430 a3372f 3f5a46 6b6a45 c8a46a d8a7a0 5a4636");
const bottoms = colours("20252f 2b3a55 48618a 7f97b3 1d1d1f 45464a 8b8069 b9aa8a 5b4a38");
const hairs = colours("14100e 221812 38271b 5a4029 8a6a42 b9945f 7d7a76 b8b4ae");

// cloth takes the brightness of a colour from its own folds, so the shader needs only the
// ratio between the two. too large a ratio would show the noise of a dark picture.
function tint(colour, shade) {
  if (!shade) return 0;
  const ratio = Math.min(1 / shade, 6 / Math.max(...colour));
  const steps = colour.map((v) => Math.max(1, Math.round(255 * Math.sqrt((v * ratio) / 8))));
  return steps[0] + 256 * steps[1] + 65536 * steps[2];
}

// a jacket of one colour, for somebody who is known by it.
export function wear(clothes, { r, g, b }) {
  clothes.top = tint([r, g, b], bodies[cast[clothes.who]].shade[0]);
}

export function dress(seed) {
  const random = randomStream(seed), pick = (list) => list[Math.floor(random() * list.length)];
  const who = Math.floor(random() * cast.length), [top, bottom, hair] = bodies[cast[who]].shade;
  return {
    who,
    top: random() < 0.3 ? 0 : tint(pick(tops), top),
    bottom: random() < 0.3 ? 0 : tint(pick(bottoms), bottom),
    hair: random() < 0.5 ? 0 : tint(pick(hairs), hair),
    girth: 0.96 + 0.1 * random(),
    coat: 0,
  };
}
