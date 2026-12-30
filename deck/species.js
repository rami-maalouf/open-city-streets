// the trees of the cities as numbers. growth.js grows them, leaves.js paints their
// leaves and bark. lengths are metres, angles are radians from straight up.
//
// crown.shape is the outline from the lowest branch to the top: how far up, how wide.
// limbs leave the trunk from low (at the bottom) to high (at the top). a positive rise
// bends them towards the light, a negative one lets them hang. clumps are the masses of
// leaves, as wide as size and flat times as high. the face of a spray turns to the sky by
// `sky` and anywhere by `wild`.
//
// colours are the share of white light that comes back: for bark in its cracks and on its
// ridges, for leaves from above and from below. through is what shines through a leaf.
export const species = {
  // broad and dense, with flat layers of leaves that lie on each other like shingles.
  norwayMaple: {
    height: 11, crown: { base: 2.9, radius: 4, shape: [[0, 0.5], [0.16, 0.86], [0.38, 1], [0.64, 0.88], [0.86, 0.58], [1, 0.16]] },
    trunk: { length: 5.6, thick: 0.23, lean: 0.06, wander: 0.13, thin: 0.42, flare: 0.5 },
    limbs: { count: 11, from: 0.46, to: 1, low: 1.12, high: 0.25, rise: 0.35, wander: 0.34, length: 0.7 },
    clumps: { count: 84, size: 1.05, flat: 0.5 },
    leaves: { count: 860, size: 0.98, droop: 0.2, fold: 0.16, sky: 1.2, wild: 0.8 },
    spray: { way: "simple", leaf: "maple", long: 0.15, apart: 0.085, opposite: true, sides: 8, stalk: 0.5 },
    bark: { mix: [1, 0, 0, 0], grain: [17, 2.6], deep: 1 },
    colour: { bark: [0x35302b, 0x8f877a], leaf: [0x506431, 0x6c7d4e], through: 0x6a7b4a },
  },
  // tall and open. its limbs rise from a low fork and the tips hang over again.
  silverMaple: {
    height: 17, crown: { base: 4, radius: 5.6, shape: [[0, 0.3], [0.2, 0.72], [0.48, 1], [0.76, 0.86], [1, 0.24]], uneven: 1.4 },
    trunk: { length: 5, thick: 0.36, lean: 0.08, wander: 0.14, thin: 0.7, flare: 0.5 },
    limbs: { count: 10, from: 0.62, to: 1, low: 0.85, high: 0.12, rise: 0.2, wander: 0.36, length: 0.78 },
    clumps: { count: 96, size: 1.3, flat: 0.72 },
    leaves: { count: 1000, size: 1.15, droop: 0.55, fold: 0.16, sky: 0.8, wild: 1.1 },
    spray: { way: "simple", leaf: "silver", long: 0.14, apart: 0.075, opposite: true, sides: 9, stalk: 0.55 },
    bark: { mix: [0.55, 0.45, 0, 0], grain: [10, 1.5], deep: 0.9 },
    colour: { bark: [0x3b3631, 0x8c857a], leaf: [0x5f6b3a, 0x8b906d], through: 0x818c5a },
  },
  // open and light. the sun falls through its feathers.
  honeyLocust: {
    height: 12, crown: { base: 3.4, radius: 5, shape: [[0, 0.32], [0.25, 0.72], [0.55, 1], [0.8, 0.94], [1, 0.4]], uneven: 1.3 },
    trunk: { length: 5.4, thick: 0.17, lean: 0.1, wander: 0.18, thin: 0.5, flare: 0.3 },
    limbs: { count: 11, from: 0.55, to: 1, low: 0.95, high: 0.2, rise: 0.05, wander: 0.4, length: 0.8 },
    clumps: { count: 82, size: 1.2, flat: 0.42 },
    leaves: { count: 720, size: 1, droop: 0.3, fold: 0.16, sky: 1.1, wild: 1 },
    spray: { way: "feather", long: 0.034, pairs: 11, frond: 0.2, apart: 0.055, sides: 10 },
    bark: { mix: [0.35, 0.65, 0, 0], grain: [9, 1.8], deep: 0.8 },
    colour: { bark: [0x332d26, 0x857a68], leaf: [0x606f35, 0x788550], through: 0x818c57 },
  },
  // an even egg of small hearts.
  linden: {
    height: 11, crown: { base: 2.6, radius: 3.6, shape: [[0, 0.6], [0.14, 0.92], [0.34, 1], [0.62, 0.8], [0.86, 0.44], [1, 0.08]], uneven: 0.7 },
    trunk: { length: 9.6, thick: 0.19, lean: 0.04, wander: 0.06, thin: 0.16, flare: 0.4 },
    limbs: { count: 20, from: 0.24, to: 0.97, low: 1.15, high: 0.4, rise: 0.2, wander: 0.26, length: 0.7 },
    clumps: { count: 78, size: 0.92, flat: 0.62 },
    leaves: { count: 820, size: 0.9, droop: 0.4, fold: 0.18, sky: 0.9, wild: 1 },
    spray: { way: "simple", leaf: "heart", long: 0.09, apart: 0.042, sides: 10, stalk: 0.5 },
    bark: { mix: [1, 0, 0, 0], grain: [21, 2.2], deep: 0.8 },
    colour: { bark: [0x332f2a, 0x857e73], leaf: [0x4b5f2d, 0x808b60], through: 0x70814d },
  },
  // strong level limbs with tufts of lobed leaves.
  oak: {
    height: 13, crown: { base: 3.2, radius: 5, shape: [[0, 0.58], [0.2, 0.93], [0.45, 1], [0.7, 0.84], [0.9, 0.52], [1, 0.14]], uneven: 1.2 },
    trunk: { length: 9.4, thick: 0.24, lean: 0.05, wander: 0.09, thin: 0.3, flare: 0.5 },
    limbs: { count: 15, from: 0.3, to: 1, low: 1.3, high: 0.25, rise: 0.12, wander: 0.36, length: 0.76 },
    clumps: { count: 88, size: 1.15, flat: 0.62 },
    leaves: { count: 880, size: 1.02, droop: 0.1, fold: 0.16, sky: 0.9, wild: 1.1 },
    spray: { way: "simple", leaf: "oak", long: 0.18, apart: 0.05, sides: 9, stalk: 0.2, spray: 0.8 },
    bark: { mix: [0.8, 0.2, 0, 0], grain: [12, 2], deep: 1 },
    colour: { bark: [0x2f2b28, 0x7f776d], leaf: [0x4d5f2b, 0x73814e], through: 0x6b7b4a },
  },
  // few stiff limbs, each a rope of fans.
  ginkgo: {
    height: 12, crown: { base: 3, radius: 3, shape: [[0, 0.5], [0.2, 0.95], [0.45, 1], [0.7, 0.66], [1, 0.08]], uneven: 1.4 },
    trunk: { length: 11, thick: 0.15, lean: 0.03, wander: 0.06, thin: 0.12, flare: 0.25 },
    limbs: { count: 34, from: 0.26, to: 0.96, low: 1.05, high: 0.5, rise: 0.25, wander: 0.25 },
    leaves: { count: 620, size: 0.8, bare: 0.12, spread: 0.95, droop: 0, fold: 0.18, sky: 0.7, wild: 1.4 },
    spray: { way: "spur", leaf: "ginkgo", long: 0.075, bunch: 6, apart: 0.065, sides: 6 },
    bark: { mix: [0.9, 0.1, 0, 0], grain: [12, 2], deep: 0.8 },
    colour: { bark: [0x3b352e, 0x928a7c], leaf: [0x5f6f36, 0x72844c], through: 0x818e57 },
  },
  // blue rows of stiff arms. beside a street the lowest ones go, so that a car and its driver see the road.
  spruce: {
    height: 13, crown: { base: 2.3, radius: 2.7, shape: [[0, 0.86], [0.08, 1], [0.35, 0.74], [0.7, 0.36], [1, 0.02]], uneven: 0.6 },
    trunk: { length: 13, thick: 0.17, lean: 0.01, wander: 0.02, thin: 0.06, flare: 0.2 },
    limbs: { count: 52, from: 0.18, to: 0.985, crowding: 0.86, low: 1.75, high: 0.85, rise: 0.25, wander: 0.12, steps: 3 },
    leaves: { count: 720, size: 0.95, spread: 0.6, droop: 0.16, fold: 0.22, sky: 1.5, wild: 0.5 },
    spray: { way: "needle", long: 0.05, density: 150, sides: 19, reach: 0.5, open: 1, thick: 2.6, spray: 0.9 },
    bark: { mix: [0.1, 0.5, 0, 0.1], grain: [34, 26], deep: 0.7 },
    colour: { bark: [0x3a3531, 0x837b72], leaf: [0x46564a, 0x5e6e5c], through: 0x2f382f },
  },
  // the great street tree of new york, with bark like camouflage.
  londonPlane: {
    height: 17, crown: { base: 4.6, radius: 5.7, shape: [[0, 0.46], [0.2, 0.88], [0.45, 1], [0.72, 0.86], [0.9, 0.54], [1, 0.16]], uneven: 1.3 },
    trunk: { length: 8.8, thick: 0.36, lean: 0.07, wander: 0.12, thin: 0.45, flare: 0.35 },
    limbs: { count: 13, from: 0.5, to: 1, low: 1, high: 0.2, rise: 0.25, wander: 0.42, length: 0.76 },
    clumps: { count: 92, size: 1.4, flat: 0.78 },
    leaves: { count: 1000, size: 1.15, droop: 0.3, fold: 0.16, sky: 0.9, wild: 1 },
    spray: { way: "simple", leaf: "plane", long: 0.18, apart: 0.085, sides: 8, stalk: 0.35 },
    bark: { mix: [0, 0, 1, 0], grain: [10, 3], deep: 0.5 },
    colour: { bark: [0x57533e, 0xb8b094], leaf: [0x5f6c36, 0x818957], through: 0x7b8654 },
  },
  // a glossy drop on a short stem.
  calleryPear: {
    height: 9.5, crown: { base: 2.3, radius: 2.5, shape: [[0, 0.5], [0.16, 0.86], [0.36, 1], [0.64, 0.82], [0.86, 0.5], [1, 0.12]], uneven: 1.5 },
    trunk: { length: 7.6, thick: 0.15, lean: 0.03, wander: 0.05, thin: 0.2, flare: 0.3 },
    limbs: { count: 20, from: 0.26, to: 0.97, low: 0.7, high: 0.2, rise: 0.25, wander: 0.22, length: 0.76 },
    clumps: { count: 88, size: 0.6, flat: 0.9 },
    leaves: { count: 470, size: 0.8, droop: 0, fold: 0.18, sky: 0.7, wild: 1.3 },
    spray: { way: "simple", leaf: "round", long: 0.075, apart: 0.034, sides: 11, stalk: 0.45 },
    bark: { mix: [0.6, 0.4, 0, 0], grain: [20, 5], deep: 0.7 },
    colour: { bark: [0x332e2a, 0x7d776e], leaf: [0x475928, 0x6f7c4c], through: 0x607144 },
  },
  // a vase: everything rises from one fork and falls over at the rim.
  elm: {
    height: 16, crown: { base: 4.4, radius: 6.3, shape: [[0, 0.2], [0.22, 0.52], [0.5, 0.86], [0.74, 1], [0.92, 0.8], [1, 0.42]], uneven: 1.1 },
    trunk: { length: 5.4, thick: 0.32, lean: 0.06, wander: 0.1, thin: 0.75, flare: 0.6 },
    limbs: { count: 12, from: 0.72, to: 1, low: 0.66, high: 0.08, rise: -0.12, wander: 0.24, length: 0.8 },
    clumps: { count: 96, size: 1.3, flat: 0.6 },
    leaves: { count: 1000, size: 1.1, droop: 0.6, fold: 0.16, sky: 1, wild: 0.8 },
    spray: { way: "simple", leaf: "elm", long: 0.115, apart: 0.038, sides: 11, stalk: 0.1 },
    bark: { mix: [1, 0, 0, 0], grain: [13, 1.9], deep: 1.1 },
    colour: { bark: [0x37322d, 0x8a8172], leaf: [0x4c5e2c, 0x72814e], through: 0x6d7b4c },
  },
  // the common street tree of the prairie.
  ash: {
    height: 11, crown: { base: 2.8, radius: 3.9, shape: [[0, 0.46], [0.2, 0.86], [0.45, 1], [0.7, 0.86], [0.9, 0.52], [1, 0.14]], uneven: 1.3 },
    trunk: { length: 5.8, thick: 0.18, lean: 0.06, wander: 0.12, thin: 0.42, flare: 0.35 },
    limbs: { count: 12, from: 0.46, to: 1, low: 0.9, high: 0.18, rise: 0.2, wander: 0.32, length: 0.76 },
    clumps: { count: 74, size: 1.02, flat: 0.72 },
    leaves: { count: 720, size: 1, droop: 0.25, fold: 0.16, sky: 0.8, wild: 1.1 },
    spray: { way: "feather", long: 0.1, pairs: 3, frond: 0.25, apart: 0.075, sides: 8, spray: 0.85 },
    bark: { mix: [1, 0, 0, 0], grain: [15, 3.4], deep: 1.1 },
    colour: { bark: [0x3a352e, 0x8f8574], leaf: [0x5c6c32, 0x788753], through: 0x7d8855 },
  },
  // tall, with leaves that never rest.
  poplar: {
    height: 18, crown: { base: 3.6, radius: 4.8, shape: [[0, 0.42], [0.16, 0.8], [0.42, 1], [0.7, 0.82], [0.9, 0.46], [1, 0.12]], uneven: 1.7 },
    trunk: { length: 14, thick: 0.3, lean: 0.05, wander: 0.09, thin: 0.18, flare: 0.4 },
    limbs: { count: 19, from: 0.24, to: 0.97, low: 0.8, high: 0.25, rise: 0.2, wander: 0.3, length: 0.76 },
    clumps: { count: 96, size: 1.2, flat: 0.85 },
    leaves: { count: 980, size: 1.08, droop: 0.3, fold: 0.18, sky: 0.6, wild: 1.3 },
    spray: { way: "simple", leaf: "heart", long: 0.1, apart: 0.044, sides: 10, stalk: 0.6 },
    bark: { mix: [1, 0, 0, 0], grain: [11, 1.6], deep: 1.2 },
    colour: { bark: [0x3b362e, 0x958c7c], leaf: [0x5f6e3a, 0x838e5c], through: 0x7b8657 },
  },
  // white stems with black eyes.
  aspen: {
    height: 10, crown: { base: 3, radius: 2.4, shape: [[0, 0.46], [0.2, 0.88], [0.45, 1], [0.75, 0.74], [1, 0.1]], uneven: 1.4 },
    trunk: { length: 9.2, thick: 0.11, lean: 0.06, wander: 0.08, thin: 0.16, flare: 0.15 },
    limbs: { count: 16, from: 0.34, to: 0.97, low: 1, high: 0.35, rise: 0.2, wander: 0.3, length: 0.76 },
    clumps: { count: 60, size: 0.72, flat: 0.8 },
    leaves: { count: 560, size: 0.78, droop: 0.25, fold: 0.18, sky: 0.6, wild: 1.5 },
    spray: { way: "simple", leaf: "round", long: 0.055, apart: 0.028, sides: 11, stalk: 0.9 },
    bark: { mix: [0, 0.12, 0.35, 0.5], grain: [6, 5], deep: 0.25 },
    colour: { bark: [0x38372f, 0xc6c4b2], leaf: [0x62763d, 0x879664], through: 0x899362 },
  },
  // dark shelves that the wind of the ocean has pressed flat.
  montereyCypress: {
    height: 12, crown: { base: 3.4, radius: 5.8, shape: [[0, 0.4], [0.3, 0.74], [0.6, 1], [0.82, 0.88], [1, 0.46]], uneven: 1.8 },
    trunk: { length: 7.4, thick: 0.42, lean: 0.4, wander: 0.32, thin: 0.45, flare: 0.6 },
    limbs: { count: 12, from: 0.4, to: 1, low: 1.2, high: 0.35, rise: 0.1, wander: 0.6, length: 0.74 },
    clumps: { count: 58, size: 1.7, flat: 0.2, apart: 0.56 },
    leaves: { count: 900, size: 1.1, droop: -0.1, fold: 0.22, sky: 2.4, wild: 0.6 },
    spray: { way: "needle", long: 0.07, density: 170, sides: 21, reach: 0.52, open: 0.95, thick: 3.4 },
    bark: { mix: [0.9, 0.1, 0, 0], grain: [15, 1.2], deep: 0.9 },
    colour: { bark: [0x463d36, 0x9a9186], leaf: [0x3d4928, 0x475531], through: 0x3a4130 },
  },
  // very tall, pale stems and clumps of hanging sickles.
  eucalyptus: {
    height: 22, crown: { base: 7, radius: 5.6, shape: [[0, 0.4], [0.2, 0.74], [0.48, 1], [0.76, 0.86], [1, 0.3]], uneven: 1.8 },
    trunk: { length: 15.5, thick: 0.42, lean: 0.12, wander: 0.14, thin: 0.3, flare: 0.35 },
    limbs: { count: 14, from: 0.38, to: 1, low: 0.75, high: 0.15, rise: 0.25, wander: 0.34, length: 0.76 },
    clumps: { count: 74, size: 1.4, flat: 0.8 },
    leaves: { count: 880, size: 1.2, droop: 1.3, fold: 0.18, sky: 0.2, wild: 1.5 },
    spray: { way: "simple", leaf: "blade", long: 0.2, apart: 0.034, sides: 9, stalk: 0.15, spray: 0.55 },
    bark: { mix: [0.12, 0, 0.75, 0], grain: [7, 0.6], deep: 0.35 },
    colour: { bark: [0x64543f, 0xc3b6a0], leaf: [0x55664c, 0x667759], through: 0x5c684a },
  },
  // an upright glossy egg over red bark. it stands for all the evergreen laurels too.
  brisbaneBox: {
    height: 8.6, crown: { base: 2.4, radius: 2.5, shape: [[0, 0.56], [0.18, 0.92], [0.45, 1], [0.75, 0.78], [1, 0.14]], uneven: 0.9 },
    trunk: { length: 5.6, thick: 0.13, lean: 0.06, wander: 0.12, thin: 0.35, flare: 0.2 },
    limbs: { count: 15, from: 0.36, to: 1, low: 0.75, high: 0.15, rise: 0.25, wander: 0.3, length: 0.74 },
    clumps: { count: 60, size: 0.78, flat: 0.8 },
    leaves: { count: 640, size: 0.8, droop: 0.1, fold: 0.18, sky: 0.7, wild: 1.2 },
    spray: { way: "simple", leaf: "oval", long: 0.12, apart: 0.032, sides: 9, stalk: 0.2, spray: 0.8 },
    bark: { mix: [0.1, 0, 0.6, 0], grain: [9, 1], deep: 0.4 },
    colour: { bark: [0x513527, 0xae7f66], leaf: [0x4b5f2a, 0x71814c], through: 0x667547 },
  },
  // a dense dark dome on pale smooth limbs.
  ficus: {
    height: 7.8, crown: { base: 2.5, radius: 3.7, shape: [[0, 0.74], [0.16, 0.98], [0.42, 1], [0.7, 0.86], [0.9, 0.56], [1, 0.26]], uneven: 0.45 },
    trunk: { length: 3.2, thick: 0.23, lean: 0.08, wander: 0.2, thin: 0.7, flare: 0.5 },
    limbs: { count: 11, from: 0.55, to: 1, low: 1, high: 0.15, rise: 0.25, wander: 0.4, length: 0.74 },
    clumps: { count: 104, size: 0.85, flat: 0.66, deep: 0.12, apart: 0.54 },
    leaves: { count: 980, size: 0.82, droop: 0.15, fold: 0.18, sky: 0.8, wild: 0.9 },
    spray: { way: "simple", leaf: "oval", long: 0.085, apart: 0.024, sides: 11, stalk: 0.15 },
    bark: { mix: [0.12, 0, 0.3, 0], grain: [9, 1.4], deep: 0.35 },
    colour: { bark: [0x57524a, 0x98938a], leaf: [0x394e21, 0x657543], through: 0x58693f },
  },
  // a cloud of blue flowers at the start of summer.
  jacaranda: {
    height: 9.5, crown: { base: 3, radius: 4.3, shape: [[0, 0.4], [0.25, 0.8], [0.52, 1], [0.8, 0.86], [1, 0.3]], uneven: 1.4 },
    trunk: { length: 4, thick: 0.2, lean: 0.12, wander: 0.24, thin: 0.6, flare: 0.3 },
    limbs: { count: 11, from: 0.55, to: 1, low: 0.95, high: 0.15, rise: 0.15, wander: 0.44, length: 0.76 },
    clumps: { count: 72, size: 1, flat: 0.62 },
    leaves: { count: 640, size: 0.95, droop: 0.05, fold: 0.16, sky: 0.8, wild: 1.2 },
    spray: { way: "bloom", long: 0.042, wide: 0.1, bunch: 22, clusters: 3, sides: 8 },
    bark: { mix: [0.3, 0.7, 0, 0], grain: [22, 14], deep: 0.6 },
    colour: { bark: [0x38332d, 0x7b7366], leaf: [0x766aaf, 0x877cb8], through: 0x6e6497 },
  },
  // the umbrella of the mediterranean: a flat dome on a long bare stem.
  umbrellaPine: {
    height: 13, crown: { base: 7.8, radius: 5.2, shape: [[0, 0.7], [0.12, 0.97], [0.36, 1], [0.66, 0.8], [0.9, 0.46], [1, 0.16]], uneven: 0.8 },
    trunk: { length: 10, thick: 0.29, lean: 0.12, wander: 0.12, thin: 0.6, flare: 0.3 },
    limbs: { count: 14, from: 0.7, to: 1, low: 1, high: 0.2, rise: 0.4, wander: 0.4, length: 0.8 },
    clumps: { count: 80, size: 1.1, flat: 0.6, deep: 0.1 },
    leaves: { count: 820, size: 0.95, droop: -0.6, fold: 0.22, sky: 0.7, wild: 0.9 },
    spray: { way: "brush", long: 0.19, bunch: 40, brushes: 3, sides: 6 },
    bark: { mix: [0.05, 0.95, 0, 0], grain: [15, 7], deep: 1.1 },
    colour: { bark: [0x3f3029, 0x8f7263], leaf: [0x4d5926, 0x53622c], through: 0x484d35 },
  },
  // straight and dark, with brushes at the end of its arms.
  pine: {
    height: 12, crown: { base: 2.4, radius: 2.9, shape: [[0, 0.75], [0.12, 1], [0.4, 0.84], [0.72, 0.5], [1, 0.06]], uneven: 1.3 },
    trunk: { length: 11.6, thick: 0.17, lean: 0.03, wander: 0.05, thin: 0.12, flare: 0.2 },
    limbs: { count: 38, from: 0.2, to: 0.98, low: 1.45, high: 0.6, rise: 0.35, wander: 0.22, steps: 3 },
    leaves: { count: 560, size: 0.95, bare: 0.35, spread: 0.7, droop: -0.2, fold: 0.22, sky: 0.9, wild: 0.9 },
    spray: { way: "brush", long: 0.17, bunch: 36, brushes: 3, sides: 6 },
    bark: { mix: [0.1, 0.9, 0, 0], grain: [24, 12], deep: 0.9 },
    colour: { bark: [0x3b3028, 0x86705f], leaf: [0x435023, 0x49592b], through: 0x3f4731 },
  },
  // small, round and purple from spring to autumn.
  plum: {
    height: 5.6, crown: { base: 1.8, radius: 2.3, shape: [[0, 0.5], [0.2, 0.9], [0.45, 1], [0.72, 0.82], [1, 0.18]], uneven: 1.2 },
    trunk: { length: 2.8, thick: 0.1, lean: 0.12, wander: 0.2, thin: 0.6, flare: 0.25 },
    limbs: { count: 10, from: 0.55, to: 1, low: 0.9, high: 0.15, rise: 0.2, wander: 0.34, length: 0.74 },
    clumps: { count: 46, size: 0.7, flat: 0.75 },
    leaves: { count: 420, size: 0.75, droop: 0.1, fold: 0.18, sky: 0.8, wild: 1.2 },
    spray: { way: "simple", leaf: "oval", long: 0.075, apart: 0.026, sides: 11, stalk: 0.2 },
    bark: { mix: [0.2, 0.2, 0, 0.5], grain: [12, 16], deep: 0.5 },
    colour: { bark: [0x332b28, 0x6f635a], leaf: [0x45242e, 0x5e3843], through: 0x582737 },
  },
  // the tree of the desert, grey and fine, with a hanging skirt.
  ghaf: {
    height: 8, crown: { base: 2.5, radius: 3.6, shape: [[0, 0.6], [0.2, 0.9], [0.5, 1], [0.78, 0.82], [1, 0.3]], uneven: 1.4 },
    trunk: { length: 3.6, thick: 0.2, lean: 0.24, wander: 0.34, thin: 0.6, flare: 0.3 },
    limbs: { count: 11, from: 0.5, to: 1, low: 0.95, high: 0.15, rise: 0.1, wander: 0.5, length: 0.76 },
    clumps: { count: 66, size: 0.95, flat: 0.8 },
    leaves: { count: 700, size: 0.95, droop: 1.1, fold: 0.18, sky: 0.3, wild: 1.2 },
    spray: { way: "feather", long: 0.022, pairs: 8, frond: 0.11, apart: 0.034, sides: 12 },
    bark: { mix: [0.8, 0.2, 0, 0], grain: [15, 3], deep: 1 },
    colour: { bark: [0x463c32, 0x948873], leaf: [0x5f6f50, 0x718162], through: 0x626c53 },
  },
  // a dense green screen beside the roads of the gulf.
  damas: {
    height: 7.5, crown: { base: 2.1, radius: 2.4, shape: [[0, 0.68], [0.15, 0.94], [0.4, 1], [0.72, 0.84], [1, 0.24]], uneven: 0.7 },
    trunk: { length: 5.4, thick: 0.13, lean: 0.05, wander: 0.12, thin: 0.3, flare: 0.2 },
    limbs: { count: 18, from: 0.33, to: 1, low: 0.9, high: 0.2, rise: 0.25, wander: 0.3, length: 0.74 },
    clumps: { count: 66, size: 0.78, flat: 0.85, deep: 0.15 },
    leaves: { count: 680, size: 0.8, droop: 0.2, fold: 0.18, sky: 0.6, wild: 1.2 },
    spray: { way: "simple", leaf: "leaflet", long: 0.1, apart: 0.022, sides: 11, stalk: 0.1, spray: 0.7 },
    bark: { mix: [0.9, 0.1, 0, 0], grain: [18, 3], deep: 0.8 },
    colour: { bark: [0x433a31, 0x8a7f70], leaf: [0x50642e, 0x6c7c4a], through: 0x6a794a },
  },
  // a flat red parasol in early summer.
  poinciana: {
    height: 7.6, crown: { base: 3, radius: 5.4, shape: [[0, 0.5], [0.3, 0.88], [0.6, 1], [0.85, 0.82], [1, 0.46]], uneven: 1.2 },
    trunk: { length: 3.4, thick: 0.24, lean: 0.12, wander: 0.26, thin: 0.65, flare: 0.5 },
    limbs: { count: 11, from: 0.6, to: 1, low: 1.12, high: 0.3, rise: 0, wander: 0.44, length: 0.78 },
    clumps: { count: 80, size: 1.05, flat: 0.45 },
    leaves: { count: 700, size: 1, droop: 0, fold: 0.16, sky: 1.2, wild: 0.9 },
    spray: { way: "bloom", long: 0.055, wide: 0.12, bunch: 18, clusters: 3, sides: 8 },
    bark: { mix: [0.15, 0, 0.3, 0], grain: [9, 2], deep: 0.4 },
    colour: { bark: [0x574e43, 0x9c917f], leaf: [0x92361e, 0x5f6b34], through: 0x81423b },
  },
  // grey green feathers over a stem of old leaf stubs: a tuft that points up and a ring
  // that hangs.
  datePalm: {
    form: "palm", height: 9.4, crown: { base: 5.4, radius: 3.6 },
    trunk: { length: 6.6, thick: 0.23, lean: 0.05, wander: 0.03, thin: 0.95, flare: 0.35 },
    leaves: { count: 52, size: 3.7, wide: 0.26, young: 0.12, old: 2.25, head: 0.6, wild: 1.1, parts: 5, arch: 1, fold: 0.5 },
    spray: { way: "frond", blade: 0.42, pairs: 60, wood: 0.045 },
    bark: { mix: [0, 0.75, 0, 0.35], grain: [13, 11], deep: 1.4 },
    colour: { bark: [0x3c3025, 0x8f7e64], leaf: [0x607150, 0x667859], through: 0x535e44 },
  },
  // the heavy one of the promenades, a full green ball on a thick stem.
  canaryPalm: {
    form: "palm", height: 12, crown: { base: 7, radius: 4.6 },
    trunk: { length: 8.4, thick: 0.36, lean: 0.03, wander: 0.02, thin: 0.96, flare: 0.3 },
    leaves: { count: 92, size: 4.5, wide: 0.24, young: 0.1, old: 2.35, head: 1, wild: 0.9, parts: 5, arch: 0.95, fold: 0.5 },
    spray: { way: "frond", blade: 0.46, pairs: 74, wood: 0.05 },
    bark: { mix: [0, 0.8, 0, 0.3], grain: [10, 8], deep: 1.4 },
    colour: { bark: [0x3d322b, 0x8d7d68], leaf: [0x4d602c, 0x596d3a], through: 0x56653e },
  },
  // a very tall grey stem with a round head of fans. their tips hang, and a few old ones
  // lie dead against the stem.
  fanPalm: {
    form: "palm", height: 14, crown: { base: 10.2, radius: 2.1 },
    trunk: { length: 12, thick: 0.25, lean: 0.05, wander: 0.04, thin: 0.78, flare: 0.5 },
    leaves: { count: 86, size: 2.1, wide: 0.86, young: 0.12, old: 2.75, head: 0.5, wild: 1.1, parts: 3, arch: 0.95, fold: 0.3, dead: 0.12 },
    spray: { way: "fan", rays: 38, wood: 0.012 },
    bark: { mix: [0.15, 0, 0, 0.8], grain: [16, 14], deep: 0.6 },
    colour: { bark: [0x5a5248, 0xa39a8a], leaf: [0x647348, 0x758357], through: 0x727e53 },
  },
};

// which trees stand in the streets of a city, and how many of a hundred. the numbers
// follow the tree lists that the cities publish, inside the borders of the game.
export const streets = {
  "toronto-drive": { honeyLocust: 26, norwayMaple: 18, elm: 13, oak: 12, linden: 11, silverMaple: 9, ginkgo: 5, spruce: 6 },
  "midtown-drive": { honeyLocust: 32, ginkgo: 15, calleryPear: 13, londonPlane: 14, elm: 11, oak: 9, linden: 6 },
  "beirut-drive": { ficus: 46, jacaranda: 14, umbrellaPine: 12, fanPalm: 10, eucalyptus: 9, canaryPalm: 9, londonPlane: 0, poplar: 0 },
  "dubai-drive": { datePalm: 44, damas: 18, ghaf: 14, fanPalm: 10, poinciana: 8, ficus: 6 },
  "sf-drive": { londonPlane: 32, ficus: 27, brisbaneBox: 22, ginkgo: 7, canaryPalm: 5, montereyCypress: 4, eucalyptus: 3 },
  "calgary-drive": { elm: 32, ash: 25, spruce: 14, poplar: 10, oak: 6, plum: 6, aspen: 7 },
};
