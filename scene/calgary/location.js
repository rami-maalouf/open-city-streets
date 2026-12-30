import * as courses from "./courses.js";
import { citySigns } from "./signs.js";

export const place = {
  ...courses,
  title: "Calgary Drive",
  city: "Calgary",
  plate: "Alberta",
  prefixes: ["YYC", "BOW", "AB", "CAL", "YBW"],
  slogan: "Wild Rose Country",
  district: "Downtown Calgary",
  key: "calgary-drive",
  // the colours of a sign with the name of a street: the plate and its letters.
  streetSign: [0x1f4f96, 0xffffff],
  latitude: 51.047,
  longitude: -114.064,
  timeZone: "America/Edmonton",
  startHour: 10.5,
  haze: .1e-4,
  mist: 1.2e-4,
  clouds: .57,
  cloudHigh: 2600,
  cloudStart: [6300, 900],
  routeLabel: "Calgary Tower",
  intro: [0.33, 0.11],
  tower: [300.2, -60.5, 190.8],
  towerName: "Calgary Tower",
  taxis: false,
  flight: true,
  regional: true,
  utcOffset: -6,
  rail: false,
  ghosts: false,
  citySigns,
  // a seventh number marks a house with a model of its own, see region/build.py.
  customBuilding: (house) => house.length > 6,
  // the campus, and the pavements in the middle of banff.
  neighborhoods: async (context) => {
    const [{ campus }, { paves }] = await Promise.all([import("./campus.js"), import("./avenue.js")]);
    return Object.assign(campus(context), { paves: paves(context.data) });
  },
  // west of the last streets lies open country, and the highway there has no lamps and no kerbs.
  openLand: (z) => z > 11500,
  openRoad: (name, z) => z > 11500 && /^(Trans-Canada Highway|Highway 1A)/.test(name),
  highways: async (context) => (await import("./highway.js")).highways(context),
  // high prairie grass that is mostly dry, and grey limestone where it is steep. most roofs are dark shingles.
  land: {
    earth: ["straw", "grass", "rock"],
    roofs: [[92, 88, 84], [120, 112, 104], [74, 72, 72], [140, 134, 126], [104, 86, 74]],
    grass: 2.4,
    dry: 0.7,
    stony: 0.05,
    mown: 0.32,
    pale: [0.3, 0.29, 0.27],
    stature: 1.7,
    spire: 0.95,
    snowline: 1250,
    lens: 1.4,
    water: { chop: 0.35, surf: 0 },
  },
};
