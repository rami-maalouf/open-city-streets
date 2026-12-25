import * as courses from "./courses.js";
import { citySigns } from "./signs.js";

export const place = {
  ...courses,
  title: "Dubai Drive",
  city: "Dubai",
  plate: "DUBAI",
  prefixes: ["DXB", "UAE", "D", "R", "V", "F", "S", "X"],
  slogan: "Dubai",
  district: "Downtown Dubai",
  key: "dubai-drive",
  // the colour of a sign with the name of a street.
  plate: 0x006344,
  latitude: 25.1972,
  longitude: 55.2744,
  timeZone: "Asia/Dubai",
  startHour: 17.5,
  // the car radio. the songs are the same in every city, under names from the place itself.
  radio: {
    brand: "CREEKSIDE",
    names: { lounge: "Marina Lounge" },
    songs: {
      afterhours: [["Marina Glow", "Gulf Effect Club"], ["Last Abra", "Deira Blue"]],
      junction: [["Westbound Glass", "Jebel North"], ["Warm Signal", "Velour Index"]],
      islands: [["Jumeirah Point", "June Palm"], ["Lanterns on the Creek", "The Dhows"]],
      boombap: [["Satwa Cypher", "Karama Crates"], ["Rewind Mile", "Al Quoz Tape"]],
      dub: [["Creek Dub", "Harbour Selectors"], ["Al Wasl Riddim", "Desert Road Dub Crew"]],
      lounge: [["Sunday Abra Bossa", "The Creekside Trio"], ["Dune Slow", "Mavis Lantern"]],
      club: [["Red Line Drive", "Rashidiya Machine"], ["Blue Night Platform", "Trade Centre Circuit"]],
    },
    skyline: "M0 49V38h6v-8h5v12h5l1-11h3l1-11h2l1-9 1-8 1 8 1 9h2l1 11h3l1 12h5v-9h6v5h4q1-17 14-22v35h9V72H0",
  },
  haze: 1.3e-4,
  mist: 5e-4,
  clouds: .44,
  cloudHigh: 1800,
  cloudStart: [30900, 32700],
  routeLabel: "Burj Khalifa",
  intro: [0.018, 0.413],
  tower: [-2.27, 24.65, 828],
  towerName: "Burj Khalifa",
  taxis: false,
  flight: true,
  regional: true,
  // sand from the pale coast to the red dunes, and houses in the colour of the sand.
  land: {
    earth: ["ripples", "grass", "sand", "paving"],
    roofs: [[214, 204, 186], [232, 226, 214], [196, 182, 160], [178, 170, 158]],
    grass: 0,
    stony: 0,
    pale: [0.5, 0.45, 0.38],
    paved: [0.42, 0.38, 0.32],
    water: { chop: 0.55, surf: 0.25 },
  },
  utcOffset: 4,
  rail: false,
  ghosts: false,
  citySigns,
};

// load the interchange mesh only when the regional world is mounted.
place.highways = async (context) => (await import("./motorways.js")).motorways(context);
