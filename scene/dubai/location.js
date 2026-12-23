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
  utcOffset: 4,
  rail: false,
  surveys: false,
  ghosts: false,
  citySigns,
};

// load the interchange mesh only when the regional world is mounted.
place.highways = async (context) => (await import("./motorways.js")).motorways(context);
