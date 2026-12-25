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
  // the colour of a sign with the name of a street.
  plate: 0x006344,
  latitude: 51.047,
  longitude: -114.064,
  timeZone: "America/Edmonton",
  startHour: 10.5,
  // the car radio. the songs are the same in every city, under names from the place itself.
  radio: {
    brand: "FOOTHILLS",
    names: { dub: "Dub River", lounge: "Riverbank Lounge" },
    songs: {
      afterhours: [["Crowchild Glow", "Chinook Effect Club"], ["Last Train West", "Kensington Blue"]],
      junction: [["Westbound Glass", "Foothills North"], ["Warm Signal", "Velour Index"]],
      islands: [["Prince’s Island", "June Canoe"], ["Lanterns on the Bow", "The Coulees"]],
      boombap: [["Macleod Cypher", "Prairie Crates"], ["Rewind Mile", "Inglewood Tape"]],
      dub: [["River Dub", "Eau Claire Selectors"], ["Bridgeland Riddim", "Bow Valley Dub Crew"]],
      lounge: [["Sunday Market Bossa", "The Peace Bridge Trio"], ["Canoe Slow", "Mavis Lantern"]],
      club: [["Blue Line Drive", "Ramsay Machine"], ["Late Night Platform", "Sunnyside Circuit"]],
    },
    skyline: "M0 49V37h6v6h5V31h6v11h4l1-15-4-3 1-4 4-1 1-8 1 8 4 1 1 4-4 3 1 15h4l7-14 5 6 7-13 6 11 4-5 12 14V72H0",
  },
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
