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
  // the colours of a sign with the name of a street: the plate and its letters.
  streetSign: [0xe9e6dc, 0x15171a],
  latitude: 25.1972,
  longitude: 55.2744,
  timeZone: "Asia/Dubai",
  startHour: 17.5,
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
