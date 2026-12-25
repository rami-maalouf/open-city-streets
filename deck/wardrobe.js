// who walks in this city, and what they wear in its weather.
import { place } from "./location.js";
import { bodies } from "./people/cast.js";
import { randomStream } from "./surfaces.js";

// by photographs of each city: bodies for a warm day, bodies for a cool or wet one, and the
// colours of the clothes above on a warm day. a name comes twice where more people look so.
const cities = {
  Toronto: [
    "w01 w03 w08 w08 w17 w22 w42 w06 m01 m06 m08 m09 m09 m11 m16 m16 m36 b02 g01",
    "w04 w05 w07 w07 w09 w14 m02 m04 m04 m07 m08 m12 m18",
    "f2efe9 1c1d20 1c1d20 8f9296 23304a a3372f 8fb0cf d8736a 4d7a52 2f5fa8 d9b84a",
  ],
  "New York": [
    "w01 w03 w08 w08 w17 w22 w42 w06 m01 m06 m08 m09 m09 m11 m16 m16 m36 m52 b02",
    "w04 w05 w07 w07 w09 w14 m02 m03 m04 m04 m07 m08 m12 m18",
    "1c1d20 1c1d20 26282c f2efe9 e6e2da 8f9296 55585c 23304a 6b6a45 c98a94 a3372f",
  ],
  Beirut: [
    "w01 w03 w08 w15 w17 w22 w06 w06 m06 m08 m08 m09 m11 m11 m14 m16 m36 m36 b02 g01",
    "w04 w05 w07 w14 w15 w06 m02 m04 m07 m07 m08 m12",
    "1c1d20 1c1d20 f2efe9 f2efe9 23304a 6f2430 3f5d86 b98a8c a3372f 8fb0cf",
  ],
  Dubai: [
    "w01 w15 w17 w22 w06 w06 w10 w10 m01 m08 m08 m11 m14 m15 m15 m16 m19 m19 m36 m36 m36 m48 m52 b02 g02",
    "",
    "f2efe9 f2efe9 e6e2da bcd0e2 bcd0e2 8fb0cf 1c1d20 c8b48e 6f2430 3f7f78",
  ],
  "San Francisco": [
    "w04 w05 w07 w08 w09 w12 w14 w17 m02 m04 m06 m07 m08 m09 m12 m16 m20 m52 b01 g01",
    "w04 w05 w07 w07 w09 w14 m02 m04 m04 m07 m07 m08 m12 m18 b01",
    "1c1d20 1c1d20 23304a 5d2233 5d2233 b08a5a 55585c 7a2f66 6b6a45 8fb0cf",
  ],
  Calgary: [
    "w01 w03 w08 w08 w17 w22 w42 m01 m06 m08 m09 m11 m16 m16 m36 m51 m52 b02 g01",
    "w04 w05 w07 w07 w09 w14 m02 m04 m04 m07 m08 m12 m18 m51 b01",
    "b3262b b3262b f2efe9 f2efe9 23304a 8f9296 1c1d20 2f5fa8 8fb0cf",
  ],
};
// they come to the offices by day.
const office = "w31 m31 m32 m36";
// clothes that people wear in their own colours.
const known = new Set(["w10", "m15", "m19", "m48", "g02"]);

const channel = (hex, at) => {
  const v = parseInt(hex.slice(at, at + 2), 16) / 255;
  return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
};
const colours = (list) => list.split(" ").map((hex) => [0, 2, 4].map((at) => channel(hex, at)));
const words = (list) => list.split(" ").filter(Boolean);

const [warm, cool, tops] = cities[place.city];
const shirts = colours(tops), dark = ["Beirut", "Dubai"].includes(place.city);
const coats = colours("1a1b1e 1a1b1e 1a1b1e 20283c 20283c 3a3d42 4d4f38 6a2434 a9807a a98258 d9d2c4 2e4a6b");
const bottoms = colours("20252f 2b3a55 2b3a55 48618a 7f97b3 1d1d1f 1d1d1f 45464a 8b8069 b9aa8a 5b4a38");
const hairs = colours("14100e 14100e 221812" + (dark ? " 221812 7d7a76" : " 38271b 5a4029 8a6a42 b9945f 7d7a76 b8b4ae"));

// the bodies that this city needs. each one is a download, so nobody comes along unseen.
const player = "m06";
export const cast = [...new Set(words(`${warm} ${cool} ${office} ${player}`))];

// cloth takes the brightness of a colour from its own folds, so the shader needs only the
// ratio between the two. too large a ratio would show the noise of a dark picture.
function tint(colour, shade) {
  if (!shade) return 0;
  const ratio = Math.min(1 / shade, 6 / Math.max(...colour));
  const steps = colour.map((v) => Math.max(1, Math.round(127 * Math.sqrt((v * ratio) / 8))));
  // a place that is far brighter than the old cloth is not that cloth, but the shirt under a jacket or the skin at its
  // collar. the last three bits say how bright that is, in half steps down from one.
  const other = Math.min(7, Math.max(0, Math.round(-2 * Math.log2(4.5 * shade))));
  return steps[0] + 128 * steps[1] + 128 ** 2 * steps[2] + 128 ** 3 * other;
}

// a jacket of one colour, for somebody who is known by it.
export function wear(clothes, { r, g, b }) {
  clothes.top = tint([r, g, b], bodies[cast[clothes.who]].shade[0]);
}

// what the weather asks for. under the ground there is none, so it is still that of the
// street above.
let season = "warm";
export function seasonOf(weather) {
  if (weather?.sky) season = !cool || (weather.sky === "clear" && !weather.cold) ? "warm" : weather.cold ? "cold" : "cool";
  return season;
}

// the person that somebody plays wears orange, so that they find themselves in a crowd. it is
// the same person in any weather, in thicker clothes.
export function hero() {
  const clothes = { who: cast.indexOf(player), top: 0, bottom: 0, hair: 0, girth: 1, coat: { warm: 0, cool: 0.008, cold: 0.026 }[season] };
  const [r, g, b] = colours("d9541f")[0];
  wear(clothes, { r, g, b });
  return clothes;
}

// the same person in the suit that everybody gets for the walk around the tower.
export function climber() {
  const clothes = hero();
  clothes.bottom = tint(colours("d9541f")[0], bodies[player].shade[1]);
  return clothes;
}

// two of three people have an umbrella with them when it rains, and most of these are black.
const umbrellas = colours("15161a 15161a 15161a 1a2336 1a2336 5a5f66 6e1420 1d4a3a c9a227 e8e6df").map((colour) => tint(colour, 1));
export const umbrellaOf = (seed) => (seed % 3 ? umbrellas[(seed >>> 5) % umbrellas.length] : 0);

export function dress(seed, hour = 12) {
  const random = randomStream(seed), pick = (list) => list[Math.floor(random() * list.length)];
  const outfit = (season === "warm" ? warm : cool) + (hour > 7 && hour < 19 ? " " + office : "");
  const name = pick(words(outfit)), [top, bottom, hair] = bodies[name].shade;
  const own = (share) => known.has(name) || random() < share;
  return {
    who: cast.indexOf(name),
    top: own(0.3) ? 0 : tint(pick(season === "warm" ? shirts : coats), top),
    bottom: own(0.3) ? 0 : tint(pick(bottoms), bottom),
    hair: own(dark ? 0 : 0.5) ? 0 : tint(pick(hairs), hair),
    girth: 0.96 + 0.1 * random(),
    // a winter coat over everything.
    coat: season === "cold" && !known.has(name) ? 0.018 + 0.017 * random() : 0,
  };
}
